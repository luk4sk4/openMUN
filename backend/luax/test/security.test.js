// Server-side access control. Every check talks to the real server over HTTP and Socket.IO with
// real PostgreSQL; nothing here relies on the frontend hiding anything. The expected permissions
// are written out by hand below on purpose: they are the specification the policy must satisfy.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { startServer, settle } = require('./support/harness');
const { samples, upload, download } = require('./support/documents');

const PEOPLE = ['orgPin', 'orgProfile', 'globalStaff', 'staffA1', 'staffA2', 'chairA1', 'chairPinA1', 'chairA2',
  'secA1', 'backA1', 'delFrance', 'delSpain', 'delPeru', 'delPinA1', 'observer', 'facultyBlue', 'betaOrg'];

// Committee each identity may use, and one it must never reach.
const HOME = { orgPin: 'a1', orgProfile: 'a1', globalStaff: 'a2', staffA1: 'a1', staffA2: 'a2', chairA1: 'a1',
  chairPinA1: 'a1', chairA2: 'a2', secA1: 'a1', backA1: 'a1', delFrance: 'a1', delSpain: 'a1', delPeru: 'a2',
  delPinA1: 'a1', observer: 'a1', facultyBlue: 'a1', betaOrg: 'b1' };
const AWAY = { orgPin: 'b1', orgProfile: 'b1', globalStaff: 'b1', staffA1: 'a2', staffA2: 'a1', chairA1: 'a2',
  chairPinA1: 'a2', chairA2: 'a1', secA1: 'a2', backA1: 'a2', delFrance: 'a2', delSpain: 'a2', delPeru: 'a1',
  delPinA1: 'a2', observer: 'a2', facultyBlue: 'a2', betaOrg: 'a1' };

const ORG = ['orgPin', 'orgProfile', 'betaOrg'];
const STAFF = ['globalStaff', 'staffA1', 'staffA2'];
const CHAIRS = ['chairA1', 'chairPinA1', 'chairA2'];
const DELEGATES = ['delFrance', 'delSpain', 'delPeru', 'delPinA1'];
// Observers and faculty advisors belong to no committee and never enter one.
const MEMBERS = PEOPLE.filter(name => name !== 'observer' && name !== 'facultyBlue');

// Who may perform each action on their own conference / home committee.
const EXPECTED = {
  'conference.summary': PEOPLE,
  'conference.update': ORG,
  'committee.create': ORG,
  'committee.get': MEMBERS,
  'committee.update': [...ORG, ...CHAIRS],
  'committee.addCountries': ORG,
  'committee.delete': ORG,
  'committee.credentials': [...ORG, ...CHAIRS],
  'committee.session': ORG,
  'committee.join': MEMBERS,
  'committee.leave': MEMBERS,
  'speakerNotes.create': [...ORG, ...CHAIRS],
  'speakerNotes.list': [...ORG, ...CHAIRS],
  'notices.list': PEOPLE,
  'notices.create': [...ORG, ...STAFF, ...CHAIRS, 'secA1'],
  'notices.archive': [...ORG, ...STAFF, ...CHAIRS, 'secA1'],
  'notices.delete': [...ORG, ...STAFF, ...CHAIRS, 'secA1'],
  'checklist.list': [...ORG, ...STAFF],
  'checklist.create': [...ORG, ...STAFF],
  'checklist.toggle': [...ORG, ...STAFF],
  'checklist.delete': [...ORG, ...STAFF],
  'checklist.clearDone': [...ORG, ...STAFF],
  'profiles.list': ORG,
  'profiles.create': ORG,
  'profiles.import': ORG,
  'profiles.update': ORG,
  'profiles.revoke': ORG,
  'profiles.rotate': ORG,
  'teams.performance': [...ORG, 'facultyBlue'],
  // Listing reaches any committee of one's own conference and shows only what one may read there.
  'documents.list': PEOPLE,
  'documents.review': [...ORG, ...CHAIRS, 'secA1'],
  'documents.visibility': [...ORG, ...CHAIRS, 'secA1'],
  'documents.delete': [...ORG, ...CHAIRS, 'secA1', ...DELEGATES],
  'documents.endorse': DELEGATES,
  'documents.threshold': [...ORG, ...CHAIRS, 'secA1'],
  // Cloud saves belong to cloud accounts: no conference session reaches them (and a cloud session
  // reaches nothing of a conference, see 'a cloud account reaches only its own saves…').
  'cloud.list': [],
  'cloud.load': [],
  'cloud.save': [],
  'cloud.delete': [],
  'cloud.signOut': [],
  // Last: it ends the session of whoever may do it.
  'session.signOut': PEOPLE
};

// A request that succeeds (or fails only on data, never on permission) when it is allowed.
const PROBES = {
  'conference.summary': () => ({}),
  'conference.update': () => ({ nombre: 'Renamed' }),
  'committee.create': name => ({ id: 'probe-' + name.toLowerCase(), nombre: 'Probe' }),
  'committee.get': name => ({ comiteId: HOME[name] }),
  'committee.update': name => ({ comiteId: HOME[name], topico_actual: 'Probe topic' }),
  'committee.addCountries': name => ({ comiteId: HOME[name], paises: [{ nombre: 'Probe' }] }),
  'committee.delete': name => ({ comiteId: ORG.includes(name) ? (name === 'betaOrg' ? 'b3' : 'a3') : HOME[name] }),
  'committee.credentials': name => ({ comiteId: HOME[name] }),
  'committee.session': name => ({ comiteId: HOME[name], role: 'chair' }),
  'committee.join': name => ({ comiteId: HOME[name] }),
  'committee.leave': name => ({ comiteId: HOME[name] }),
  'speakerNotes.create': name => ({ comiteId: HOME[name], contenido: 'Probe note' }),
  'speakerNotes.list': name => ({ comiteId: HOME[name] }),
  'notices.list': () => ({}),
  'notices.create': () => ({ mensaje: 'Probe notice' }),
  'notices.archive': () => ({ id: '999999' }),
  'notices.delete': () => ({ id: '999999' }),
  'checklist.list': () => ({}),
  'checklist.create': name => ({ titulo: 'Probe task', comite_id: ['staffA1', 'staffA2'].includes(name) ? HOME[name] : null }),
  'checklist.toggle': () => ({ id: '999999', completado: true }),
  'checklist.delete': () => ({ id: '999999' }),
  'checklist.clearDone': () => ({}),
  'profiles.list': () => ({}),
  'profiles.create': () => ({ rol: 'staff', nombre: 'Probe' }),
  'profiles.import': () => ({ perfiles: [{ rol: 'staff', nombre: 'Probe import' }] }),
  'profiles.update': () => ({ id: randomUUID(), nombre: 'Nobody' }),
  'profiles.revoke': () => ({ id: randomUUID() }),
  'profiles.rotate': () => ({ id: randomUUID() }),
  'teams.performance': () => ({}),
  'documents.list': name => ({ comiteId: HOME[name] }),
  'documents.review': name => ({ comiteId: HOME[name], id: randomUUID(), estado: 'aprobada' }),
  'documents.visibility': name => ({ comiteId: HOME[name], id: randomUUID(), publico: true }),
  'documents.delete': name => ({ comiteId: HOME[name], id: randomUUID() }),
  'documents.endorse': name => ({ comiteId: HOME[name], id: randomUUID(), tipo: 'firma' }),
  'documents.threshold': name => ({ comiteId: HOME[name], minimo: 3 }),
  'cloud.list': () => ({}),
  'cloud.load': () => ({ id: randomUUID() }),
  'cloud.save': () => ({ nombre: 'Probe', datos: { paises: [] } }),
  'cloud.delete': () => ({ id: randomUUID() }),
  'cloud.signOut': () => ({}),
  'session.signOut': () => ({})
};

const COMMITTEE_ACTIONS = ['committee.get', 'committee.update', 'committee.addCountries', 'committee.delete', 'committee.credentials',
  'committee.session', 'committee.join', 'committee.leave', 'committee.command', 'speakerNotes.create', 'speakerNotes.list',
  'documents.review', 'documents.visibility', 'documents.delete', 'documents.endorse', 'documents.threshold'];

const permitted = result => result.ok || ![401, 403].includes(result.status);

