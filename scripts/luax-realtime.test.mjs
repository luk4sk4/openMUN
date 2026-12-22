import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { applyOps } from '../backend/luax/src/shared/debate.mjs';

const source = readFileSync(new URL('../src/services/luaxRealtime.js', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const { sendLuax, applyState, localView } = vm.runInNewContext(source + '\n({ sendLuax, applyState, localView })',
  { setTimeout, clearTimeout, JSON, Map, Set, Object, applyOps });

const channel = rpc => ({ connected: true, rpc });
// Objects built inside the sandbox have its own prototypes; compare their plain shape.
const plain = value => JSON.parse(JSON.stringify(value));

test('everyone merges the server operations in order and asks for a full state after a gap', () => {
  const service = { luaxRevision: 5, latestSessionState: { votacionSesion: { votos: { fr: 'favor' } }, paises: [{ nombre: 'Chad' }] } };
  const paises = service.latestSessionState.paises;
  assert.equal(applyState(service, { from: 6, revision: 7, steps: [[6, [[['votacionSesion', 'votos', 'es'], 'contra']]], [7, [[['votacionSesion', 'votos', 'fr']]]]] }), true);
  assert.deepEqual(plain(service.latestSessionState.votacionSesion), { votos: { es: 'contra' } });
  assert.equal(service.latestSessionState.paises, paises, 'untouched keys keep their identity, so views do not redraw');
  assert.equal(applyState(service, { from: 7, revision: 7, steps: [[7, [[['x'], 1]]]] }), true, 'an old revision is ignored');
  assert.equal(service.latestSessionState.x, undefined);
  assert.equal(applyState(service, { from: 6, revision: 8, steps: [[6, [[['x'], 1]]], [8, [[['y'], 2]]]] }), true,
    'after a full sync, the revisions it already holds are skipped');
  assert.deepEqual([service.latestSessionState.x, service.latestSessionState.y, service.luaxRevision], [undefined, 2, 8]);
  assert.equal(applyState(service, { from: 10, revision: 10, steps: [[10, [[['x'], 1]]]] }), false, 'a missing revision needs a full sync');
  assert.equal(applyState(service, { revision: 10, state: { full: true } }), true, 'an import replaces the whole state');
  assert.deepEqual(service.latestSessionState, { full: true });
  assert.equal(applyState(service, { revision: 11, patch: { b: 3 }, removed: ['full'] }), true);
  assert.deepEqual(plain(service.latestSessionState), { b: 3 });
});

test('state copies are never sent: the server owns the state', async () => {
  const sent = [];
  const service = { socket: channel(async (...args) => { sent.push(args); return {}; }), luaxJoined: true, emit: () => {} };
  for (const type of ['SYNC_STATE', 'DELTA_STATE', 'SPEAKING_REQUESTS_UPDATED', 'ROOM_SETTINGS_UPDATED', 'AMENDMENTS_PROPOSALS_UPDATED', 'SPEAKING_PROCESSED']) {
    assert.equal(await sendLuax(service, { type, payload: {} }), true, type);
  }
  assert.deepEqual(sent, []);
});

test('debate actions made offline wait and go out in order once joined', async () => {
  const service = { socket: { connected: false }, luaxJoined: false, luaxOutbox: [], emit: () => {} };
  const first = { type: 'SESSION_ACTION', payload: { action: 'agregarOrador', payload: { paisObj: { nombre: 'Chad' } }, id: 'a1' } };
  const second = { type: 'SESSION_ACTION', payload: { action: 'removerOrador', payload: { id: 'a1' }, id: 'a2' } };
  assert.equal(await sendLuax(service, first), true);
  assert.equal(await sendLuax(service, second), true);
  assert.deepEqual(plain(service.luaxOutbox.map(message => message.payload.id)), ['a1', 'a2']);
  assert.equal(await sendLuax(service, { type: 'CAST_VOTE', payload: { vote: 'favor' } }), false, 'a vote is not queued');
});

test('requests to speak are answered by the server at once', async () => {
  const events = [];
  const sent = [];
  const service = { socket: channel(async (action, body) => { sent.push({ action, body }); return { revision: 4, processed: { success: false, mode: 'disabled', speechType: 'GSL' } }; }),
    luaxJoined: true, latestNotes: [], emit: (...event) => events.push(event) };
  assert.equal(await sendLuax(service, { type: 'REQUEST_SPEAKING', payload: { speechType: 'GSL' } }), true);
  assert.deepEqual(plain(sent), [{ action: 'committee.command', body: { type: 'REQUEST_SPEAKING', payload: { speechType: 'GSL' } } }]);
  assert.deepEqual(plain(events), [['message', { type: 'SPEAKING_PROCESSED', payload: { success: false, mode: 'disabled', speechType: 'GSL' } }]]);
});

test('a refused action is reported', async () => {
  const events = [];
  const service = { socket: channel(async () => { throw new Error('Acción no permitida'); }), luaxJoined: true, latestNotes: [],
    emit: (...event) => events.push(event) };
  assert.equal(await sendLuax(service, { type: 'SESSION_ACTION', payload: { action: 'x', id: 'a1' } }), false);
  assert.deepEqual(plain(events), [['error', { error: 'Acción no permitida' }]], 'the status (none here) travels with the message');
});

test('the debate clock counts from the browser time even when its clock is off', () => {
  const clock = { corriendo: true, segundosRestantes: 60, timestamp: 1_000_000 };
  const service = { luaxRevision: 1, latestSessionState: { relojDebateState: clock } };
  // The server's clock is 5 s ahead of this device's.
  applyState(service, { from: 2, revision: 2, at: Date.now() + 5_000, steps: [[2, []]] });
  const local = localView(service);
  assert.ok(Math.abs(local.relojDebateState.timestamp - (1_000_000 - 5_000)) < 50, 'the starting point moves to local time');
  assert.equal(service.latestSessionState.relojDebateState.timestamp, 1_000_000, 'the server copy keeps server time');
  assert.equal(localView(service).relojDebateState, local.relojDebateState, 'the same server clock gives the same local copy');
  assert.equal(localView(service, { a: 1 }).a, 1, 'a state without a clock is unchanged');
});

test('a refused delegation tells the screen which one the server still confirms', async () => {
  const events = [];
  const refuse = status => async () => { throw Object.assign(new Error('Esa delegación ya está conectada en otro dispositivo.'), { status }); };
  const service = { socket: channel(refuse(409)), luaxJoined: true, clientCountry: 'Chad', luaxCountry: null, emit: (...event) => events.push(event) };
  assert.equal(await sendLuax(service, { type: 'SELECT_COUNTRY', payload: { country: 'Chad' } }), false);
  const result = plain(events)[0][1];
  assert.deepEqual([result.type, result.payload.success, result.payload.country, result.payload.status], ['SELECT_COUNTRY_RESULT', false, null, 409]);
  assert.equal(service.clientCountry, null);
  service.socket = channel(refuse(undefined));
  events.length = 0;
  await sendLuax(service, { type: 'SELECT_COUNTRY', payload: { country: 'Chad' } });
  assert.equal('country' in plain(events)[0][1].payload, false, 'without an answer from the server nothing is decided');
});
