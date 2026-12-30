// Hostile input: every gateway action, every committee command and every debate action of
// src/services/policy.js gets random payloads from every role. Each call must be answered (a result
// or a 4xx refusal, never a 5xx nor a lost connection), leave Object.prototype untouched, leave the
// committee as it was when refused, and keep the server ready.
//
// FUZZ_RUNS sets the payloads per action and role (default 25; the full sweep is FUZZ_RUNS=200).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const { startServer, settle } = require('./support/harness');
const { samples, upload } = require('./support/documents');
const { actions, commands, sessionActions } = require('../src/services/policy');

const RUNS = Number(process.env.FUZZ_RUNS || 25);
const ROLES = ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate', 'observer', 'faculty', 'cloud'];
const ANSWER_WITHIN = 15_000;

// The values that broke servers before: prototype keys, huge and deep values, odd numbers.
const MEGA = 'x'.repeat(1024 * 1024);
// Named for fast-check's report (a symbol key, so JSON never sends it): printing them would overflow.
const named = (value, name) => Object.defineProperty(value, fc.toStringMethod, { value: () => name });
const DEEP = named((() => { let value = []; for (let i = 0; i < 10_000; i++) value = [value]; return value; })(), '[array nested 10000 deep]');
const DEEP_OBJECT = named((() => { let value = {}; for (let i = 0; i < 10_000; i++) value = { a: value }; return value; })(), '{object nested 10000 deep}');
const own = (key, value) => Object.defineProperty({}, key, { value, enumerable: true, writable: true, configurable: true });
const protoArb = fc.constantFrom(
  own('__proto__', { polluted: 'yes' }),
  { constructor: { prototype: { polluted: 'yes' } } },
  own('prototype', { polluted: 'yes' }),
  { a: own('__proto__', { polluted: 'yes' }) },
  [own('__proto__', { polluted: 'yes' })],
  { toString: 'polluted', valueOf: 'polluted', hasOwnProperty: 'polluted' }
);
const keyArb = fc.oneof({ weight: 4, arbitrary: fc.string({ maxLength: 12 }) },
  fc.constantFrom('__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'comiteId', 'id', 'payload', 'type',
    'action', 'confId', 'paises', 'nombre', 'index', 'fromIndex', 'toIndex', 'pais', 'country', 'votos', 'state'));
const anything = fc.anything({ key: keyArb, maxDepth: 4, maxKeys: 6, withBigInt: false, withDate: false, withMap: false,
  withSet: false, withTypedArray: false, withSparseArray: false, withBoxedValues: false, withObjectString: false });
const oddNumber = fc.constantFrom(NaN, Infinity, -Infinity, -1, -0.5, 1.5, -0, 1e308, -(2 ** 63), 2 ** 64, Number.MAX_SAFE_INTEGER + 2);
const hostile = fc.oneof(anything, protoArb, oddNumber,
  fc.constantFrom(MEGA, DEEP, DEEP_OBJECT, '', ' ', '\u0000', 'x'.repeat(65), 'x'.repeat(9000), null, true, false, [], {}, '__proto__'));
// Fields the debate rules read (p.<name> in src/shared/debate.mjs), for debate actions' payloads.
const DEBATE_KEYS = ['ajustes', 'articulo', 'articuloId', 'articulos', 'bandera', 'caucus', 'comando', 'corriendo', 'country',
  'countryIdentifier', 'direccion', 'enmiendaData', 'enmiendaId', 'enmiendasSesion', 'fromIndex', 'id', 'index', 'mocion',
  'mocionData', 'nombre', 'nombreComite', 'nuevoEstado', 'nuevoEstatus', 'nuevoTema', 'nuevosCampos', 'oradorId', 'oradorNombre',
  'overtime', 'pais', 'paisObj', 'paises', 'payload', 'prefijo', 'ronda', 'segundosRestantes', 'sesiones', 'settings',
  'temaActual', 'temasPropuestos', 'texto', 'tiempoAsignado', 'tiempoHablado', 'tiempoInicial', 'tipo', 'titulo', 'toIndex',
  'ultimaActividad', 'vote', 'voto', 'a', 'antesDe', 'c', 'cambios', 'criterios', 'd', 'f', 'h', 'lista', 'm', 'n', 's', 't', 'tipos', 'v', 'x'];
const plausible = fc.oneof(fc.constantFrom('France', 'Spain', 'Italy', 'fr', 0, 1, 2, 60, 'favor', 'GSL', 'formal'),
  fc.integer({ min: -3, max: 5 }), fc.string({ maxLength: 8 }));
