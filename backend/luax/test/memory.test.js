// Memory stays bounded: a venue that comes and goes all day leaves nothing behind in the server's
// heap, admin tokens are capped and expire, and the sign-in limiter never holds more than its cap.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const v8 = require('node:v8');
const vm = require('node:vm');
const express = require('express');
const { startServer, settle } = require('./support/harness');
const { createLoginLimiter } = require('../src/services/auth');
const { adminRoutes } = require('../src/routes/admin');

// npm test runs node with --expose-gc; a single file run without it gets gc this way.
const gc = global.gc ?? (v8.setFlagsFromString('--expose-gc'), vm.runInNewContext('gc'));
const ADMIN_PASSWORD = 'a-test-only-admin-password';
const ROUNDS = Number(process.env.MEMORY_ROUNDS || 30);
const PEOPLE = 300;
const COMMITTEES = 3;

async function heapUsed() {
  for (let i = 0; i < 4; i++) {
    gc();
    await settle(25);
  }
  return process.memoryUsage().heapUsed;
}

async function inBatches(items, size, fn) {
  for (let start = 0; start < items.length; start += size) {
    await Promise.all(items.slice(start, start + size).map((item, offset) => fn(item, start + offset)));
  }
}

test(`${ROUNDS} rounds of ${PEOPLE} people joining, acting and leaving do not grow the heap`, { timeout: 900_000 }, async () => {
  const server = await startServer({ env: { ADMIN_PASSWORD } });
  try {
    const registered = await server.post('/conferencias/registro', { id: 'mem', nombre: 'Memory', pin_admin: 'memory-org-pin' });
    const org = await server.connect(registered.data.token, { record: false });
    const perCommittee = PEOPLE / COMMITTEES;
    const committees = Array.from({ length: COMMITTEES }, (_, i) => 'm' + i);
    const countries = Array.from({ length: perCommittee }, (_, i) => 'Country ' + i);
    for (const cid of committees) {
      await org.ok('committee.create', { id: cid, nombre: cid, datos_json: { paises: countries.map(nombre => ({ nombre })), roomSettings: { allowLiveVoting: true } } });
      await org.ok('committee.join', { comiteId: cid });
      await org.ok('committee.command', { comiteId: cid, type: 'SESSION_ACTION', payload: { action: 'configurarVotacion', payload: { ajustes: { votos: {} } } } });
      await org.ok('committee.leave', { comiteId: cid });
    }
    const { perfiles } = await org.ok('profiles.import', { perfiles: committees.flatMap(cid =>
      countries.map(pais => ({ rol: 'delegate', nombre: pais, comiteId: cid, pais }))) });
    org.close();
    const sessionsBefore = server.server.sessions.size;

    let baseline;
    for (let round = 1; round <= ROUNDS; round++) {
      await inBatches(perfiles, 50, async (profile, index) => {
        const login = await server.post('/acceso', { codigo: profile.codigo });
        assert.equal(login.status, 200);
        const client = await server.connect(login.data.token, { record: false });
        await client.ok('committee.join', { comiteId: profile.comiteId });
        await client.ok('committee.command', { comiteId: profile.comiteId, type: 'CAST_VOTE', payload: { vote: round % 2 ? 'favor' : 'contra' } });
        await client.ok('committee.command', { comiteId: profile.comiteId, type: 'SEND_NOTE',
          payload: { id: `r${round}-${index}`, to: 'CHAIR', text: 'Round ' + round } });
        client.close();
      });
      // The day ends for them: their sessions go, as expiry or a revocation would take them.
      await settle(200);
      await server.server.sessions.revoke({ conferenceId: 'mem', role: 'delegate' });
      if (round === Math.min(5, ROUNDS)) baseline = await heapUsed();
    }
    const final = await heapUsed();
    const mb = bytes => Math.round(bytes / 1048576 * 10) / 10 + ' MB';
    console.log(`heap after round ${Math.min(5, ROUNDS)}: ${mb(baseline)}; after round ${ROUNDS}: ${mb(final)}`);
    assert.ok(final <= baseline * 1.10, `heap grew from ${mb(baseline)} to ${mb(final)}`);
    assert.equal(server.server.sessions.size, sessionsBefore, 'no session is left behind');
    assert.equal(server.server.io.sockets.sockets.size, 0);

    // The owner's panel sees the same: nobody connected.
    const admin = await server.post('/admin/acceso', { password: ADMIN_PASSWORD });
    const status = await (await fetch(server.base + '/api/admin/estado', { headers: { Authorization: 'Bearer ' + admin.data.token } })).json();
    assert.equal(status.realtime.sockets, 0);
  } finally {
    await server.close();
  }
});

