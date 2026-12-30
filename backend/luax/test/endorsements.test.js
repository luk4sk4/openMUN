// Sponsors and signatories of draft resolutions: who may endorse, the committee's minimum, signatures
// arriving together, renamed delegations, grouped notices and the migration.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');
const { createTestDatabase } = require('./support/database');
const { samples, upload } = require('./support/documents');
const { migrate } = require('../src/db/migrate');

const COUNTRIES = Array.from({ length: 20 }, (_, i) => 'País ' + String(i + 1).padStart(2, '0'));

// Committee k1 with 20 delegations, `present` of them in the room, and one connected delegate each for
// the first `delegates`.
async function room({ delegates = 3, present = 10, documents } = {}) {
  const server = await startServer({ limits: { rate: 10_000, burst: 10_000 }, documents });
  const registered = await server.post('/conferencias/registro', { id: 'sig', nombre: 'Sig', pin_admin: 'sig-org-pin' });
  const org = await server.connect(registered.data.token);
  const paises = COUNTRIES.map((nombre, i) => ({ id: 'p' + (i + 1), nombre, estatus: i < present ? (i % 2 ? 'Presente' : 'Presente y Votando') : 'Ausente' }));
  await org.ok('committee.create', { id: 'k1', nombre: 'K1', datos_json: { paises } });
  await org.ok('committee.create', { id: 'k2', nombre: 'K2', datos_json: { paises: [{ nombre: 'Otro' }] } });
  const chairToken = (await org.ok('committee.session', { comiteId: 'k1', role: 'chair' })).token;
  const chair = await server.connect(chairToken);
  await chair.ok('committee.join', { comiteId: 'k1' });
  const { perfiles } = await org.ok('profiles.import', { perfiles: COUNTRIES.slice(0, delegates)
    .map(pais => ({ rol: 'delegate', nombre: pais, comiteId: 'k1', pais })) });
  const people = [];
  for (const { codigo } of perfiles) {
    const { token } = (await server.post('/acceso', { codigo })).data;
    people.push({ token, client: await server.connect(token) });
  }
  const r = {
    server, org, chair, chairToken, people,
    draft: async (token = people[0].token, titulo = 'DR 1.1') =>
      (await upload(server.base, token, 'k1', { tipo: 'resolucion', titulo }, samples.pdf())).data.documento,
    endorse: (n, id, tipo, extra) => people[n - 1].client.rpc('documents.endorse', { comiteId: 'k1', id, tipo, ...extra }),
    list: (client = chair) => client.ok('documents.list', { comiteId: 'k1' }),
    // The endorsements of one draft as { delegation: kind }.
    signed: async (id, client) => Object.fromEntries((await r.list(client)).documentos.find(doc => doc.id === id).avales.map(a => [a.pais, a.tipo])),
    act: (action, payload) => chair.ok('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION', payload: { action, payload } }),
    async close() {
      for (const client of [org, chair, ...people.map(p => p.client)]) client.close();
      await server.close();
    }
  };
  return r;
}

test('a delegation sponsors, signs, changes its mind and withdraws, always as itself', { timeout: 180_000 }, async () => {
  const r = await room();
  try {
    const { id } = await r.draft();
    const [first, second, third] = COUNTRIES;
    assert.deepEqual(await r.signed(id), { [first]: 'patrocina' }, 'whoever uploads the draft sponsors it');
    // Another country in the request changes nothing: the session's delegation signs.
    const signed = await r.endorse(2, id, 'firma', { pais: third, country: third });
    assert.equal(signed.ok, true, JSON.stringify(signed));
    assert.deepEqual(await r.signed(id), { [first]: 'patrocina', [second]: 'firma' });
    await r.endorse(2, id, 'patrocina');
    await r.endorse(2, id, 'patrocina');
    assert.deepEqual(await r.signed(id), { [first]: 'patrocina', [second]: 'patrocina' }, 'once each');
    await r.endorse(2, id, null);
    assert.deepEqual(await r.signed(id), { [first]: 'patrocina' });
    assert.equal((await r.endorse(2, id, null)).ok, true, 'withdrawing twice is harmless');
    for (const tipo of [null, 'firma']) assert.equal((await r.endorse(1, id, tipo)).status, 409, 'its author stays as sponsor');
    for (const tipo of [undefined, 'aprueba', 1, {}]) assert.equal((await r.endorse(2, id, tipo)).status, 400);

    // Only drafts of the delegation's own committee.
    const guide = (await upload(r.server.base, r.chairToken, 'k1', { tipo: 'guia' }, samples.pdf())).data.documento;
    assert.equal((await r.endorse(2, guide.id, 'firma')).status, 400);
    const orgToken = r.org.socket.auth.token;
    const other = (await upload(r.server.base, orgToken, 'k2', { tipo: 'resolucion', titulo: 'K2' }, samples.pdf())).data.documento;
    assert.deepEqual(other.avales, [], 'a draft by the Mesa or the organization starts without sponsors');
    assert.equal((await r.endorse(2, other.id, 'firma')).status, 404);
    assert.equal((await r.people[1].client.rpc('documents.endorse', { comiteId: 'k2', id: other.id, tipo: 'firma' })).status, 403);
    for (const client of [r.org, r.chair]) {
      assert.equal((await client.rpc('documents.endorse', { comiteId: 'k1', id, tipo: 'firma' })).status, 403);
    }

    // Without a delegation, or with one no longer on the list, nobody signs.
    const pin = await r.server.connect((await r.server.post('/comites/k1/participantes', { role: 'delegate' })).data.token);
    try {
      assert.equal((await pin.rpc('documents.endorse', { comiteId: 'k1', id, tipo: 'firma' })).status, 409);
    } finally { pin.close(); }
    await r.act('eliminarPais', { id: 'p3' });
    assert.equal((await r.endorse(3, id, 'firma')).status, 409);

    // An approved resolution is closed, and open again as a draft with what it had.
    await r.endorse(2, id, 'firma');
    await r.chair.ok('documents.review', { comiteId: 'k1', id, estado: 'aprobada' });
    for (const tipo of ['patrocina', 'firma', null]) assert.equal((await r.endorse(2, id, tipo)).status, 409);
    assert.deepEqual(await r.signed(id), { [first]: 'patrocina', [second]: 'firma' });
    await r.chair.ok('documents.review', { comiteId: 'k1', id, estado: 'borrador' });
    assert.equal((await r.endorse(2, id, null)).ok, true);
  } finally {
    await r.close();
  }
});

