// The integrity checker (scripts/check-integrity.js): a database the server filled reports no
// violation, and each kind of damage is reported under its own check name.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { startServer, settle } = require('./support/harness');
const { samples, upload } = require('./support/documents');
const { checkIntegrity } = require('../scripts/check-integrity');

// A conference with every kind of record, written by the server itself. Returns the stopped server's
// database (every pending write stored) and its documents folder.
async function filled() {
  const documentsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'openmun-integrity-'));
  const server = await startServer({ env: { DOCUMENTS_DIR: documentsDir } });
  const registered = await server.post('/conferencias/registro', { id: 'whole', nombre: 'Whole', pin_admin: 'whole-org-pin', pin_acceso: 'whole-access' });
  const org = await server.connect(registered.data.token);
  for (const cid of ['w1', 'w2']) {
    await org.ok('committee.create', { id: cid, nombre: cid, pin_mesa: 'whole-chair', datos_json: { paises: [{ nombre: 'France' }, { nombre: 'Spain' }] } });
  }
  const { perfiles } = await org.ok('profiles.import', { perfiles: [{ rol: 'chair', nombre: 'Chair', comiteId: 'w1' },
    { rol: 'delegate', nombre: 'France', comiteId: 'w1', pais: 'France' }, { rol: 'staff', nombre: 'Staff' }] });
  const chair = await server.connect((await server.post('/acceso', { codigo: perfiles[0].codigo })).data.token);
  const delegateToken = (await server.post('/acceso', { codigo: perfiles[1].codigo })).data.token;
  const delegate = await server.connect(delegateToken);
  await chair.ok('committee.join', { comiteId: 'w1' });
  await delegate.ok('committee.join', { comiteId: 'w1' });
  await chair.ok('committee.command', { comiteId: 'w1', type: 'SESSION_ACTION', payload: { action: 'configurarVotacion', payload: { ajustes: { votos: {} } } } });
  await delegate.ok('committee.command', { comiteId: 'w1', type: 'CAST_VOTE', payload: { vote: 'favor' } });
  await delegate.ok('committee.command', { comiteId: 'w1', type: 'SEND_NOTE', payload: { id: 'n1', to: 'CHAIR', text: 'Note' } });
  await chair.ok('committee.command', { comiteId: 'w1', type: 'SESSION_ACTION',
    payload: { action: 'registrarIntervencion', payload: { oradorNombre: 'France', tiempoAsignado: 60, tiempoHablado: 30, overtime: 0 } } });
  await chair.ok('speakerNotes.create', { comiteId: 'w1', pais: 'France', contenido: 'Good' });
  await org.ok('notices.create', { comite_id: 'GLOBAL', mensaje: 'Notice' });
  await org.ok('checklist.create', { titulo: 'Task', comite_id: 'w1' });
  const guide = await upload(server.base, registered.data.token, 'w1', { tipo: 'guia' }, samples.pdf());
  await upload(server.base, delegateToken, 'w1', { tipo: 'posicion' }, samples.docx());
  // The rules of the whole conference belong to no committee.
  await upload(server.base, registered.data.token, 'w1', { tipo: 'normas' }, samples.pdf());
  const cloudLogin = await server.post('/nube/registro', { nombre: 'Whole Cloud', password: 'whole-cloud-pass' });
  const cloud = await server.connect(cloudLogin.data.token);
  await cloud.ok('cloud.save', { nombre: 'Saved', datos: { paises: [] } });
  await settle(200);
  for (const client of [org, chair, delegate, cloud]) client.close();
  await server.close({ keepDatabase: true });
  return { db: server.db, documentsDir, guideId: guide.data.documento.id };
}

const checks = result => result.violations.map(item => item.check).sort();

test('a database the server filled has no violation', { timeout: 60_000 }, async () => {
  const { db, documentsDir } = await filled();
  try {
    const result = await checkIntegrity(db, { documentsDir, hash: true });
    assert.deepEqual(result.violations, []);
    assert.deepEqual(result.warnings, []);
    assert.equal(result.counts.conferencias, 1);
    assert.equal(result.counts.documentos, 3);
    assert.ok(result.counts.mensajes >= 2);
  } finally {
    await db.end();
  }
});

