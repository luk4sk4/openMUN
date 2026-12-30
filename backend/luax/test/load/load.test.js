// Concurrency test: one or more full conferences connect at once and read and write through the
// gateway. Defaults: one conference of 23 committees × (200 delegates + 20 staff + 4 chairs) + 20
// organization + 20 conference-wide staff = 5,192 people. Scale with LOAD_CONFERENCES,
// LOAD_COMMITTEES, LOAD_DELEGATES, LOAD_WORKERS; test/load/two-conferences.env holds the
// two-conference preset (npm run test:load:twoconf).
//
// The scenario is a conference-wide peak: within the same activity window (10 s by default) every
// delegate of every committee votes and sends a note, staff moderate every note, a tenth request
// the floor and a tenth re-sync, all chairs of every committee send two debate actions a second at
// the same time, and the conference-wide people watch every committee of their conference. The
// server applies every vote, request and action and pushes the result to the whole room.
// LOAD_ACTIVITY_WINDOW_MS=0 fires everything in the same instant (about 100 times denser than a
// real session) to find the limit.
//
// Passes only if every sign-in, connection and request succeeds, every person receives exactly the
// messages they are allowed to see (no loss, no duplicates, no push from another conference or
// committee), every person's copy of each committee's state, rebuilt from the pushes alone, reaches
// the server's last revision with every vote and request, and the latency limits hold.
// Run with: npm run test:load
//
// Locally the clients run on the same machine as the server, so their CPU use slows the server
// down; set LOAD_DATABASE_URL to run against PostgreSQL 16 instead of PGlite.
//
// LOAD_TARGET (a URL without a trailing slash, pruebas only: https://pruebasapi.openmun.app) runs
// the same scenario against a deployed server, through Nginx and TLS, instead of starting one.
// With LOAD_ADMIN_PASSWORD as well, the server's CPU, memory and event loop are read from
// /api/admin/estado every 5 s (the password is never printed). Conferences are named
// 'load-<run id>-<n>' (LOAD_RUN_ID, a UTC timestamp by default, printed) so a remote run's data
// can be removed afterwards; see docs/RESULTADOS_CARGA.md.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { fork } = require('node:child_process');
const { Worker } = require('node:worker_threads');
const os = require('node:os');
const { post, connect } = require('../support/harness');

const number = (name, fallback) => Number(process.env[name] || fallback);
const target = (process.env.LOAD_TARGET || '').replace(/\/+$/, '');
const config = {
  conferences: number('LOAD_CONFERENCES', 1),
  committeeCount: number('LOAD_COMMITTEES', 23),
  delegates: number('LOAD_DELEGATES', 200),
  staff: number('LOAD_STAFF', 20),
  chairs: number('LOAD_CHAIRS', 4),
  orgs: number('LOAD_ORGS', 20),
  globalStaff: number('LOAD_GLOBAL_STAFF', 20),
  // Client threads stand in for thousands of separate devices; locally keep them off the server's cores.
  workers: number('LOAD_WORKERS', Math.max(4, os.availableParallelism() - (target ? 2 : 6))),
  activityWindow: number('LOAD_ACTIVITY_WINDOW_MS', 10_000),
  patchesBefore: 10,
  patchInterval: number('LOAD_PATCH_INTERVAL_MS', 500),
  // Arrival: 200 people at a time sign in, connect and enter their committee (Windows also caps a
  // local listen backlog near 200). The whole conference is inside within seconds.
  openConcurrency: number('LOAD_OPEN_CONCURRENCY', 200),
  settleTimeout: 60_000,
  // Soak: after the first activity window, one more window every minute for this many minutes,
  // each after a tenth of the people sign in again. The server's RSS at the last minute must stay
  // within 15 % of minute 10 (minute 1 for soaks of 10 minutes or less).
  soakMinutes: number('LOAD_SOAK_MINUTES', 0)
};
const runId = process.env.LOAD_RUN_ID || new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const perConference = config.orgs + config.globalStaff + config.committeeCount * (config.delegates + config.chairs + config.staff);
const people = config.conferences * perConference;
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
// named by LOAD_DATABASE_URL. Clients run in worker threads of this process. The server process
// measures itself between 'reset' and 'metrics'.
async function startServer() {
  const server = await start('server-process.js', process.env.LOAD_DATABASE_URL
    ? { DATABASE_URL: process.env.LOAD_DATABASE_URL } : { PGLITE_THREAD: '1', DATABASE_URL: '' });
  return { ...server, base: 'http://127.0.0.1:' + server.port, monitor: {
    phase() {},
    reset: () => server.ask('reset', 'reset'),
    metrics: async () => (await server.ask('metrics', 'metrics')).metrics,
    rss: async () => (await server.ask('metrics', 'metrics')).metrics.rssMb,
    drain: async () => null,
    stop: async () => {}
  } };
}

