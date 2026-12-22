const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hashPin, matchesPin, createSessionStore, createLoginLimiter, generateCode, normalizeCode, codeDigest } = require('../src/services/auth');
const { createDebateQueue } = require('../src/services/debateQueue');
const { createBucket } = require('../src/realtime/gateway');

const rejected = async () => { throw Object.assign(new Error('no'), { status: 401 }); };

test('a venue behind one address signs in together while failed guesses are capped', async () => {
  let time = 0;
  const limiter = createLoginLimiter({ now: () => time });
  // 500 people on the same Wi-Fi succeed at once: successes never count.
  await Promise.all(Array.from({ length: 500 }, () => limiter.attempt('school', 'committee', async () => 'ok')));
  const wrong = () => limiter.attempt('school', 'committee', rejected);
  for (let n = 0; n < 30; n++) await assert.rejects(wrong(), { status: 401 });
  await assert.rejects(wrong(), { status: 429 }, 'one address guessing one PIN stops after 30 failures');
  assert.equal(await limiter.attempt('school', 'other-committee', async () => 'ok'), 'ok',
    'the same venue keeps entering every other committee');
  time = 60_001;
  assert.equal(await limiter.attempt('school', 'committee', async () => 'ok'), 'ok');
});

test('a PIN under attack from many addresses refuses only the addresses that failed on it', async () => {
  const limiter = createLoginLimiter({ now: () => 0 });
  for (let n = 0; n < 60; n++) await assert.rejects(limiter.attempt('guesser-' + n, 'committee', rejected), { status: 401 });
  await assert.rejects(limiter.attempt('guesser-0', 'committee', async () => 'ok'), { status: 429 },
    'an address that already failed on the attacked PIN waits');
  assert.equal(await limiter.attempt('venue', 'committee', async () => 'ok'), 'ok',
    'people who never failed still enter with the right PIN');
  assert.equal(await limiter.attempt('guesser-0', 'other-committee', async () => 'ok'), 'ok',
    'the guesser is refused only on the PIN it attacked');
});

test('personal codes are limited per address only and registrations have their own budget', async () => {
  const limiter = createLoginLimiter({ now: () => 0 });
  // Typos of personal codes anywhere never block another network's codes or anyone's PIN.
  for (let n = 0; n < 120; n++) await assert.rejects(limiter.attemptCode('typos', rejected), { status: 401 });
  await assert.rejects(limiter.attemptCode('typos', async () => 'ok'), { status: 429 });
  assert.equal(await limiter.attemptCode('venue', async () => 'ok'), 'ok');
  assert.equal(await limiter.attempt('typos', 'committee', async () => 'ok'), 'ok', 'codes and PINs are counted apart');
  for (let n = 0; n < 30; n++) limiter.register('venue');
  assert.throws(() => limiter.register('venue'), { status: 429 });
  limiter.register('elsewhere');
  assert.equal(await limiter.attempt('venue', 'committee', async () => 'ok'), 'ok', 'creating rooms never blocks signing in');
  assert.equal(await limiter.attemptCode('venue', async () => 'ok'), 'ok');
});

test('PIN verifiers are salted and preserve leading zeroes', async () => {
  const pepper = 'test pepper';
  const pin = await hashPin('000123', pepper);
  assert.notEqual(pin, await hashPin('000123', pepper));
  assert.equal(await matchesPin('000123', pin, pepper), true);
  assert.equal(await matchesPin('000123', pin, pepper), true, 'a remembered success still matches');
  assert.equal(await matchesPin('123', pin, pepper), false);
  assert.equal(await matchesPin('000123', '000123', pepper), false);
  assert.equal(await matchesPin('000123', pin, 'another pepper'), false, 'the cache is bound to the pepper');
});

test('profile codes carry 60 random bits and tolerate how people type them', () => {
  const codes = new Set(Array.from({ length: 2000 }, generateCode));
  assert.equal(codes.size, 2000);
  const code = [...codes][0];
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  assert.equal(normalizeCode(code.toLowerCase().replace(/-/g, ' ')), code.replace(/-/g, ''));
  assert.equal(normalizeCode('oooo-iiii-llll'), '000011111111');
  assert.equal(codeDigest(code, 'p'), codeDigest(code.toLowerCase(), 'p'));
  assert.notEqual(codeDigest(code, 'p'), codeDigest(code, 'q'));
  assert.throws(() => normalizeCode('SHORT'), { status: 400 });
  assert.throws(() => normalizeCode('UUUU-UUUU-UUUU'), { status: 400 });
});