async function world(options) {
  const server = await startServer(options);
  const { post } = server;
  const tokens = {};
  const alpha = await post('/conferencias/registro', { id: 'alpha', nombre: 'Alpha', pin_admin: 'alpha-org-pin', pin_acceso: 'alpha-access' });
  tokens.orgPin = alpha.data.token;
  const org = await server.connect(tokens.orgPin);
  await org.ok('committee.create', { id: 'a1', nombre: 'A1', pin_mesa: 'chair-a1-pin', datos_json: {
    paises: [{ nombre: 'France' }, { nombre: 'Spain' }, { nombre: 'Italy' }],
    roomSettings: { allowLiveVoting: true, requireStaffNoteApproval: true }, notes: ['chair-only note'], speakerNotes: { France: 'private' } } });
  await org.ok('committee.create', { id: 'a2', nombre: 'A2', pin_mesa: 'chair-a2-pin',
    datos_json: { paises: [{ nombre: 'Peru' }, { nombre: 'Chile' }] } });
  await org.ok('committee.create', { id: 'a3', nombre: 'A3' });
  const { perfiles } = await org.ok('profiles.import', { perfiles: [
    { rol: 'org', nombre: 'Org Profile' },
    { rol: 'staff', nombre: 'Global Staff' },
    { rol: 'staff', nombre: 'Staff A1', comiteId: 'a1' },
    { rol: 'staff', nombre: 'Staff A2', comiteId: 'a2' },
    { rol: 'chair', nombre: 'Chair A1', comiteId: 'a1' },
    { rol: 'chair', nombre: 'Chair A2', comiteId: 'a2' },
    { rol: 'secretariat', nombre: 'Secretariat A1', comiteId: 'a1' },
    { rol: 'backroom', nombre: 'Backroom A1', comiteId: 'a1' },
    { rol: 'delegate', nombre: 'Delegate France', comiteId: 'a1', pais: 'France' },
    { rol: 'delegate', nombre: 'Delegate Spain', comiteId: 'a1', pais: 'Spain' },
    { rol: 'delegate', nombre: 'Delegate Peru', comiteId: 'a2', pais: 'Peru' },
    { rol: 'faculty', nombre: 'Faculty Blue', equipo: 'Blue' }
  ] });
  const names = ['orgProfile', 'globalStaff', 'staffA1', 'staffA2', 'chairA1', 'chairA2', 'secA1', 'backA1',
    'delFrance', 'delSpain', 'delPeru', 'facultyBlue'];
  const codes = Object.fromEntries(names.map((name, index) => [name, perfiles[index].codigo]));
  const profileIds = Object.fromEntries(names.map((name, index) => [name, perfiles[index].id]));
  for (const name of names) {
    const login = await post('/acceso', { codigo: codes[name] });
    assert.equal(login.status, 200, name);
    tokens[name] = login.data.token;
  }
  tokens.chairPinA1 = (await post('/comites/a1/acceso', { pin: 'chair-a1-pin' })).data.token;
  tokens.delPinA1 = (await post('/comites/a1/participantes', { role: 'delegate', password: 'alpha-access' })).data.token;
  tokens.observer = (await post('/conferencias/alpha/acceso', { role: 'observer', pin: 'alpha-access' })).data.token;
  const beta = await post('/conferencias/registro', { id: 'beta', nombre: 'Beta', pin_admin: 'beta-org-pin' });
  tokens.betaOrg = beta.data.token;
  const betaOrg = await server.connect(tokens.betaOrg);
  await betaOrg.ok('committee.create', { id: 'b1', nombre: 'B1', datos_json: { paises: [{ nombre: 'Kenya' }] } });
  await betaOrg.ok('committee.create', { id: 'b3', nombre: 'B3' });
  org.close();
  betaOrg.close();
  const clients = {};
  for (const name of PEOPLE) clients[name] = await server.connect(tokens[name]);
  return {
    server, tokens, codes, profileIds, clients,
    async close() {
      for (const client of Object.values(clients)) client.close();
      await server.close();
    }
  };
}

test('every action is allowed exactly for the roles and scopes in the specification', { timeout: 120_000 }, async () => {
  const w = await world();
  try {
    const check = async (action, allowed) => {
      // Denied identities first, so destructive probes run after every refusal was checked.
      const order = [...PEOPLE.filter(name => !allowed.includes(name)), ...PEOPLE.filter(name => allowed.includes(name))];
      for (const name of order) {
        const result = await w.clients[name].rpc(action, PROBES[action](name));
        if (allowed.includes(name)) assert.ok(permitted(result), `${name} should be allowed ${action}: ${JSON.stringify(result)}`);
        else assert.equal(result.status, 403, `${name} must be refused ${action}: ${JSON.stringify(result)}`);
      }
    };
    for (const [action, allowed] of Object.entries(EXPECTED)) if (action !== 'session.signOut') await check(action, allowed);
    // Nobody reaches a committee outside their scope, whatever the action.
    for (const name of PEOPLE) {
      for (const action of COMMITTEE_ACTIONS) {
        const result = await w.clients[name].rpc(action, { comiteId: AWAY[name], type: 'REQUEST_FULL_SYNC', revision: 99, patch: {} });
        assert.equal(result.status, 403, `${name} must not reach ${AWAY[name]} with ${action}: ${JSON.stringify(result)}`);
      }
    }
    // Documents of another conference are never listed.
    for (const name of PEOPLE) {
      const result = await w.clients[name].rpc('documents.list', { comiteId: name === 'betaOrg' ? 'a1' : 'b1' });
      assert.equal(result.status, 403, `${name} must not list another conference's documents`);
    }
    // Live actions need the committee to be joined first.
    const result = await w.clients.chairA2.rpc('committee.command', { comiteId: 'a2', type: 'REQUEST_FULL_SYNC', payload: {} });
    assert.equal(result.status, 403);
    // Chairs no longer publish whole states: the server applies their actions.
    for (const action of ['committee.claim', 'committee.snapshot']) {
      assert.equal((await w.clients.chairA2.rpc(action, { comiteId: 'a2', revision: 99, patch: {} })).status, 400, action);
    }
    await check('session.signOut', EXPECTED['session.signOut']);
  } finally {
    await w.close();
  }
});

test('signing out ends the session on the server, unless another tab still uses it', { timeout: 60_000 }, async () => {
  const w = await world();
  try {
    const { chairPinA1: tab } = w.clients;
    const otherTab = await w.server.connect(w.tokens.chairPinA1);
    assert.deepEqual(await tab.ok('session.signOut', {}), { ended: false });
    tab.close();
    await settle();
    await otherTab.ok('committee.get', { comiteId: 'a1' });
    assert.deepEqual(await otherTab.ok('session.signOut', {}), { ended: true });
    await settle();
    assert.equal(otherTab.socket.connected, false, 'its connection closes');
    await assert.rejects(w.server.connect(w.tokens.chairPinA1), 'a copy of the token opens nothing');
    assert.equal((await w.server.post('/comites/a1/participantes', { role: 'staff' }, w.tokens.chairPinA1)).status, 401, 'nor over HTTP');
    await w.clients.chairA1.ok('committee.get', { comiteId: 'a1' });
  } finally {
    await w.close();
  }
});

