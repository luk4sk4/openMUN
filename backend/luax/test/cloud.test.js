// Cloud saves ("Guardar en la nube"), moved from Supabase: accounts, their sessions, and the saved
// committees. Who may reach these actions is checked in security.test.js.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { startServer, settle } = require('./support/harness');
const { createTestDatabase } = require('./support/database');
const { accountKey, limits } = require('../src/services/cloud');
const { cleanup } = require('../src/db/cleanup');

const session = (overrides = {}) => ({ paises: [{ id: 'fr', nombre: 'Francia' }], nombreComite: 'AGNU', ...overrides });

test('account names are reduced exactly as the Supabase accounts were', () => {
  assert.equal(accountKey('MUN Madrid 2026!'), 'mun-madrid-2026');
  assert.equal(accountKey('  Comité de Señales  '), 'comite-de-senales');
  assert.equal(accountKey('--A__B--'), 'a-b');
  assert.equal(accountKey('¿¡!?'), 'conferencia');
});

test('an account registers, saves, lists, loads, replaces and deletes its committees', { timeout: 60_000 }, async () => {
  const server = await startServer();
  try {
    const created = await server.post('/nube/registro', { nombre: 'MUN Madrid 2026', password: 'una-clave-larga' });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.role, 'cloud');
    assert.equal(created.data.name, 'MUN Madrid 2026');
    assert.ok(created.data.expiresAt - Date.now() > 29 * 24 * 60 * 60 * 1000, 'a cloud session lasts 30 days');
    for (const key of ['conferenceId', 'committeeId', 'userId']) assert.equal(key in created.data, false, key);

    const client = await server.connect(created.data.token);
    assert.deepEqual((await client.ok('cloud.list', {})).comites, []);
    assert.deepEqual((await client.ok('cloud.list', {})).limites, { bytes: limits.bytes, comites: limits.committees });
    const first = await client.ok('cloud.save', { nombre: '  AGNU  ', datos: session() });
    assert.equal(first.nombre, 'AGNU');
    assert.ok(first.tamano > 0);
    const second = await client.ok('cloud.save', { nombre: 'Consejo de Seguridad', datos: session({ nombreComite: 'CS' }) });
    let listed = (await client.ok('cloud.list', {})).comites;
    assert.deepEqual(listed.map(row => row.nombre), ['Consejo de Seguridad', 'AGNU'], 'the latest save comes first');
    assert.deepEqual(Object.keys(listed[0]).sort(), ['actualizadoEn', 'id', 'nombre', 'tamano']);

    // Saving under a name already used replaces that save and keeps its id.
    const replaced = await client.ok('cloud.save', { nombre: 'AGNU', datos: session({ nombreComite: 'AGNU 2' }) });
    assert.equal(replaced.id, first.id);
    const loaded = await client.ok('cloud.load', { id: first.id });
    assert.deepEqual(loaded.datos, session({ nombreComite: 'AGNU 2' }));
    assert.equal(loaded.nombre, 'AGNU');

    assert.deepEqual(await client.ok('cloud.delete', { id: second.id }), { eliminado: true });
    assert.deepEqual(await client.ok('cloud.delete', { id: second.id }), { eliminado: false }, 'deleting twice is harmless');
    assert.equal((await client.rpc('cloud.load', { id: second.id })).status, 404);
    listed = (await client.ok('cloud.list', {})).comites;
    assert.deepEqual(listed.map(row => row.id), [first.id]);
    for (const payload of [{ id: 'not-a-uuid' }, {}]) assert.equal((await client.rpc('cloud.load', payload)).status, 400);
    for (const datos of [null, [1, 2], 'text']) {
      assert.equal((await client.rpc('cloud.save', { nombre: 'X', datos })).status, 400, JSON.stringify(datos));
    }
    assert.equal((await client.rpc('cloud.save', { nombre: '   ', datos: session() })).status, 400);
    client.close();
  } finally {
    await server.close();
  }
});

