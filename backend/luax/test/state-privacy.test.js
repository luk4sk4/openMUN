// What a committee's Mesa keeps to itself, and what a delegation writes to it, never leaves the
// server towards the other people in the room, whichever way the state travels: entering, pushes,
// a full re-sync, reading the committee and an import.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');
const { applyOps } = require('../src/shared/debate.mjs');

const cid = 'p1';
const adjustments = n => ({ discursosExtra: { TODOS_es: n }, tiempoExtra: { TODOS_es: n * 10 } });
const paises = [{ id: 'fr', nombre: 'France', estatus: 'presente' }, { id: 'es', nombre: 'Spain', estatus: 'presente', mediaNotas: 3.5 }];
// Everyone below France's text belongs to the Mesa: these strings must not appear in what others receive.
const secrets = ['ajustesHistorico', 'mediaNotas', 'speakingRequests', 'enmiendasPropuestas', 'Me encuentro mal', 'confidencial', 'Moción reservada'];
const outsiders = ['spain', 'staff', 'backroom'];

async function room(datos = {}) {
  const server = await startServer();
  const registered = await server.post('/conferencias/registro', { id: 'priv', nombre: 'Privacy', pin_admin: 'privacy-org-pin' });
  const people = { org: await server.connect(registered.data.token) };
  await people.org.ok('committee.create', { id: cid, nombre: 'P1', datos_json: { nombreComite: 'P1', paises, ...datos } });
  const enter = async (name, role) => {
    people[name] = await server.connect((await people.org.ok('committee.session', { comiteId: cid, role })).token);
  };
  for (const [name, role] of [['chair', 'chair'], ['secretariat', 'secretariat'], ['staff', 'staff'], ['backroom', 'backroom'],
    ['france', 'delegate'], ['spain', 'delegate']]) await enter(name, role);
  const joined = {};
  const command = (name, type, payload = {}) => people[name].ok('committee.command', { comiteId: cid, type, payload });
  return {
    server, people, joined, command,
    async join() {
      for (const name of Object.keys(people)) joined[name] = await people[name].ok('committee.join', { comiteId: cid });
      await command('france', 'SELECT_COUNTRY', { country: 'France' });
      await command('spain', 'SELECT_COUNTRY', { country: 'Spain' });
    },
    // France writes to the Mesa: a point of personal privilege, a motion and an amendment.
    async write() {
      await command('france', 'REQUEST_SPEAKING', { speechType: 'POINT', details: { tipo: 'Punto de Privilegio Personal', tema: 'Me encuentro mal' } });
      await command('france', 'REQUEST_SPEAKING', { speechType: 'MOTION', details: { tema: 'Moción reservada' } });
      await command('france', 'SUBMIT_AMENDMENT', { textoPropuesto: 'x', justificacion: 'confidencial' });
    },
    get: async name => (await people[name].ok('committee.get', { comiteId: cid })).datos_json,
    sync: async name => (await command(name, 'REQUEST_FULL_SYNC')).state,
    async close() {
      Object.values(people).forEach(person => person.close());
      await server.close();
    }
  };
}

function assertClean(value, label) {
  const text = JSON.stringify(value) ?? '';
  for (const secret of secrets) assert.ok(!text.includes(secret), label + ' carries ' + secret);
}

// A person's copy of the state, rebuilt from the join answer and the pushes alone. Fails on a gap.
function rebuild(person, joined) {
  let { sessionState: state, revision } = joined;
  for (const push of person.pushes('luax-state')) {
    if (push.revision <= revision) continue;
    if (push.state) state = push.state;
    else {
      assert.ok(push.from <= revision + 1, 'no revision is missing before ' + push.from);
      for (const [step, ops] of push.steps) if (step > revision) state = applyOps(state, ops);
    }
    revision = push.revision;
  }
  return { state, revision };
}

