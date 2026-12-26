// An import (committee.update with datos_json) while the room is opening: it goes through the room
// the server holds, so the state being loaded at that moment never replaces it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');

test('an import made while the room is opening is kept, and the room shows it', { timeout: 60_000 }, async () => {
  const server = await startServer();
  const { db } = server;
  const clients = [];
  const query = db.query.bind(db);
  try {
    const registered = await server.post('/conferencias/registro', { id: 'imp', nombre: 'Import', pin_admin: 'import-org-pin' });
    const org = await server.connect(registered.data.token);
    clients.push(org);
    await org.ok('committee.create', { id: 'i1', nombre: 'I1', datos_json: { nombreComite: 'Old', paises: [{ id: 'fr', nombre: 'France' }] } });
    const chair = await server.connect((await org.ok('committee.session', { comiteId: 'i1', role: 'chair' })).token);
    clients.push(chair);

    // The room has read its stored state and is still opening when the import arrives.
    let open;
    const gate = new Promise(resolve => { open = resolve; });
    let reading;
    const read = new Promise(resolve => { reading = resolve; });
    db.query = async (sql, params) => {
      const result = await query(sql, params);
      if (sql.includes('AS chair_only') && reading) {
        reading();
        reading = null;
        await gate;
      }
      return result;
    };
    const joining = chair.ok('committee.join', { comiteId: 'i1' });
    await read;
    const importing = org.ok('committee.update', { comiteId: 'i1',
      datos_json: { nombreComite: 'Imported', paises: [{ id: 'es', nombre: 'Spain' }], registroIntervenciones: [{ id: 'r1', pais: 'Spain' }] } });
    await settle(200);
    open();
    await Promise.all([joining, importing]);

    const act = (action, payload) => chair.ok('committee.command', { comiteId: 'i1', type: 'SESSION_ACTION', payload: { action, payload } });
    await act('agregarPais', { pais: { id: 'it', nombre: 'Italy' } });
    const { state } = await chair.ok('committee.command', { comiteId: 'i1', type: 'REQUEST_FULL_SYNC', payload: {} });
    assert.equal(state.nombreComite, 'Imported');
    assert.deepEqual(state.paises.map(pais => pais.nombre), ['Spain', 'Italy']);
    assert.deepEqual(state.registroIntervenciones.map(item => item.id), ['r1']);
    await server.server.live.settle('i1');
    const stored = (await query("SELECT estado_debate->'state' AS state FROM comites WHERE id='i1'")).rows[0].state;
    assert.equal(stored.nombreComite, 'Imported');
  } finally {
    clients.forEach(client => client.close());
    await server.close();
  }
});

test('delegations an organizer adds join the list without touching the roll call', { timeout: 60_000 }, async () => {
  const server = await startServer();
  const clients = [];
  try {
    const registered = await server.post('/conferencias/registro', { id: 'add', nombre: 'Add', pin_admin: 'add-org-pin' });
    const org = await server.connect(registered.data.token);
    clients.push(org);
    await org.ok('committee.create', { id: 'c1', nombre: 'C1', datos_json: { paises: [{ id: 'fr', nombre: 'France' }] } });
    const chair = await server.connect((await org.ok('committee.session', { comiteId: 'c1', role: 'chair' })).token);
    clients.push(chair);
    await chair.ok('committee.join', { comiteId: 'c1' });
    await chair.ok('committee.command', { comiteId: 'c1', type: 'SESSION_ACTION', payload: { action: 'cambiarEstatusPais', payload: { id: 'fr', nuevoEstatus: 'Presente' } } });

    const add = paises => org.rpc('committee.addCountries', { comiteId: 'c1', paises });
    assert.equal((await add([{ nombre: 'Kenya', bandera: 'ke' }, { nombre: ' france ' }, { nombre: 'Chile' }, { nombre: 'KENYA' }])).data.added, 2);
    assert.equal((await add([{ nombre: 'Kenya' }])).data.added, 0);
    assert.equal((await add([])).status, 400);
    assert.equal((await add([{ nombre: '' }])).status, 400);

    const { state } = await chair.ok('committee.command', { comiteId: 'c1', type: 'REQUEST_FULL_SYNC', payload: {} });
    assert.deepEqual(state.paises.map(pais => [pais.nombre, pais.estatus]), [['France', 'Presente'], ['Kenya', 'Ausente'], ['Chile', 'Ausente']]);
    assert.equal(new Set(state.paises.map(pais => pais.id)).size, 3);
    assert.equal((await chair.rpc('committee.addCountries', { comiteId: 'c1', paises: [{ nombre: 'Peru' }] })).status, 403);
  } finally {
    clients.forEach(client => client.close());
    await server.close();
  }
});