test('the minimum follows who is present until the Mesa sets one, and back', { timeout: 180_000 }, async () => {
  const r = await room({ delegates: 2 });
  try {
    const delegate = r.people[1].client;
    const minimum = async client => (await r.list(client)).avales;
    assert.deepEqual(await minimum(), { minimo: 2, automatico: true, presentes: 10 });
    assert.deepEqual(await minimum(delegate), { minimo: 2, automatico: true, presentes: 10 }, 'delegations see it too');
    // The eleventh delegation arrives: the fifth part is rounded up, and open lists are told.
    await settle(1100);
    const before = r.chair.pushes('conf-event', 'documents.changed').length;
    await r.act('cambiarEstatusPais', { id: 'p11', nuevoEstatus: 'Presente' });
    assert.deepEqual(await minimum(), { minimo: 3, automatico: true, presentes: 11 });
    await settle(1100);
    assert.ok(r.chair.pushes('conf-event', 'documents.changed').length > before, 'open lists refresh the minimum');

    const set = (client, minimo) => client.rpc('documents.threshold', { comiteId: 'k1', minimo });
    assert.equal((await set(r.chair, 5)).ok, true);
    assert.deepEqual(await minimum(delegate), { minimo: 5, automatico: false, presentes: 11 });
    for (const bad of [0, 201, 1.5, '4', undefined, {}, true]) assert.equal((await set(r.chair, bad)).status, 400, String(bad));
    assert.equal((await set(delegate, 1)).status, 403);
    assert.deepEqual((await set(r.org, null)).data, { avales: { minimo: 3, automatico: true, presentes: 11 } });
    // Nobody present: at least one signature. Another committee's people learn nothing about this one.
    assert.deepEqual((await r.org.ok('documents.list', { comiteId: 'k2' })).avales, { minimo: 1, automatico: true, presentes: 0 });
    assert.equal((await r.chair.ok('documents.list', { comiteId: 'k2' })).avales, null);
  } finally {
    await r.close();
  }
});

test('twenty signatures at the same moment are all kept, once each, with at most one notice a second', { timeout: 180_000 }, async () => {
  const r = await room({ delegates: 20 });
  try {
    const { id } = await r.draft(r.chairToken);
    await settle(1100);
    const before = r.chair.pushes('conf-event', 'documents.changed').length;
    const start = Date.now();
    const results = await Promise.all(r.people.map((_, i) => r.endorse(i + 1, id, i % 2 ? 'firma' : 'patrocina')));
    assert.ok(results.every(result => result.ok), JSON.stringify(results.find(result => !result.ok)));
    assert.deepEqual(await r.signed(id), Object.fromEntries(COUNTRIES.map((pais, i) => [pais, i % 2 ? 'firma' : 'patrocina'])));
    await settle(1300);
    const told = r.chair.pushes('conf-event', 'documents.changed').length - before;
    // The first at once and then one a second while they keep arriving (a slow machine takes longer).
    assert.ok(told >= 1 && told <= 1 + Math.floor((Date.now() - start) / 1000), 'notices: ' + told);
  } finally {
    await r.close();
  }
});