test('signing in uses the same name however it is typed, and refuses wrong passwords and taken names', { timeout: 60_000 }, async () => {
  const server = await startServer();
  try {
    assert.equal((await server.post('/nube/registro', { nombre: 'MUN Madrid 2026!', password: 'una-clave-larga' })).status, 201);
    const again = await server.post('/nube/registro', { nombre: 'mun madrid 2026', password: 'otra-clave-larga' });
    assert.deepEqual(again, { status: 409, data: { error: 'Ya existe una cuenta de conferencia con ese nombre.' } });
    const signedIn = await server.post('/nube/acceso', { nombre: 'mun-MADRID 2026', password: 'una-clave-larga' });
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.data.name, 'MUN Madrid 2026!', 'the name shown is the one registered');
    for (const password of ['una-clave-larga ', 'otra', '', undefined, 'x'.repeat(200)]) {
      const wrong = await server.post('/nube/acceso', { nombre: 'MUN Madrid 2026', password });
      assert.deepEqual(wrong, { status: 401, data: { error: 'Nombre de conferencia o contraseña incorrectos.' } }, String(password));
    }
    assert.equal((await server.post('/nube/acceso', { nombre: 'Nadie', password: 'una-clave-larga' })).status, 401);
    assert.equal((await server.post('/nube/acceso', { password: 'una-clave-larga' })).status, 400);
    const short = await server.post('/nube/registro', { nombre: 'Otra', password: '1234567' });
    assert.deepEqual(short, { status: 400, data: { error: 'La contraseña debe tener al menos 8 caracteres.' } });
    assert.equal((await server.post('/nube/registro', { nombre: 'Otra', password: ' '.repeat(10) })).status, 400);
    // Guessing one account's password stops after 30 failures from one address.
    for (let n = 0; n < 25; n++) await server.post('/nube/acceso', { nombre: 'MUN Madrid 2026', password: 'guess-' + n });
    assert.equal((await server.post('/nube/acceso', { nombre: 'MUN Madrid 2026', password: 'guess' })).status, 429);
  } finally {
    await server.close();
  }
});

test('an account imported from Supabase signs in with its bcrypt hash once, then with scrypt', { timeout: 60_000 }, async () => {
  const server = await startServer();
  try {
    const hash = await bcrypt.hash('clave importada', 10);
    const { rows: [account] } = await server.db.query(`INSERT INTO cuentas_nube(id,clave,nombre,password_hash)
      VALUES('7b0c2f1e-6a51-4c3e-9d0f-0a1b2c3d4e5f','modelo-onu-sevilla','Modelo ONU Sevilla',$1) RETURNING id`, [hash]);
    assert.equal((await server.post('/nube/acceso', { nombre: 'Modelo ONU Sevilla', password: 'otra clave' })).status, 401);
    assert.equal((await server.db.query('SELECT password_hash FROM cuentas_nube WHERE id=$1', [account.id])).rows[0].password_hash, hash,
      'a failed sign-in leaves the imported hash');
    const first = await server.post('/nube/acceso', { nombre: 'modelo onu sevilla', password: 'clave importada' });
    assert.equal(first.status, 200, JSON.stringify(first.data));
    assert.equal(first.data.accountId, account.id);
    const stored = (await server.db.query('SELECT password_hash FROM cuentas_nube WHERE id=$1', [account.id])).rows[0].password_hash;
    assert.match(stored, /^scrypt:[0-9a-f]{32}:[0-9a-f]{64}$/, 'the first sign-in replaces bcrypt with scrypt');
    assert.equal((await server.post('/nube/acceso', { nombre: 'Modelo ONU Sevilla', password: 'clave importada' })).status, 200);
    assert.equal((await server.post('/nube/acceso', { nombre: 'Modelo ONU Sevilla', password: 'clave importada!' })).status, 401);
  } finally {
    await server.close();
  }
});

