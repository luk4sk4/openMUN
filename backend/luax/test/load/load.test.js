// Concurrency test: a full conference connects at once and reads and writes through the gateway.
// Defaults: 23 committees × (200 delegates + 20 staff + 4 chairs) + 20 organization + 20
// conference-wide staff = 5,192 people. Scale with LOAD_COMMITTEES, LOAD_DELEGATES, LOAD_WORKERS.
//
// The scenario is a conference-wide peak: within the same activity window (10 s by default) every
// delegate of every committee votes and sends a note, staff moderate every note, a tenth request
// the floor and a tenth re-sync, all four chairs of every committee send two debate actions a
// second at the same time, and the 40 conference-wide people watch all 23 committees. The server
// applies every vote, request and action and pushes the result to the whole room. LOAD_ACTIVITY_WINDOW_MS=0 fires everything in
// the same instant (about 100 times denser than a real session) to find the limit.
//
// Passes only if every sign-in, connection and request succeeds, every person receives exactly the
// messages they are allowed to see (no loss, no duplicates, no leaks), every person's copy of each
// committee's state, rebuilt from the pushes alone, reaches the server's last revision with every
// vote and request, and the latency limits hold. Run with: npm run test:load
//
// The clients run on the same machine as the server, so their CPU use slows the server down;
// set LOAD_DATABASE_URL to run against PostgreSQL 16 instead of PGlite.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { fork } = require('node:child_process');
const { Worker } = require('node:worker_threads');
const os = require('node:os');
const { post, connect } = require('../support/harness');

const number = (name, fallback) => Number(process.env[name] || fallback);
const config = {
  committeeCount: number('LOAD_COMMITTEES', 23),
  delegates: number('LOAD_DELEGATES', 200),
  staff: number('LOAD_STAFF', 20),
  chairs: number('LOAD_CHAIRS', 4),
  orgs: number('LOAD_ORGS', 20),
  globalStaff: number('LOAD_GLOBAL_STAFF', 20),
  // Client threads stand in for thousands of separate devices; keep them off the server's cores.
  workers: number('LOAD_WORKERS', Math.max(4, os.availableParallelism() - 6)),
  activityWindow: number('LOAD_ACTIVITY_WINDOW_MS', 10_000),
  patchesBefore: 10,
  patchInterval: number('LOAD_PATCH_INTERVAL_MS', 500),
  // Arrival: 200 people at a time sign in, connect and enter their committee (Windows also caps a
  // local listen backlog near 200). The whole conference is inside within seconds.
  openConcurrency: number('LOAD_OPEN_CONCURRENCY', 200),
  settleTimeout: 60_000
};
// What people react to live (votes, requests to speak, entering, state on screen) must feel
// immediate; saved actions (notes, moderation, notices, checklist, lists) may wait a moment in the
// worst burst. Every operation must finish within the p99 ceiling.
const limits = {
  liveP95: number('LOAD_LIVE_P95_MS', 1500),
  storedP95: number('LOAD_STORED_P95_MS', 3000),
  allP99: number('LOAD_P99_MS', 5000),
  eventLoopP99: number('LOAD_EVENT_LOOP_P99_MS', 500)
};
const live = name => name.startsWith('delivery:') || ['login', 'connect', 'committee.join', 'command:SESSION_ACTION',
  'command:CAST_VOTE', 'command:REQUEST_SPEAKING', 'command:REQUEST_FULL_SYNC'].includes(name);

const percentile = (values, p) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p / 100 * sorted.length) - 1)];
};