test('admin tokens and limiter entries stay bounded', { timeout: 300_000 }, async () => {
  // At most MAX_TOKENS (20) admin tokens live: each new sign-in drops the oldest.
  const server = await startServer({ env: { ADMIN_PASSWORD, TRUST_LOCAL_PROXY: 'true' } });
  try {
    const tokens = [];
    for (let i = 0; i < 500; i++) {
      const signedIn = await server.post('/admin/acceso', { password: ADMIN_PASSWORD });
      assert.equal(signedIn.status, 200, 'sign-in ' + i);
      tokens.push(signedIn.data.token);
    }
    const works = async token => (await fetch(server.base + '/api/admin/estado', { headers: { Authorization: 'Bearer ' + token } })).status === 200;
    const live = [];
    for (const token of tokens) if (await works(token)) live.push(token);
    assert.deepEqual(live, tokens.slice(-20));

    // 10,000 failed sign-ins from 10,000 addresses (Nginx's X-Forwarded-For, trusted from loopback):
    // each is a plain refusal, and the venue's next person still signs in. The flood names a
    // conference that does not exist (no scrypt per attempt, so it runs in seconds); 100 of the
    // addresses also guess the real conference's PIN.
    const registered = await server.post('/conferencias/registro', { id: 'flood', nombre: 'Flood', pin_admin: 'flood-org-pin', pin_acceso: 'flood-access' });
    assert.equal(registered.status, 201);
    const statuses = new Map();
    const addresses = Array.from({ length: 10_000 }, (_, i) => `10.${i >> 16 & 255}.${i >> 8 & 255}.${i & 255}`);
    await inBatches(addresses, 100, async (address, index) => {
      const target = index < 100 ? 'flood' : 'nowhere';
      const response = await server.post('/conferencias/' + target + '/acceso', { role: 'observer', pin: 'wrong-pin' }, undefined, { 'X-Forwarded-For': address });
      statuses.set(response.status, (statuses.get(response.status) ?? 0) + 1);
    });
    assert.deepEqual([...statuses], [[401, 10_000]]);
    const venue = await server.post('/conferencias/flood/acceso', { role: 'observer', pin: 'flood-access' }, undefined, { 'X-Forwarded-For': '192.0.2.1' });
    assert.equal(venue.status, 200);
  } finally {
    await server.close();
  }

  // The limiter's table never passes its cap (100,000 keys by default), and empties every minute.
  let clock = 0;
  const limiter = createLoginLimiter({ now: () => clock, keys: 5000 });
  for (let i = 0; i < 10_000; i++) {
    try {
      await limiter.attempt('198.51.' + (i >> 8) + '.' + (i & 255), 'scope-' + (i % 7), async () => { throw Object.assign(new Error('x'), { status: 401 }); });
    } catch {}
  }
  assert.ok(limiter.size <= 5000, 'limiter holds ' + limiter.size + ' keys');
  clock += 60_000;
  assert.equal(limiter.size, 0);

  // An admin token past its 30 minutes is refused, whatever it was.
  let now = 0;
  const app = express();
  app.use(express.json());
  app.use('/admin', adminRoutes({ collect: async () => ({}) }, { password: ADMIN_PASSWORD, now: () => now }));
  app.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
  const listener = app.listen(0, '127.0.0.1');
  await new Promise(resolve => listener.once('listening', resolve));
  try {
    const base = 'http://127.0.0.1:' + listener.address().port + '/admin';
    const signIn = async () => (await (await fetch(base + '/acceso', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: ADMIN_PASSWORD }) })).json()).token;
    const status = async token => (await fetch(base + '/estado', { headers: { Authorization: 'Bearer ' + token } })).status;
    const token = await signIn();
    now += 30 * 60 * 1000 - 1;
    assert.equal(await status(token), 200);
    now += 1;
    assert.equal(await status(token), 401);
    assert.equal(await status(await signIn()), 200);
  } finally {
    listener.close();
  }
});
