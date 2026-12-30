// Who a committee note can go to: replies to whoever wrote it, and only what the room's settings allow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { canReceiveNote, isOwnNote } = await import('../src/services/liveRoom.js');
const { destinoRespuesta, destinosPermitidos, puedeEscribirA, nombreEnNota } = await import('../src/utils/mensajeria.js');

test('a reply goes to the role or delegation that wrote the note', () => {
  assert.equal(destinoRespuesta({ from: 'SECRETARIAT', fromRole: 'secretariat' }), 'SECRETARIA');
  assert.equal(destinoRespuesta({ from: 'CHAIR', fromRole: 'chair' }), 'CHAIR');
  assert.equal(destinoRespuesta({ from: 'STAFF', fromRole: 'staff' }), 'STAFF');
  assert.equal(destinoRespuesta({ from: 'BACKROOM', fromRole: 'backroom' }), 'BACKROOM');
  assert.equal(destinoRespuesta({ from: 'Chad', fromRole: 'delegate' }), 'Chad');
  assert.equal(destinoRespuesta({}), '');
});

test('a note names the team that wrote it, never its code', () => {
  assert.deepEqual(['CHAIR', 'SECRETARIAT', 'STAFF', 'BACKROOM', 'Chad'].map(who => nombreEnNota(who, key => key)),
    ['ui.chair', 'messaging.secretariat', 'messaging.staff', 'messaging.backroom', 'Chad']);
});

test('a delegate is only offered the recipients the server accepts with the room settings', () => {
  const offered = settings => destinosPermitidos('delegate', settings);
  assert.deepEqual(offered({}), { roles: ['CHAIR', 'SECRETARIA', 'STAFF', 'BACKROOM'], delegaciones: true });
  assert.deepEqual(offered({ allowDelegateNotes: false }), { roles: ['CHAIR', 'SECRETARIA', 'BACKROOM'], delegaciones: false });
  assert.deepEqual(offered({ allowDelegateNotes: false, allowChairNotes: false }), { roles: ['BACKROOM'], delegaciones: false });
  assert.deepEqual(destinosPermitidos('chair', { allowDelegateNotes: false, allowChairNotes: false }).roles, ['CHAIR', 'SECRETARIA', 'STAFF', 'BACKROOM', 'TODOS']);
  const closed = offered({ allowDelegateNotes: false });
  assert.deepEqual(['CHAIR', 'STAFF', 'Chad', 'TODOS', ''].map(to => puedeEscribirA(to, closed)), [true, false, false, false, false]);
});

test('both screens of the Mesa receive the same notes and know which ones the desk wrote', () => {
  const asked = { text: 'a', from: 'Chad', fromRole: 'delegate', to: 'CHAIR' };
  const answer = { text: 'b', from: 'CHAIR', fromRole: 'chair', to: 'Chad' };
  const between = { text: 'c', from: 'CHAIR', fromRole: 'chair', to: 'SECRETARIA' };
  for (const role of ['chair', 'secretariat']) {
    assert.deepEqual([asked, answer, between].map(note => canReceiveNote(note, role)), [true, true, true], role);
    assert.deepEqual([asked, answer].map(note => isOwnNote(note, role)), [false, true], role);
  }
  assert.deepEqual(['chair', 'secretariat'].map(role => isOwnNote(between, role)), [true, false], 'what one writes to the other is new there');
  assert.deepEqual(['staff', 'backroom'].map(role => canReceiveNote({ ...asked, from: 'STAFF', fromRole: 'org' }, role)), [false, false]);
});

test('a note shows roles with a name in the language of the interface and delegations as they are', () => {
  const t = key => `<${key}>`;
  assert.deepEqual(['SECRETARIA', 'SECRETARIAT', 'CHAIR', 'TODOS'].map(who => nombreEnNota(who, t)),
    ['<messaging.secretariat>', '<messaging.secretariat>', '<ui.chair>', '<ui.entireRoom>']);
  assert.equal(nombreEnNota('Chad', t), 'Chad');
  const screen = readFileSync(new URL('../src/components/messaging/MensajeriaComite.jsx', import.meta.url), 'utf8');
  assert.doesNotMatch(screen, /^\s*\{nota\.(from|to)\}/m);
});
