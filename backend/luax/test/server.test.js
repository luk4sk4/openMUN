const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const { env, startServer } = require('./support/harness');

test('startup rejects an outdated database and a non-loopback host', async () => {
  const db = { query: async () => ({ rows: [{ version: 1 }] }) };
  assert.throws(() => createServer(db, { ...env, HOST: '0.0.0.0' }), /127.0.0.1/);
  await assert.rejects(createServer(db, env).start(0), /schema version/);
});

test('every API answer carries HSTS, a closed CSP and nosniff, refusals and errors included', async () => {
  const server = await startServer();
  try {
    const answers = [await fetch(server.base + '/readyz'), await fetch(server.base + '/api/nothing-here'),
      await fetch(server.base + '/api/acceso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' }),
      await fetch(server.base + '/readyz', { headers: { Origin: 'https://evil.example' } })];
    assert.deepEqual(answers.map(answer => answer.status), [200, 404, 400, 403]);
    for (const answer of answers) {
      // The API host is not covered by the web app's HSTS (another name), so it sends its own.
      assert.equal(answer.headers.get('strict-transport-security'), 'max-age=31536000; includeSubDomains');
      assert.equal(answer.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
      assert.equal(answer.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(answer.headers.get('access-control-allow-origin'), null);
    }
  } finally {
    await server.close();
  }
});

test('HTTP is limited to sign-in and history backups', async () => {
  const server = await startServer();
  try {
    const registered = await server.post('/conferencias/registro', { id: 'conf', nombre: 'Conf', pin_admin: 'org-pin-1' });
    assert.equal(registered.status, 201);
    for (const [method, path] of [['GET', '/conferencias/conf/resumen'], ['POST', '/conferencias/conf/comites'],
      ['PATCH', '/conferencias/conf'], ['GET', '/conferencias/conf/avisos'], ['GET', '/conferencias/conf/checklist'],
      ['POST', '/notas'], ['POST', '/conferencias/conf/sesiones']]) {
      const response = await fetch(server.base + '/api' + path, { method,
        headers: { Authorization: 'Bearer ' + registered.data.token, 'Content-Type': 'application/json' }, body: method === 'GET' ? undefined : '{}' });
      assert.equal(response.status, 404, method + ' ' + path);
    }
    const foreign = await fetch(server.base + '/readyz', { headers: { Origin: 'https://evil.test' } });
    assert.equal(foreign.status, 403);
    assert.deepEqual(await (await fetch(server.base + '/readyz')).json(), { ready: true });
  } finally {
    await server.close();
  }
});

test('history backups round-trip for the organization only', async () => {
  const server = await startServer();
  try {
    const org = await server.post('/conferencias/registro', { id: 'conf', nombre: 'Conf', pin_admin: 'org-pin-1' });
    const client = await server.connect(org.data.token);
    await client.ok('committee.create', { id: 'one', nombre: 'One', pin_mesa: 'chair-pin', datos_json: { paises: [{ nombre: 'Chad' }] } });
    const chair = await server.post('/comites/one/acceso', { pin: 'chair-pin' });
    const chairSocket = await server.connect(chair.data.token);
    await chairSocket.ok('committee.join', { comiteId: 'one' });
    await chairSocket.ok('committee.command', { comiteId: 'one', type: 'SEND_NOTE', payload: { id: 'n1', to: 'ALL', text: 'hello' } });
    const read = token => fetch(server.base + '/api/comites/one/historial-respaldo', { headers: { Authorization: 'Bearer ' + token } });
    assert.equal((await read(chair.data.token)).status, 403);
    const backup = await (await read(org.data.token)).json();
    assert.equal(backup.mensajes.length, 1);
    assert.equal(backup.mensajes[0].emisor_id, 'chair:one');
    const restore = await server.post('/comites/one/historial-respaldo', { mensajes: backup.mensajes }, org.data.token);
    assert.deepEqual(restore.data, { importados: 0 }, 'restoring the same backup is idempotent');
    client.close();
    chairSocket.close();
  } finally {
    await server.close();
  }
});

test('behind the local proxy each address has its own budget of failed PINs', async () => {
  for (const trusted of [true, false]) {
    const server = await startServer({ env: { TRUST_LOCAL_PROXY: String(trusted) } });
    try {
      const org = await server.post('/conferencias/registro', { id: 'conf', nombre: 'Conf', pin_admin: 'org-pin-1' });
      const client = await server.connect(org.data.token);
      await client.ok('committee.create', { id: 'one', nombre: 'One', pin_mesa: 'chair-pin' });
      client.close();
      const from = address => ({ 'X-Forwarded-For': address });
      for (let n = 0; n < 30; n++) {
        assert.equal((await server.post('/comites/one/acceso', { pin: 'wrong-pin' }, undefined, from('203.0.113.7'))).status, 401);
      }
      assert.equal((await server.post('/comites/one/acceso', { pin: 'chair-pin' }, undefined, from('203.0.113.7'))).status, 429);
      const other = await server.post('/comites/one/acceso', { pin: 'chair-pin' }, undefined, from('198.51.100.9'));
      // Without TRUST_LOCAL_PROXY everyone is 127.0.0.1, so the guesser locks out the second person.
      assert.equal(other.status, trusted ? 200 : 429, 'trusted proxy: ' + trusted);
      if (!trusted) assert.match(other.data.error, /Espera un minuto/);
    } finally {
      await server.close();
    }
  }
});

test('a flood of anonymous sign-ins never signs out the people in the room', async () => {
  const server = await startServer({ sessionLimit: 6 });
  try {
    const org = await server.post('/conferencias/registro', { id: 'open', nombre: 'Open', pin_admin: 'org-pin-1' });
    const orgSocket = await server.connect(org.data.token);
    await orgSocket.ok('committee.create', { id: 'one', nombre: 'One', datos_json: { paises: [{ nombre: 'Chad' }] } });
    const delegate = await server.post('/comites/one/participantes', { role: 'delegate' });
    const delegateSocket = await server.connect(delegate.data.token);
    // No access PIN: anyone can open delegate sessions, far more than the store holds.
    for (let n = 0; n < 20; n++) assert.equal((await server.post('/comites/one/participantes', { role: 'delegate' })).status, 200);
    assert.ok(server.server.sessions.size <= 6);
    assert.equal(orgSocket.socket.connected, true);
    assert.equal(delegateSocket.socket.connected, true, 'a connected delegate keeps its session');
    await delegateSocket.ok('committee.join', { comiteId: 'one' });
    await orgSocket.ok('conference.summary', {});
    orgSocket.close();
    delegateSocket.close();
  } finally {
    await server.close();
  }
});

test('new PINs have a minimum length, old ones keep working, and only the organization changes a chair PIN', async () => {
  const { hashPin } = require('../src/services/auth');
  const server = await startServer();
  try {
    const short = await server.post('/conferencias/registro', { id: 'pins', nombre: 'Pins', pin_admin: '1234567' });
    assert.deepEqual([short.status, short.data.error], [400, 'El PIN de organización debe tener al menos 8 caracteres']);
    const org = await server.post('/conferencias/registro', { id: 'pins', nombre: 'Pins', pin_admin: '12345678' });
    assert.equal(org.status, 201);
    const client = await server.connect(org.data.token);
    const refused = await client.rpc('committee.create', { id: 'one', nombre: 'One', pin_mesa: '12345' });
    assert.deepEqual([refused.status, refused.error], [400, 'El PIN de Mesa debe tener al menos 6 caracteres']);
    await client.ok('committee.create', { id: 'one', nombre: 'One', pin_mesa: '123456' });
    assert.equal((await client.rpc('conference.update', { nuevo_pin_admin: 'short' })).error, 'El PIN de organización debe tener al menos 8 caracteres');
    assert.equal((await client.rpc('committee.update', { comiteId: 'one', pin_mesa: '1234' })).status, 400);

    // A chair can edit the committee but not hand out a new chair PIN.
    const chair = await server.post('/comites/one/acceso', { pin: '123456' });
    const chairSocket = await server.connect(chair.data.token);
    await chairSocket.ok('committee.update', { comiteId: 'one', topico_actual: 'Water' });
    const taken = await chairSocket.rpc('committee.update', { comiteId: 'one', pin_mesa: 'chair-made-pin' });
    assert.deepEqual([taken.status, taken.error], [403, 'Solo la organización puede cambiar el PIN de Mesa']);
    assert.equal((await server.post('/comites/one/acceso', { pin: '123456' })).status, 200, 'the PIN did not change');
    const signedOut = new Promise(resolve => chairSocket.socket.once('disconnect', resolve));
    await client.ok('committee.update', { comiteId: 'one', pin_mesa: 'new-chair-pin' });
    await signedOut;
    assert.equal((await server.post('/comites/one/acceso', { pin: 'new-chair-pin' })).status, 200);

    // A PIN stored before the rule still opens its committee.
    await server.db.query('UPDATE comites SET pin_mesa=$1 WHERE id=$2', [await hashPin('0042'), 'one']);
    assert.equal((await server.post('/comites/one/acceso', { pin: '0042' })).status, 200);
    client.close();
  } finally {
    await server.close();
  }
});

test('entering without the PIN the conference asks for says so, and is not a failed attempt', async () => {
  const server = await startServer();
  try {
    const org = await server.connect((await server.post('/conferencias/registro', { id: 'pin-conf', nombre: 'P', pin_admin: 'org-pin-1', pin_acceso: 'access-1' })).data.token);
    await org.ok('committee.create', { id: 'pin-c1', nombre: 'C1' });
    const enter = body => server.post('/comites/pin-c1/participantes', { role: 'delegate', ...body });
    // A whole room scanning the QR, more than the failures one address may have.
    for (let n = 0; n < 40; n++) {
      const refused = await enter(n % 2 ? {} : { password: '  ' });
      assert.deepEqual([refused.status, refused.data.error], [400, 'Esta conferencia pide un PIN de acceso']);
    }
    assert.equal((await enter({ password: 'wrong' })).status, 401);
    assert.equal((await enter({ password: 'x'.repeat(5000) })).status, 401);
    assert.equal((await enter({ password: ' access-1 ' })).status, 200);
    org.close();
  } finally { await server.close(); }
});

test('a quick room creates its conference and its committee together or not at all', async () => {
  const server = await startServer();
  try {
    const room = { id: 'abc123', nombre: 'Sala rápida', pin_mesa: 'mesa-123', datos_json: { paises: [{ nombre: 'Chad' }], notes: ['mesa only'] } };
    const created = await server.post('/conferencias/registro', { id: 'sala-abc123', nombre: 'Sala', pin_admin: 'sala-org-pin', comite: room });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.comiteId, 'abc123');
    assert.equal(created.data.role, 'org');
    const org = await server.connect(created.data.token);
    const committee = await org.ok('committee.get', { comiteId: 'abc123' });
    assert.deepEqual([committee.nombre, committee.requierePinMesa, committee.datos_json.notes], ['Sala rápida', true, ['mesa only']]);
    assert.equal((await server.post('/comites/abc123/acceso', { pin: 'mesa-123' })).status, 200);
    const delegate = await server.post('/comites/abc123/participantes', { role: 'delegate' });
    const delegateSocket = await server.connect(delegate.data.token);
    assert.deepEqual((await delegateSocket.ok('committee.get', { comiteId: 'abc123' })).datos_json, { paises: [{ nombre: 'Chad' }] });
    delegateSocket.close();
    org.close();

    // Going Online in the middle of a debate: the clock goes on and the committee stays in its mode.
    const clock = { modo: 'GSL', corriendo: true, segundosRestantes: 73, tiempoInicial: 90, timestamp: 1 };
    const live = await server.post('/conferencias/registro', { id: 'sala-reloj', nombre: 'Sala', pin_admin: 'sala-org-pin',
      comite: { id: 'reloj', nombre: 'Reloj', datos_json: { tipoSesion: 'informal', relojDebateState: clock } } });
    const orgClock = await server.connect(live.data.token);
    const saved = await orgClock.ok('committee.get', { comiteId: 'reloj' });
    assert.deepEqual([saved.tipo_sesion, saved.datos_json.tipoSesion, saved.datos_json.relojDebateState.segundosRestantes], ['informal', 'informal', 73]);
    assert.ok(Math.abs(Date.now() - saved.datos_json.relojDebateState.timestamp) < 30_000, 'counted from now, in the server\'s time');
    orgClock.close();

    // The room code is taken: nothing is created, not even the conference.
    const taken = await server.post('/conferencias/registro', { id: 'sala-other', nombre: 'Sala', pin_admin: 'sala-org-pin', comite: { ...room } });
    assert.deepEqual([taken.status, taken.data.error], [409, 'Ese código de sala ya está en uso']);
    const badPin = await server.post('/conferencias/registro', { id: 'sala-other', nombre: 'Sala', pin_admin: 'sala-org-pin',
      comite: { id: 'other', nombre: 'Other', pin_mesa: '123' } });
    assert.deepEqual([badPin.status, badPin.data.error], [400, 'El PIN de Mesa debe tener al menos 6 caracteres']);
    assert.equal((await server.db.query("SELECT 1 FROM conferencias WHERE id='sala-other'")).rows.length, 0, 'no orphan conference');
    // The two-step flow still works, and a taken conference code says so.
    const plain = await server.post('/conferencias/registro', { id: 'sala-other', nombre: 'Sala', pin_admin: 'sala-org-pin' });
    assert.equal(plain.status, 201);
    assert.equal(plain.data.comiteId, undefined);
    const again = await server.post('/conferencias/registro', { id: 'sala-other', nombre: 'Sala', pin_admin: 'sala-org-pin' });
    assert.deepEqual([again.status, again.data.error], [409, 'Ese código de conferencia ya está en uso']);
  } finally {
    await server.close();
  }
});