const debatePayload = fc.oneof(
  fc.dictionary(fc.constantFrom(...DEBATE_KEYS), fc.oneof({ weight: 3, arbitrary: plausible }, hostile), { maxKeys: 5 })
    // Two of the 1 MB values pass the 2 MB a message may carry, and the server cuts that connection by design.
    .filter(body => Object.values(body).filter(value => value === MEGA).length < 2),
  anything, protoArb);

// A real request's shape with one field replaced by a hostile value, or added under a hostile key.
function shaped(base) {
  const keys = Object.keys(base);
  return fc.oneof(
    ...(keys.length ? [fc.tuple(fc.constantFrom(...keys), hostile).map(([key, value]) => ({ ...base, [key]: value }))] : []),
    fc.tuple(keyArb, hostile).map(([key, value]) => ({ ...base, ...own(key, value) })));
}

async function world(server) {
  const { post } = server;
  const registered = await post('/conferencias/registro', { id: 'fuzz', nombre: 'Fuzz', pin_admin: 'fuzz-org-pin', pin_acceso: 'fuzz-access' });
  const org = await server.connect(registered.data.token);
  for (const cid of ['f1', 'f2']) {
    await org.ok('committee.create', { id: cid, nombre: cid, pin_mesa: 'fuzz-chair-pin', datos_json: {
      paises: [{ nombre: 'France' }, { nombre: 'Spain' }, { nombre: 'Italy' }], roomSettings: { allowLiveVoting: true, requireStaffNoteApproval: true } } });
  }
  const { perfiles } = await org.ok('profiles.import', { perfiles: [
    { rol: 'org', nombre: 'Org' }, { rol: 'staff', nombre: 'Staff' }, { rol: 'chair', nombre: 'Chair', comiteId: 'f1' },
    { rol: 'secretariat', nombre: 'Sec', comiteId: 'f1' }, { rol: 'backroom', nombre: 'Back', comiteId: 'f1' },
    { rol: 'delegate', nombre: 'France', comiteId: 'f1', pais: 'France' }, { rol: 'delegate', nombre: 'Spare', comiteId: 'f1', pais: 'Spain' },
    { rol: 'faculty', nombre: 'Faculty', equipo: 'Fuzz School' }
  ] });
  // How each role signs in again after a legitimate sign-out (a signOut, a kick).
  const signIn = {
    org: () => post('/acceso', { codigo: perfiles[0].codigo }), staff: () => post('/acceso', { codigo: perfiles[1].codigo }),
    chair: () => post('/acceso', { codigo: perfiles[2].codigo }), secretariat: () => post('/acceso', { codigo: perfiles[3].codigo }),
    backroom: () => post('/acceso', { codigo: perfiles[4].codigo }), delegate: () => post('/acceso', { codigo: perfiles[5].codigo }),
    observer: () => post('/conferencias/fuzz/acceso', { role: 'observer', pin: 'fuzz-access' }),
    faculty: () => post('/acceso', { codigo: perfiles[7].codigo }),
    cloud: () => post('/nube/acceso', { nombre: 'Fuzz Cloud', password: 'fuzz-cloud-password' })
  };
  await post('/nube/registro', { nombre: 'Fuzz Cloud', password: 'fuzz-cloud-password' });
  const w = { server, clients: {}, signIn, spareProfileId: perfiles[6].id };
  w.ensure = async role => {
    const current = w.clients[role];
    if (current?.socket.connected) return current;
    current?.close();
    const session = await signIn[role]();
    assert.ok(session.status < 300, role + ' signs in again: ' + session.status);
    const client = await server.connect(session.data.token, { record: false });
    if (!['observer', 'faculty', 'cloud'].includes(role)) await client.ok('committee.join', { comiteId: 'f1' });
    w.clients[role] = client;
    return client;
  };
  for (const role of ROLES) await w.ensure(role);
  const c = w.clients;
  const command = (client, type, payload) => client.ok('committee.command', { comiteId: 'f1', type, payload });
  w.noteId = (await command(c.delegate, 'SEND_NOTE', { id: 'seed-note', to: 'CHAIR', text: 'pending' })).note.serverId;
  await command(c.delegate, 'REQUEST_SPEAKING', { speechType: 'GSL' });
  w.requestId = (await c.org.ok('committee.get', { comiteId: 'f1' })).datos_json.speakingRequests[0].id;
  w.noticeId = String((await c.org.ok('notices.create', { comite_id: 'GLOBAL', mensaje: 'seed' })).id);
  w.taskId = String((await c.org.ok('checklist.create', { titulo: 'seed', comite_id: 'f1' })).id);
  const token = (await signIn.delegate()).data.token;
  w.paperId = (await upload(server.base, token, 'f1', { tipo: 'posicion' }, samples.pdf())).data.documento.id;
  w.draftId = (await upload(server.base, token, 'f1', { tipo: 'resolucion', titulo: 'Draft' }, samples.pdf())).data.documento.id;
  w.chairDraftId = (await upload(server.base, (await signIn.chair()).data.token, 'f1', { tipo: 'resolucion', titulo: 'Chair draft' }, samples.pdf())).data.documento.id;
  w.saveId = (await c.cloud.ok('cloud.save', { nombre: 'Seed', datos: { paises: [] } })).id;
  // A PIN delegate in the room, the one KICK_PEER may remove.
  const victim = await server.connect((await post('/comites/f1/participantes', { role: 'delegate', password: 'fuzz-access' })).data.token, { record: false });
  await victim.ok('committee.join', { comiteId: 'f1' });
  w.victim = victim;
  org.close();
  return w;
}