test('an upload, a review and a deletion never wait for the grouped notices', { timeout: 180_000 }, async () => {
  const r = await room({ documents: { noticeWindow: 3_600_000 } });
  try {
    const { id } = await r.draft(r.chairToken);
    const told = async () => { await settle(); return r.chair.pushes('conf-event', 'documents.changed').length; };
    const before = await told();
    for (const tipo of ['firma', 'patrocina', null]) await r.endorse(2, id, tipo);
    assert.equal(await told(), before + 1, 'the first signature is told, the rest wait together');
    const { id: other } = await r.draft(r.chairToken, 'DR 1.2');
    assert.equal(await told(), before + 2);
    await r.chair.ok('documents.review', { comiteId: 'k1', id, estado: 'aprobada' });
    assert.equal(await told(), before + 3);
    await r.chair.ok('documents.delete', { comiteId: 'k1', id: other });
    assert.equal(await told(), before + 4);
  } finally {
    await r.close();
  }
});

test('renaming the delegation that uploaded a draft, or one that signed it, keeps every signature', { timeout: 180_000 }, async () => {
  const r = await room();
  try {
    const drafts = [await r.draft(), await r.draft(r.chairToken, 'DR 1.2')];
    for (const { id } of drafts) for (const n of [2, 3]) await r.endorse(n, id, n === 2 ? 'firma' : 'patrocina');
    await r.act('actualizarPais', { id: 'p1', nuevosCampos: { nombre: 'Autora' } });
    await settle();
    assert.deepEqual(await r.signed(drafts[0].id), { Autora: 'patrocina', [COUNTRIES[1]]: 'firma', [COUNTRIES[2]]: 'patrocina' });

    // It only signed: it uploaded nothing that would move by itself.
    const before = r.chair.pushes('conf-event', 'documents.changed').length;
    await r.act('actualizarPais', { id: 'p2', nuevosCampos: { nombre: 'Côte d\'Ivoire' } });
    await settle();
    assert.equal(r.chair.pushes('conf-event', 'documents.changed').length, before + 1, 'open lists are told');
    assert.deepEqual(await r.signed(drafts[0].id), { Autora: 'patrocina', 'Côte d\'Ivoire': 'firma', [COUNTRIES[2]]: 'patrocina' });
    assert.deepEqual(await r.signed(drafts[1].id), { 'Côte d\'Ivoire': 'firma', [COUNTRIES[2]]: 'patrocina' });
    // Under its new name it is still the same signature.
    assert.equal((await r.endorse(2, drafts[1].id, null)).ok, true);
    assert.deepEqual(await r.signed(drafts[1].id), { [COUNTRIES[2]]: 'patrocina' });
  } finally {
    await r.close();
  }
});

test('schema 15 keeps the documents of schema 14, without endorsements and with the automatic minimum', { timeout: 180_000 }, async () => {
  const db = await createTestDatabase({ upTo: 14 });
  try {
    const pin = 'scrypt:' + '0'.repeat(32) + ':' + '0'.repeat(64);
    await db.query(`INSERT INTO conferencias(id,nombre,pin_admin) VALUES('conf','Conf',$1)`, [pin]);
    await db.query(`INSERT INTO comites(id,conferencia_id,nombre) VALUES('k1','conf','K1')`);
    await db.query(`INSERT INTO documentos(conferencia_id,comite_id,tipo,pais,titulo,archivo,nombre_archivo,mime,tamano,sha256,estado,subido_por_rol,subido_por)
      VALUES('conf','k1','resolucion','France','DR','00000001-0000-4000-8000-000000000000','a.pdf','application/pdf',10,$1,'borrador','delegate','u')`, ['a'.repeat(64)]);
    const { avales: _none, ...before } = (await db.query('SELECT * FROM documentos')).rows[0];
    await migrate(db, { upTo: 15 });
    const { avales, ...after } = (await db.query('SELECT * FROM documentos')).rows[0];
    assert.deepEqual(after, before);
    assert.deepEqual(avales, {});
    assert.equal((await db.query('SELECT minimo_avales FROM comites')).rows[0].minimo_avales, null);
    for (const bad of [0, 201]) await assert.rejects(db.query('UPDATE comites SET minimo_avales=$1::int', [bad]));
    await assert.rejects(db.query(`UPDATE documentos SET avales='[]'`));

    // Back to schema 14 and forward again: the signatures are still there.
    const signed = { spain: { pais: 'Spain', tipo: 'firma' } };
    await db.query('UPDATE documentos SET avales=$1::jsonb', [JSON.stringify(signed)]);
    await db.query('DELETE FROM openmun_schema_versions WHERE version=15');
    await migrate(db, { upTo: 15 });
    assert.deepEqual((await db.query('SELECT avales FROM documentos')).rows[0].avales, signed);
  } finally {
    await db.end();
  }
});