test('sessions are stored, expire, reload and revoke by filter', async () => {
  let time = 1_000;
  const rows = new Map();
  const db = { async query(sql, params) {
    if (sql.startsWith('INSERT INTO sesiones')) {
      for (const row of JSON.parse(params[0])) {
        rows.set(row.token_hash, [row.token_hash, row.conferencia_id, row.comite_id, row.perfil_id, row.rol,
          row.usuario_id, row.pais, row.nombre, new Date(row.expira_en)]);
      }
    }
    if (sql.startsWith('DELETE FROM sesiones WHERE token_hash')) for (const digest of params[0]) rows.delete(digest);
    if (sql.startsWith('UPDATE sesiones s SET expira_en')) {
      for (const row of JSON.parse(params[0])) if (rows.has(row.token_hash)) rows.get(row.token_hash)[8] = new Date(row.expira_en);
    }
    if (sql.startsWith('SELECT token_hash')) {
      return { rows: [...rows.values()].map(([token_hash, conferencia_id, comite_id, perfil_id, rol, usuario_id, pais, nombre, expira_en]) =>
        ({ token_hash, conferencia_id, comite_id, perfil_id, rol, usuario_id, pais, nombre, expira_en })) };
    }
    return { rows: [], rowCount: 0 };
  } };
  const sessions = createSessionStore(db, { now: () => time });
  const revoked = [];
  sessions.onRevoke(digests => revoked.push(...digests));
  const delegate = await sessions.issue({ role: 'delegate', conferenceId: 'c', committeeId: 'a', userId: 'p1', profileId: 'p1', country: 'Chad' });
  const chair = await sessions.issue({ role: 'chair', conferenceId: 'c', committeeId: 'a', userId: 'chair:a' });
  assert.equal(sessions.get(delegate.token).country, 'Chad');
  assert.equal(sessions.get('invented'), undefined);
  assert.equal(sessions.get('A'.repeat(43)), undefined);

  const reloaded = createSessionStore(db, { now: () => time });
  assert.equal(await reloaded.load(), 2);
  assert.equal(reloaded.get(delegate.token).profileId, 'p1');

  assert.equal(await sessions.revoke({ conferenceId: 'c', profileId: null }), 1, 'null matches only sessions without a profile');
  assert.deepEqual(revoked, [chair.digest]);
  assert.equal(sessions.get(chair.token), undefined);
  assert.equal(rows.has(chair.digest), false);
  time = delegate.expiresAt;
  assert.equal(sessions.get(delegate.token), undefined);
});

// The sesiones table as the session store uses it.
function sessionTable() {
  const rows = new Map();
  return { rows, async query(sql, params) {
    if (sql.startsWith('INSERT INTO sesiones')) {
      for (const row of JSON.parse(params[0])) rows.set(row.token_hash, { ...row, expira_en: new Date(row.expira_en) });
    }
    if (sql.startsWith('DELETE FROM sesiones WHERE token_hash')) for (const digest of params[0]) rows.delete(digest);
    if (sql.startsWith('SELECT token_hash')) return { rows: [...rows.values()].sort((a, b) => a.expira_en - b.expira_en) };
    return { rows: [], rowCount: 0 };
  } };
}

