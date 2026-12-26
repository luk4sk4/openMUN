// Tenancy: nothing crosses from one conference to another, nor between a conference and a cloud
// account. Every gateway action and every committee command (read from src/services/policy.js, never
// copied) is called by every role of conference A with conference B's ids. Each call must be refused,
// or answered with A's own data only, never with a 5xx; and B must read the same afterwards.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');
const { samples, upload, download } = require('./support/documents');
const { actions, commands } = require('../src/services/policy');

// Every response and push this file sees, for the credential check at the end.
const seen = [];
const record = (where, value) => seen.push({ where, value });

// B's content carries this marker; ids carry 'tenantb'. Neither may ever reach A.
const MARK = 'ZETA';
const ROLES = ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate', 'observer', 'faculty', 'cloud'];

function tracked(client, label) {
  const rpc = client.rpc;
  client.rpc = async (action, payload) => {
    const result = await rpc(action, payload);
    record(label + ' ' + action, result);
    return result;
  };
  return client;
}

// One conference with two committees, one session per role, and one of each kind of record.
// tag 'a' or 'b'; B's names carry MARK so a leak is visible in any response or push.
async function seedConference(server, tag) {
  const mark = tag === 'b' ? MARK + ' ' : '';
  const post = async (path, body, token) => {
    const result = await server.post(path, body, token);
    record('POST ' + path, result.data);
    return result;
  };
  const conferenceId = 'tenant' + tag;
  const committeeIds = [conferenceId + '-c1', conferenceId + '-c2'];
  const land = tag === 'b' ? 'Bland' : 'Aland';
  const registered = await post('/conferencias/registro', { id: conferenceId, nombre: mark + 'Conference ' + tag,
    pin_admin: tag + '-org-pin-1', pin_acceso: tag + '-access-pin' });
  assert.equal(registered.status, 201);
  const tokens = { org: registered.data.token };
  const org = tracked(await server.connect(tokens.org), tag + ':seed');
  for (const cid of committeeIds) {
    await org.ok('committee.create', { id: cid, nombre: mark + 'Committee ' + cid, pin_mesa: tag + '-chair-pin',
      datos_json: { paises: [{ nombre: land, equipo: 'Shared School' }, { nombre: 'France' }], roomSettings: { allowLiveVoting: true, requireStaffNoteApproval: true }, notes: [mark + 'chair note'] } });
  }
  const { perfiles } = await org.ok('profiles.import', { perfiles: [
    { rol: 'staff', nombre: mark + 'Staff' },
    { rol: 'chair', nombre: mark + 'Chair', comiteId: committeeIds[0] },
    { rol: 'secretariat', nombre: mark + 'Secretariat', comiteId: committeeIds[0] },
    { rol: 'backroom', nombre: mark + 'Backroom', comiteId: committeeIds[0] },
    { rol: 'delegate', nombre: mark + 'Delegate', comiteId: committeeIds[0], pais: land, equipo: 'Shared School' },
    { rol: 'faculty', nombre: mark + 'Faculty', equipo: 'Shared School' }
  ] });
  for (const [index, role] of ['staff', 'chair', 'secretariat', 'backroom', 'delegate', 'faculty'].entries()) {
    tokens[role] = (await post('/acceso', { codigo: perfiles[index].codigo })).data.token;
  }
  tokens.observer = (await post('/conferencias/' + conferenceId + '/acceso', { role: 'observer', pin: tag + '-access-pin' })).data.token;
  const cloud = (await post('/nube/registro', { nombre: 'Nube ' + tag, password: tag + '-cloud-password' })).data;
  tokens.cloud = cloud.token;

  // Records of every kind, each with an id B's probes will name.
  const guide = await upload(server.base, tokens.org, committeeIds[0], { tipo: 'guia', nombre: mark + 'guide.pdf' }, samples.pdf());
  record('upload guide', guide.data);
  const paper = await upload(server.base, tokens.delegate, committeeIds[0], { tipo: 'posicion', nombre: mark + 'paper.pdf' }, samples.pdf());
  record('upload paper', paper.data);
  const draft = await upload(server.base, tokens.chair, committeeIds[0], { tipo: 'resolucion', nombre: mark + 'draft.pdf', titulo: mark + 'draft' }, samples.pdf());
  record('upload draft', draft.data);
  const notice = await org.ok('notices.create', { comite_id: 'GLOBAL', mensaje: mark + 'notice' });
  const task = await org.ok('checklist.create', { titulo: mark + 'task', comite_id: committeeIds[0] });
  const chair = tracked(await server.connect(tokens.chair), tag + ':seed');
  const delegate = tracked(await server.connect(tokens.delegate), tag + ':seed');
  await chair.ok('committee.join', { comiteId: committeeIds[0] });
  await delegate.ok('committee.join', { comiteId: committeeIds[0] });
  // A delegate's note waits for staff: the id another conference's staff will try to approve.
  const note = await delegate.ok('committee.command', { comiteId: committeeIds[0], type: 'SEND_NOTE',
    payload: { id: tag + '-note', to: 'CHAIR', text: mark + 'note' } });
  const committeeNotice = await chair.ok('notices.create', { comite_id: committeeIds[0], mensaje: mark + 'announcement' });
  await delegate.ok('committee.command', { comiteId: committeeIds[0], type: 'REQUEST_SPEAKING', payload: { speechType: 'GSL' } });
  await chair.ok('speakerNotes.create', { comiteId: committeeIds[0], pais: land, contenido: mark + 'speaker note' });
  const cloudClient = tracked(await server.connect(tokens.cloud), tag + ':seed');
  const save = await cloudClient.ok('cloud.save', { nombre: tag + '-save', datos: { secreto: mark + 'cloud data' } });
  const state = (await org.ok('committee.get', { comiteId: committeeIds[0] })).datos_json;
  for (const client of [org, chair, delegate, cloudClient]) client.close();
  return {
    conferenceId, committeeIds, tokens, land,
    documentId: guide.data.documento.id, paperId: paper.data.documento.id, draftId: draft.data.documento.id,
    messageId: note.note.serverId, noticeId: String(notice.id), taskId: String(task.id),
    profileId: perfiles[4].id, committeeNoticeId: String(committeeNotice.id), requestId: state.speakingRequests[0].id,
    cloud: { accountId: cloud.accountId, saveId: save.id, saveName: tag + '-save' }
  };
}