test('commands inside a committee follow the role table, for every chair alike', { timeout: 60_000 }, async () => {
  // Every debate action is probed for every member: lift the per-connection request budget.
  const w = await world({ limits: { rate: 10_000, burst: 10_000 } });
  const c = w.clients;
  try {
    const inside = ['orgPin', 'orgProfile', 'globalStaff', 'staffA1', 'chairA1', 'chairPinA1', 'secA1', 'backA1',
      'delFrance', 'delSpain', 'delPinA1'];
    for (const name of inside) {
      const joined = await c[name].ok('committee.join', { comiteId: 'a1' });
      assert.equal('writer' in joined, false, name);
    }
    const PRIVILEGED_A1 = ['orgPin', 'orgProfile', 'chairA1', 'chairPinA1', 'secA1'];
    const CRISIS_A1 = [...PRIVILEGED_A1, 'backA1'];
    const commandTable = {
      REQUEST_FULL_SYNC: [{ }, inside],
      SELECT_COUNTRY: [{ country: 'Italy' }, ['delPinA1']],
      SEND_NOTE: [{ to: 'CHAIR', text: 'probe' }, inside],
      REVIEW_NOTE: [{ mensajeId: '999999', status: 'approved' }, ['globalStaff', 'staffA1']],
      SESSION_ACTION: [{ action: 'setNombreComite', payload: { nombreComite: 'x' } }, PRIVILEGED_A1],
      UPDATE_ROOM_SETTINGS: [{ allowDelegateNotes: true }, PRIVILEGED_A1],
      PROCESS_SPEAKING_REQUEST: [{ requestId: 'x', action: 'accept' }, PRIVILEGED_A1],
      CAST_VOTE: [{ vote: 'favor' }, ['delFrance', 'delSpain', 'delPinA1']],
      REQUEST_SPEAKING: [{ speechType: 'GSL' }, ['delFrance', 'delSpain', 'delPinA1']],
      WITHDRAW_REQUEST: [{ requestId: 'x' }, ['delFrance', 'delSpain', 'delPinA1']],
      SUBMIT_AMENDMENT: [{ textoPropuesto: 'probe' }, ['delFrance', 'delSpain', 'delPinA1']],
      CRISIS_STATE: [{}, inside],
      CRISIS_PUBLISH: [{ item: { title: 'probe', severity: 'aviso', topic: 'politico', scope: 'sala' } }, CRISIS_A1],
      CRISIS_PREPARE: [{ item: { title: 'probe', severity: 'aviso', topic: 'politico', scope: 'sala' } }, CRISIS_A1],
      CRISIS_DISCARD: [{ id: 'pr-none' }, CRISIS_A1],
      CRISIS_UPDATE: [{ id: 'ev-none', status: 'resuelto' }, CRISIS_A1],
      CRISIS_PROJECT: [{ id: null }, CRISIS_A1],
      CRISIS_REMOVE: [{ id: 'ev-none' }, CRISIS_A1],
      CRISIS_RESTORE: [{ event: { id: 'ev-restored', ...{ title: 'probe', severity: 'aviso', topic: 'politico', scope: 'sala' }, at: 10 } }, CRISIS_A1],
      CRISIS_CLOCK: [{ running: false }, CRISIS_A1],
      CRISIS_SETTINGS: [{ channel: 'Canal' }, CRISIS_A1],
      CRISIS_IMPORT: [{ events: [] }, CRISIS_A1],
      CRISIS_ACK: [{ ids: [] }, ['delFrance', 'delSpain', 'delPinA1']],
      CRISIS_REPLY: [{ id: 'ev-none', text: 'x' }, ['delFrance', 'delSpain', 'delPinA1']],
      RELEASE_COUNTRY: [{}, ['delPinA1']]
    };
    for (const [type, [payload, allowed]] of Object.entries(commandTable)) {
      for (const name of inside) {
        const result = await c[name].rpc('committee.command', { comiteId: 'a1', type, payload });
        if (allowed.includes(name)) assert.ok(permitted(result) || result.error !== 'Acceso denegado', `${name} ${type}: ${JSON.stringify(result)}`);
        else assert.equal(result.status, 403, `${name} must be refused ${type}: ${JSON.stringify(result)}`);
      }
    }
    // Every debate action, including the ones added with the server-held state, follows the same rule.
    // Scoring is one of them: 'secretariat' is the chairs' own private tab, so it scores too.
    const { sessionActions } = require('../src/services/policy');
    const SCORING = ['puntuarMarca', 'quitarMarca', 'puntuarNota', 'anotarHoja', 'guardarElementoPuntuacion', 'ajustarPuntuacion',
      'aplicarPlantillaPuntuacion', 'nombrarEvaluador'];
    for (const action of SCORING) assert.ok(sessionActions.has(action), action);
    for (const action of sessionActions) {
      const allowed = PRIVILEGED_A1;
      for (const name of inside) {
        const result = await c[name].rpc('committee.command', { comiteId: 'a1', type: 'SESSION_ACTION', payload: { action, payload: {} } });
        if (allowed.includes(name)) assert.ok(permitted(result), `${name} ${action}: ${JSON.stringify(result)}`);
        else assert.equal(result.status, 403, `${name} must be refused ${action}`);
      }
    }
    for (const action of ['votoDelegacion', 'solicitarPalabra', 'proponerEnmienda', 'procesarSolicitud', 'actualizarAjustesSala', '__proto__']) {
      assert.equal((await c.chairA1.rpc('committee.command', { comiteId: 'a1', type: 'SESSION_ACTION', payload: { action, payload: {} } })).status, 403,
        action + ' is reached only through its own command');
    }
    for (const type of ['SPEAKING_PROCESSED', 'SPEAKING_REQUESTS_UPDATED', 'ROOM_SETTINGS_UPDATED', 'AMENDMENTS_PROPOSALS_UPDATED']) {
      assert.equal((await c.chairA1.rpc('committee.command', { comiteId: 'a1', type, payload: {} })).status, 400, type + ' is the server\'s job now');
    }
    assert.equal((await c.delFrance.rpc('committee.command', { comiteId: 'a1', type: 'SELECT_COUNTRY', payload: { country: 'Italy' } })).status, 403,
      'a profile delegation is assigned by the organization');
    assert.equal((await c.delFrance.rpc('committee.command', { comiteId: 'a1', type: 'NOT_A_COMMAND', payload: {} })).status, 400);
    for (const action of ['__proto__', 'constructor', 'toString', 'committee.unknown']) {
      assert.equal((await c.orgPin.rpc(action, {})).status, 400, action);
    }
  } finally {
    await w.close();
  }
});

// The scoring of the delegations and the adjustments behind the history table are the chairs' own.
// Everything the others receive, by any way, is searched for them: pushes, answers, HTTP and exports.
test('marks, scores, comments and adjustments never leave for anyone but the chairs and the organization', { timeout: 60_000 }, async () => {
  const w = await world({ limits: { rate: 10_000, burst: 10_000 } });
  const c = w.clients;
  const SECRETS = ['puntuacion', 'historicoEnmiendas', 'historicoVotaciones', 'ajustesHistorico', 'mediaNotas', 'evaluador', 'zz-comment', 'zz-reason', 'zz-criterion', 'zz-mark', 'abcdef0123456789'];
  const leaks = value => SECRETS.filter(secret => (JSON.stringify(value) ?? '').includes(secret));
  try {
    const inside = ['globalStaff', 'staffA1', 'backA1', 'delFrance', 'delSpain', 'delPinA1'];
    const scorers = ['chairA1', 'chairPinA1', 'secA1', 'orgPin', 'orgProfile'];
    // A backup saved by a chair, with what the browser keeps of the history table.
    await c.chairA1.ok('committee.update', { comiteId: 'a1', datos_json: { ajustesHistorico: { discursosExtra: { 'zz-mark': 3 } } } });
    const seen = Object.fromEntries(PEOPLE.map(name => [name, []]));
    for (const name of [...inside, ...scorers]) seen[name].push(await c[name].ok('committee.join', { comiteId: 'a1' }));
    const act = async (action, payload) => c.chairA1.ok('committee.command', { comiteId: 'a1', type: 'SESSION_ACTION', payload: { action, payload } });
    await act('guardarElementoPuntuacion', { lista: 'criterios', id: 'zz', cambios: { n: 'zz-criterion' } });
    await act('puntuarMarca', { id: 'abcdef0123456789', d: 'France', t: 'amon', m: 'zz-reason' });
    await act('puntuarNota', { d: 'France', s: 0, c: 'ora', v: 9.5 });
    await act('anotarHoja', { d: 'France', s: 0, c: 'zz-comment' });
    await act('setPaises', { paises: [{ nombre: 'France', mediaNotas: 9.5 }, { nombre: 'Spain' }, { nombre: 'Italy' }] });
    await c.orgPin.ok('committee.update', { comiteId: 'a1', datos_json: { nombreComite: 'A1', ajustesHistorico: { discursosExtra: { 'zz-mark': 4 } },
      paises: [{ nombre: 'France', mediaNotas: 9.5 }, { nombre: 'Spain' }, { nombre: 'Italy' }] } });
    await act('puntuarNota', { d: 'Spain', s: 0, c: 'ora', v: 4 });
    await act('configurarVotacion', { ajustes: { decision: 'aprobada' } });
    await act('cerrarVotacion', {});
    await settle(300);
    for (const name of PEOPLE) {
      if (w.clients[name] && HOME[name] === 'a1') {
        seen[name].push(await c[name].rpc('committee.get', { comiteId: 'a1' }), await c[name].rpc('committee.command', { comiteId: 'a1', type: 'REQUEST_FULL_SYNC', payload: {} }),
          await c[name].rpc('teams.performance', { equipo: 'Blue' }), await c[name].rpc('conference.summary', {}), await c[name].rpc('documents.list', {}), await c[name].rpc('profiles.list', {}));
      }
      seen[name].push(c[name].events);
    }
    for (const name of PEOPLE.filter(name => !scorers.includes(name))) assert.deepEqual(leaks(seen[name]), [], name);
    for (const name of scorers) {
      const view = (await c[name].ok('committee.command', { comiteId: 'a1', type: 'REQUEST_FULL_SYNC', payload: {} })).state;
      assert.equal(view.puntuacion.marcas.abcdef0123456789.m, 'zz-reason', name);
      assert.equal(Object.keys(view.puntuacion.hojas).length, 2, name);
      assert.deepEqual(view.ajustesHistorico, { discursosExtra: { 'zz-mark': 4 } }, name);
    }
    // After a restart it is read back from the database, with the same rules.
    w.server.server.live.drop('a1');
    for (const name of inside) assert.deepEqual(leaks(await c[name].ok('committee.get', { comiteId: 'a1' })), [], name + ' from the database');
    assert.equal((await c.orgPin.ok('committee.get', { comiteId: 'a1' })).datos_json.puntuacion.marcas.abcdef0123456789.t, 'amon');
    assert.deepEqual(leaks(await fetch(w.server.base + '/api/conferencias/alpha').then(r => r.text())), []);
  } finally {
    await w.close();
  }
});