test('a full session store closes old anonymous sessions, unconnected first, and never anyone identified', async () => {
  let time = 1_000;
  const db = sessionTable();
  const live = new Set();
  const sessions = createSessionStore(db, { now: () => time, limit: 4, connected: () => live });
  const closed = [];
  sessions.onRevoke(digests => closed.push(...digests));
  const open = async identity => { time += 10; return sessions.issue({ conferenceId: 'c', ...identity }); };
  const org = await open({ role: 'org', userId: 'org' });
  const profile = await open({ role: 'delegate', committeeId: 'a', userId: 'p1', profileId: 'p1', country: 'Chad' });
  const seated = await open({ role: 'delegate', committeeId: 'a', userId: 'u1' });
  live.add(seated.digest);
  const minted = await open({ role: 'observer', userId: 'observer' });

  // Full: the anonymous session nobody is connected with goes, even though another is older.
  const next = await open({ role: 'observer', userId: 'observer' });
  assert.deepEqual(closed, [minted.digest]);
  assert.equal(db.rows.has(minted.digest), false, 'its row is deleted too');
  // Then the oldest unconnected one again, and the connected one only when nothing else is left.
  await open({ role: 'chair', committeeId: 'a', userId: 'chair:a' });
  assert.deepEqual(closed, [minted.digest, next.digest]);
  await open({ role: 'staff', committeeId: 'a', userId: 'staff' });
  assert.deepEqual(closed, [minted.digest, next.digest, seated.digest]);
  await assert.rejects(open({ role: 'observer', userId: 'observer' }), { status: 503 },
    'organization, chairs, staff and profiles are never closed to make room');
  for (const kept of [org, profile]) assert.ok(sessions.get(kept.token));

  // A restart applies the same ceiling to what the table holds.
  for (let n = 0; n < 3; n++) {
    const token = 'x'.repeat(63) + n;
    db.rows.set(token, { token_hash: token, conferencia_id: 'c', rol: 'observer', usuario_id: 'observer', expira_en: new Date(time + 1e9) });
  }
  const reloaded = createSessionStore(db, { now: () => time, limit: 5 });
  assert.equal(await reloaded.load(), 5);
  assert.ok(reloaded.byDigest(org.digest) && reloaded.byDigest(profile.digest));
  assert.equal(db.rows.size, 5);
});

test('a session in use is renewed once half its lifetime has passed, and a revoked one is not', async () => {
  let time = 1_000;
  const rows = new Map();
  const db = { async query(sql, params) {
    if (sql.startsWith('INSERT INTO sesiones')) for (const row of JSON.parse(params[0])) rows.set(row.token_hash, row.expira_en);
    if (sql.startsWith('UPDATE sesiones s SET expira_en')) {
      for (const row of JSON.parse(params[0])) if (rows.has(row.token_hash)) rows.set(row.token_hash, row.expira_en);
    }
    if (sql.startsWith('DELETE FROM sesiones WHERE token_hash')) for (const digest of params[0]) rows.delete(digest);
    return { rows: [], rowCount: 0 };
  } };
  const sessions = createSessionStore(db, { now: () => time, lifetime: 1000 });
  const delegate = await sessions.issue({ role: 'delegate', conferenceId: 'c', committeeId: 'a', userId: 'u1', country: 'Chad' });
  const chair = await sessions.issue({ role: 'chair', conferenceId: 'c', committeeId: 'a', userId: 'chair:a' });

  time = 1_200;
  assert.equal((await sessions.renew(delegate.digest)).expiresAt, 2_000, 'too early: unchanged');
  time = 1_600;
  const renewed = await sessions.renew(delegate.digest);
  assert.equal(renewed.expiresAt, 2_600);
  assert.equal(renewed.country, 'Chad');
  assert.equal(rows.get(delegate.digest), new Date(2_600).toISOString());
  time = 2_100;
  assert.equal(sessions.get(chair.token), undefined, 'the unrenewed session expired');
  assert.equal(sessions.get(delegate.token).country, 'Chad');
  assert.equal(await sessions.renew(chair.digest), undefined);

  await sessions.revoke({ userId: 'u1' });
  assert.equal(await sessions.renew(delegate.digest), undefined);
  assert.equal(rows.has(delegate.digest), false);
});

test('each connection gets a request budget with a short burst', () => {
  let time = 0;
  const take = createBucket(10, 20, () => time);
  for (let n = 0; n < 20; n++) assert.equal(take(), true);
  assert.equal(take(), false);
  time = 500;
  for (let n = 0; n < 5; n++) assert.equal(take(), true);
  assert.equal(take(), false);
});

test('a snapshot arriving during a write is persisted after it and drained', async () => {
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const writes = [];
  const queue = createDebateQueue(async (_committee, snapshot) => {
    writes.push(snapshot);
    if (snapshot === 2) await blocked;
    return snapshot;
  }, 60_000);
  const first = queue.enqueue('a', 1);
  const second = queue.enqueue('a', 2);
  const draining = queue.drain();
  await Promise.resolve();
  const third = queue.enqueue('a', 3);
  release();
  await draining;
  assert.deepEqual(await Promise.all([first, second, third]), [
    { superseded: true }, { persisted: 2 }, { persisted: 3 }
  ]);
  assert.deepEqual(writes, [2, 3]);
});