// A deployed server's own figures, from the admin panel's endpoint (src/services/serverStats.js).
// Each reading covers the time since the previous one: CPU as a share of one core, event loop p99,
// rows written to PostgreSQL per second (inserted + updated + deleted, from pg_stat_user_tables,
// which PostgreSQL publishes up to a few seconds late) and requests waiting for a pool connection.
// Without a password there are none, and only the clients' view is checked.
async function remoteMonitor(base, password) {
  if (!password) {
    return { samples: [], phase() {}, async reset() {}, async metrics() { return null; }, async rss() { return null; },
      async drain() { return null; }, async stop() {} };
  }
  const json = { 'Content-Type': 'application/json' };
  let token = null;
  const signIn = async () => {
    const response = await fetch(base + '/api/admin/acceso', { method: 'POST', headers: json, body: JSON.stringify({ password }),
      signal: AbortSignal.timeout(10_000) });
    if (response.status !== 200) throw new Error('Admin sign-in failed: HTTP ' + response.status);
    token = (await response.json()).token;
  };
  const samples = [];
  const started = Date.now();
  let phase = 'start';
  let from = 0;
  // A request on a connection the network dropped silently would otherwise wait minutes.
  const read = async () => {
    let response = await fetch(base + '/api/admin/estado', { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10_000) });
    if (response.status === 401) {
      await signIn();
      response = await fetch(base + '/api/admin/estado', { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10_000) });
    }
    if (!response.ok) throw new Error('Admin status: HTTP ' + response.status);
    const data = await response.json();
    const at = Date.now();
    const tables = Object.fromEntries((data.database?.tables ?? []).map(table => [table.name, table.writes ?? 0]));
    const dbWrites = Object.values(tables).reduce((sum, writes) => sum + writes, 0);
    const previous = samples.at(-1);
    firstTables ??= tables;
    lastTables = tables;
    samples.push({ second: Math.round((at - started) / 1000), at, phase, cpuPercent: data.process.cpuPercent,
      rssMb: Math.round(data.process.memory.rss / 1048576), eventLoopP99: data.process.eventLoopMs?.p99 ?? null,
      sockets: data.realtime.sockets, dbWrites, dbPoolWaiting: data.database?.pool?.waiting ?? null,
      dbRowsPerSecond: previous ? Math.round((dbWrites - previous.dbWrites) / ((at - previous.at) / 1000)) : null });
  };
  let firstTables = null;
  let lastTables = null;
  await signIn();
  await read();
  const tryRead = () => read().catch(error => console.log('Admin sample failed:', error.message));
  const timer = setInterval(tryRead, 5000);
  const window = () => samples.slice(from);
  const peak = (rows, key) => rows.reduce((max, row) => row[key] == null ? max : Math.max(max ?? row[key], row[key]), null);
  return {
    samples,
    phase(name) { phase = name; },
    async reset() {
      await tryRead();
      from = samples.length;
    },
    async metrics() {
      await tryRead();
      const rows = window();
      if (!rows.length || !from) return null;
      const before = samples[from - 1];
      const last = rows.at(-1);
      return { connections: last.sockets, samples: rows.length, cpuPercentPeak: peak(rows, 'cpuPercent'),
        cpuPercentMean: Math.round(rows.reduce((sum, row) => sum + row.cpuPercent, 0) / rows.length * 10) / 10,
        rssMbPeak: peak(rows, 'rssMb'), eventLoopP99: peak(rows, 'eventLoopP99'),
        dbRowsPerSecondMean: Math.round((last.dbWrites - before.dbWrites) / ((last.at - before.at) / 1000)),
        dbRowsPerSecondPeak: peak(rows, 'dbRowsPerSecond'), dbPoolWaitingPeak: peak(rows, 'dbPoolWaiting') };
    },
    // After the run: wait for PostgreSQL to publish its counters and for debounced saves, then
    // return the rows written per table since the first reading.
    async drain() {
      phase = 'after';
      await new Promise(resolve => setTimeout(resolve, 15_000));
      await tryRead();
      return Object.entries(lastTables).map(([table, writes]) => ({ table, rowsWritten: writes - (firstTables[table] ?? 0) }))
        .filter(row => row.rowsWritten > 0).sort((a, b) => b.rowsWritten - a.rowsWritten);
    },
    async rss() {
      await tryRead();
      return samples.at(-1).rssMb;
    },
    async stop() {
      clearInterval(timer);
      await fetch(base + '/api/admin/salir', { method: 'POST', headers: { Authorization: 'Bearer ' + token } }).catch(() => {});
    }
  };
}