test('pushes reach only the people allowed to see them', { timeout: 60_000 }, async () => {
  const w = await world();
  const c = w.clients;
  try {
    for (const name of ['chairA1', 'chairPinA1', 'staffA1', 'secA1', 'backA1', 'delFrance', 'delSpain', 'delPinA1', 'globalStaff', 'orgProfile']) {
      await c[name].ok('committee.join', { comiteId: 'a1' });
    }
    for (const name of ['chairA2', 'staffA2', 'delPeru']) await c[name].ok('committee.join', { comiteId: 'a2' });
    const chairView = (await c.chairA1.ok('committee.get', { comiteId: 'a1' })).datos_json;
    const delegateView = (await c.delFrance.ok('committee.get', { comiteId: 'a1' })).datos_json;
    assert.deepEqual(chairView.notes, ['chair-only note'], 'the chair reads private committee state');
    for (const key of ['notes', 'speakerNotes']) assert.equal(key in delegateView, false, 'delegates never receive ' + key);

    // Committee state reaches committee a1 only, the sender included, without private keys.
    const inA1 = ['backA1', 'chairA1', 'chairPinA1', 'delFrance', 'delPinA1', 'delSpain', 'globalStaff', 'orgProfile', 'secA1', 'staffA1'];
    const act = (client, action, payload) => client.ok('committee.command', { comiteId: 'a1', type: 'SESSION_ACTION', payload: { action, payload } });
    let before = Object.fromEntries(Object.entries(c).map(([name, client]) => [name, client.events.length]));
    const sinceBefore = name => c[name].events.slice(before[name]).filter(e => e.event === 'luax-state').map(e => e.data);
    await act(c.chairA1, 'setPaises', { paises: [{ id: 'fr', nombre: 'France', pin: '1234', notes: ['leak'], email: 'x@y.z' },
      { id: 'es', nombre: 'Spain' }, { id: 'it', nombre: 'Italy' }] });
    await settle();
    assert.deepEqual(Object.keys(c).filter(name => sinceBefore(name).length).sort(), inA1.sort());
    for (const name of inA1) {
      assert.deepEqual(sinceBefore(name).at(-1).steps.flatMap(([, ops]) => ops),
        [[['paises'], ['France', 'Spain', 'Italy'].map(nombre => ({ id: nombre, nombre }))]], name + ': a delegation already in the list keeps its id');
    }
    // The speech log reaches the chairs, their private tab and the organization only; everyone else keeps the revision count.
    before = Object.fromEntries(Object.entries(c).map(([name, client]) => [name, client.events.length]));
    const logged = await act(c.secA1, 'registrarIntervencion', { oradorNombre: 'France', tiempoAsignado: 60, tiempoHablado: 30, overtime: 0 });
    await settle();
    for (const name of inA1) {
      const push = sinceBefore(name).at(-1);
      assert.equal(push.revision, logged.revision, name);
      assert.equal(push.steps.flatMap(([, ops]) => ops).length, ['chairA1', 'chairPinA1', 'orgProfile', 'secA1'].includes(name) ? 1 : 0, name);
    }
    assert.equal((await c.delFrance.ok('committee.command', { comiteId: 'a1', type: 'REQUEST_FULL_SYNC', payload: {} })).state.registroIntervenciones,
      undefined, 'a full state for delegates leaves the speech log out');
    assert.equal((await c.chairPinA1.ok('committee.command', { comiteId: 'a1', type: 'REQUEST_FULL_SYNC', payload: {} })).state.registroIntervenciones.length, 1);

    // A delegate note waits for staff, then reaches only its recipient.
    await c.delFrance.ok('committee.command', { comiteId: 'a1', type: 'SEND_NOTE', payload: { id: 'n-1', to: 'Spain', text: 'secret to Spain' } });
    await settle();
    const holders = text => Object.keys(c).filter(name => c[name].pushes('luax-message', 'NOTE_RECEIVED').some(n => n.payload.text === text));
    assert.deepEqual(holders('secret to Spain').sort(), ['delFrance', 'globalStaff', 'staffA1'], 'pending notes go to the sender and moderators');
    const pending = c.staffA1.pushes('luax-message', 'NOTE_RECEIVED').find(n => n.payload.id === 'n-1').payload;
    await c.staffA1.ok('committee.command', { comiteId: 'a1', type: 'REVIEW_NOTE', payload: { mensajeId: pending.serverId, status: 'approved' } });
    await settle();
    assert.deepEqual(holders('secret to Spain').sort(), ['delFrance', 'delSpain', 'globalStaff', 'staffA1'], 'approved notes reach the recipient only');
    assert.deepEqual((await c.delPinA1.ok('committee.command', { comiteId: 'a1', type: 'SELECT_COUNTRY', payload: { country: 'Italy' } })).notes, [],
      'history for another delegation stays private');
    assert.equal((await c.delPinA1.rpc('committee.command', { comiteId: 'a1', type: 'SELECT_COUNTRY', payload: { country: 'Spain' } })).status, 409,
      'a delegation held by a profile cannot be claimed');

    // A vote carries the sender's delegation, whatever the payload claims.
    await c.delFrance.ok('committee.command', { comiteId: 'a1', type: 'CAST_VOTE',
      payload: { vote: 'favor', country: 'Spain' }, senderMeta: { role: 'chair', country: 'Spain' } });
    await settle();
    assert.deepEqual(c.delSpain.pushes('luax-state').at(-1).steps, [[c.delSpain.pushes('luax-state').at(-1).revision,
      [[['votacionSesion'], { asunto: 'Votación', tipoVotacion: 'substantive', tipoMayoria: 'simple', aplicarVeto: true,
        votos: { France: 'favor' }, derechos: {} }]]]]);
    for (const name of Object.keys(c)) assert.equal(c[name].pushes('luax-command').length, 0, name + ' must not receive forwarded commands');

    // Notices: every person's pushes equal what notices.list lets them read.
    const targets = ['GLOBAL', 'CHAIRS_ALL', 'STAFF_ALL', 'SECRETARIA', 'STAFF_COMITE_A1', 'CHAIR_A2', 'A1'];
    const created = [];
    for (const target of targets) created.push((await c.orgPin.ok('notices.create', { comite_id: target, mensaje: 'to ' + target })).id);
    created.push((await c.chairA2.ok('notices.create', { comite_id: 'STAFF_COMITE_A2', mensaje: 'from chair a2' })).id);
    await settle();
    for (const name of PEOPLE) {
      const pushed = c[name].pushes('conf-event', 'notice.created').map(event => event.data.id).sort();
      const listed = (await c[name].ok('notices.list', {})).avisos.map(notice => notice.id).filter(id => created.includes(id)).sort();
      assert.deepEqual(pushed, listed, name + ' push/list mismatch');
    }
    const seen = name => c[name].pushes('conf-event', 'notice.created').map(event => event.data.mensaje).sort();
    assert.deepEqual(seen('observer'), ['to GLOBAL']);
    assert.deepEqual(seen('delFrance'), ['to A1', 'to GLOBAL']);
    assert.deepEqual(seen('staffA2'), ['from chair a2', 'to GLOBAL', 'to STAFF_ALL']);
    assert.deepEqual(seen('globalStaff'), ['from chair a2', 'to A1', 'to GLOBAL', 'to STAFF_ALL', 'to STAFF_COMITE_A1']);
    assert.deepEqual(seen('betaOrg'), []);
    assert.equal(seen('orgProfile').length, targets.length + 1, 'the organization reads every notice');

    // A chair cannot remove a notice written by another committee's chair.
    const chairPinA2 = await w.server.post('/comites/a2/acceso', { pin: 'chair-a2-pin' });
    const otherChair = await w.server.connect(chairPinA2.data.token);
    const fromA1 = await c.chairPinA1.ok('notices.create', { comite_id: 'GLOBAL', mensaje: 'chair a1 notice' });
    assert.equal((await otherChair.rpc('notices.archive', { id: fromA1.id })).status, 404);
    otherChair.close();

    // Checklist: committee staff stay inside their committee.
    const taskA2 = await c.staffA2.ok('checklist.create', { titulo: 'A2 only', comite_id: 'a2' });
    assert.equal((await c.staffA1.rpc('checklist.create', { titulo: 'x', comite_id: 'a2' })).status, 403);
    assert.equal((await c.staffA1.rpc('checklist.toggle', { id: taskA2.id, completado: true })).status, 404);
    assert.equal((await c.staffA1.ok('checklist.list', {})).checklist.some(task => task.id === taskA2.id), false);
    assert.equal((await c.globalStaff.ok('checklist.list', {})).checklist.some(task => task.id === taskA2.id), true);

    // Profile codes are never readable after creation.
    const listed = await c.orgPin.ok('profiles.list', {});
    assert.ok(listed.perfiles.length >= 11);
    assert.ok(listed.perfiles.every(profile => !('codigo' in profile) && !('codigo_hmac' in profile)));
  } finally {
    await w.close();
  }
});