async function seedTwoConferences(server) {
  return { A: await seedConference(server, 'a'), B: await seedConference(server, 'b') };
}

// Requests that name B's records. Every action and command of the policy needs an entry here.
function crossProbes(A, B) {
  const [b1, b2] = B.committeeIds;
  const [a1] = A.committeeIds;
  const upper = b1.toUpperCase();
  return {
    'conference.summary': [{ confId: B.conferenceId }],
    'conference.update': [{ confId: B.conferenceId, nombre: 'Hijacked' }],
    'committee.create': [{ confId: B.conferenceId, id: 'stolen', nombre: 'Stolen' }, { id: b2, nombre: 'Hijacked' }],
    'committee.get': [{ comiteId: b1 }, { comiteId: b2, confId: A.conferenceId }],
    'committee.update': [{ comiteId: b1, nombre: 'Hijacked', datos_json: { paises: [] } }],
    'committee.addCountries': [{ comiteId: b1, paises: [{ nombre: 'Hijacked' }] }, { comiteId: b2, confId: A.conferenceId, paises: [{ nombre: 'Hijacked' }] }],
    'committee.delete': [{ comiteId: b2 }],
    'committee.credentials': [{ comiteId: b1, staff: 'hijacked-staff' }],
    'committee.session': [{ comiteId: b1, role: 'chair' }],
    'committee.join': [{ comiteId: b1 }],
    'committee.leave': [{ comiteId: b1 }],
    'committee.command': [], // see commandProbes
    'speakerNotes.create': [{ comiteId: b1, contenido: 'Hijacked' }],
    'speakerNotes.list': [{ comiteId: b1 }, { comiteId: a1, pais: B.land }],
    'notices.list': [{ confId: B.conferenceId, todos: true }],
    'notices.create': [{ comite_id: upper, mensaje: 'x' }, { comite_id: 'CHAIR_' + upper, mensaje: 'x' },
      { comite_id: 'STAFF_COMITE_' + upper, mensaje: 'x' }],
    'notices.archive': [{ id: B.noticeId }, { id: B.committeeNoticeId }],
    'notices.delete': [{ id: B.noticeId }, { id: B.committeeNoticeId }],
    'checklist.list': [{ comite_id: b1 }],
    'checklist.create': [{ comite_id: b1, titulo: 'Hijacked' }],
    'checklist.toggle': [{ id: B.taskId, completado: true }],
    'checklist.delete': [{ id: B.taskId }],
    'checklist.clearDone': [{ comite_id: b1 }],
    'profiles.list': [{ comiteId: b1 }],
    'profiles.create': [{ rol: 'delegate', nombre: 'Hijacked', comiteId: b1, pais: B.land }],
    'profiles.import': [{ perfiles: [{ rol: 'chair', nombre: 'Hijacked', comiteId: b1 }] }],
    'profiles.update': [{ id: B.profileId, nombre: 'Hijacked' }],
    'profiles.revoke': [{ id: B.profileId }],
    'profiles.rotate': [{ id: B.profileId }],
    // Both conferences have a team of the same name: A reads only its own delegations.
    'teams.performance': [{}, { equipo: 'Shared School' }, { comiteId: b1, confId: B.conferenceId }],
    'documents.list': [{ comiteId: b1 }],
    'documents.review': [{ comiteId: b1, id: B.paperId, estado: 'aprobado' }, { comiteId: a1, id: B.paperId, estado: 'aprobado' }],
    'documents.visibility': [{ comiteId: b1, id: B.paperId, publico: true }, { comiteId: a1, id: B.paperId, publico: true },
      { comiteId: b1, tipo: 'posicion', publico: true }],
    'documents.delete': [{ comiteId: b1, id: B.documentId }, { comiteId: a1, id: B.documentId }],
    'documents.endorse': [{ comiteId: b1, id: B.draftId, tipo: 'firma' }, { comiteId: a1, id: B.draftId, tipo: 'firma', pais: B.land }],
    'documents.threshold': [{ comiteId: b1, minimo: 9 }],
    'cloud.list': [{ cuenta_id: B.cloud.accountId, accountId: B.cloud.accountId }],
    'cloud.load': [{ id: B.cloud.saveId, accountId: B.cloud.accountId }],
    'cloud.save': [{ nombre: B.cloud.saveName, datos: { hijacked: true }, cuenta_id: B.cloud.accountId, accountId: B.cloud.accountId }],
    'cloud.delete': [{ id: B.cloud.saveId, accountId: B.cloud.accountId }],
    'cloud.signOut': [{ accountId: B.cloud.accountId }],
    'session.signOut': [{ token: B.tokens.delegate, conferenceId: B.conferenceId }]
  };
}