test('delegates, staff and backroom receive nothing of the Mesa or written to the Mesa, by any way', { timeout: 60_000 }, async () => {
  const r = await room({ ajustesHistorico: adjustments(-2) });
  try {
    await r.join();
    for (const name of outsiders) assertClean(r.joined[name], name + ' join');
    await r.write();
    await r.command('chair', 'SESSION_ACTION', { action: 'setNombreComite', payload: { nombreComite: 'Renamed' } });
    await settle(300);

    for (const name of outsiders) {
      assertClean(await r.sync(name), name + ' full sync');
      assertClean(await r.get(name), name + ' committee.get');
      assertClean(await r.people[name].ok('committee.join', { comiteId: cid }), name + ' second join');
      assertClean(r.people[name].events, name + ' pushes');
    }
    // The delegation that wrote them does not get them back either: its answer already told it.
    assertClean(r.people.france.pushes('luax-state'), 'the author');

    await r.people.chair.ok('committee.update', { comiteId: cid, datos_json: { nombreComite: 'Imported', paises,
      ajustesHistorico: adjustments(-3), speakingRequests: [{ id: 'q', country: 'France', speechType: 'POINT', details: { tema: 'Me encuentro mal' } }],
      enmiendasPropuestas: [{ id: 'e', paisProponente: 'France', justificacion: 'confidencial' }] } });
    await settle();
    for (const name of outsiders) {
      assert.equal(r.people[name].pushes('luax-state').at(-1).state.nombreComite, 'Imported', name + ' receives the import');
      assertClean(r.people[name].events, name + ' import');
    }
  } finally {
    await r.close();
  }
});

test('chairs, «Mesa privada» (secretariat) and organization receive everything', { timeout: 60_000 }, async () => {
  const r = await room({ ajustesHistorico: adjustments(-2) });
  try {
    await r.join();
    await r.write();
    await settle(300);
    for (const name of ['chair', 'org', 'secretariat']) {
      const views = { push: rebuild(r.people[name], r.joined[name]).state, sync: await r.sync(name), get: await r.get(name) };
      const again = await r.people[name].ok('committee.join', { comiteId: cid });
      views.join = again.sessionState;
      assert.equal(again.speakingRequests.length, 2, name + ' join lists the requests');
      for (const [way, state] of Object.entries(views)) {
        assert.deepEqual(state.speakingRequests.map(item => item.speechType), ['MOTION', 'POINT'], name + ' ' + way + ' requests');
        assert.equal(state.enmiendasPropuestas[0].justificacion, 'confidencial', name + ' ' + way + ' amendments');
      }
      for (const way of ['get', 'join']) {
        assert.deepEqual(views[way].ajustesHistorico, adjustments(-2), name + ' ' + way + ' adjustments');
        assert.equal(views[way].paises[1].mediaNotas, 3.5, name + ' ' + way + ' average');
      }
    }

    // «Mesa privada» resolves what it sees.
    const { speakingRequests: [motion], enmiendasPropuestas: [amendment] } = await r.sync('secretariat');
    await r.command('secretariat', 'PROCESS_SPEAKING_REQUEST', { requestId: motion.id, action: 'accept' });
    await r.command('secretariat', 'SESSION_ACTION', { action: 'eliminar_propuesta_enmienda', payload: { id: amendment.id } });
    await settle(300);
    const seen = rebuild(r.people.spain, r.joined.spain).state;
    assert.equal(seen.mociones.at(-1).tema, 'Moción reservada', 'once accepted, the motion is public');
    assert.deepEqual((await r.sync('chair')).enmiendasPropuestas, []);
  } finally {
    await r.close();
  }
});