test('revoked, forged and cross-conference credentials are refused', { timeout: 60_000 }, async () => {
  const w = await world();
  const c = w.clients;
  const { post } = w.server;
  try {
    await assert.rejects(w.server.connect('A'.repeat(43)), /Sesión inválida/);
    await assert.rejects(w.server.connect('not-a-token'), /Sesión inválida/);
    assert.equal((await post('/acceso', { codigo: 'AAAA-BBBB-CCCC' })).status, 401);
    assert.equal((await c.orgPin.rpc('profiles.list', { confId: 'beta' })).status, 403);
    assert.equal((await c.betaOrg.rpc('committee.get', { comiteId: 'a1' })).status, 403);

    // Revoking a profile closes its live connections and its code stops working.
    const disconnected = new Promise(resolve => c.delSpain.socket.once('disconnect', resolve));
    await c.orgPin.ok('profiles.revoke', { id: w.profileIds.delSpain });
    await disconnected;
    assert.equal((await post('/acceso', { codigo: w.codes.delSpain })).status, 401);
    await assert.rejects(w.server.connect(w.tokens.delSpain), /Sesión inválida/);

    // Rotating issues a new code and retires the old one.
    const rotated = await c.orgPin.ok('profiles.rotate', { id: w.profileIds.delFrance });
    assert.equal((await post('/acceso', { codigo: w.codes.delFrance })).status, 401);
    const renewed = await post('/acceso', { codigo: rotated.perfil.codigo });
    assert.equal(renewed.status, 200);
    assert.equal(renewed.data.country, 'France');

    // Profile-only mode: shared PINs stop working, profile codes and the organization PIN keep working.
    const sharedGone = Promise.all(['chairPinA1', 'delPinA1', 'observer'].map(name =>
      new Promise(resolve => c[name].socket.once('disconnect', resolve))));
    await c.orgProfile.ok('conference.update', { solo_perfiles: true });
    await sharedGone;
    assert.equal((await post('/comites/a1/acceso', { pin: 'chair-a1-pin' })).status, 403);
    assert.equal((await post('/comites/a1/participantes', { role: 'delegate', password: 'alpha-access' })).status, 403);
    assert.equal((await post('/conferencias/alpha/acceso', { role: 'observer', pin: 'alpha-access' })).status, 403);
    assert.equal((await post('/acceso', { codigo: w.codes.chairA1 })).status, 200);
    assert.equal((await post('/conferencias/alpha/acceso', { role: 'org', pin: 'alpha-org-pin' })).status, 200);
    assert.equal(c.orgProfile.socket.connected, true);
  } finally {
    await w.close();
  }
});

test('changing the PIN one signed in with answers first, then closes that session', { timeout: 60_000 }, async () => {
  const server = await startServer();
  try {
    const registered = await server.post('/conferencias/registro', { id: 'pinchange', nombre: 'PIN change', pin_admin: 'org-pin-before' });
    const org = await server.connect(registered.data.token);
    const other = await server.connect((await server.post('/conferencias/pinchange/acceso', { role: 'org', pin: 'org-pin-before' })).data.token);
    const closed = Promise.all([org, other].map(client => new Promise(resolve => client.socket.once('disconnect', resolve))));
    // The browser reads reauthenticate to sign in again with the new PIN; without the answer it
    // shows an error for a change that was made.
    const answer = await org.ok('conference.update', { nuevo_pin_admin: 'org-pin-after' });
    assert.equal(answer.reauthenticate, true);
    await closed;
    assert.equal((await server.post('/conferencias/pinchange/acceso', { role: 'org', pin: 'org-pin-before' })).status, 401);
    assert.equal((await server.post('/conferencias/pinchange/acceso', { role: 'org', pin: 'org-pin-after' })).status, 200);
    // A revoked connection takes no further request while its answer is on the way.
    await assert.rejects(server.connect(registered.data.token), /Sesión inválida/);
  } finally {
    await server.close();
  }
});

test('sessions survive a server restart and expire on revocation only', { timeout: 60_000 }, async () => {
  const first = await startServer();
  const registered = await first.post('/conferencias/registro', { id: 'gamma', nombre: 'Gamma', pin_admin: 'gamma-org-pin' });
  const org = await first.connect(registered.data.token);
  await org.ok('committee.create', { id: 'g1', nombre: 'G1' });
  const { perfiles } = await org.ok('profiles.import', { perfiles: [{ rol: 'delegate', nombre: 'Delegate', comiteId: 'g1', pais: 'Chad' }] });
  const login = await first.post('/acceso', { codigo: perfiles[0].codigo });
  org.close();
  await first.close({ keepDatabase: true });

  const second = await startServer({ db: first.db });
  try {
    const delegate = await second.connect(login.data.token);
    const summary = await delegate.ok('conference.summary', {});
    assert.deepEqual(summary.sesion, { role: 'delegate', committeeId: 'g1', country: 'Chad', name: 'Delegate', global: false });
    delegate.close();
  } finally {
    await second.close();
  }
});

test('a connected session is renewed instead of cut off, and a restart does not sign anyone out', { timeout: 60_000 }, async () => {
  const server = await startServer({ sessionLifetime: 1600 });
  try {
    const registered = await server.post('/conferencias/registro', { id: 'delta', nombre: 'Delta', pin_admin: 'delta-org-pin' });
    const org = await server.connect(registered.data.token);
    const idle = await server.connect(registered.data.token);
    idle.close();
    const renewed = await org.waitFor(entry => entry.event === 'session-renewed', 3000);
    assert.ok(renewed.data.expiresAt > registered.data.expiresAt);
    await settle(1800);
    assert.equal(org.socket.connected, true, 'still connected past the original expiry');
    await org.ok('conference.summary', {});

    // While the server shuts down for a restart, a request is refused but the session is kept:
    // the server never tells the client it was signed out, so it reconnects afterwards.
    const reasons = [];
    org.socket.on('disconnect', reason => reasons.push(reason));
    const closing = server.server.close();
    const during = await org.rpc('conference.summary', {}).catch(() => null);
    if (during && !during.ok) assert.equal(during.status, 503);
    await closing;
    await settle(100);
    assert.equal(reasons.includes('io server disconnect'), false, JSON.stringify(reasons));
  } finally {
    await server.db.end();
  }
});

