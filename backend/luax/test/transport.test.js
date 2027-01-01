// What the transport tuning (src/realtime/transport.js) and the grouping of note pushes
// (handlers/committee.js) promise: the same messages, in the same order, in fewer writes.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const parser = require('socket.io-parser');
const WebSocket = require('ws');
const { TextOnlyEncoder } = require('../src/realtime/transport');
const { startServer } = require('./support/harness');

test('the text-only encoder writes every packet as the standard encoder does', () => {
  const standard = new parser.Encoder();
  const text = new TextOnlyEncoder();
  for (const packet of [
    { type: parser.PacketType.EVENT, nsp: '/', data: ['luax-state', { comiteId: 'k', steps: [[1, [[['votos', 'Spain'], 'favor']]]] }] },
    { type: parser.PacketType.ACK, nsp: '/', id: 7, data: [{ ok: true, data: { revision: 3 } }] },
    { type: parser.PacketType.CONNECT, nsp: '/', data: { sid: 'abc' } },
    { type: parser.PacketType.DISCONNECT, nsp: '/' }
  ]) assert.deepEqual(text.encode(packet), standard.encode(packet));
});

async function conference(t) {
  const app = await startServer();
  t.after(() => app.close());
  const registered = await app.post('/conferencias/registro', { id: 'transport', nombre: 'Transport', pin_admin: 'admin-pin-for-transport-1' });
  assert.equal(registered.status, 201);
  const org = await app.connect(registered.data.token);
  t.after(() => org.socket.close());
  return { app, org };
}

test('frames queued for one connection leave in one write, complete and in order', async t => {
  const { app, org } = await conference(t);
  const received = [];
  org.socket.on('burst', index => received.push(index));
  const socket = [...app.server.io.sockets.sockets.values()][0];
  const raw = socket.conn.transport.socket._socket;
  let writes = 0;
  for (const method of ['_write', '_writev']) {
    const original = raw[method].bind(raw);
    raw[method] = (...args) => { writes++; return original(...args); };
  }
  // The first frame goes out at once; the other 49 wait for it and leave together.
  for (let index = 0; index < 50; index++) socket.emit('burst', index);
  const deadline = Date.now() + 5000;
  while (received.length < 50 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(received, Array.from({ length: 50 }, (_, index) => index));
  assert.ok(writes <= 3, writes + ' writes for 50 frames');
});

test('moderators get pending and approved notes of a moment in one message, each note in its order', async t => {
  const { app, org } = await conference(t);
  const countries = ['Spain', 'France', 'Chile'];
  await org.ok('committee.create', { id: 'transport-k', nombre: 'K', datos_json: { roomSettings: { requireStaffNoteApproval: true }, paises: countries.map(nombre => ({ nombre })) } });
  const { perfiles } = await org.ok('profiles.import', { perfiles: [
    { rol: 'staff', nombre: 'Staff', comiteId: 'transport-k' },
    { rol: 'chair', nombre: 'Chair', comiteId: 'transport-k' },
    ...countries.map(pais => ({ rol: 'delegate', nombre: 'Delegate ' + pais, comiteId: 'transport-k', pais }))
  ] });
  const people = [];
  for (const profile of perfiles) {
    const signed = await app.post('/acceso', { codigo: profile.codigo });
    assert.equal(signed.status, 200);
    const client = await app.connect(signed.data.token);
    t.after(() => client.socket.close());
    await client.ok('committee.join', { comiteId: 'transport-k' });
    people.push(client);
  }
  const [staff, chair, spain, france, chile] = people;
  const messages = [];
  staff.socket.on('luax-message', message => {
    if (['NOTE_RECEIVED', 'BATCH'].includes(message.type)) messages.push(message);
  });
  const note = (client, id) => client.ok('committee.command', { comiteId: 'transport-k', type: 'SEND_NOTE',
    payload: { id, to: 'CHAIR', text: 'Note ' + id } });
  const review = mensajeId => staff.ok('committee.command', { comiteId: 'transport-k', type: 'REVIEW_NOTE',
    payload: { mensajeId, status: 'approved' } });
  const notesOf = message => message.type === 'BATCH' ? message.payload.map(item => item.payload) : [message.payload];
  const waitUntil = async ready => {
    const deadline = Date.now() + 3000;
    while (!ready() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 10));
  };

  // After a quiet moment the first note goes out at once.
  const first = await note(spain, 'first');
  await staff.waitFor(event => event.data?.payload?.id === 'first');
  // Within the next window: the first note approved and a second one sent reach the moderators together.
  messages.length = 0;
  const [, second] = await Promise.all([review(first.note.serverId), note(france, 'second')]);
  await waitUntil(() => messages.flatMap(notesOf).length >= 2);
  assert.equal(messages.length, 1, 'one message for both: ' + JSON.stringify(messages));
  assert.deepEqual(notesOf(messages[0]).map(item => [item.id, item.status]).sort(), [['first', 'approved'], ['second', 'pending']]);
  await chair.waitFor(event => event.data?.payload?.id === 'first' && event.data.payload.status === 'approved');
  assert.equal(chair.events.some(event => event.data?.payload?.id === 'second'), false, 'the Mesa never sees pending notes');

  // A note approved while its pending copy still waits: the pending copy leaves first.
  messages.length = 0;
  const third = await note(chile, 'third');
  await review(third.note.serverId);
  await review(second.note.serverId);
  const seen = () => messages.flatMap(notesOf).filter(item => item.id === 'third').map(item => item.status);
  await waitUntil(() => seen().length >= 2);
  assert.deepEqual(seen(), ['pending', 'approved']);
});

// Anyone can open a WebSocket, before any session is looked at, and ws answers every ping by itself. With
// 8.21.3 the answers that nobody read piled up in the memory of the one process that serves every conference
// (8 s of pings: 2.8 GB); since 8.23.4 whoever does that is cut off.
test('pings that nobody reads the answer of do not pile up in memory, and the others notice nothing', { timeout: 30_000 }, async t => {
  const { app, org } = await conference(t);
  const client = new WebSocket(app.base.replace('http', 'ws') + '/socket.io/?EIO=4&transport=websocket');
  client.on('error', () => {});
  t.after(() => client.terminate());
  const [hello] = await once(client, 'message');
  const raw = app.server.io.engine.clients[JSON.parse(String(hello).slice(1)).sid].transport.socket._socket;

  client.pause(); // it stops reading
  let most = 0;
  for (let burst = 0; burst < 30; burst++) {
    await new Promise(resolve => { for (let n = 0; n < 1000; n++) client.ping(Buffer.alloc(125), true, n === 999 ? () => resolve() : undefined); });
    most = Math.max(most, raw.writableLength);
  }
  assert.ok(most < 1_000_000, (most / 1e6).toFixed(1) + ' MB waiting for someone who does not read');
  await org.ok('committee.create', { id: 'after-pings', nombre: 'K', datos_json: {} });
});