// A real request of each action and command, the base every mutation starts from.
const ACTION_BASE = w => ({
  'conference.summary': {},
  'conference.update': { nombre: 'Fuzz', email_admin: 'org@example.org' },
  'committee.create': { id: 'fz-new', nombre: 'New', datos_json: { paises: [{ nombre: 'France' }] } },
  'committee.get': { comiteId: 'f1' },
  'committee.update': { comiteId: 'f1', nombre: 'F1', tipo_sesion: 'formal', topico_actual: 'Topic',
    datos_json: { paises: [{ nombre: 'France' }, { nombre: 'Spain' }, { nombre: 'Italy' }] } },
  'committee.addCountries': { comiteId: 'f1', paises: [{ nombre: 'Italy', bandera: 'it', veto: false }, { nombre: 'Kenya' }] },
  'committee.delete': { comiteId: 'f2' },
  'committee.credentials': { comiteId: 'f1', staff: 'staff-pass', secretariat: 'sec-pass', backroom: 'back-pass' },
  'committee.session': { comiteId: 'f1', role: 'staff' },
  'committee.join': { comiteId: 'f1' },
  'committee.leave': { comiteId: 'f2' },
  'speakerNotes.create': { comiteId: 'f1', pais: 'France', contenido: 'Note' },
  'speakerNotes.list': { comiteId: 'f1', pais: 'France' },
  'notices.list': { todos: true },
  'notices.create': { comite_id: 'GLOBAL', mensaje: 'Notice', tipo: 'info' },
  'notices.archive': { id: w.noticeId },
  'notices.delete': { id: w.noticeId },
  'checklist.list': { comite_id: 'f1' },
  'checklist.create': { titulo: 'Task', comite_id: 'f1', asignado_a: 'Someone' },
  'checklist.toggle': { id: w.taskId, completado: true },
  'checklist.delete': { id: w.taskId },
  'checklist.clearDone': { comite_id: 'f1' },
  'profiles.list': { comiteId: 'f1' },
  'profiles.create': { rol: 'delegate', nombre: 'Profile', comiteId: 'f1', pais: 'Italy' },
  'profiles.import': { perfiles: [{ rol: 'staff', nombre: 'Imported' }, { rol: 'delegate', nombre: 'D', comiteId: 'f1', pais: 'Italy' }] },
  'profiles.update': { id: w.spareProfileId, nombre: 'Spare', rol: 'delegate', comiteId: 'f1', pais: 'Spain' },
  'profiles.revoke': { id: w.spareProfileId },
  'profiles.rotate': { id: w.spareProfileId },
  'teams.performance': { equipo: 'Fuzz School' },
  'documents.list': { comiteId: 'f1' },
  'documents.review': { comiteId: 'f1', id: w.paperId, estado: 'revisado', comentario: 'Comment' },
  'documents.visibility': { comiteId: 'f1', id: w.paperId, publico: true },
  'documents.delete': { comiteId: 'f1', id: w.draftId },
  'documents.endorse': { comiteId: 'f1', id: w.chairDraftId, tipo: 'firma' },
  'documents.threshold': { comiteId: 'f1', minimo: 3 },
  'cloud.list': {},
  'cloud.load': { id: w.saveId },
  'cloud.save': { nombre: 'Save', datos: { paises: [{ nombre: 'France' }] } },
  'cloud.delete': { id: w.saveId },
  'cloud.signOut': {},
  'session.signOut': {}
});
const COMMAND_BASE = w => ({
  REQUEST_FULL_SYNC: {},
  SELECT_COUNTRY: { country: 'Italy' },
  RELEASE_COUNTRY: {},
  SEND_NOTE: { id: 'fuzz-note', to: 'CHAIR', text: 'Hello', type: 'general' },
  REVIEW_NOTE: { mensajeId: w.noteId, status: 'approved' },
  KICK_PEER: { peerId: w.victim.socket.id },
  SESSION_ACTION: { action: 'setNombreComite', payload: { nombreComite: 'Renamed' }, id: 'fuzz-1' },
  UPDATE_ROOM_SETTINGS: { allowDelegateNotes: true, allowLiveVoting: true },
  PROCESS_SPEAKING_REQUEST: { requestId: w.requestId, action: 'accept' },
  CAST_VOTE: { vote: 'favor' },
  REQUEST_SPEAKING: { speechType: 'GSL', details: { tema: 'x' } },
  WITHDRAW_REQUEST: { requestId: w.requestId },
  SUBMIT_AMENDMENT: { texto: 'Amendment', articulo: 1, tipo: 'modificar' },
  CRISIS_STATE: {},
  CRISIS_PUBLISH: { item: { title: 'Crisis', severity: 'ultima', topic: 'militar', source: 'Gabinete', text: 'Now', scope: 'sala', countries: ['France'] } },
  CRISIS_PREPARE: { item: { title: 'Crisis', severity: 'ultima', topic: 'militar', source: 'Gabinete', text: 'Now', scope: 'sala', countries: ['France'] }, when: 600 },
  CRISIS_DISCARD: { id: 'pr-x' },
  CRISIS_UPDATE: { id: 'ev-x', status: 'resuelto' },
  CRISIS_PROJECT: { id: null },
  CRISIS_REMOVE: { id: 'ev-x' },
  CRISIS_RESTORE: { event: { id: 'ev-r', ...{ title: 'Crisis', severity: 'ultima', topic: 'militar', source: 'Gabinete', text: 'Now', scope: 'sala', countries: ['France'] }, at: 500, status: 'activo' } },
  CRISIS_CLOCK: { running: true, speed: 10, jump: 15 },
  CRISIS_SETTINGS: { channel: 'Canal' },
  CRISIS_IMPORT: { events: [{ titulo: 'Viejo', categoria: 'MILITAR', horaSimulada: 'Día 1 · 08:30 hrs' }] },
  CRISIS_ACK: { ids: ['ev-x'] },
  CRISIS_REPLY: { id: 'ev-x', text: 'Respuesta' }
});
// Last: what may delete records the other properties use.
const LAST = ['committee.delete', 'conference.update', 'profiles.revoke', 'cloud.delete', 'cloud.signOut', 'session.signOut'];