test('several chairs run the room at once and delegates vote with no chair connected', { timeout: 60_000 }, async () => {
  const w = await world();
  const c = w.clients;
  try {
    for (const name of ['chairA1', 'chairPinA1', 'secA1', 'delFrance', 'delSpain', 'delPinA1']) await c[name].ok('committee.join', { comiteId: 'a1' });
    await c.delPinA1.ok('committee.command', { comiteId: 'a1', type: 'SELECT_COUNTRY', payload: { country: 'Italy' } });
    const act = (client, action, payload, id) => client.rpc('committee.command', { comiteId: 'a1', type: 'SESSION_ACTION', payload: { action, payload, id } });
    const state = async client => (await client.ok('committee.command', { comiteId: 'a1', type: 'REQUEST_FULL_SYNC', payload: {} })).state;

    // Both chairs edit the speakers list and the vote in the same instant; nothing is lost.
    const results = await Promise.all([
      act(c.chairA1, 'agregarOrador', { paisObj: { nombre: 'France' } }, 'chair-one-adds-france'),
      act(c.chairPinA1, 'agregarOrador', { paisObj: { nombre: 'Spain' } }, 'chair-two-adds-spain'),
      act(c.chairA1, 'configurarVotacion', { ajustes: { asunto: 'Draft 1/1', tipoVotacion: 'substantive' } }),
      act(c.chairPinA1, 'registrarVotoPais', { countryIdentifier: 'Italy', voto: 'contra' }),
      act(c.secA1, 'agregarOrador', { paisObj: { nombre: 'Italy' } })
    ]);
    assert.ok(results.every(result => result.ok), JSON.stringify(results));
    const revisions = results.map(result => result.data.revision).sort((a, b) => a - b);
    assert.equal(new Set(revisions).size, revisions.length, 'each action gets its own revision');
    let shared = await state(c.chairA1);
    assert.deepEqual(shared.oradoresCola.map(o => o.nombre).sort(), ['France', 'Italy', 'Spain']);
    assert.ok(shared.oradoresCola.some(o => o.id === 'chair-one-adds-france'), 'the id a chair chose for its change is kept');
    assert.equal(shared.votacionSesion.asunto, 'Draft 1/1');
    assert.equal(shared.votacionSesion.votos.Italy, 'contra');

    // Both chairs press "next speaker" together: the list advances once.
    const first = shared.oradoresCola[0];
    await Promise.all([c.chairA1, c.chairPinA1].map(client =>
      act(client, 'pasarSiguienteOrador', { modo: 'GSL', oradorId: first.id, tiempoAsignado: 60, tiempoHablado: 40, overtime: 0 })));
    shared = await state(c.chairPinA1);
    assert.equal(shared.oradoresCola.length, 2);
    assert.equal(shared.registroIntervenciones.length, 1);

    // One clock for the room: a chair starts it, the other chair pauses it, delegates see both.
    assert.ok((await act(c.chairA1, 'controlarRelojDebate', { comando: 'start', payload: { segundosRestantes: 90, tiempoInicial: 90, modo: 'GSL' } })).ok);
    let delegateView = await state(c.delSpain);
    assert.deepEqual([delegateView.relojDebateState.corriendo, delegateView.relojDebateState.segundosRestantes], [true, 90]);
    await settle(1100);
    assert.ok((await act(c.chairPinA1, 'controlarRelojDebate', { comando: 'pause', payload: {} })).ok);
    delegateView = await state(c.delSpain);
    assert.equal(delegateView.relojDebateState.corriendo, false);
    assert.ok(delegateView.relojDebateState.segundosRestantes <= 89, 'the paused clock keeps the time that ran');
    await settle();
    const clockPush = c.delSpain.pushes('luax-state').at(-1);
    assert.ok(Number.isFinite(clockPush.at), 'every push carries the server time');

    // Every member's copy, rebuilt from the pushes alone, equals the server's.
    await settle();
    const { applyOps } = require('../src/shared/debate.mjs');
    for (const name of ['chairA1', 'delSpain']) {
      const pushes = c[name].pushes('luax-state');
      assert.ok(pushes.length >= 1, name + ' received the changes');
      for (let i = 1; i < pushes.length; i++) assert.equal(pushes[i].from, pushes[i - 1].revision + 1, name + ' receives every revision in order');
      let rebuilt = {};
      for (const push of pushes) rebuilt = push.state ? push.state : push.steps.reduce((state, [, ops]) => applyOps(state, ops), rebuilt);
      assert.deepEqual(rebuilt.oradoresCola, shared.oradoresCola, name + ' rebuilds the list from operations');
    }

    // Every chair leaves: the room keeps counting votes and taking requests.
    const gone = Promise.all(['chairA1', 'chairPinA1'].map(name => new Promise(resolve => c[name].socket.once('disconnect', resolve))));
    c.chairA1.close();
    c.chairPinA1.close();
    await gone;
    await settle();
    await c.delFrance.ok('committee.command', { comiteId: 'a1', type: 'CAST_VOTE', payload: { vote: 'favor' } });
    await c.delSpain.ok('committee.command', { comiteId: 'a1', type: 'CAST_VOTE', payload: { vote: 'contra' } });
    const request = await c.delSpain.ok('committee.command', { comiteId: 'a1', type: 'REQUEST_SPEAKING', payload: { speechType: 'MOTION', details: { tema: 'Water' } } });
    assert.deepEqual(request.processed, { success: true, mode: 'approval', speechType: 'MOTION' });
    const amendment = await c.delFrance.ok('committee.command', { comiteId: 'a1', type: 'SUBMIT_AMENDMENT', payload: { textoPropuesto: 'Add clause' } });
    assert.equal(amendment.processed.mode, 'amendment');
    shared = await state(c.secA1);
    assert.deepEqual(shared.votacionSesion.votos, { Italy: 'contra', France: 'favor', Spain: 'contra' });
    assert.equal(shared.speakingRequests[0].country, 'Spain');
    assert.equal(shared.enmiendasPropuestas[0].paisProponente, 'France');

    // The secretariat approves the motion request; the server takes it from its own copy.
    await c.secA1.ok('committee.command', { comiteId: 'a1', type: 'PROCESS_SPEAKING_REQUEST',
      payload: { requestId: shared.speakingRequests[0].id, action: 'accept', requestData: { country: 'France', details: { tema: 'Forged' } } } });
    shared = await state(c.secA1);
    assert.deepEqual(shared.speakingRequests, []);
    assert.equal(shared.mociones.at(-1).tema, 'Water');
    assert.equal(shared.mociones.at(-1).proponente, 'Spain');

    // Closing live voting closes it for delegates at once.
    await c.secA1.ok('committee.command', { comiteId: 'a1', type: 'UPDATE_ROOM_SETTINGS', payload: { allowLiveVoting: false } });
    assert.equal((await c.delPinA1.rpc('committee.command', { comiteId: 'a1', type: 'CAST_VOTE', payload: { vote: 'favor' } })).status, 400);
    await settle();
    assert.equal(c.delFrance.pushes('luax-message', 'ROOM_SETTINGS_UPDATED').at(-1).payload.allowLiveVoting, false);
  } finally {
    await w.close();
  }
});

test('a second chair starting the room keeps the role passwords already set', { timeout: 60_000 }, async () => {
  const w = await world();
  const c = w.clients;
  try {
    const first = await c.chairA1.ok('committee.credentials', { comiteId: 'a1', secretariat: 'first-secret', staff: 'first-staff',
      backroom: 'first-back', onlyMissing: true });
    assert.deepEqual(first, { updated: ['secretariat', 'staff', 'backroom'], kept: [] }, 'a committee without passwords takes them');
    const login = await w.server.post('/comites/a1/participantes', { role: 'secretariat', password: 'first-secret' });
    assert.equal(login.status, 200);
    const secretariat = await w.server.connect(login.data.token);
    const second = await c.chairPinA1.ok('committee.credentials', { comiteId: 'a1', secretariat: 'other-secret', staff: 'first-staff',
      backroom: 'other-back', onlyMissing: true });
    assert.deepEqual(second, { updated: [], kept: ['secretariat', 'backroom'] }, 'the second chair is told which passwords differ');
    await settle();
    assert.equal(secretariat.socket.connected, true, 'nobody is signed out');
    assert.equal((await w.server.post('/comites/a1/participantes', { role: 'secretariat', password: 'other-secret' })).status, 401);
    // Changing a password on purpose signs out whoever used the old one.
    const gone = new Promise(resolve => secretariat.socket.once('disconnect', resolve));
    assert.deepEqual(await c.chairPinA1.ok('committee.credentials', { comiteId: 'a1', secretariat: 'other-secret' }),
      { updated: ['secretariat'], kept: [] });
    await gone;
    assert.equal((await w.server.post('/comites/a1/participantes', { role: 'secretariat', password: 'other-secret' })).status, 200);
  } finally {
    await w.close();
  }
});