// One conference through the public API, as an organizer would: register, create the committees,
// import the profiles. Committee ids are global in the database, and a deployed server keeps earlier
// runs' committees until they are removed, so they carry the run and the conference:
// load-<run>-<n>-c01.
async function seed(base, index, run) {
  const conferenceId = 'load-' + run + '-' + index;
  const countries = Array.from({ length: config.delegates }, (_, i) => 'Country ' + String(i + 1).padStart(3, '0'));
  const registered = await post(base, '/conferencias/registro', { id: conferenceId, nombre: 'Load conference ' + index,
    pin_admin: randomBytes(18).toString('base64url') });
  assert.equal(registered.status, 201, 'register ' + conferenceId + ': ' + registered.data?.error);
  const org = await connect(base, registered.data.token, { record: false });
  try {
    return await fill(org, conferenceId, countries);
  } finally {
    org.close();
  }
}

async function fill(org, conferenceId, countries) {
  const committees = Array.from({ length: config.committeeCount }, (_, i) => conferenceId + '-c' + String(i + 1).padStart(2, '0'));
  const rows = [];
  const add = (kind, role, committee, country, i, nombre) => rows.push({ conference: conferenceId, kind, role, committee, country, index: i, nombre });
  for (let i = 0; i < config.orgs; i++) add('org', 'org', null, null, i, 'Org ' + i);
  for (let i = 0; i < config.globalStaff; i++) add('global', 'staff', null, null, i, 'Global staff ' + i);
  for (const cid of committees) {
    await org.ok('committee.create', { id: cid, nombre: 'Committee ' + cid, datos_json: {
      paises: countries.map(nombre => ({ nombre })), roomSettings: { allowLiveVoting: true, requireStaffNoteApproval: true } } });
    for (let i = 0; i < config.chairs; i++) add('chair', 'chair', cid, null, i, 'Chair ' + i);
    for (let i = 0; i < config.staff; i++) add('staff', 'staff', cid, null, i, 'Staff ' + i);
    countries.forEach((country, i) => add('delegate', 'delegate', cid, country, i, 'Delegate ' + country));
  }
  for (let first = 0; first < rows.length; first += 1000) {
    const batch = rows.slice(first, first + 1000);
    const { perfiles } = await org.ok('profiles.import', { perfiles: batch.map(row => ({ rol: row.role, nombre: row.nombre,
      comiteId: row.committee, pais: row.country })) });
    perfiles.forEach((profile, i) => {
      batch[i].code = profile.codigo;
      batch[i].label = (batch[i].committee || conferenceId) + '/' + batch[i].kind + '#' + batch[i].index;
    });
  }
  return { conferenceId, committees, users: rows };
}

const title = `${people.toLocaleString('en-US')} people in ${config.conferences} conference${config.conferences === 1 ? '' : 's'}` +
  ' sign in, connect, read and write at the same time without loss or leaks';