const prototypeKeys = () => [Object, Array, Function, String, Number].map(type => Object.getOwnPropertyNames(type.prototype).sort().join(','));

// fast-check prints the failing payload (a 1 MB one is cut) and, below it, why it failed.
async function check(property, options) {
  try {
    await fc.assert(property, options);
  } catch (error) {
    const cut = text => String(text).replace(/x{200,}/g, match => 'x'.repeat(20) + '…(' + match.length + ' x)').slice(0, 3000);
    throw new Error(cut(error.message) + '\nCause: ' + cut(error.cause?.message ?? ''));
  }
}

// Node's JSON.stringify overflows near 5,000 levels, so socket.io-client cannot send DEEP. The frame
// is written as text instead: DEEP and DEEP_OBJECT go in as literal JSON, everything else as usual.
const DEEP_TEXT = '['.repeat(10_001) + ']'.repeat(10_001);
const DEEP_OBJECT_TEXT = '{"a":'.repeat(10_000) + '{}' + '}'.repeat(10_000);
// undefined has no JSON text: it travels as null, as socket.io-client sends it.
const encode = value => (JSON.stringify(value, (_key, item) => item === DEEP ? '\u0001deep\u0001' : item === DEEP_OBJECT ? '\u0001deepo\u0001' : item) ?? 'null')
  .replaceAll('"\\u0001deep\\u0001"', DEEP_TEXT).replaceAll('"\\u0001deepo\\u0001"', DEEP_OBJECT_TEXT);