test('each kind of damage is reported under its own check', { timeout: 60_000 }, async () => {
  const { db, documentsDir, guideId } = await filled();
  try {
    // References the schema enforces can still break in a restore without constraints: the
    // replication role skips foreign-key triggers, as such a restore would.
    await db.query('SET session_replication_role = replica');
    await db.query(`INSERT INTO perfiles(conferencia_id,comite_id,rol,nombre,codigo_hmac) VALUES('whole','ghost','chair','Orphan',$1)`, ['x'.repeat(64)]);
    await db.query(`INSERT INTO comites(id,conferencia_id,nombre) VALUES('lost','nowhere','Lost')`);
    await db.query(`INSERT INTO acciones_debate(comite_id,revision,accion) VALUES('ghost',3,'{"type":"setNombreComite"}')`);
    await db.query('SET session_replication_role = DEFAULT');
    // An acknowledged action not yet in its committee's snapshot: a warning, the next start applies it.
    await db.query(`INSERT INTO acciones_debate(comite_id,revision,accion) VALUES('w2',999,'{"type":"setNombreComite"}')`);
    // A committee of another conference named by a record of this one.
    await db.query(`INSERT INTO conferencias(id,nombre,pin_admin) VALUES('other','Other',$1)`, ['scrypt:' + '0'.repeat(32) + ':' + '0'.repeat(64)]);
    await db.query(`INSERT INTO comites(id,conferencia_id,nombre) VALUES('o1','other','O1')`);
    await db.query(`INSERT INTO checklist_staff(conferencia_id,comite_id,titulo) VALUES('whole','o1','Crossed')`);
    // A document whose file is gone, a file of the right size with other bytes, and a file nobody names.
    const guide = (await db.query('SELECT conferencia_id, archivo FROM documentos WHERE id=$1', [guideId])).rows[0];
    fs.rmSync(path.join(documentsDir, guide.conferencia_id, guide.archivo));
    const paper = (await db.query(`SELECT conferencia_id, archivo, tamano FROM documentos WHERE tipo='posicion'`)).rows[0];
    fs.writeFileSync(path.join(documentsDir, paper.conferencia_id, paper.archivo), Buffer.alloc(Number(paper.tamano)));
    const stray = path.join(documentsDir, 'whole', randomUUID());
    fs.writeFileSync(stray, 'left behind');
    const old = new Date(Date.now() - 3 * 60 * 60 * 1000);
    fs.utimesSync(stray, old, old);
    // A debate state the server would refuse to open, in each of the ways it can be stored.
    await db.query(`UPDATE comites SET estado_debate='"{"'::jsonb WHERE id='w1'`);
    await db.query(`UPDATE comites SET estado_debate='{"version":2,"state":{"paises":"France"}}'::jsonb WHERE id='w2'`);
    await db.query(`UPDATE comites SET private_state='[]'::jsonb WHERE id='o1'`);
    // A sequence behind its table, and a schema that is not the latest.
    await db.query(`SELECT setval('mensajes_id_seq', 1)`);
    await db.query('DELETE FROM openmun_schema_versions WHERE version=8');
    // Past retention: warnings only, the hourly cleanup removes it.
    await db.query(`UPDATE conferencias SET ultimo_cambio=now() - interval '2 years', creado_en=now() - interval '2 years' WHERE id='other'`);

    const result = await checkIntegrity(db, { documentsDir, hash: true });
    assert.deepEqual(checks(result), ['conference-mismatch:checklist_staff', 'debate-state-unreadable', 'document-file-differs',
      'document-file-missing', 'document-file-orphan', 'orphan:acciones_debate.comite_id', 'orphan:comites.conferencia_id', 'orphan:perfiles.comite_id',
      'schema-version', 'sequence-behind'].sort());
    const detail = check => result.violations.find(item => item.check === check).detail;
    assert.deepEqual(detail('debate-state-unreadable').examples.map(item => item.id).sort(), ['o1', 'w1', 'w2']);
    assert.equal(detail('document-file-missing').examples[0].id, guideId);
    assert.equal(detail('document-file-differs').examples[0].problem, 'sha256');
    assert.equal(detail('sequence-behind').examples[0].table, 'mensajes');
    assert.ok(result.warnings.some(item => item.check === 'retention:conference' && item.detail.examples.includes('other')));
    assert.ok(result.warnings.some(item => item.check === 'debate-log-pending' && item.detail.examples.includes('w2:999')));
    // The check reads and changes nothing.
    assert.equal((await db.query(`SELECT estado_debate FROM comites WHERE id='w1'`)).rows[0].estado_debate, '{');
  } finally {
    await db.end();
  }
});

test('every foreign key has an index, so deleting what it points to never reads whole tables', { timeout: 60_000 }, async () => {
  const { createTestDatabase } = require('./support/database');
  const db = await createTestDatabase();
  try {
    // An index serves when it starts with the key's column; one limited to rows where that column is
    // not null serves too. Any other condition (one kind of document, say) leaves rows out.
    const { rows } = await db.query(`SELECT c.conrelid::regclass || '.' || a.attname AS key FROM pg_constraint c
      JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
      WHERE c.contype='f' AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.conrelid AND i.indkey[0]=c.conkey[1]
        AND (i.indpred IS NULL OR pg_get_expr(i.indpred,i.indrelid) = '(' || a.attname || ' IS NOT NULL)')) ORDER BY 1`);
    assert.deepEqual(rows.map(row => row.key), []);
  } finally {
    await db.end();
  }
});
