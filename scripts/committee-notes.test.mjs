// Who a committee note can go to: replies to whoever wrote it, and only what the room's settings allow.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { destinoRespuesta, destinosPermitidos, puedeEscribirA } = await import('../src/utils/mensajeria.js');

test('a reply goes to the role or delegation that wrote the note', () => {
  assert.equal(destinoRespuesta({ from: 'SECRETARIAT', fromRole: 'secretariat' }), 'SECRETARIA');
  assert.equal(destinoRespuesta({ from: 'CHAIR', fromRole: 'chair' }), 'CHAIR');
  assert.equal(destinoRespuesta({ from: 'STAFF', fromRole: 'staff' }), 'STAFF');
  assert.equal(destinoRespuesta({ from: 'BACKROOM', fromRole: 'backroom' }), 'BACKROOM');
  assert.equal(destinoRespuesta({ from: 'Chad', fromRole: 'delegate' }), 'Chad');
  assert.equal(destinoRespuesta({}), '');
});

test('a delegate is only offered the recipients the server accepts with the room settings', () => {
  const offered = settings => destinosPermitidos('delegate', settings);
  assert.deepEqual(offered({}), { roles: ['CHAIR', 'STAFF', 'SECRETARIA', 'BACKROOM'], delegaciones: true });
  assert.deepEqual(offered({ allowDelegateNotes: false }), { roles: ['CHAIR', 'BACKROOM'], delegaciones: false });
  assert.deepEqual(offered({ allowDelegateNotes: false, allowChairNotes: false }), { roles: ['BACKROOM'], delegaciones: false });
  assert.deepEqual(destinosPermitidos('chair', { allowDelegateNotes: false, allowChairNotes: false }).roles, ['CHAIR', 'STAFF', 'SECRETARIA', 'BACKROOM', 'TODOS']);
  const closed = offered({ allowDelegateNotes: false });
  assert.deepEqual(['CHAIR', 'STAFF', 'Chad', 'TODOS', ''].map(to => puedeEscribirA(to, closed)), [true, false, false, false, false]);
});