test('committee documents reach exactly the people allowed to upload, read, review and delete them', { timeout: 120_000 }, async () => {
  const w = await world();
  const c = w.clients;
  const { base } = w.server;
  const send = (name, committee, query, body = samples.pdf()) => upload(base, w.tokens[name], committee, query, body);
  try {
    // The PIN delegate picks Italy first; until then it has no delegation to send papers for.
    assert.equal((await send('delPinA1', 'a1', { tipo: 'posicion' })).status, 409);
    await c.delPinA1.ok('committee.join', { comiteId: 'a1' });
    await c.delPinA1.ok('committee.command', { comiteId: 'a1', type: 'SELECT_COUNTRY', payload: { country: 'Italy' } });

    // Who may upload each kind to committee a1 (everyone tries; the scope and the role decide).
    const UPLOAD = {
      guia: ['orgPin', 'orgProfile', 'chairA1', 'chairPinA1', 'secA1'],
      posicion: ['delFrance', 'delSpain', 'delPinA1'],
      correccion: ['orgPin', 'orgProfile', 'chairA1', 'chairPinA1', 'secA1'],
      resolucion: ['orgPin', 'orgProfile', 'chairA1', 'chairPinA1', 'secA1', 'delFrance', 'delSpain', 'delPinA1'],
      normas: ['orgPin', 'orgProfile'],
      normas_comite: ['orgPin', 'orgProfile', 'chairA1', 'chairPinA1']
    };
    const ids = {};
    for (const [tipo, allowed] of Object.entries(UPLOAD)) {
      for (const name of [...PEOPLE.filter(name => !allowed.includes(name)), ...allowed]) {
        // A paper sent by the Mesa or the organization is a correction (tried under correccion).
        if (tipo === 'posicion' && UPLOAD.correccion.includes(name)) continue;
        // A delegation's paper is always its own, whatever the query names.
        const query = { tipo, nombre: name + '.pdf', titulo: tipo === 'resolucion' ? 'Draft by ' + name : undefined,
          pais: tipo === 'correccion' ? 'france' : tipo === 'posicion' ? 'Spain' : undefined };
        const result = await send(name, 'a1', query);
        if (allowed.includes(name)) {
          assert.equal(result.status, 201, `${name} should upload ${tipo}: ${JSON.stringify(result.data)}`);
          ids[tipo + ':' + name] = result.data.documento.id;
        } else {
          assert.equal(result.status, 403, `${name} must not upload ${tipo}: ${JSON.stringify(result.data)}`);
        }
      }
    }
    const listedBy = async name => (await c[name].ok('documents.list', { comiteId: 'a1' })).documentos;
    const all = await listedBy('chairA1');
    const papers = Object.fromEntries(all.filter(doc => doc.tipo === 'posicion').map(doc => [doc.pais, doc.id]));
    assert.deepEqual(Object.keys(papers).sort(), ['France', 'Italy', 'Spain'], 'each paper is filed under its sender\'s delegation');
    const guides = all.filter(doc => doc.tipo === 'guia').map(doc => doc.id);
    assert.equal(guides.length, UPLOAD.guia.length, 'each guide upload adds a guide');
    const guide = { id: guides[1] };
    const corrected = all.find(doc => doc.tipo === 'posicion' && doc.pais === 'France');
    assert.deepEqual([corrected.version, corrected.estado, corrected.subidoPorRol], [1 + UPLOAD.correccion.length, 'revisado', 'secretariat'],
      'each correction replaces the delegation\'s file');
    assert.equal(all.filter(doc => doc.tipo === 'correccion').length, 0);
    const resolutions = all.filter(doc => doc.tipo === 'resolucion').map(doc => doc.id);
    assert.equal(resolutions.length, UPLOAD.resolucion.length);
    const rules = all.find(doc => doc.tipo === 'normas');
    const special = all.find(doc => doc.tipo === 'normas_comite');
    assert.deepEqual([rules.version, special.version], [UPLOAD.normas.length, UPLOAD.normas_comite.length], 'one file each, replaced');

    // The Mesa hides one guide and publishes Spain's paper.
    await c.chairA1.ok('documents.visibility', { comiteId: 'a1', id: guides[0], publico: false });
    await c.secA1.ok('documents.visibility', { comiteId: 'a1', id: papers.Spain, publico: true });

    // Committee a2 has its own guide, paper and draft.
    const a2Guide = (await send('chairA2', 'a2', { tipo: 'guia' })).data.documento.id;
    const a2Paper = (await send('delPeru', 'a2', { tipo: 'posicion' })).data.documento.id;
    const a2Draft = (await send('chairA2', 'a2', { tipo: 'resolucion', titulo: 'A2 draft' })).data.documento.id;
    assert.equal((await send('chairA2', 'a1', { tipo: 'guia' })).status, 403, 'a chair never uploads to another committee');
    assert.equal((await send('orgPin', 'b1', { tipo: 'guia' })).status, 403, 'nor the organization to another conference');

    // What each person reads in committee a1, by list and by download alike.
    // The conference's rules: everyone. The committee (members and conference-wide staff): public
    // guides and papers, resolutions and special rules. The Mesa and the organization: everything.
    // A delegation: also its own paper.
    const RULES = [rules.id];
    const EVERYTHING = [...guides, ...resolutions, papers.France, papers.Spain, papers.Italy, special.id, ...RULES];
    const COMMITTEE = [...guides.slice(1), ...resolutions, papers.Spain, special.id, ...RULES];
    const SEES = {
      orgPin: EVERYTHING, orgProfile: EVERYTHING, chairA1: EVERYTHING, chairPinA1: EVERYTHING, secA1: EVERYTHING,
      globalStaff: COMMITTEE, staffA1: COMMITTEE, backA1: COMMITTEE,
      delFrance: [...COMMITTEE, papers.France], delSpain: COMMITTEE, delPinA1: [...COMMITTEE, papers.Italy],
      staffA2: RULES, chairA2: RULES, delPeru: RULES, observer: RULES, facultyBlue: RULES, betaOrg: []
    };
    for (const name of PEOPLE) {
      if (name === 'betaOrg') assert.equal((await c[name].rpc('documents.list', { comiteId: 'a1' })).status, 403);
      else assert.deepEqual((await listedBy(name)).map(doc => doc.id).sort(), [...SEES[name]].sort(), name + ' lists');
      for (const docId of EVERYTHING) {
        const result = await download(base, w.tokens[name], docId);
        assert.equal(result.status, SEES[name].includes(docId) ? 200 : 404, `${name} downloading ${docId}`);
      }
    }
    const A2_READERS = [[a2Guide, ['orgPin', 'orgProfile', 'globalStaff', 'staffA2', 'chairA2', 'delPeru']],
      [a2Paper, ['orgPin', 'orgProfile', 'chairA2', 'delPeru']],
      [a2Draft, ['orgPin', 'orgProfile', 'globalStaff', 'staffA2', 'chairA2', 'delPeru']]];
    for (const [docId, readers] of A2_READERS) {
      for (const name of PEOPLE) {
        assert.equal((await download(base, w.tokens[name], docId)).status, readers.includes(name) ? 200 : 404, `${name} downloading a2 ${docId}`);
      }
    }
    assert.equal((await download(base, null, guide.id)).status, 401);
    // Only the organization and chairs see how much of the conference's space is used.
    for (const name of ['orgPin', 'chairA1', 'chairA2', 'secA1']) {
      assert.ok((await c[name].ok('documents.list', { comiteId: 'a1' })).cuota.usado > 0, name);
    }
    for (const name of ['delFrance', 'observer', 'globalStaff']) {
      assert.equal((await c[name].ok('documents.list', { comiteId: 'a1' })).cuota, null, name);
    }

    // Review: the committee's Mesa and Secretariat and the organization, nobody else.
    const REVIEW = ['orgPin', 'orgProfile', 'chairA1', 'chairPinA1', 'secA1'];
    for (const name of [...PEOPLE.filter(name => !REVIEW.includes(name)), ...REVIEW]) {
      const result = await c[name].rpc('documents.review', { comiteId: 'a1', id: papers.Spain, estado: 'revisado', comentario: 'Por ' + name });
      if (REVIEW.includes(name)) assert.equal(result.ok, true, `${name} reviews: ${JSON.stringify(result)}`);
      else assert.equal(result.status, 403, `${name} must not review: ${JSON.stringify(result)}`);
    }
    assert.equal((await c.chairA1.rpc('documents.review', { comiteId: 'a1', id: guide.id, estado: 'aprobado' })).status, 400);
    assert.equal((await c.chairA1.rpc('documents.review', { comiteId: 'a1', id: a2Paper, estado: 'aprobado' })).status, 404,
      'a document of another committee is not found through this one');
    const spainView = (await listedBy('delSpain')).find(doc => doc.id === papers.Spain);
    assert.deepEqual([spainView.estado, spainView.comentario], ['revisado', 'Por secA1'], 'the delegation reads its feedback');

    // Deletion.
    const franceDraft = ids['resolucion:delFrance'];
    const chairDraft = ids['resolucion:chairA1'];
    assert.equal((await c.delSpain.rpc('documents.delete', { comiteId: 'a1', id: papers.France })).status, 404,
      'another delegation\'s paper stays hidden');
    assert.equal((await c.delSpain.rpc('documents.delete', { comiteId: 'a1', id: franceDraft })).status, 403, 'another delegation\'s draft');
    assert.equal((await c.delFrance.rpc('documents.delete', { comiteId: 'a1', id: chairDraft })).status, 403, 'a draft the Mesa uploaded');
    for (const name of ['staffA1', 'backA1', 'globalStaff', 'observer', 'chairA2', 'delFrance']) {
      assert.equal((await c[name].rpc('documents.delete', { comiteId: 'a1', id: guide.id })).status, 403, name);
    }
    await c.secA1.ok('documents.review', { comiteId: 'a1', id: franceDraft, estado: 'aprobada' });
    assert.equal((await c.delFrance.rpc('documents.delete', { comiteId: 'a1', id: franceDraft })).status, 403, 'an approved resolution stays');
    await c.delSpain.ok('documents.delete', { comiteId: 'a1', id: ids['resolucion:delSpain'] });
    await c.delFrance.ok('documents.delete', { comiteId: 'a1', id: papers.France });
    assert.deepEqual((await listedBy('chairA1')).filter(doc => doc.pais === 'France' && doc.tipo !== 'resolucion'), []);
    await c.chairPinA1.ok('documents.delete', { comiteId: 'a1', id: franceDraft });
    await c.orgProfile.ok('documents.delete', { comiteId: 'a1', id: guide.id });
    // Special rules: the organization or the committee's chair. The conference's rules: the organization,
    // through any committee of its conference.
    for (const name of ['secA1', 'staffA1', 'globalStaff', 'delSpain', 'chairA2']) {
      assert.equal((await c[name].rpc('documents.delete', { comiteId: HOME[name], id: special.id })).status,
        name === 'chairA2' ? 404 : 403, name);
    }
    await c.chairPinA1.ok('documents.delete', { comiteId: 'a1', id: special.id });
    for (const name of ['chairA1', 'secA1', 'globalStaff', 'chairA2', 'delPeru', 'betaOrg']) {
      assert.equal((await c[name].rpc('documents.delete', { comiteId: HOME[name], id: rules.id })).status,
        name === 'betaOrg' ? 404 : 403, name);
    }
    await c.orgPin.ok('documents.delete', { comiteId: 'a2', id: rules.id });

    // A committee's changes are announced to its audience; the conference's rules, to the conference.
    await settle();
    const told = comiteId => Object.keys(c).filter(name => c[name].pushes('conf-event', 'documents.changed')
      .some(event => event.data.comiteId === comiteId)).sort();
    assert.deepEqual(told('a1'), ['backA1', 'chairA1', 'chairPinA1', 'delFrance', 'delPinA1', 'delSpain', 'globalStaff',
      'orgPin', 'orgProfile', 'secA1', 'staffA1']);
    assert.deepEqual(told(null), PEOPLE.filter(name => name !== 'betaOrg').sort());
  } finally {
    await w.close();
  }
});

