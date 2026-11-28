const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer } = require('./support/harness');

const password = 'an-admin-password-for-tests';
const get = (server, path, token) => fetch(server.base + '/api/admin' + path,
  { headers: token ? { Authorization: 'Bearer ' + token } : {} });

test('without ADMIN_PASSWORD the admin panel does not exist', async () => {
  for (const value of [undefined, 'too-short']) {
    const server = await startServer({ env: { ADMIN_PASSWORD: value } });
    try {
      assert.equal((await server.post('/admin/acceso', { password: value })).status, 404);
      assert.equal((await get(server, '/estado')).status, 404);
    } finally {
      await server.close();
    }
  }
});

test('the admin password opens server figures, never table contents', async () => {
  const server = await startServer({ env: { ADMIN_PASSWORD: password } });
  try {
    assert.equal((await get(server, '/estado')).status, 401);
    assert.equal((await get(server, '/estado', 'made-up-token')).status, 401);
    assert.equal((await server.post('/admin/acceso', { password: 'wrong' })).status, 401);
    const org = await server.post('/conferencias/registro', { id: 'conf', nombre: 'Secret name', pin_admin: 'org-pin-1' });
    assert.equal((await get(server, '/estado', org.data.token)).status, 401, 'a conference session is not an admin session');

    const signedIn = await server.post('/admin/acceso', { password });
    assert.equal(signedIn.status, 200);
    const response = await get(server, '/estado', signedIn.data.token);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.equal(body.machine.loadavg.length, 3);
    assert.ok(body.machine.memory.total > 0);
    assert.ok(body.process.memory.rss > 0);
    assert.equal(typeof body.process.cpuPercent, 'number');
    assert.equal(body.database.counts.conferences, 1);
    assert.equal(body.database.counts.sessions, 1);
    const names = body.database.tables.map(table => table.name);
    for (const name of ['conferencias', 'comites', 'mensajes', 'perfiles', 'sesiones', 'documentos']) assert.ok(names.includes(name), name);
    assert.ok(!JSON.stringify(body).includes('Secret name'), 'no row content leaks');

    assert.equal((await server.post('/admin/salir', {}, signedIn.data.token)).status, 200);
    assert.equal((await get(server, '/estado', signedIn.data.token)).status, 401, 'signing out ends the token');
  } finally {
    await server.close();
  }
});

test('wrong admin passwords are limited per address', async () => {
  const server = await startServer({ env: { ADMIN_PASSWORD: password } });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await server.post('/admin/acceso', { password: 'wrong' + i })).status, 401);
    assert.equal((await server.post('/admin/acceso', { password })).status, 429, 'even the right password waits a minute');
  } finally {
    await server.close();
  }
});
