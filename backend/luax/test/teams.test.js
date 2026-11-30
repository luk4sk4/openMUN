// Faculty advisors and teams: a faculty profile signs in with its personal code straight into its
// own team's performance, and nothing of another team or of the committees' private data leaves.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./support/harness');

async function conference() {
  const server = await startServer({ limits: { rate: 10_000, burst: 10_000 } });
  const registered = await server.post('/conferencias/registro', { id: 'tm', nombre: 'Teams', pin_admin: 'teams-org-pin' });
  const org = await server.connect(registered.data.token);
  await org.ok('committee.create', { id: 't1', nombre: 'T1', datos_json: {
    paises: [
      { id: 'fr', nombre: 'France', equipo: 'Blue School', delegado: 'Ana' },
      { id: 'es', nombre: 'Spain', equipo: 'Red School' },
      { id: 'it', nombre: 'Italy' }
    ],
    registroIntervenciones: [{ id: 1, pais: 'France', tiempoHablado: 90 }, { id: 2, pais: 'Spain', tiempoHablado: 60 },
      { id: 3, pais: 'Italy', tiempoHablado: 30 }],
    historicoMociones: [{ id: 'm1', proponente: 'France', estado: 'Aprobada' }, { id: 'm2', proponente: 'Spain', estado: 'Aprobada' }],
    notes: ['chair-only note']
  } });
  await org.ok('committee.create', { id: 't2', nombre: 'T2', datos_json: { paises: [{ nombre: 'Peru', equipo: 'Red School' }] } });
  const clients = [org];
  return {
    server, org,
    async connect(token) {
      const client = await server.connect(token);
      clients.push(client);
      return client;
    },
    async close() {
      for (const client of clients) client.close();
      await server.close();
    }
  };
}

test('faculty profiles need a team and no committee; only delegations and faculty carry a team', { timeout: 60_000 }, async () => {
  const c = await conference();
  try {
    const refused = async (perfil, message) => {
      const result = await c.org.rpc('profiles.create', perfil);
      assert.equal(result.status, 400, message + ': ' + JSON.stringify(result));
    };
    await refused({ rol: 'faculty', nombre: 'No team' }, 'a faculty needs a team');
    await refused({ rol: 'faculty', nombre: 'In a committee', equipo: 'Blue School', comiteId: 't1' }, 'a faculty has no committee');
    await refused({ rol: 'faculty', nombre: 'With country', equipo: 'Blue School', pais: 'France' }, 'a faculty has no country');
    await refused({ rol: 'staff', nombre: 'Staff', equipo: 'Blue School' }, 'staff carries no team');
    await refused({ rol: 'faculty', nombre: 'Long', equipo: 'x'.repeat(129) }, 'a team name has at most 128 characters');

    const { perfil } = await c.org.ok('profiles.create', { rol: 'delegate', nombre: 'Luca', comiteId: 't1', pais: 'Italy', equipo: ' Blue School ' });
    assert.equal(perfil.equipo, 'Blue School');
    const edited = (await c.org.ok('profiles.update', { id: perfil.id, equipo: null })).perfil;
    assert.equal(edited.equipo, null);
    assert.equal((await c.org.ok('profiles.list', {})).perfiles.find(item => item.id === perfil.id).equipo, null);
  } finally {
    await c.close();
  }
});

test('a faculty code opens only its own team, read again on every request', { timeout: 60_000 }, async () => {
  const c = await conference();
  try {
    const { perfiles } = await c.org.ok('profiles.import', { perfiles: [
      { rol: 'faculty', nombre: 'Prof Blue', equipo: 'blue school' },
      // A profile's team counts before the committee's list: Italy has none there.
      { rol: 'delegate', nombre: 'Luca', comiteId: 't1', pais: 'Italy', equipo: 'Blue School' }
    ] });
    const login = await c.server.post('/acceso', { codigo: perfiles[0].codigo });
    assert.equal(login.status, 200);
    assert.equal(login.data.role, 'faculty');
    assert.equal(login.data.committeeId, null);
    const faculty = await c.connect(login.data.token);

    // It cannot ask for another team, nor enter or read a committee.
    const own = await faculty.ok('teams.performance', { equipo: 'Red School' });
    assert.equal(own.equipo, 'blue school');
    assert.deepEqual(own.comites.map(committee => committee.id), ['t1']);
    const [t1] = own.comites;
    assert.deepEqual(t1.datos_json.paises.map(country => [country.nombre, country.equipo, country.delegado ?? null]),
      [['France', 'Blue School', 'Ana'], ['Italy', 'Blue School', 'Luca']]);
    assert.deepEqual(t1.datos_json.registroIntervenciones.map(item => item.pais).sort(), ['France', 'Italy']);
    assert.deepEqual(t1.datos_json.historicoMociones.map(item => item.id), ['m1']);
    assert.equal(JSON.stringify(own).includes('chair-only note'), false, 'chair notes never leave');
    assert.equal(JSON.stringify(own).includes('Spain'), false, 'other teams never leave');
    for (const action of ['committee.get', 'committee.join']) {
      assert.equal((await faculty.rpc(action, { comiteId: 't1' })).status, 403, action);
    }
    assert.equal((await faculty.rpc('profiles.list', {})).status, 403);

    // The organization moves the faculty to another team: the next request already shows it.
    await c.org.ok('profiles.update', { id: perfiles[0].id, equipo: 'Red School' });
    const moved = await faculty.ok('teams.performance', {});
    assert.deepEqual(moved.comites.map(committee => [committee.id, committee.datos_json.paises.map(country => country.nombre)]),
      [['t1', ['Spain']], ['t2', ['Peru']]]);

    // The organization reads any team, or every delegation with none named.
    assert.deepEqual((await c.org.ok('teams.performance', { equipo: 'BLUE SCHOOL' })).comites[0].datos_json.paises.map(country => country.nombre),
      ['France', 'Italy']);
    assert.equal((await c.org.ok('teams.performance', {})).comites.reduce((total, committee) => total + committee.datos_json.paises.length, 0), 4);

    // A revoked faculty is signed out and its code stops working.
    const closed = new Promise(resolve => faculty.socket.once('disconnect', resolve));
    await c.org.ok('profiles.revoke', { id: perfiles[0].id });
    await closed;
    assert.equal((await c.server.post('/acceso', { codigo: perfiles[0].codigo })).status, 401);
  } finally {
    await c.close();
  }
});