test('a save over 1.5 MB or past 100 committees is refused with a clear reason', { timeout: 120_000 }, async () => {
  const server = await startServer({ limits: { rate: 10_000, burst: 10_000 } });
  try {
    const { data } = await server.post('/nube/registro', { nombre: 'Grande', password: 'una-clave-larga' });
    const client = await server.connect(data.token);
    const big = await client.rpc('cloud.save', { nombre: 'Grande', datos: { texto: 'x'.repeat(limits.bytes) } });
    assert.equal(big.status, 413);
    assert.match(big.error, /más de 1,5 MB/);
    assert.equal((await client.rpc('cloud.save', { nombre: 'Nulo', datos: { texto: 'a\u0000b' } })).status, 400);
    for (let n = 0; n < limits.committees; n++) await client.ok('cloud.save', { nombre: 'Comité ' + n, datos: session() });
    const full = await client.rpc('cloud.save', { nombre: 'Uno más', datos: session() });
    assert.equal(full.status, 409);
    assert.match(full.error, /100 comités guardados/);
    await client.ok('cloud.save', { nombre: 'Comité 7', datos: session({ nombreComite: 'otra' }) }, 'replacing a save still works when full');
    assert.equal((await client.ok('cloud.list', {})).comites.length, limits.committees);
    client.close();
  } finally {
    await server.close();
  }
});

test('a cloud session survives a restart, is renewed while in use and ends when signing out', { timeout: 60_000 }, async () => {
  const db = await createTestDatabase();
  let server = await startServer({ db });
  try {
    const { data } = await server.post('/nube/registro', { nombre: 'Persistente', password: 'una-clave-larga' });
    let client = await server.connect(data.token);
    const saved = await client.ok('cloud.save', { nombre: 'AGNU', datos: session() });
    client.close();
    await server.close({ keepDatabase: true });
    server = await startServer({ db });
    client = await server.connect(data.token);
    assert.deepEqual((await client.ok('cloud.list', {})).comites.map(row => row.id), [saved.id], 'a restart keeps the account signed in');
    const ended = new Promise(resolve => client.socket.once('disconnect', resolve));
    assert.deepEqual(await client.ok('cloud.signOut', {}), {}, 'the answer arrives before the session ends');
    assert.equal(await ended, 'io server disconnect');
    await assert.rejects(server.connect(data.token), /Sesión inválida/);
    assert.equal((await server.db.query('SELECT count(*)::int AS n FROM sesiones WHERE cuenta_nube_id IS NOT NULL')).rows[0].n, 0);
    const back = await server.post('/nube/acceso', { nombre: 'Persistente', password: 'una-clave-larga' });
    client = await server.connect(back.data.token);
    assert.equal((await client.ok('cloud.list', {})).comites.length, 1, 'signing in again finds the saves');
    client.close();
  } finally {
    await server.close();
  }
  // A short cloud lifetime: a connected device renews the session instead of losing it.
  server = await startServer({ cloudSessionLifetime: 1600 });
  try {
    const { data } = await server.post('/nube/registro', { nombre: 'Renovada', password: 'una-clave-larga' });
    const client = await server.connect(data.token);
    const renewed = await client.waitFor(event => event.event === 'session-renewed', 3000);
    assert.ok(renewed.data.expiresAt > data.expiresAt);
    await settle(1800);
    assert.equal((await client.ok('cloud.list', {})).comites.length, 0, 'still signed in past the first expiry');
    client.close();
  } finally {
    await server.close();
  }
});