// Commands sent to B's committee, and to A's own committee carrying B's ids in the payload.
function commandProbes(A, B) {
  const [b1] = B.committeeIds;
  const [a1] = A.committeeIds;
  const inA = {
    SELECT_COUNTRY: { country: B.land },
    SEND_NOTE: { to: B.land, text: 'x' },
    REVIEW_NOTE: { mensajeId: B.messageId, status: 'approved' },
    KICK_PEER: { peerId: B.peerId },
    PROCESS_SPEAKING_REQUEST: { requestId: B.requestId, action: 'accept' }
  };
  const probes = [];
  for (const type of Object.keys(commands)) {
    probes.push({ comiteId: b1, type, payload: inA[type] ?? {} });
    if (inA[type]) probes.push({ comiteId: a1, type, payload: inA[type] });
  }
  return probes;
}

// What B's organization and cloud account read: it must be the same after A's probes.
async function snapshotOf(server, B) {
  const org = await server.connect(B.tokens.org, { record: false });
  const cloud = await server.connect(B.tokens.cloud, { record: false });
  try {
    const reads = { summary: await org.ok('conference.summary', {}), profiles: await org.ok('profiles.list', {}),
      notices: await org.ok('notices.list', { todos: true }), checklist: await org.ok('checklist.list', {}),
      cloud: await cloud.ok('cloud.list', {}), save: await cloud.ok('cloud.load', { id: B.cloud.saveId }) };
    for (const cid of B.committeeIds) {
      reads[cid] = { committee: await org.ok('committee.get', { comiteId: cid }), documents: await org.ok('documents.list', { comiteId: cid }),
        speakerNotes: await org.ok('speakerNotes.list', { comiteId: cid }) };
    }
    return JSON.stringify(reads);
  } finally {
    org.close();
    cloud.close();
  }
}

