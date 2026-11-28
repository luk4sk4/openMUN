// The Supabase import (scripts/import-supabase.js) against a synthetic export: what it keeps, what it
// skips, that a second pass is harmless, and that imported accounts sign in with their old password.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const { startServer } = require('./support/harness');
const { importSupabase, readExport, parseArguments } = require('../scripts/import-supabase');

const ids = {
  madrid: '1f0e4c52-8a7b-4c1d-9e2f-3a4b5c6d7e8f',
  sevilla: '2a1b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
  noname: '3b2c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e',
  later: '4c3d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e7f',
  clash: '5d4e6f7a-8b9c-4d0e-9f2a-3b4c5d6e7f8a'
};
const hash = password => bcrypt.hashSync(password, 4);

function sampleExport() {
  return {
    exportado_en: '2026-12-01T09:00:00Z',
    users: [
      { id: ids.madrid, email: 'mun-madrid-2026@internal.app', encrypted_password: hash('clave madrid'), created_at: '2026-03-01T10:00:00Z' },
      { id: ids.sevilla, email: 'modelo-onu-sevilla@internal.app', encrypted_password: hash('clave sevilla'), created_at: '2026-04-01T10:00:00Z' },
      { id: ids.noname, email: 'sin-nombre@internal.app', encrypted_password: hash('clave sin nombre'), created_at: '2026-05-01T10:00:00Z' },
      // Left out: the WS1 proxy test user, a real e-mail, a user without a usable hash, a deleted user.
      { id: '6e5f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8a9b', email: 'ws1-prueba-proxy-mx0gtykv@internal.app', encrypted_password: hash('x'), created_at: '2026-11-28T10:00:00Z' },
      { id: '7f6a8b9c-0d1e-4f2a-9b4c-5d6e7f8a9b0c', email: 'someone@example.com', encrypted_password: hash('x') },
      { id: '8a7b9c0d-1e2f-4a3b-8c5d-6e7f8a9b0c1d', email: 'sin-clave@internal.app', encrypted_password: '' },
      { id: '9b8c0d1e-2f3a-4b4c-9d6e-7f8a9b0c1d2e', email: 'borrada@internal.app', encrypted_password: hash('x'), deleted_at: '2026-06-01T00:00:00Z' }
    ],
    conferences: [
      { id: ids.madrid, name: 'MUN Madrid 2026' },
      { id: ids.sevilla, name: 'Modelo ONU Sevilla' }
    ],
    committees: [
      { id: 'a0000000-0000-4000-8000-000000000001', conference_id: ids.madrid, name: 'AGNU', data: { nombreComite: 'AGNU', paises: [{ nombre: 'Francia' }] }, updated_at: '2026-11-20T10:00:00Z' },
      { id: 'a0000000-0000-4000-8000-000000000002', conference_id: ids.madrid, name: 'Consejo de Seguridad', data: { nombreComite: 'CS' }, updated_at: '2026-11-21T10:00:00Z' },
      { id: 'a0000000-0000-4000-8000-000000000003', conference_id: ids.sevilla, name: 'UNESCO', data: { nombreComite: 'UNESCO' }, updated_at: '2026-10-01T10:00:00Z' },
      // Left out: a committee of no imported account, one whose data is not an object, one PostgreSQL cannot store.
      { id: 'a0000000-0000-4000-8000-000000000004', conference_id: '6e5f7a8b-9c0d-4e1f-8a3b-4c5d6e7f8a9b', name: 'Huérfano', data: {} },
      { id: 'a0000000-0000-4000-8000-000000000005', conference_id: ids.sevilla, name: 'Lista', data: [1, 2] },
      { id: 'a0000000-0000-4000-8000-000000000006', conference_id: ids.sevilla, name: 'Nulo', data: { texto: 'a\u0000b' }, updated_at: '2026-10-02T10:00:00Z' }
    ]
  };
}

const exclude = ['ws1-prueba-proxy-mx0gtykv@internal.app'];

