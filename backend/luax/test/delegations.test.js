// Delegations as the room sees them: a delegate acts only for a delegation still on the list, and
// one delegation is held by one device at a time.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');

async function room() {
  const server = await startServer({ limits: { rate: 10_000, burst: 10_000 } });
  const registered = await server.post('/conferencias/registro', { id: 'del', nombre: 'Del', pin_admin: 'del-org-pin' });
  const org = await server.connect(registered.data.token);
  await org.ok('committee.create', { id: 'd1', nombre: 'D1', datos_json: {
    paises: [{ id: 'fr', nombre: 'France' }, { id: 'es', nombre: 'Spain' }, { id: 'it', nombre: 'Italy' }] } });
  const chair = await server.connect((await org.ok('committee.session', { comiteId: 'd1', role: 'chair' })).token);
  await chair.ok('committee.join', { comiteId: 'd1' });
  const clients = [org, chair];
  const r = {
    server, org, chair,
    // A delegate with the shared access (no PIN in this conference): a new session each time.
    async delegate() {
      const login = await server.post('/comites/d1/participantes', { role: 'delegate' });
      const client = await server.connect(login.data.token);
      client.token = login.data.token;
      clients.push(client);
      return client;
    },
    async reconnect(token) {
      const client = await server.connect(token);
      client.token = token;
      clients.push(client);
      return client;
    },
    act: (action, payload, id) => chair.ok('committee.command', { comiteId: 'd1', type: 'SESSION_ACTION', payload: { action, payload, id } }),
    command: (client, type, payload) => client.rpc('committee.command', { comiteId: 'd1', type, payload }),
    state: async () => (await chair.ok('committee.command', { comiteId: 'd1', type: 'REQUEST_FULL_SYNC', payload: {} })).state,
    async close() {
      for (const client of clients) client.close();
      await server.close();
    }
  };
  return r;
}

test('a delegation renamed, removed or absent cannot vote, and a stale vote round is refused', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const delegate = await r.delegate();
    await delegate.ok('committee.join', { comiteId: 'd1' });
    await delegate.ok('committee.command', { comiteId: 'd1', type: 'SELECT_COUNTRY', payload: { country: 'france' } });
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'favor' })).ok);
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'favor' });

    // The chair renames France: the delegate is told to pick it again instead of voting into the void.
    await r.act('setPaises', { paises: [{ id: 'fr', nombre: 'Francia' }, { id: 'es', nombre: 'Spain' }, { id: 'it', nombre: 'Italy' }] });
    for (const [type, payload] of [['CAST_VOTE', { vote: 'contra' }], ['REQUEST_SPEAKING', { speechType: 'GSL' }],
      ['SUBMIT_AMENDMENT', { textoPropuesto: 'x' }]]) {
      const refused = await r.command(delegate, type, payload);
      assert.deepEqual([refused.status, refused.error], [409, 'Tu delegación ya no está en la lista del comité. Vuelve a elegirla.'], type);
    }
    await delegate.ok('committee.command', { comiteId: 'd1', type: 'SELECT_COUNTRY', payload: { country: 'Francia' } });
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'contra' })).ok);
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'contra' }, 'the vote counts under the delegation');

    // Marked absent: no vote, but it can still ask for the floor.
    await r.act('cambiarEstatusPais', { id: 'fr', nuevoEstatus: 'Ausente' });
    const absent = await r.command(delegate, 'CAST_VOTE', { vote: 'favor' });
    assert.deepEqual([absent.status, absent.error], [409, 'Tu delegación figura como ausente. Pide a la Mesa que registre tu asistencia para votar.']);
    assert.ok((await r.command(delegate, 'REQUEST_SPEAKING', { speechType: 'GSL' })).ok);
    await r.act('cambiarEstatusPais', { id: 'fr', nuevoEstatus: 'Presente y Votando' });

    // The vote was reset while the delegate's screen still showed the old one.
    await r.act('resetearVotacion', {}, 'round-2');
    const ronda = (await r.state()).votacionSesion.ronda;
    assert.equal(ronda, 'round-2');
    const stale = await r.command(delegate, 'CAST_VOTE', { vote: 'favor', ronda: 'round-1' });
    assert.deepEqual([stale.status, stale.error], [409, 'La votación cambió mientras votabas. Vota de nuevo en la votación actual.']);
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'favor', ronda })).ok);
    assert.ok((await r.command(delegate, 'CAST_VOTE', { vote: 'abstencion' })).ok, 'clients without a round keep working');
    assert.deepEqual((await r.state()).votacionSesion.votos, { fr: 'abstencion' });
  } finally {
    await r.close();
  }
});