function start(script, env) {
  const execArgv = process.env.LOAD_PROFILE_DIR && script === 'server-process.js'
    ? ['--cpu-prof', '--cpu-prof-dir=' + process.env.LOAD_PROFILE_DIR] : [];
  const child = fork(path.join(__dirname, script), [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'], env: { ...process.env, ...env }, execArgv });
  const ask = (message, kind) => new Promise(resolve => {
    const listener = reply => { if (reply.kind === kind) { child.off('message', listener); resolve(reply); } };
    child.on('message', listener);
    if (message) child.send(message);
  });
  return ask(null, 'ready').then(({ port }) => ({ child, port, ask,
    stop: () => new Promise(resolve => { if (child.exitCode !== null) return resolve(); child.once('exit', resolve); child.send('stop'); }) }));
}

// The database runs off the server's event loop: PGlite on its own thread, or a PostgreSQL 16
// named by LOAD_DATABASE_URL. Clients run in worker threads of this process.
async function startServer() {
  const server = await start('server-process.js', process.env.LOAD_DATABASE_URL
    ? { DATABASE_URL: process.env.LOAD_DATABASE_URL } : { PGLITE_THREAD: '1', DATABASE_URL: '' });
  return { ...server, base: 'http://127.0.0.1:' + server.port };
}

async function seed(base) {
  const countries = Array.from({ length: config.delegates }, (_, i) => 'Country ' + String(i + 1).padStart(3, '0'));
  const registered = await post(base, '/conferencias/registro', { id: 'load', nombre: 'Load conference', pin_admin: 'load-org-pin' });
  assert.equal(registered.status, 201);
  const org = await connect(base, registered.data.token, { record: false });
  const committees = Array.from({ length: config.committeeCount }, (_, i) => 'c' + String(i + 1).padStart(2, '0'));
  const rows = [];
  for (let i = 0; i < config.orgs; i++) rows.push({ kind: 'org', role: 'org', committee: null, country: null, index: i, nombre: 'Org ' + i });
  for (let i = 0; i < config.globalStaff; i++) rows.push({ kind: 'global', role: 'staff', committee: null, country: null, index: i, nombre: 'Global staff ' + i });
  for (const cid of committees) {
    await org.ok('committee.create', { id: cid, nombre: 'Committee ' + cid, datos_json: {
      paises: countries.map(nombre => ({ nombre })), roomSettings: { allowLiveVoting: true } } });
    for (let i = 0; i < config.chairs; i++) rows.push({ kind: 'chair', role: 'chair', committee: cid, country: null, index: i, nombre: 'Chair ' + i });
    for (let i = 0; i < config.staff; i++) rows.push({ kind: 'staff', role: 'staff', committee: cid, country: null, index: i, nombre: 'Staff ' + i });
    countries.forEach((country, i) => rows.push({ kind: 'delegate', role: 'delegate', committee: cid, country, index: i, nombre: 'Delegate ' + country }));
  }
  for (let start = 0; start < rows.length; start += 1000) {
    const batch = rows.slice(start, start + 1000);
    const { perfiles } = await org.ok('profiles.import', { perfiles: batch.map(row => ({ rol: row.role, nombre: row.nombre,
      comiteId: row.committee, pais: row.country })) });
    perfiles.forEach((profile, i) => {
      batch[i].code = profile.codigo;
      batch[i].label = (batch[i].committee || 'conf') + '/' + batch[i].kind + '#' + batch[i].index;
    });
  }
  org.close();
  return { committees, users: rows };
}

test('5,000 people sign in, connect, read and write at the same time without loss or leaks', { timeout: 600_000 }, async () => {
  const server = await startServer();
  const workers = [];
  try {
    const { committees, users } = await seed(server.base);
    // Chairs keep sending actions for the whole activity window.
    const patches = config.patchesBefore + Math.max(20, Math.ceil(config.activityWindow / config.patchInterval));
    const shared = { ...config, patches, committees, firstCommittee: committees[0],
      loginConcurrency: Math.ceil(config.openConcurrency / config.workers),
      connectConcurrency: Math.ceil(config.openConcurrency / config.workers),
      joinConcurrency: Math.ceil(config.openConcurrency / config.workers),
      roomSize: config.delegates + config.staff + config.chairs + config.orgs + config.globalStaff,
      speakers: Math.ceil(config.delegates / 10),
      notices: { global: 'Opening ceremony at 9:00', chairs: 'Chairs meeting at 8:30', staff: 'Staff briefing in room ' + committees[0] } };
    // Each committee stays in one worker (its notes and votes are checked there); the
    // conference-wide people, who receive the most, are spread over all workers.
    const slices = Array.from({ length: config.workers }, () => []);
    let spread = 0;
    for (const user of users) {
      const slot = user.committee ? committees.indexOf(user.committee) % config.workers : spread++ % config.workers;
      slices[slot].push(user);
    }
    for (const slice of slices) {
      workers.push(new Worker(path.join(__dirname, 'worker.js'), { workerData: { base: server.base, users: slice, config: shared } }));
    }
    const failures = [];
    const latencies = {};
    const durations = {};
    const clientLag = {};
    const run = async name => {
      const results = await Promise.all(workers.map(worker => new Promise((resolve, reject) => {
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.postMessage(name);
      })));
      durations[name] = Math.max(...results.map(result => result.ms));
      clientLag[name] = Math.max(...results.map(result => Math.round(result.lagP99)));
      for (const result of results) {
        for (const failure of result.failures) failures.push(failure);
        // concat, not push(...values): a long activity window yields hundreds of thousands of
        // timings per worker, more arguments than a call can take.
        for (const [key, values] of Object.entries(result.latencies)) latencies[key] = (latencies[key] || []).concat(values);
      }
    };
    for (const name of ['login', 'connect', 'join', 'watch', 'state']) await run(name);
    await server.ask('reset', 'reset');
    await run('activity');
    await run('settle');
    const { metrics } = await server.ask('metrics', 'metrics');
    await run('stop');

    const rows = Object.entries(latencies).sort().map(([name, values]) => ({ name, count: values.length,
      p50: percentile(values, 50), p95: percentile(values, 95), p99: percentile(values, 99), max: values.reduce((a, b) => Math.max(a, b), 0) }));
    console.log(`\n${users.length} people in ${committees.length} committees, ${config.workers} client workers`);
    console.log('Phase durations (ms):', durations);
    console.log('Slowest client thread, event loop p99 per phase (ms; client time inside every latency):', clientLag);
    console.table(rows);
    const { database, ...server_ } = metrics;
    console.log('Server during activity:', server_);
    console.table(database);
    if (failures.length) {
      const kinds = {};
      for (const failure of failures) {
        const kind = failure.replace(/^\S+ /, '').replace(/[0-9a-f-]{36}|\d+/g, 'N').slice(0, 90);
        kinds[kind] = (kinds[kind] || 0) + 1;
      }
      console.log('Failures by kind:', kinds);
      console.log('First failures:', failures.slice(0, 8));
    }

    assert.equal(metrics.connections, users.length, 'every person stays connected');
    assert.deepEqual(failures, [], failures.length + ' failures');
    for (const row of rows) {
      const limit = live(row.name) ? limits.liveP95 : limits.storedP95;
      assert.ok(row.p95 <= limit, `${row.name} p95 ${row.p95} ms > ${limit} ms`);
      assert.ok(row.p99 <= limits.allP99, `${row.name} p99 ${row.p99} ms > ${limits.allP99} ms`);
    }
    assert.ok(metrics.eventLoopP99 <= limits.eventLoopP99, `server event loop p99 ${metrics.eventLoopP99} ms`);
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
    await server.stop();
  }
});
