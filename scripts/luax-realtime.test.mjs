import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../src/services/luaxRealtime.js', import.meta.url), 'utf8')
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const { sendLuax, applyState, diffState } = vm.runInNewContext(source + '\n({ sendLuax, applyState, diffState })',
  { setTimeout, clearTimeout, JSON, Map, Object });

const channel = rpc => ({ connected: true, rpc });
// Objects built inside the sandbox have its own prototypes; compare their plain shape.
const plain = value => JSON.parse(JSON.stringify(value));

test('offline snapshots survive until the server accepts them', async () => {
  const events = [];
  const service = { socket: { connected: false }, latestSessionState: { nombreComite: 'Offline edit' },
    luaxRevision: 3, luaxSent: new Map(), luaxSentFull: false, emit: (...event) => events.push(event) };
  assert.equal(await sendLuax(service, { type: 'SYNC_STATE' }), false);
  assert.equal(service.luaxPendingState, service.latestSessionState);
  const sent = [];
  service.socket = channel(async (action, body) => { sent.push({ action, body }); return { accepted: body.revision }; });
  service.luaxJoined = true;
  assert.equal(await sendLuax(service, { type: 'SYNC_STATE' }), true);
  assert.deepEqual(plain(sent), [{ action: 'committee.snapshot', body: { revision: 4, state: { nombreComite: 'Offline edit' } } }]);
  assert.equal(service.luaxRevision, 4);
  assert.equal(service.luaxPendingState, null);
  assert.equal(events[0][0], 'state_persisted');
});

test('after the first full state the chair sends only what changed', async () => {
  const sent = [];
  const service = { socket: channel(async (action, body) => { sent.push(body); return { accepted: body.revision }; }),
    luaxJoined: true, luaxRevision: 1, luaxSent: new Map(), luaxSentFull: false, emit: () => {},
    latestSessionState: { paises: [{ nombre: 'Chad' }], relojGSLState: { seconds: 60 }, caucusActivo: { tema: 'A' } } };
  await sendLuax(service, { type: 'SYNC_STATE' });
  service.latestSessionState = { paises: [{ nombre: 'Chad' }], relojGSLState: { seconds: 59 } };
  await sendLuax(service, { type: 'SYNC_STATE' });
  await sendLuax(service, { type: 'SYNC_STATE' });
  assert.equal(sent.length, 2, 'an unchanged state is not sent again');
  assert.deepEqual(plain(sent[1]), { revision: 3, patch: { relojGSLState: { seconds: 59 } }, removed: ['caucusActivo'] });
});

test('a failed write cannot discard a newer snapshot queued during the await', async () => {
  let rejectWrite;
  const service = { socket: channel(() => new Promise((_, reject) => { rejectWrite = reject; })),
    luaxJoined: true, luaxRevision: 1, luaxSent: new Map(), luaxSentFull: false, latestSessionState: { revision: 'old' }, emit: () => {} };
  const saving = sendLuax(service, { type: 'SYNC_STATE' });
  service.latestSessionState = { revision: 'new' };
  await sendLuax(service, { type: 'SYNC_STATE' });
  rejectWrite(new Error('Disconnected'));
  assert.equal(await saving, false);
  assert.equal(service.luaxPendingState.revision, 'new');
  assert.equal(service.luaxSaving, false);
});

test('viewers merge changes in order and ask for a full state after a gap', () => {
  const service = { luaxRevision: 5, latestSessionState: { a: 1, b: 2 } };
  assert.equal(applyState(service, { revision: 6, patch: { b: 3 }, removed: ['a'] }), true);
  assert.deepEqual(plain(service.latestSessionState), { b: 3 });
  assert.equal(applyState(service, { revision: 6, patch: { b: 9 } }), true, 'an old revision is ignored');
  assert.deepEqual(plain(service.latestSessionState), { b: 3 });
  assert.equal(applyState(service, { revision: 8, patch: { c: 1 } }), false, 'a missing revision needs a full sync');
  assert.equal(applyState(service, { revision: 9, state: { full: true } }), true);
  assert.deepEqual(service.latestSessionState, { full: true });
  const { patch, removed } = diffState(new Map([['x', '1'], ['y', '2']]), { x: 1, z: 3 });
  assert.deepEqual(plain(patch), { z: 3 });
  assert.deepEqual(plain(removed), ['y']);
});