const leaks = (value, B) => {
  const text = JSON.stringify(value) ?? '';
  return [MARK, 'tenantb', B.cloud.accountId, B.cloud.saveId, B.documentId, B.paperId, B.draftId, B.profileId].filter(needle => text.includes(needle));
};

test('every action with conference A credentials and conference B ids is refused and leaves B unchanged', { timeout: 180_000 }, async () => {
  const server = await startServer({ limits: { rate: 100_000, burst: 100_000 } });
  const open = [];
  try {
    const { A, B } = await seedTwoConferences(server);
    // A member of B in the room, whose socket id A tries to kick.
    const bDelegate = await server.connect(B.tokens.delegate);
    open.push(bDelegate);
    await bDelegate.ok('committee.join', { comiteId: B.committeeIds[0] });
    B.peerId = bDelegate.socket.id;
    // B's own debate snapshots of the seed are stored first (they are debounced).
    await settle(300);
    const before = await snapshotOf(server, B);

    const probes = crossProbes(A, B);
    for (const action of Object.keys(actions)) assert.ok(probes[action], 'add a cross-conference probe for ' + action);
    for (const role of ROLES) {
      const client = tracked(await server.connect(A.tokens[role]), 'A:' + role);
      open.push(client);
      // Inside its own committee where the role may enter, so commands with B's ids reach their handler.
      if (!['observer', 'faculty', 'cloud'].includes(role)) await client.ok('committee.join', { comiteId: A.committeeIds[0] });
      // The role's own sign-out last: it ends the session that makes the other probes.
      const signOut = role === 'cloud' ? 'cloud.signOut' : 'session.signOut';
      for (const action of [...Object.keys(actions).filter(name => name !== signOut), signOut]) {
        const payloads = action === 'committee.command' ? commandProbes(A, B) : probes[action];
        for (const payload of payloads) {
          const label = `A:${role} ${action} ${JSON.stringify(payload)}`;
          const result = await client.rpc(action, payload);
          assert.ok(result.ok || (result.status >= 400 && result.status < 500), label + ' must not fail on the server: ' + JSON.stringify(result));
          assert.deepEqual(leaks(result, B), [], label + ' answered with B data: ' + JSON.stringify(result));
        }
      }
      client.close();
    }
    // HTTP with A's sessions and B's ids.
    for (const role of ROLES) {
      const token = A.tokens[role];
      for (const response of [await download(server.base, token, B.documentId), await download(server.base, token, B.paperId)]) {
        record('GET document', response.data);
        assert.ok([401, 404].includes(response.status), role + ' must not download B documents: ' + response.status);
      }
      const uploaded = await upload(server.base, token, B.committeeIds[0], { tipo: 'guia' }, samples.pdf());
      record('upload', uploaded.data);
      assert.ok([401, 403].includes(uploaded.status), role + ' must not upload to B: ' + uploaded.status);
      const joined = await server.post('/comites/' + B.committeeIds[0] + '/participantes', { role: 'delegate' }, token);
      record('participantes', joined.data);
      assert.ok([400, 401].includes(joined.status), role + ': a session of A is no access to B: ' + joined.status);
    }
    await settle();
    const afterProbes = await snapshotOf(server, B);
    if (afterProbes !== before) {
      const diff = (x, y, path = '') => {
        if (JSON.stringify(x) === JSON.stringify(y)) return [];
        if (!x || !y || typeof x !== 'object' || typeof y !== 'object') return [path + ': ' + JSON.stringify(x)?.slice(0, 200) + ' -> ' + JSON.stringify(y)?.slice(0, 200)];
        return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap(key => diff(x[key], y[key], path + '.' + key));
      };
      assert.fail('B changed: ' + diff(JSON.parse(before), JSON.parse(afterProbes)).join(' | '));
    }
    // B's people are still signed in and in the room.
    assert.equal(bDelegate.socket.connected, true);
    for (const role of ROLES) {
      const client = await server.connect(B.tokens[role], { record: false });
      assert.ok((await client.rpc(role === 'cloud' ? 'cloud.list' : 'conference.summary', {})).ok, 'B ' + role + ' still signed in');
      client.close();
    }
  } finally {
    open.forEach(client => client.close());
    await server.close();
  }
});