test('people who do not see a change still receive its revision, in order and without a re-sync', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    await r.join();
    for (let i = 0; i < 6; i++) {
      await r.write();
      await r.command('chair', 'SESSION_ACTION', { action: 'agregarOrador', payload: { pais: i % 2 ? 'France' : 'Spain' } });
    }
    await settle(400);
    const chair = await r.command('chair', 'REQUEST_FULL_SYNC');
    for (const name of ['spain', 'france', 'staff', 'backroom', 'secretariat', 'org', 'chair']) {
      const copy = rebuild(r.people[name], r.joined[name]);
      assert.equal(copy.revision, chair.revision, name + ' reaches the last revision');
      assert.deepEqual(copy.state.oradoresCola, chair.state.oradoresCola, name + ' has the same list');
      const pushes = r.people[name].pushes('luax-state');
      for (let i = 1; i < pushes.length; i++) assert.equal(pushes[i].from, pushes[i - 1].revision + 1, name + ' receives every revision in order');
    }
  } finally {
    await r.close();
  }
});

test('the adjustments are the room\'s: every chair receives an import and each correction, and no late backup undoes them', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    await r.join();
    await r.people.chair.ok('committee.update', { comiteId: cid, datos_json: { nombreComite: 'P1', paises, ajustesHistorico: adjustments(-2) } });
    const adjust = (name, cambio) => r.command(name, 'SESSION_ACTION', { action: 'ajustarHistorico', payload: { tipo: 'discursosExtra', clave: 'TODOS_es', cambio } });
    await Promise.all([adjust('chair', 1), adjust('secretariat', 1), adjust('org', 3)]);
    await r.people.chair.ok('committee.update', { comiteId: cid, backupOnly: true, datos_json: { ajustesHistorico: adjustments(7) } });
    // An import that brings none leaves them as they are.
    await r.people.org.ok('committee.update', { comiteId: cid, datos_json: { nombreComite: 'P1', paises } });
    await settle(300);
    const expected = { discursosExtra: { TODOS_es: 3 }, tiempoExtra: { TODOS_es: -20 } };
    for (const name of ['chair', 'secretariat', 'org']) {
      assert.deepEqual(rebuild(r.people[name], r.joined[name]).state.ajustesHistorico, expected, name + ' pushes');
      assert.deepEqual((await r.sync(name)).ajustesHistorico, expected, name + ' full sync');
    }
    for (const name of outsiders) {
      assertClean(r.people[name].events, name + ' pushes');
      await assert.rejects(adjust(name, 1), name + ' may not correct them');
    }
    // Read back from the database.
    await r.server.server.live.settle(cid);
    r.server.server.live.drop(cid);
    assert.deepEqual((await r.get('chair')).ajustesHistorico, expected);
  } finally {
    await r.close();
  }
});

test('a committee stored with the scores in its public state stops showing them, and its chairs keep them', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    // As the previous versions stored it: the same data in both columns, the public one older.
    await r.server.db.query('UPDATE comites SET estado_debate=$2, private_state=private_state || $3 WHERE id=$1', [cid,
      { version: 2, state: { nombreComite: 'Old', paises, ajustesHistorico: adjustments(-2) } }, { ajustesHistorico: adjustments(7) }]);
    for (const name of outsiders) assertClean(await r.get(name), name + ' before anyone enters');
    assert.deepEqual((await r.get('chair')).ajustesHistorico, adjustments(7));
    await r.join();
    for (const name of outsiders) {
      assert.ok(!/ajustesHistorico|mediaNotas/.test(JSON.stringify(r.joined[name])), name + ' join');
    }
    for (const name of ['chair', 'secretariat']) {
      assert.deepEqual(r.joined[name].sessionState.ajustesHistorico, adjustments(7));
      assert.equal(r.joined[name].sessionState.paises[1].mediaNotas, 3.5);
    }
    // The next change stores the public state without them.
    await r.command('chair', 'SESSION_ACTION', { action: 'setNombreComite', payload: { nombreComite: 'New' } });
    await r.server.server.live.settle(cid);
    const row = (await r.server.db.query('SELECT estado_debate, private_state FROM comites WHERE id=$1', [cid])).rows[0];
    assert.equal(row.estado_debate.state.nombreComite, 'New');
    assert.ok(!/ajustesHistorico|mediaNotas/.test(JSON.stringify(row.estado_debate)));
    assert.deepEqual(row.private_state.ajustesHistorico, adjustments(7));
  } finally {
    await r.close();
  }
});