// Sends one 'rpc' event with an acknowledgement, as socket.io-client would (EVENT packet '2<id>').
function rawRpc(socket, message, timeout) {
  return new Promise((resolve, reject) => {
    const id = socket.ids++;
    const fail = reason => { clearTimeout(timer); socket.off('disconnect', fail); delete socket.acks[id]; reject(new Error(String(reason))); };
    const timer = setTimeout(() => fail('no answer within ' + timeout + ' ms'), timeout);
    socket.once('disconnect', fail);
    socket.acks[id] = response => { clearTimeout(timer); socket.off('disconnect', fail); resolve(response); };
    socket.io.engine.write('2' + id + '["rpc",' + encode(message) + ']');
  });
}

// The call, or how it failed to be answered.
async function answer(client, action, payload) {
  try {
    return { result: await rawRpc(client.socket, { action, payload }, ANSWER_WITHIN) };
  } catch (error) {
    return { lost: error.message };
  }
}

// FUZZ_STATS=1 prints, per action, how the calls were answered (to see they reach the handlers).
const stats = new Map();
function count(label, result) {
  const key = result?.ok ? 'ok' : String(result?.status);
  const entry = stats.get(label) ?? {};
  entry[key] = (entry[key] ?? 0) + 1;
  stats.set(label, entry);
}

async function fuzz(w, label, role, action, payloadArb) {
  const live = w.server.server.live;
  const revisions = () => ['f1', 'f2'].map(cid => live.peek(cid)?.revision ?? null).join(',');
  const prototypes = prototypeKeys();
  await check(fc.asyncProperty(payloadArb, async payload => {
    const client = await w.ensure(role);
    const before = revisions();
    const { result, lost } = await answer(client, action, payload);
    const shown = `${label} as ${role}`;
    count(label, result);
    assert.equal(lost, undefined, shown + ' was not answered');
    assert.ok(result && typeof result === 'object', shown + ' answered ' + JSON.stringify(result));
    assert.ok(result.ok || (result.status >= 400 && result.status < 500), shown + ' failed on the server: ' + JSON.stringify(result).slice(0, 300));
    assert.equal(({}).polluted, undefined, shown + ' polluted Object.prototype');
    assert.deepEqual(prototypeKeys(), prototypes, shown + ' added a prototype key');
    if (!result.ok) assert.equal(revisions(), before, shown + ' was refused but changed the committee');
  }), { numRuns: RUNS, endOnFailure: true });
  const ready = await fetch(w.server.base + '/readyz');
  assert.equal(ready.status, 200, label + ' left the server not ready');
}

test('every action survives random payloads per role', { timeout: 900_000 }, async () => {
  const server = await startServer({ limits: { rate: 1_000_000, burst: 1_000_000 } });
  try {
    const w = await world(server);
    const bases = ACTION_BASE(w);
    for (const action of Object.keys(actions)) assert.ok(bases[action] || action === 'committee.command', 'add a base request for ' + action);
    const order = Object.keys(actions).filter(action => action !== 'committee.command')
      .sort((a, b) => LAST.indexOf(a) - LAST.indexOf(b));
    for (const action of order) {
      const payload = fc.oneof({ weight: 3, arbitrary: shaped(bases[action]) }, anything, protoArb);
      for (const role of ROLES) await fuzz(w, action, role, action, payload);
    }
    const commandBases = COMMAND_BASE(w);
    for (const type of Object.keys(commands)) {
      assert.ok(commandBases[type], 'add a base request for ' + type);
      const inner = fc.oneof({ weight: 3, arbitrary: shaped(commandBases[type]) }, anything, protoArb);
      const payload = fc.oneof({ weight: 4, arbitrary: inner.map(body => ({ comiteId: 'f1', type, payload: body })) },
        shaped({ comiteId: 'f1', type, payload: commandBases[type] }));
      for (const role of ROLES) await fuzz(w, 'committee.command ' + type, role, 'committee.command', payload);
    }
    // Every debate action reaches the shared rules with random fields, as a chair sends it.
    for (const name of sessionActions) {
      const payload = debatePayload.map(body => ({ comiteId: 'f1', type: 'SESSION_ACTION', payload: { action: name, payload: body, id: 'fz' } }));
      await fuzz(w, 'SESSION_ACTION ' + name, 'chair', 'committee.command', payload);
    }
    // The envelope itself: whatever arrives as the request.
    const client = await w.ensure('org');
    await check(fc.asyncProperty(fc.oneof(anything, protoArb, fc.constantFrom(MEGA, DEEP, null, 7)), async message => {
      const result = await rawRpc(client.socket, message, ANSWER_WITHIN);
      assert.ok(!result.ok && result.status >= 400 && result.status < 500, JSON.stringify(result));
      assert.equal(({}).polluted, undefined);
    }), { numRuns: RUNS * 4, endOnFailure: true });
    if (process.env.FUZZ_STATS) console.table(Object.fromEntries(stats));
  } finally {
    await server.close();
  }
});