test(title, { timeout: 900_000 + config.soakMinutes * 90_000 }, async () => {
  const server = target ? null : await startServer();
  const base = target || server.base;
  const monitor = target ? await remoteMonitor(base, process.env.LOAD_ADMIN_PASSWORD) : server.monitor;
  const workers = [];
  try {
    console.log(`Run ${runId} against ${target || 'a local server'}: conferences load-${runId}-1..${config.conferences}`);
    const conferences = [];
    for (let index = 1; index <= config.conferences; index++) conferences.push(await seed(base, index, runId));
    const users = conferences.flatMap(conference => conference.users);
    const committees = conferences.flatMap(conference => conference.committees);
    assert.equal(users.length, people);
    // Chairs keep sending actions for the whole activity window.
    const patches = config.patchesBefore + Math.max(20, Math.ceil(config.activityWindow / config.patchInterval));
    const shared = { ...config, patches, roundPatches: patches - config.patchesBefore,
      conferences: Object.fromEntries(conferences.map(({ conferenceId, committees: own }) => [conferenceId, {
        committees: own, firstCommittee: own[0],
        notices: { global: 'Opening ceremony at 9:00 in ' + conferenceId, chairs: 'Chairs meeting at 8:30 in ' + conferenceId,
          staff: 'Staff briefing in room ' + own[0] } }])),
      loginConcurrency: Math.ceil(config.openConcurrency / config.workers),
      connectConcurrency: Math.ceil(config.openConcurrency / config.workers),
      joinConcurrency: Math.ceil(config.openConcurrency / config.workers),
      // Everyone in a committee's room: its own people and its conference's conference-wide people.
      roomSize: config.delegates + config.staff + config.chairs + config.orgs + config.globalStaff,
      speakers: Math.ceil(config.delegates / 10) };
    // Each committee stays in one worker (its notes and votes are checked there); the
    // conference-wide people, who receive the most, are spread over all workers.
    const slices = Array.from({ length: config.workers }, () => []);
    let spread = 0;
    for (const user of users) {
      const slot = user.committee ? committees.indexOf(user.committee) % config.workers : spread++ % config.workers;
      slices[slot].push(user);
    }
    for (const slice of slices) {
      workers.push(new Worker(path.join(__dirname, 'worker.js'), { workerData: { base, users: slice, config: shared } }));
    }
    const failures = [];
    const latencies = {};
    const durations = {};
    const clientLag = {};
    let reconnections = 0;
    // Why people dropped between rounds, since the last minute's report.
    let drops = {};
    const run = async (name, label = name) => {
      monitor.phase(label);
      const results = await Promise.all(workers.map(worker => new Promise((resolve, reject) => {
        worker.once('message', resolve);
        worker.once('error', reject);
        worker.postMessage(name);
      })));
      durations[name] = Math.max(durations[name] ?? 0, ...results.map(result => result.ms));
      clientLag[name] = Math.max(clientLag[name] ?? 0, ...results.map(result => Math.round(result.lagP99)));
      for (const result of results) {
        reconnections += result.reconnections;
        for (const [reason, count] of Object.entries(result.drops)) drops[reason] = (drops[reason] ?? 0) + count;
        for (const failure of result.failures) failures.push(failure);
        // concat, not push(...values): a long activity window yields hundreds of thousands of
        // timings per worker, more arguments than a call can take.
        for (const [key, values] of Object.entries(result.latencies)) latencies[key] = (latencies[key] || []).concat(values);
      }
      // A remote run takes minutes: show where it is.
      if (target && !label.startsWith('soak-')) {
        const fresh = results.flatMap(result => result.failures);
        console.log(`${new Date().toISOString()} ${name}: ${Math.max(...results.map(result => result.ms))} ms, ${failures.length} failures so far`,
          ...fresh.slice(0, 3));
      }
    };
    for (const name of ['login', 'connect', 'join', 'watch', 'state']) await run(name);
    await monitor.reset();
    await run('activity');
    await run('settle');
    const metrics = await monitor.metrics();
    // Soak: one round a minute. Between rounds the server may be restarted (pm2 restart): the
    // people it drops come back at the next minute and are counted as reconnections.
    const memory = [];
    const soakStart = Date.now();
    for (let minute = 1; minute <= config.soakMinutes; minute++) {
      const wait = soakStart + (minute - 1) * 60_000 - Date.now();
      if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
      const before = failures.length;
      for (const name of ['churn', 'round', 'settle']) await run(name, 'soak-' + minute);
      const rssMb = await monitor.rss().catch(() => null);
      const dropped = Object.entries(drops).map(([reason, count]) => count + ' ' + reason).join(', ') || 'none';
      drops = {};
      memory.push({ minute, rssMb, failures: failures.length - before, reconnections, dropped });
      console.log(`Soak minute ${minute}/${config.soakMinutes} settled at ${new Date().toISOString()}: server RSS ${rssMb ?? '?'} MB,` +
        ` ${failures.length - before} failures, ${reconnections} reconnections after drops so far (dropped before this minute: ${dropped})`,
        ...failures.slice(before, before + 2));
    }
    await run('stop');
    const written = await monitor.drain().catch(error => console.log('Admin sample failed:', error.message));

    const rows = Object.entries(latencies).sort().map(([name, values]) => ({ name, count: values.length,
      p50: percentile(values, 50), p95: percentile(values, 95), p99: percentile(values, 99), max: values.reduce((a, b) => Math.max(a, b), 0) }));
    console.log(`\n${users.length} people in ${conferences.length} conference(s), ${committees.length} committees, ${config.workers} client workers`);
    console.log('Phase durations (ms):', durations);
    console.log('Slowest client thread, event loop p99 per phase (ms; client time inside every latency):', clientLag);
    console.table(rows);
    if (target) {
      const phases = {};
      for (const sample of monitor.samples) {
        const entry = phases[sample.phase] ??= { samples: 0, cpuPercentPeak: 0, rssMbPeak: 0, eventLoopP99Peak: 0, socketsPeak: 0,
          dbRowsPerSecondPeak: 0, dbPoolWaitingPeak: 0 };
        entry.samples++;
        entry.dbRowsPerSecondPeak = Math.max(entry.dbRowsPerSecondPeak, sample.dbRowsPerSecond ?? 0);
        entry.dbPoolWaitingPeak = Math.max(entry.dbPoolWaitingPeak, sample.dbPoolWaiting ?? 0);
        entry.cpuPercentPeak = Math.max(entry.cpuPercentPeak, sample.cpuPercent);
        entry.rssMbPeak = Math.max(entry.rssMbPeak, sample.rssMb);
        entry.eventLoopP99Peak = Math.max(entry.eventLoopP99Peak, sample.eventLoopP99 ?? 0);
        entry.socketsPeak = Math.max(entry.socketsPeak, sample.sockets);
      }
      if (monitor.samples.length) {
        console.log('Server, read every 5 s from /api/admin/estado (CPU % of one core):');
        console.table(phases);
      }
      console.log('Server during activity:', metrics ?? 'not sampled (no LOAD_ADMIN_PASSWORD)');
      if (written?.length) {
        console.log('Rows written to PostgreSQL during the run, per table (seeding included):');
        console.table(written);
      }
    } else {
      const { database, ...server_ } = metrics;
      console.log('Server during activity:', server_);
      console.table(database);
    }
    // Memory over the soak: the last minute against minute 10 (minute 1 for short soaks).
    const baseline = memory.find(entry => entry.minute === (config.soakMinutes > 10 ? 10 : 1));
    const last = memory.at(-1);
    const memoryHeld = baseline?.rssMb == null || last.rssMb == null || last.rssMb <= baseline.rssMb * 1.15;
    if (memory.length) {
      console.log(`Soak memory: server RSS ${baseline?.rssMb ?? '?'} MB at minute ${baseline?.minute}, ${last.rssMb ?? '?'} MB at minute` +
        ` ${last.minute}: ${memoryHeld ? 'within' : 'over'} the 15 % margin`);
      console.log('Soak, after each minute (reconnections: people dropped between rounds, cumulative; dropped: why, this minute):');
      console.table(memory);
    }
    if (failures.length) {
      const kinds = {};
      for (const failure of failures) {
        const kind = failure.replace(/^\S+ /, '').replace(/[0-9a-f-]{36}|\d+/g, 'N').slice(0, 90);
        kinds[kind] = (kinds[kind] || 0) + 1;
      }
      console.log('Failures by kind:', kinds);
      console.log('First failures:', failures.slice(0, 8));
    }

    // A deployed server may hold other people's sockets as well.
    if (metrics && target) assert.ok(metrics.connections >= users.length, `server holds ${metrics.connections} sockets for ${users.length} people`);
    else if (metrics) assert.equal(metrics.connections, users.length, 'every person stays connected');
    assert.deepEqual(failures, [], failures.length + ' failures');
    for (const row of rows) {
      const limit = live(row.name) ? limits.liveP95 : limits.storedP95;
      assert.ok(row.p95 <= limit, `${row.name} p95 ${row.p95} ms > ${limit} ms`);
      assert.ok(row.p99 <= limits.allP99, `${row.name} p99 ${row.p99} ms > ${limits.allP99} ms`);
    }
    if (metrics?.eventLoopP99 != null) {
      assert.ok(metrics.eventLoopP99 <= limits.eventLoopP99, `server event loop p99 ${metrics.eventLoopP99} ms`);
    }
    assert.ok(memoryHeld, `server RSS grew from ${baseline?.rssMb} MB at minute ${baseline?.minute} to ${last?.rssMb} MB at minute ${last?.minute}`);
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
    await monitor?.stop();
    await server?.stop();
  }
});