test('no push received by conference A carries conference B ids', { timeout: 120_000 }, async () => {
  const server = await startServer({ limits: { rate: 100_000, burst: 100_000 } });
  const open = [];
  try {
    const { A, B } = await seedTwoConferences(server);
    const listeners = {};
    for (const role of ROLES) {
      listeners[role] = await server.connect(A.tokens[role]);
      open.push(listeners[role]);
      if (!['observer', 'faculty', 'cloud'].includes(role)) await listeners[role].ok('committee.join', { comiteId: A.committeeIds[0] });
    }
    const b = {};
    for (const role of ROLES) {
      b[role] = tracked(await server.connect(B.tokens[role]), 'B:' + role);
      open.push(b[role]);
    }
    const [b1] = B.committeeIds;
    for (const role of ['org', 'staff', 'chair', 'secretariat', 'backroom', 'delegate']) await b[role].ok('committee.join', { comiteId: b1 });
    const command = (role, type, payload) => b[role].ok('committee.command', { comiteId: b1, type, payload });
    // B runs a vote, a note, a notice and everything else that pushes.
    await command('chair', 'SESSION_ACTION', { action: 'configurarVotacion', payload: { asunto: MARK + ' vote' } });
    await command('delegate', 'CAST_VOTE', { vote: 'favor' });
    await command('delegate', 'SEND_NOTE', { id: 'b-note-2', to: 'France', text: MARK + ' note 2' });
    await command('chair', 'SEND_NOTE', { id: 'b-note-3', to: 'TODOS', text: MARK + ' note to all' });
    await b.chair.ok('notices.create', { comite_id: b1, mensaje: MARK + ' announcement 2' });
    await command('backroom', 'CRISIS_PUBLISH', { item: { title: MARK + ' crisis', severity: 'ultima', topic: 'militar', scope: 'sala' } });
    await command('delegate', 'REQUEST_SPEAKING', { speechType: 'GSL' });
    await command('chair', 'UPDATE_ROOM_SETTINGS', { allowDelegateNotes: true });
    await command('chair', 'SESSION_ACTION', { action: 'setNombreComite', payload: { nombreComite: MARK + ' renamed' } });
    await b.org.ok('notices.create', { comite_id: 'GLOBAL', mensaje: MARK + ' notice 2' });
    await b.org.ok('notices.create', { comite_id: 'CHAIRS_ALL', mensaje: MARK + ' notice to chairs' });
    await b.org.ok('checklist.create', { titulo: MARK + ' task 2' });
    await b.org.ok('profiles.create', { rol: 'staff', nombre: MARK + ' new staff' });
    await b.org.ok('committee.update', { comiteId: b1, nombre: MARK + ' committee renamed', topico_actual: MARK + ' topic' });
    await b.org.ok('committee.create', { id: 'tenantb-c3', nombre: MARK + ' committee 3' });
    await b.org.ok('conference.update', { nombre: MARK + ' conference renamed' });
    const guide = await upload(server.base, B.tokens.chair, b1, { tipo: 'guia', nombre: MARK + ' guide 2.pdf' }, samples.pdf());
    await b.chair.ok('documents.review', { comiteId: b1, id: B.paperId, estado: 'revisado', comentario: MARK + ' comment' });
    await b.org.ok('documents.delete', { comiteId: b1, id: guide.data.documento.id });
    await b.org.ok('committee.delete', { comiteId: 'tenantb-c3' });
    await settle(1200);
    for (const [role, client] of Object.entries(listeners)) {
      for (const event of client.events) {
        record('A push ' + role, event);
        assert.deepEqual(leaks(event, B), [], `A:${role} received ${JSON.stringify(event)}`);
      }
    }
    // The same pushes did reach B, so the silence above is not an empty run.
    assert.ok(b.delegate.events.some(event => JSON.stringify(event).includes(MARK + ' crisis')));
    assert.ok(b.observer.events.some(event => JSON.stringify(event).includes(MARK + ' notice 2')));
    for (const [role, client] of Object.entries(b)) for (const event of client.events) record('B push ' + role, event);
  } finally {
    open.forEach(client => client.close());
    await server.close();
  }
});