test('a cloud account reaches only its own saves and nothing of any conference', { timeout: 120_000 }, async () => {
  const w = await world({ limits: { rate: 10_000, burst: 10_000 } });
  const { base } = w.server;
  const accounts = {};
  try {
    for (const name of ['Nube Uno', 'Nube Dos']) {
      const created = await w.server.post('/nube/registro', { nombre: name, password: 'clave-de-prueba' });
      assert.equal(created.status, 201);
      accounts[name] = { ...created.data, client: await w.server.connect(created.data.token) };
    }
    const one = accounts['Nube Uno'].client;
    const two = accounts['Nube Dos'].client;
    const saved = await one.ok('cloud.save', { nombre: 'Privado', datos: { secreto: 'uno' } });

    // Every conference action is refused to a cloud session, whatever committee it names.
    for (const action of [...Object.keys(EXPECTED).filter(action => !action.startsWith('cloud.')), 'committee.command']) {
      for (const comiteId of ['a1', 'b1']) {
        const result = await one.rpc(action, { ...PROBES[action]?.('orgPin'), comiteId, type: 'REQUEST_FULL_SYNC', payload: {} });
        assert.equal(result.status, 403, `a cloud session must be refused ${action} on ${comiteId}: ${JSON.stringify(result)}`);
      }
    }

    // Another account's save is never listed, loaded, replaced or deleted, whatever the payload names.
    assert.deepEqual((await two.ok('cloud.list', { cuenta_id: accounts['Nube Uno'].accountId, accountId: accounts['Nube Uno'].accountId })).comites, []);
    assert.equal((await two.rpc('cloud.load', { id: saved.id })).status, 404);
    assert.deepEqual(await two.ok('cloud.delete', { id: saved.id }), { eliminado: false });
    const own = await two.ok('cloud.save', { nombre: 'Privado', datos: { secreto: 'dos' }, cuenta_id: accounts['Nube Uno'].accountId });
    assert.notEqual(own.id, saved.id, 'the same name in another account is another save');
    assert.deepEqual((await one.ok('cloud.load', { id: saved.id })).datos, { secreto: 'uno' });
    assert.deepEqual((await one.ok('cloud.list', {})).comites.map(row => row.id), [saved.id]);

    // HTTP routes that take a conference session refuse a cloud one.
    const token = accounts['Nube Uno'].token;
    assert.equal((await upload(base, token, 'a1', { tipo: 'guia' }, samples.pdf())).status, 403);
    const guide = (await upload(base, w.tokens.orgPin, 'a1', { tipo: 'guia' }, samples.pdf())).data.documento.id;
    assert.equal((await download(base, token, guide)).status, 404, 'not even the study guide every conference session reads');
    const history = await fetch(base + '/api/comites/a1/historial-respaldo', { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(history.status, 403);
    assert.equal((await w.server.post('/comites/a1/participantes', { role: 'delegate' }, w.tokens.observer)).status, 200,
      'a conference session enters as a delegate without the access PIN');
    assert.notEqual((await w.server.post('/comites/a1/participantes', { role: 'delegate' }, token)).status, 200,
      'a cloud session is no conference access');
    assert.equal((await w.server.post('/comites/a1/participantes', { role: 'delegate', password: 'clave-de-prueba' }, token)).status, 401);

    // Conference pushes never reach a cloud session.
    await w.clients.orgPin.ok('notices.create', { comite_id: 'GLOBAL', mensaje: 'to everyone' });
    await w.clients.chairA1.ok('committee.join', { comiteId: 'a1' });
    await w.clients.chairA1.ok('committee.command', { comiteId: 'a1', type: 'SESSION_ACTION',
      payload: { action: 'setNombreComite', payload: { nombreComite: 'Pushed' } } });
    await settle();
    assert.deepEqual([...one.events, ...two.events].map(event => event.event), []);
    assert.ok(w.clients.observer.pushes('conf-event', 'notice.created').length, 'the notice was pushed to the conference');

    // A cloud account's password is not a conference credential, and the other way round.
    assert.equal((await w.server.post('/nube/acceso', { nombre: 'Alpha', password: 'alpha-org-pin' })).status, 401);
    assert.equal((await w.server.post('/conferencias/alpha/acceso', { role: 'org', pin: 'clave-de-prueba' })).status, 401);
  } finally {
    for (const { client } of Object.values(accounts)) client.close();
    await w.close();
  }
});