test('settling one committee writes its pending snapshot without waiting for the delay', async () => {
  const writes = [];
  const queue = createDebateQueue(async (committee, snapshot) => { writes.push([committee, snapshot]); return snapshot; }, 60_000);
  const pending = queue.enqueue('a', 7);
  queue.enqueue('b', 1);
  await queue.settle('a');
  assert.deepEqual(writes, [['a', 7]]);
  assert.deepEqual(await pending, { persisted: 7 });
  await queue.settle('missing');
  await queue.drain();
});

test('a failed snapshot write is retried until stored, and a 409 is not', async () => {
  let failures = 2;
  const writes = [];
  const retries = [];
  const queue = createDebateQueue(async (key, snapshot) => {
    writes.push(snapshot);
    if (snapshot === 'stale') throw Object.assign(new Error('stale'), { status: 409 });
    if (failures-- > 0) throw Object.assign(new Error('down'), { code: 'ECONNRESET' });
    return snapshot;
  }, 5, undefined, { backoff: () => 10, onRetry: (key, error, attempt) => retries.push([key, error.code, attempt]) });
  assert.deepEqual(await queue.enqueue('a', 1), { persisted: 1 });
  assert.deepEqual(writes, [1, 1, 1]);
  assert.deepEqual(retries, [['a', 'ECONNRESET', 1], ['a', 'ECONNRESET', 2]]);
  await assert.rejects(queue.enqueue('a', 'stale'), { status: 409 });
  assert.equal(writes.filter(w => w === 'stale').length, 1, 'a 409 is final');
  assert.equal(queue.pending('a'), false);
});

test('a newer snapshot replaces a failing one, settle reports the failure and drain gives up in time', async () => {
  let down = true;
  const writes = [];
  const queue = createDebateQueue(async (key, snapshot) => {
    writes.push(snapshot);
    if (down) throw new Error('down');
    return snapshot;
  }, 60_000, (incoming, pending) => incoming > pending, { backoff: () => 60_000 });
  const first = queue.enqueue('a', 1);
  await assert.rejects(queue.settle('a'), { status: 503 });
  assert.equal(queue.pending('a'), true, 'the failed snapshot is kept');
  const second = queue.enqueue('a', 2);
  assert.deepEqual(await first, { superseded: true });
  down = false;
  await queue.settle('a');
  assert.deepEqual(await second, { persisted: 2 });
  assert.deepEqual(writes, [1, 2]);

  down = true;
  const lostWrite = queue.enqueue('b', 3);
  assert.deepEqual(await queue.drain({ timeout: 50 }), ['b']);
  await assert.rejects(lostWrite, /not stored before shutdown/);
});

test('a committee loaded for nobody leaves memory once idle', async () => {
  const { createLive } = require('../src/realtime/live');
  const db = { async query(sql) {
    return { rows: sql.includes('FROM comites WHERE id=$1')
      ? [{ conferencia_id: 'c', estado_debate: { version: 2, state: {} }, debate_revision: 1, chair_only: {} }] : [] };
  } };
  const live = createLive(db, { enqueue: async () => ({}), settle: async () => {}, pending: () => false }, { idle: 30 });
  const joined = await live.get('joined');
  live.addMember(joined, 'socket', {});
  await live.get('empty');
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(live.peek('empty'), undefined);
  assert.equal(live.peek('joined'), joined, 'one with people in it stays');
});

test('an idle committee stays in memory until its last change is stored', async () => {
  const { createLive } = require('../src/realtime/live');
  let down = false;
  const stored = [];
  const persistence = createDebateQueue(async (key, { revision }) => {
    if (down) throw new Error('down');
    stored.push(revision);
    return revision;
  }, 5, (incoming, pending) => incoming.revision > pending.revision, { backoff: () => 20, onRetry: () => {} });
  const db = { async query(sql) {
    if (sql.includes('FROM comites WHERE id=$1')) return { rows: [{ conferencia_id: 'c', estado_debate: { version: 2, state: {} }, debate_revision: 1, chair_only: {} }] };
    return { rows: [] };
  } };
  const live = createLive(db, persistence, { idle: 30, retryUnload: 30 });
  const entry = await live.get('a1');
  live.addMember(entry, 'socket', {});
  down = true;
  live.apply(entry, 2, { nombreComite: 'Unsaved' });
  live.removeMember(entry, 'socket');
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(live.peek('a1'), entry, 'kept while its write fails');
  down = false;
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.deepEqual(stored, [2]);
  assert.equal(live.peek('a1'), undefined, 'unloaded once stored');
});