test('history backups of B are refused to A\'s organization', { timeout: 60_000 }, async () => {
  const server = await startServer();
  try {
    const { A, B } = await seedTwoConferences(server);
    for (const role of ROLES) {
      for (const cid of B.committeeIds) {
        const read = await fetch(server.base + '/api/comites/' + cid + '/historial-respaldo', { headers: { Authorization: 'Bearer ' + A.tokens[role] } });
        const body = await read.json();
        record('GET historial', body);
        assert.ok([403, 404].includes(read.status), role + ' read B history: ' + read.status);
        assert.deepEqual(leaks(body, B), []);
        const write = await server.post('/comites/' + cid + '/historial-respaldo', { mensajes: [] }, A.tokens[role]);
        record('POST historial', write.data);
        assert.ok([403, 404].includes(write.status), role + ' wrote B history: ' + write.status);
      }
    }
    // B's own organization still reads it, so the refusals are about scope.
    const own = await fetch(server.base + '/api/comites/' + B.committeeIds[0] + '/historial-respaldo', { headers: { Authorization: 'Bearer ' + B.tokens.org } });
    assert.equal(own.status, 200);
    assert.ok(JSON.stringify(await own.json()).includes(MARK));
  } finally {
    await server.close();
  }
});

// Runs after the tests above (node:test runs a file's tests in order): every answer and push they saw.
test('no response or push contains credential material', () => {
  assert.ok(seen.length > 500, 'the sweep above recorded its traffic: ' + seen.length);
  const badKey = /^(pin(_\w+)?|pin_mesa|verifier|hash|password|password_hash|codigo_hmac|token_hash|role_credentials)$/i;
  const badText = /\$argon2|\$scrypt|scrypt:[0-9a-f]{32}|\$2[aby]\$\d\d\$|SELECT |INSERT |UPDATE \w+ SET|DELETE FROM|at \S+\.js:\d+|node_modules/;
  const problems = [];
  const visit = (value, where, path) => {
    if (typeof value === 'string') {
      if (badText.test(value)) problems.push(`${where} ${path}: ${value.slice(0, 120)}`);
    } else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (badKey.test(key)) problems.push(`${where} ${path}.${key}`);
        visit(item, where, path + '.' + key);
      }
    }
  };
  for (const { where, value } of seen) visit(value, where, '');
  assert.deepEqual(problems.slice(0, 20), []);
});

after(() => { seen.length = 0; });