test('a Supabase export becomes cloud accounts and saves; a second pass changes only what is newer', { timeout: 120_000 }, async () => {
  const server = await startServer();
  try {
    const dry = await importSupabase(server.db, sampleExport(), { exclude, dryRun: true });
    assert.equal(dry.cuentas.nuevas, 3);
    assert.equal((await server.db.query('SELECT count(*)::int AS n FROM cuentas_nube')).rows[0].n, 0, 'a dry run writes nothing');

    const first = await importSupabase(server.db, sampleExport(), { exclude });
    assert.deepEqual(first, {
      cuentas: { nuevas: 3, yaEstaban: 0, conflictos: 0, omitidas: 4 },
      comites: { nuevos: 3, actualizados: 0, sinCambios: 0, anteriores: 0, omitidos: 3 }
    });
    const accounts = (await server.db.query('SELECT id,clave,nombre,password_hash,ultimo_cambio FROM cuentas_nube ORDER BY clave')).rows;
    assert.deepEqual(accounts.map(row => [row.clave, row.nombre]), [
      ['modelo-onu-sevilla', 'Modelo ONU Sevilla'], ['mun-madrid-2026', 'MUN Madrid 2026'], ['sin-nombre', 'sin-nombre']]);
    assert.ok(accounts.every(row => row.password_hash.startsWith('$2')), 'hashes stay bcrypt until each first sign-in');
    assert.equal(new Date(accounts[1].ultimo_cambio).toISOString(), '2026-11-21T10:00:00.000Z', 'activity counts from the last save');

    // Signing in with the Supabase password, as people typed it there.
    const login = await server.post('/nube/acceso', { nombre: 'MUN Madrid 2026', password: 'clave madrid' });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    assert.equal(login.data.accountId, ids.madrid);
    const madrid = await server.connect(login.data.token);
    const listed = (await madrid.ok('cloud.list', {})).comites;
    assert.deepEqual(listed.map(row => row.nombre), ['Consejo de Seguridad', 'AGNU']);
    assert.deepEqual((await madrid.ok('cloud.load', { id: 'a0000000-0000-4000-8000-000000000001' })).datos,
      { nombreComite: 'AGNU', paises: [{ nombre: 'Francia' }] }, 'ids and data are kept');

    // The same export again: nothing changes.
    const again = await importSupabase(server.db, sampleExport(), { exclude });
    assert.deepEqual(again, {
      cuentas: { nuevas: 0, yaEstaban: 3, conflictos: 0, omitidas: 4 },
      comites: { nuevos: 0, actualizados: 0, sinCambios: 3, anteriores: 0, omitidos: 3 }
    });
    assert.match((await server.db.query('SELECT password_hash FROM cuentas_nube WHERE id=$1', [ids.madrid])).rows[0].password_hash,
      /^scrypt:/, 'a repeated import keeps the rewritten hash');

    // After the switch: a newer save here, and an old browser that kept saving to Supabase.
    const switched = new Date(Date.now() - 3_600_000).toISOString();
    const savedThereBefore = new Date(Date.now() - 60_000).toISOString();
    await madrid.ok('cloud.save', { nombre: 'AGNU', datos: { nombreComite: 'AGNU guardado aquí' } });
    await server.post('/nube/registro', { nombre: 'Conferencia Tardía', password: 'clave-de-aqui' });
    const second = sampleExport();
    second.users.push(
      { id: ids.later, email: 'nueva-en-supabase@internal.app', encrypted_password: hash('clave nueva'), created_at: '2026-12-02T10:00:00Z' },
      { id: ids.clash, email: 'conferencia-tardia@internal.app', encrypted_password: hash('otra'), created_at: '2026-12-02T11:00:00Z' });
    second.committees[0].updated_at = savedThereBefore; // after the switch, but older than the save made here
    second.committees[0].data = { nombreComite: 'AGNU desde Supabase' };
    second.committees[1].updated_at = '2099-01-01T00:00:00Z'; // newer than anything here
    second.committees[1].data = { nombreComite: 'CS desde Supabase' };
    second.committees.push({ id: 'a0000000-0000-4000-8000-000000000007', conference_id: ids.later, name: 'OMS',
      data: { nombreComite: 'OMS' }, updated_at: savedThereBefore });
    const since = await importSupabase(server.db, second, { exclude, since: switched });
    assert.deepEqual(since, {
      cuentas: { nuevas: 1, yaEstaban: 3, conflictos: 1, omitidas: 4 },
      comites: { nuevos: 1, actualizados: 1, sinCambios: 1, anteriores: 2, omitidos: 2 }
    }, 'UNESCO and the unstorable save predate the switch; the orphan and the list are skipped');
    const byName = Object.fromEntries((await madrid.ok('cloud.list', {})).comites.map(row => [row.nombre, row.id]));
    assert.equal((await madrid.ok('cloud.load', { id: byName.AGNU })).datos.nombreComite, 'AGNU guardado aquí', 'a newer save here wins');
    assert.equal((await madrid.ok('cloud.load', { id: byName['Consejo de Seguridad'] })).datos.nombreComite, 'CS desde Supabase');
    assert.equal((await server.post('/nube/acceso', { nombre: 'Conferencia Tardía', password: 'clave-de-aqui' })).status, 200,
      'a name taken here keeps its own account');
    assert.equal((await server.post('/nube/acceso', { nombre: 'nueva en supabase', password: 'clave nueva' })).status, 200);
    madrid.close();
  } finally {
    await server.close();
  }
});

test('the importer reads what the Supabase SQL editor downloads and checks its arguments', () => {
  const data = sampleExport();
  assert.equal(readExport([{ export: data }]).users.length, data.users.length);
  assert.equal(readExport([{ export: JSON.stringify(data) }]).committees.length, data.committees.length);
  assert.throws(() => readExport({ users: [] }), /users, conferences and committees/);
  assert.deepEqual(parseArguments(['dump.json', '--since', '2026-12-01T10:00:00Z', '--exclude', 'a@internal.app', '--dry-run']),
    { file: 'dump.json', since: '2026-12-01T10:00:00Z', exclude: ['a@internal.app'], dryRun: true });
  assert.throws(() => parseArguments([]), /Usage/);
  assert.throws(() => parseArguments(['dump.json', '--since', 'yesterday']), /Invalid date/);
  assert.throws(() => parseArguments(['dump.json', '--force']), /Unknown argument/);
});