test('every HTTP route answers hostile bodies with a 4xx', { timeout: 300_000 }, async () => {
  const server = await startServer({ env: { ADMIN_PASSWORD: 'a-test-only-admin-password' } });
  try {
    const w = await world(server);
    const org = (await w.signIn.org()).data.token;
    const routes = [['/conferencias', 'not-the-bootstrap-token'], ['/conferencias/registro'], ['/acceso'], ['/conferencias/fuzz/acceso'],
      ['/comites/f1/acceso'], ['/comites/f1/participantes'], ['/nube/registro'], ['/nube/acceso'],
      ['/comites/f1/historial-respaldo', org], ['/admin/acceso'], ['/admin/salir']];
    const bases = { '/conferencias/registro': { id: 'fz-reg', nombre: 'R', pin_admin: 'fuzz-pin-123', comite: { id: 'fz-room', nombre: 'Room', datos_json: {} } },
      '/acceso': { codigo: 'AAAA-BBBB-CCCC' }, '/conferencias/fuzz/acceso': { role: 'org', pin: 'wrong-pin' },
      '/comites/f1/acceso': { pin: 'wrong-pin' }, '/comites/f1/participantes': { role: 'delegate', password: 'wrong' },
      '/nube/registro': { nombre: 'Fuzz Reg', password: 'fuzz-password' }, '/nube/acceso': { nombre: 'Fuzz Cloud', password: 'wrong' },
      '/comites/f1/historial-respaldo': { mensajes: [] }, '/admin/acceso': { password: 'wrong' } };
    // Bodies that once answered 500, always tried first.
    const found = { '/admin/acceso': [{ password: { toString: 'polluted', valueOf: 'polluted', hasOwnProperty: 'polluted' } }] };
    for (const [route, token] of routes) {
      const body = fc.oneof({ weight: 3, arbitrary: shaped(bases[route] ?? {}) }, anything, protoArb, fc.constantFrom(DEEP, DEEP_OBJECT));
      await check(fc.asyncProperty(body, async value => {
        const response = await fetch(server.base + '/api' + route, { method: 'POST', body: encode(value),
          headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) } });
        const text = await response.text();
        assert.ok(response.status >= 200 && response.status < 500, `${route} answered ${response.status} ${text.slice(0, 200)}`);
        assert.doesNotMatch(text, /SELECT |INSERT |at \S+\.js:\d+/, route);
        assert.equal(({}).polluted, undefined, route + ' polluted Object.prototype');
      }), { numRuns: RUNS * 2, endOnFailure: true, examples: (found[route] ?? []).map(value => [value]) });
    }
    assert.equal((await fetch(server.base + '/readyz')).status, 200);
  } finally {
    await server.close();
  }
});

test('an oversized frame disconnects only its sender', { timeout: 60_000 }, async () => {
  const server = await startServer();
  try {
    const w = await world(server);
    const sender = await server.connect((await w.signIn.chair()).data.token);
    const bystander = await server.connect((await w.signIn.delegate()).data.token);
    await sender.ok('committee.join', { comiteId: 'f1' });
    await bystander.ok('committee.join', { comiteId: 'f1' });
    const closed = new Promise(resolve => sender.socket.once('disconnect', resolve));
    // Over the server's maxHttpBufferSize (2 MB): the transport cuts this connection.
    sender.socket.emit('rpc', { action: 'committee.update', payload: { comiteId: 'f1', datos_json: { big: 'x'.repeat(3 * 1024 * 1024) } } });
    await closed;
    const chair = await w.ensure('chair');
    await chair.ok('committee.command', { comiteId: 'f1', type: 'SESSION_ACTION', payload: { action: 'setNombreComite', payload: { nombreComite: 'Still here' } } });
    await bystander.waitFor(event => event.event === 'luax-state' && JSON.stringify(event.data).includes('Still here'));
    assert.equal(bystander.socket.connected, true);
    assert.equal((await fetch(server.base + '/readyz')).status, 200);
    await settle();
  } finally {
    await server.close();
  }
});