test('a cloud save goes a year after its last save; an empty account a year after its last change', { timeout: 60_000 }, async () => {
  const server = await startServer();
  const db = server.db;
  try {
    const kept = await server.post('/nube/registro', { nombre: 'Conferencia activa', password: 'una-clave-larga' });
    const emptied = await server.post('/nube/registro', { nombre: 'Conferencia vacia', password: 'una-clave-larga' });
    const fresh = await server.post('/nube/registro', { nombre: 'Conferencia nueva', password: 'una-clave-larga' });
    const client = await server.connect(kept.data.token);
    const old = await client.ok('cloud.save', { nombre: 'Viejo', datos: session() });
    const recent = await client.ok('cloud.save', { nombre: 'Reciente', datos: session() });
    client.close();
    const other = await server.connect(emptied.data.token);
    const lone = await other.ok('cloud.save', { nombre: 'Unico', datos: session() });
    other.close();

    const yearAgo = "now() - interval '1 year' - interval '1 day'";
    await db.query(`UPDATE comites_nube SET actualizado_en=${yearAgo} WHERE id IN ($1,$2)`, [old.id, lone.id]);
    await db.query(`UPDATE comites_nube SET actualizado_en=now() - interval '11 months' WHERE id=$1`, [recent.id]);
    await db.query(`UPDATE cuentas_nube SET ultimo_cambio=${yearAgo} WHERE id IN ($1,$2)`, [kept.data.accountId, emptied.data.accountId]);

    const result = await cleanup(db);
    assert.equal(result.cloudSaves, 2, 'the two saves untouched for over a year go');
    assert.equal(result.cloudAccounts, 1, 'only the account left with no saves goes');
    const saves = (await db.query('SELECT id FROM comites_nube')).rows.map(row => row.id);
    assert.deepEqual(saves, [recent.id], 'a save changed within the year stays');
    const accounts = (await db.query('SELECT id FROM cuentas_nube ORDER BY nombre')).rows.map(row => row.id);
    assert.deepEqual(accounts.sort(), [kept.data.accountId, fresh.data.accountId].sort(),
      'an account that still holds a save stays, and so does a new empty one');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM sesiones WHERE cuenta_nube_id=$1', [emptied.data.accountId])).rows[0].n, 0,
      'its sessions go with it');
    assert.equal((await server.post('/nube/acceso', { nombre: 'Conferencia vacia', password: 'una-clave-larga' })).status, 401);
  } finally {
    await server.close();
  }
});

test('a save marked as new only never replaces a copy: one of two at once wins, and the reason is clear', { timeout: 120_000 }, async () => {
  const server = await startServer({ limits: { rate: 10_000, burst: 10_000 } });
  try {
    const { data } = await server.post('/nube/registro', { nombre: 'Dos portátiles', password: 'una-clave-larga' });
    const [ana, bea] = [await server.connect(data.token), await server.connect(data.token)];
    const friday = await ana.ok('cloud.save', { nombre: 'AGNU', datos: session({ nombreComite: 'del viernes' }), soloNuevo: true });
    const stamp = async () => (await ana.ok('cloud.list', {})).comites.find(row => row.nombre === 'AGNU').actualizadoEn;
    const before = await stamp();

    const refused = await bea.rpc('cloud.save', { nombre: ' AGNU ', datos: session({ nombreComite: 'del sábado' }), soloNuevo: true });
    assert.equal(refused.status, 409);
    assert.match(refused.error, /^Ya hay una copia/);
    assert.equal((await ana.ok('cloud.load', { id: friday.id })).datos.nombreComite, 'del viernes', 'the copy is as it was');
    assert.equal(await stamp(), before);

    // Two laptops at the same moment: the query decides, not the list each browser has.
    const both = await Promise.all([ana, bea].map((client, n) => client.rpc('cloud.save', { nombre: 'Comité Principal', datos: session({ nombreComite: 'de ' + n }), soloNuevo: true })));
    assert.deepEqual(both.map(answer => answer.status ?? 200).sort(), [200, 409]);
    const winner = both.findIndex(answer => answer.ok);
    assert.equal((await ana.ok('cloud.load', { id: both[winner].data.id })).datos.nombreComite, 'de ' + winner);

    // Without the mark, or with anything that is not true, a save replaces as always: web pages already open.
    for (const soloNuevo of [undefined, false, 'true', 1]) {
      assert.equal((await bea.ok('cloud.save', { nombre: 'AGNU', datos: session(), soloNuevo })).id, friday.id);
    }

    // A full account: a taken name says so, and a free one says that there is no room.
    for (let n = 2; n < limits.committees; n++) await ana.ok('cloud.save', { nombre: 'Comité ' + n, datos: session(), soloNuevo: true });
    assert.match((await ana.rpc('cloud.save', { nombre: 'AGNU', datos: session(), soloNuevo: true })).error, /^Ya hay una copia/);
    assert.match((await ana.rpc('cloud.save', { nombre: 'Uno más', datos: session(), soloNuevo: true })).error, /100 comités guardados/);
    ana.close(); bea.close();
  } finally {
    await server.close();
  }
});
