// What a chair does without connection: it counts from the moment it was done, and an action sent again
// because its answer was lost is applied once, also when the server restarted in between.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const { env, post, connect } = require('./support/harness');
const { createTestDatabase } = require('./support/database');
const { momentOf } = require('../src/realtime/debate');

const serve = async (db, options) => {
  const server = createServer(db, env, options);
  const { port } = await server.start(0);
  return { server, base: 'http://127.0.0.1:' + port };
};

// Two chairs in one committee. act(client, action, payload, id, at) sends one action as a browser does.
async function room(base) {
  const org = (await post(base, '/conferencias/registro', { id: 'off', nombre: 'Off', pin_admin: 'off-org-pin' })).data;
  const orgClient = await connect(base, org.token, { record: false });
  await orgClient.ok('committee.create', { id: 'k1', nombre: 'K1', datos_json: { paises: ['France', 'Spain'].map(nombre => ({ nombre })) } });
  const { perfiles } = await orgClient.ok('profiles.import', { perfiles: [{ rol: 'chair', nombre: 'A', comiteId: 'k1' }, { rol: 'chair', nombre: 'B', comiteId: 'k1' }] });
  const tokens = [];
  for (const { codigo } of perfiles) tokens.push((await post(base, '/acceso', { codigo })).data.token);
  return { orgClient, tokens, open: async token => { const client = await connect(base, token, { record: false }); await client.ok('committee.join', { comiteId: 'k1' }); return client; } };
}
const send = (client, action, payload, id, at) => client.rpc('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION', payload: { action, payload, id, ...(at && { at }) } });
const state = async r => (await r.orgClient.ok('committee.get', { comiteId: 'k1' })).datos_json;

test('a clock paused without connection stops at the second it was paused', { timeout: 60_000 }, async () => {
  const db = await createTestDatabase();
  const { server, base } = await serve(db, { persistDelay: 3_600_000 });
  const r = await room(base);
  const [ana, ben] = [await r.open(r.tokens[0]), await r.open(r.tokens[1])];
  try {
    const start = Date.now() - 40_000;
    // Ana starts the clock and pauses it 30 s later; both reach the server 10 s after that.
    assert.equal((await send(ana, 'controlarRelojDebate', { comando: 'start', payload: { modo: 'GSL', segundosRestantes: 90, tiempoInicial: 90 } }, 'c1', start)).ok, true);
    assert.equal((await send(ana, 'controlarRelojDebate', { comando: 'pause', payload: { modo: 'GSL' } }, 'c2', start + 30_000)).ok, true);
    let clock = (await state(r)).relojDebateState;
    assert.deepEqual([clock.corriendo, clock.segundosRestantes], [false, 60]);

    // Ben moves it now: an order of Ana's from before no longer applies, and she is told why.
    assert.equal((await send(ben, 'controlarRelojDebate', { comando: 'start', payload: { modo: 'GSL' } }, 'b1', Date.now())).ok, true);
    const late = await send(ana, 'controlarRelojDebate', { comando: 'reset', payload: { modo: 'GSL' } }, 'c3', start + 32_000);
    assert.deepEqual([late.ok, late.status], [false, 409]);
    assert.match(late.error, /movió el reloj mientras no tenías conexión/);
    clock = (await state(r)).relojDebateState;
    assert.equal(clock.corriendo, true);

    // The rest of what she did still counts.
    assert.equal((await send(ana, 'agregarOrador', { paisObj: { nombre: 'France' } }, 's1', start + 33_000)).ok, true);
    assert.equal((await state(r)).oradoresCola.length, 1);
  } finally {
    [ana, ben, r.orgClient].forEach(client => client.close());
    await server.close();
    await db.end();
  }
});

test('the moment a browser says is never in the future, from another day or before the last change of the clock', () => {
  const now = Date.UTC(2026, 11, 26, 12);
  const entry = { state: { relojDebateState: { timestamp: now - 60_000 } } };
  assert.equal(momentOf(entry, 'agregarOrador', undefined, now), now);
  assert.equal(momentOf(entry, 'agregarOrador', 'x', now), now);
  assert.equal(momentOf(entry, 'agregarOrador', now + 999_999, now), now);
  assert.equal(momentOf(entry, 'agregarOrador', now - 90_000, now), now - 60_000);
  assert.equal(momentOf({ state: {} }, 'agregarOrador', 5, now), now - 12 * 3600 * 1000);
  assert.equal(momentOf(entry, 'controlarRelojDebate', now - 62_000, now), now - 60_000, 'two chairs at about the same moment');
  assert.throws(() => momentOf(entry, 'controlarRelojDebate', now - 90_000, now), { status: 409 });
});

test('an action sent again is applied once, also by the server that starts after a crash', { timeout: 60_000 }, async () => {
  const db = await createTestDatabase();
  // Its snapshots never run, so stopping it leaves only the log, as a crash does.
  const first = await serve(db, { persistDelay: 3_600_000 });
  let second;
  const open = [];
  try {
    const r = await room(first.base);
    const ana = await r.open(r.tokens[0]);
    open.push(r.orgClient, ana);
    const motion = { mocionData: { tipo: 'Caucus moderado', proponente: 'France' } };
    const answers = await Promise.all([1, 2, 3].map(() => send(ana, 'agregarMocion', motion, 'm1')));
    assert.ok(answers.every(answer => answer.ok && answer.data.revision === answers[0].data.revision), 'the same answer');
    assert.equal((await state(r)).mociones.length, 1);
    assert.equal((await send(ana, 'eliminarMocion', { id: 'm1' }, 'v1')).ok, true);
    await send(ana, 'agregarMocion', motion, 'm1');
    assert.equal((await state(r)).mociones.filter(m => m.id === 'm1').length, 0, 'a motion taken off since does not come back');

    second = await serve(db, { persistDelay: 3_600_000 });
    const again = await connect(second.base, r.tokens[0], { record: false });
    open.push(again);
    await again.ok('committee.join', { comiteId: 'k1' });
    const repeated = await send(again, 'agregarMocion', motion, 'm1');
    assert.equal(repeated.ok, true);
    assert.deepEqual((await again.ok('committee.get', { comiteId: 'k1' })).datos_json.mociones, []);
  } finally {
    open.forEach(client => client.close());
    if (second) await second.server.close();
    await first.server.close();
    await db.end();
  }
});
