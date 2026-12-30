const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { Pool, databaseConfig } = require('../src/config/db');
const { migrate } = require('../src/db/migrate');
const { createServer } = require('../server');
const { env, post, connect } = require('./support/harness');
const { createTestDatabase } = require('./support/database');
const { samples, upload, download } = require('./support/documents');
const { cleanup } = require('../src/db/cleanup');

const grants = readFileSync(path.join(__dirname, '../src/db/app-grants.sql'), 'utf8');

// With RUN_POSTGRES_TESTS=1 this runs against a disposable PostgreSQL 16 (scripts/test-luax-postgres.ps1).
// Otherwise it runs on PGlite: same SQL, and every server query runs as the restricted app role.
async function databases() {
  if (process.env.RUN_POSTGRES_TESTS === '1') {
    assert.match(process.env.DB_NAME, /^openmun_test_/);
    const admin = new Pool(databaseConfig());
    await migrate(admin);
    await migrate(admin);
    await admin.query('CREATE ROLE openmun_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE');
    await admin.query(grants);
    const app = new Pool({ ...databaseConfig(), options: '-c role=openmun_app' });
    return { admin, app, async end() { await app.end(); await admin.end(); } };
  }
  const db = await createTestDatabase();
  await migrate(db);
  await db.query('CREATE ROLE openmun_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE');
  await db.query(grants);
  await db.query('SET ROLE openmun_app');
  return { admin: db, app: db, end: () => db.end() };
}

test('PostgreSQL rehearsal: migrate twice, app role without DDL, profiles, scoped roles, durable debate state', { timeout: 60_000 }, async t => {
  const { admin, app, end } = await databases();
  const clients = [];
  let server;
  let renewing;
  t.after(async () => {
    clients.forEach(client => client.close());
    if (server) await server.close();
    if (renewing) await renewing.close();
    await end();
  });
  await assert.rejects(app.query('CREATE TABLE forbidden(id int)'), { code: '42501' });
  // Every statement the server runs, background writes included (renewals, snapshots), must be
  // granted: a refusal there is logged and retried, never shown to the person it breaks.
  const refused = [];
  const query = app.query.bind(app);
  app.query = async (sql, params) => {
    try {
      return await query(sql, params);
    } catch (error) {
      if (error.code === '42501') refused.push(sql.replace(/\s+/g, ' ').trim().slice(0, 80));
      throw error;
    }
  };
  const serverEnv = { ...process.env, ...env, ...(process.env.RUN_POSTGRES_TESTS === '1' && {
    PIN_PEPPER: process.env.PIN_PEPPER, BOOTSTRAP_TOKEN: process.env.BOOTSTRAP_TOKEN }) };
  server = createServer(app, serverEnv, { persistDelay: 50 });
  const { port } = await server.start(0);
  const base = 'http://127.0.0.1:' + port;
  const login = async (route, body, token) => {
    const response = await post(base, route, body, token);
    assert.ok(response.status < 300, route + ': ' + response.status + ' ' + JSON.stringify(response.data));
    return response.data;
  };
  const open = async token => {
    const client = await connect(base, token);
    clients.push(client);
    return client;
  };
  const org = await login('/conferencias/registro', { id: 'rehearsal', nombre: 'Rehearsal', pin_admin: 'org-rehearsal' });
  const orgSocket = await open(org.token);
  await orgSocket.ok('conference.update', { nombre: 'Renamed rehearsal' });
  assert.equal((await orgSocket.ok('conference.summary', {})).nombre, 'Renamed rehearsal');
  await orgSocket.ok('committee.create', { id: 'one', nombre: 'One', pin_mesa: '000700', datos_json: { roomSettings: { requireStaffNoteApproval: true },
    paises: [{ nombre: 'Spain', delegado: 'private person' }], notes: [{ text: 'private note' }] } });
  let chair = await orgSocket.ok('committee.session', { comiteId: 'one', role: 'chair' });
  let chairSocket = await open(chair.token);
  await chairSocket.ok('committee.credentials', { comiteId: 'one', staff: 'staff-rehearsal', secretariat: 'secret-rehearsal', backroom: 'back-rehearsal' });
  const staff = await login('/comites/one/participantes', { role: 'staff', password: 'staff-rehearsal' });
  const delegate = await login('/comites/one/participantes', { role: 'delegate' });
  await orgSocket.ok('committee.update', { comiteId: 'one', nombre: 'Edited', tipo_sesion: 'caucus',
    datos_json: { nombreComite: 'Edited', agendaSesion: { topic: 'Agenda' } } });
  const reopened = await orgSocket.ok('committee.get', { comiteId: 'one' });
  assert.equal(reopened.nombre, 'Edited');
  assert.equal(reopened.tipo_sesion, 'caucus');
  assert.equal(reopened.datos_json.agendaSesion.topic, 'Agenda');
  assert.equal(reopened.requierePinMesa, true);
  await login('/comites/one/acceso', { pin: '000700' });
  await orgSocket.ok('committee.update', { comiteId: 'one', pin_mesa: null });
  assert.equal((await orgSocket.ok('committee.get', { comiteId: 'one' })).requierePinMesa, false);
  chair = await orgSocket.ok('committee.session', { comiteId: 'one', role: 'chair' });
  chairSocket = await open(chair.token);
  assert.equal((await chairSocket.ok('committee.get', { comiteId: 'one' })).datos_json.nombreComite, 'Edited');
  assert.equal((await chairSocket.ok('committee.get', { comiteId: 'one' })).datos_json.paises[0].delegado, 'private person');
  const delegateSocket = await open(delegate.token);
  const view = await delegateSocket.ok('committee.get', { comiteId: 'one' });
  assert.equal(view.datos_json.notes, undefined);
  assert.equal(view.datos_json.paises[0].delegado, undefined);
  const task = await orgSocket.ok('checklist.create', { titulo: 'Prepare' });
  await orgSocket.ok('checklist.toggle', { id: task.id, completado: true });
  const notice = await orgSocket.ok('notices.create', { comite_id: 'STAFF_COMITE_one', mensaje: 'Prepare', tipo: 'info' });
  const staffSocket = await open(staff.token);
  assert.equal((await delegateSocket.ok('notices.list', {})).avisos.length, 0);
  assert.equal((await staffSocket.ok('notices.list', {})).avisos.length, 1);
  await orgSocket.ok('notices.archive', { id: notice.id });

  const joined = await chairSocket.ok('committee.join', { comiteId: 'one' });
  assert.equal(joined.sessionState.paises[0].delegado, 'private person');
  // An import while the room is live is applied in order with the debate actions.
  await orgSocket.ok('committee.update', { comiteId: 'one', datos_json: { nombreComite: 'Imported' } });
  await chairSocket.ok('committee.update', { comiteId: 'one', backupOnly: true, datos_json: { registroIntervenciones: [] } });
  const act = (action, payload) => chairSocket.ok('committee.command', { comiteId: 'one', type: 'SESSION_ACTION', payload: { action, payload } });
  await act('setNombreComite', { nombreComite: 'Persisted' });
  await act('setPaises', { paises: [{ nombre: 'Spain' }] });
  const { revision } = await act('registrarIntervencion', { oradorNombre: 'Spain', tiempoAsignado: 60, tiempoHablado: 50, overtime: 0 });
  assert.equal(revision, joined.revision + 3, 'the import, the new name and the speech; the same delegations change nothing');
  let row;
  for (let attempt = 0; attempt < 100; attempt++) {
    row = (await admin.query('SELECT estado_debate,debate_revision,private_state FROM comites WHERE id=$1', ['one'])).rows[0];
    if (Number(row.debate_revision) === revision) break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(Number(row.debate_revision), revision);
  assert.equal(row.estado_debate.state.nombreComite, 'Persisted');
  assert.equal(row.private_state.registroIntervenciones[0].pais, 'Spain', 'the speech log is stored with the private state');
  assert.equal(row.estado_debate.state.registroIntervenciones, undefined, 'and never with the public one');

  const joinAsMember = async client => {
    const result = await client.ok('committee.join', { comiteId: 'one' });
    assert.equal(result.sessionState.paises[0].delegado, undefined);
    return result;
  };
  await joinAsMember(delegateSocket);
  await joinAsMember(staffSocket);
  const command = (client, type, payload) => client.rpc('committee.command', { comiteId: 'one', type, payload });
  assert.equal((await command(delegateSocket, 'SELECT_COUNTRY', { country: 'Spain' })).ok, true);
  const pending = (await command(delegateSocket, 'SEND_NOTE', { id: 'note-retry', to: 'CHAIR', text: 'Private rehearsal note' })).data;
  assert.equal(pending.note.status, 'pending');
  assert.equal((await command(delegateSocket, 'SEND_NOTE', { id: 'note-retry', to: 'CHAIR', text: 'Retry' })).data.note.serverId, pending.note.serverId);
  assert.equal((await command(delegateSocket, 'REVIEW_NOTE', { mensajeId: pending.note.serverId, status: 'approved' })).status, 403);
  assert.equal((await command(staffSocket, 'REVIEW_NOTE', { mensajeId: pending.note.serverId, status: 'approved' })).ok, true);
  const delivered = await chairSocket.waitFor(e => e.event === 'luax-message' && e.data.type === 'NOTE_RECEIVED');
  assert.equal(delivered.data.payload.text, 'Private rehearsal note');
  assert.equal((await command(staffSocket, 'REVIEW_NOTE', { mensajeId: pending.note.serverId, status: 'rejected' })).status, 409);
  // A notice for one role of the committee (what room announcements used to do).
  assert.equal((await chairSocket.ok('notices.create', { comite_id: 'STAFF_COMITE_one', mensaje: 'Staff rehearsal' })).aviso.comite_id, 'STAFF_COMITE_one');
  assert.equal((await staffSocket.ok('notices.list', {})).avisos.some(aviso => aviso.mensaje === 'Staff rehearsal'), true);
  assert.equal((await delegateSocket.ok('notices.list', {})).avisos.some(aviso => aviso.mensaje === 'Staff rehearsal'), false);
  // The committee's Mesa may withdraw a notice sent to its committee; its Staff may not.
  const forRoom = await orgSocket.ok('notices.create', { comite_id: 'one', mensaje: 'For room one' });
  assert.equal((await staffSocket.rpc('notices.archive', { id: String(forRoom.id) })).status, 404);
  await chairSocket.ok('notices.archive', { id: String(forRoom.id) });
  assert.equal((await delegateSocket.ok('notices.list', {})).avisos.some(aviso => aviso.mensaje === 'For room one'), false);
  assert.equal((await command(chairSocket, 'SEND_NOTE', { id: 'speaker-score', to: 'CHAIR',
    text: '[Formal · Spain · 8/10]\nGood argument', type: 'speaker_annotation' })).ok, true);

  const historyPath = base + '/api/comites/one/historial-respaldo';
  const read = token => fetch(historyPath, { headers: { Authorization: 'Bearer ' + token } });
  const history = await (await read(org.token)).json();
  assert.equal(history.mensajes.length, 2);
  assert.ok(history.mensajes.every(message => message.backup_id));
  assert.equal((await read(delegate.token)).status, 403);
  await orgSocket.ok('committee.create', { id: 'two', nombre: 'Two' });
  const restore = route => login(route, history, org.token);
  assert.equal((await restore('/comites/two/historial-respaldo')).importados, 2);
  assert.equal((await restore('/comites/two/historial-respaldo')).importados, 0);
  const restored = await (await fetch(base + '/api/comites/two/historial-respaldo', { headers: { Authorization: 'Bearer ' + org.token } })).json();
  const annotation = restored.mensajes.find(message => message.client_id === 'speaker-score');
  assert.equal(JSON.parse(annotation.contenido).text, '[Formal · Spain · 8/10]\nGood argument');
  assert.equal(JSON.parse(annotation.contenido).type, 'speaker_annotation');
  assert.equal(annotation.destino_rol, 'chair');

  // Committee documents work with the application role's grants: upload, replace, correct, review,
  // approve, download, delete, and the retention cleanup and sweep.
  const guide = await upload(base, org.token, 'one', { tipo: 'guia', nombre: 'Guía.pdf' }, samples.pdf());
  assert.equal(guide.status, 201, JSON.stringify(guide.data));
  const second = await upload(base, org.token, 'one', { tipo: 'guia', publico: '0' }, samples.pdf());
  assert.deepEqual([second.data.documento.version, second.data.documento.publico], [1, false]);
  await orgSocket.ok('documents.visibility', { comiteId: 'one', id: second.data.documento.id, publico: true });
  const paper = await upload(base, delegate.token, 'one', { tipo: 'posicion' }, samples.docx());
  assert.deepEqual([paper.status, paper.data.documento.pais], [201, 'Spain']);
  assert.equal((await upload(base, chair.token, 'one', { tipo: 'correccion', pais: 'spain' }, samples.odt())).data.documento.version, 2);
  await chairSocket.ok('documents.visibility', { comiteId: 'one', tipo: 'posicion', publico: true });
  assert.equal((await upload(base, org.token, 'one', { tipo: 'normas' }, samples.pdf())).status, 201);
  assert.equal((await upload(base, chair.token, 'one', { tipo: 'normas_comite' }, samples.pdf())).status, 201);
  await chairSocket.ok('documents.review', { comiteId: 'one', id: paper.data.documento.id, comentario: 'Revisa la cita 3' });
  const draft = await upload(base, delegate.token, 'one', { tipo: 'resolucion', titulo: 'Proyecto' }, samples.doc());
  // Signatures and their minimum need the column grants of schema 15.
  const mesaDraft = await upload(base, chair.token, 'one', { tipo: 'resolucion', titulo: 'De la Mesa' }, samples.doc());
  const signed = await delegateSocket.ok('documents.endorse', { comiteId: 'one', id: mesaDraft.data.documento.id, tipo: 'firma' });
  assert.deepEqual(signed.documento.avales, [{ pais: 'Spain', tipo: 'firma' }]);
  assert.equal((await chairSocket.ok('documents.threshold', { comiteId: 'one', minimo: 4 })).avales.minimo, 4);
  await chairSocket.ok('documents.delete', { comiteId: 'one', id: mesaDraft.data.documento.id });
  await chairSocket.ok('documents.review', { comiteId: 'one', id: draft.data.documento.id, estado: 'aprobada' });
  assert.equal((await download(base, delegate.token, paper.data.documento.id)).status, 200);
  // A renamed delegation takes its paper and its approved resolution along, and back.
  // A list sent again keeps the id each delegation already had: here, its name.
  await act('setPaises', { paises: [{ id: 'es', nombre: 'Spain' }] });
  for (const nombre of ['España', 'Spain']) {
    await act('actualizarPais', { id: 'Spain', nuevosCampos: { nombre } });
    let names;
    for (let attempt = 0; attempt < 100 && names?.join() !== [nombre, nombre].join(); attempt++) {
      names = (await admin.query("SELECT pais FROM documentos WHERE tipo IN ('posicion','resolucion')")).rows.map(item => item.pais);
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.deepEqual(names, [nombre, nombre]);
  }
  await delegateSocket.ok('documents.delete', { comiteId: 'one', id: paper.data.documento.id });
  assert.deepEqual((await orgSocket.ok('documents.list', { comiteId: 'one' })).documentos.map(doc => doc.tipo).sort(),
    ['guia', 'guia', 'normas', 'normas_comite', 'resolucion']);
  const cleaned = await cleanup(app);
  assert.equal(cleaned.drafts, 0);
  assert.equal(cleaned.failed, undefined, 'the application role may run every step');
  assert.deepEqual(await server.documents.sweep(), { files: 0 });

  // Profiles and durable sessions work with the application role's grants.
  const { perfiles } = await orgSocket.ok('profiles.import', { perfiles: [{ rol: 'delegate', nombre: 'Profile', comiteId: 'one', pais: 'Spain' }] });
  const profile = await login('/acceso', { codigo: perfiles[0].codigo });
  assert.equal(profile.country, 'Spain');
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM sesiones WHERE perfil_id=$1', [perfiles[0].id])).rows[0].n, 1);
  await orgSocket.ok('profiles.update', { id: perfiles[0].id, nombre: 'Renamed profile' });
  await orgSocket.ok('profiles.revoke', { id: perfiles[0].id });
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM sesiones WHERE perfil_id=$1', [perfiles[0].id])).rows[0].n, 0);
  await orgSocket.ok('conference.update', { solo_perfiles: true });
  assert.equal((await post(base, '/comites/one/participantes', { role: 'delegate' })).status, 403);
  assert.ok(await server.sessions.prune() >= 0);

  // Cloud saves work with the application role's grants: register, sign in with an imported bcrypt
  // hash (rewritten to scrypt), save, replace, list, load, delete and sign out.
  const cloud = await login('/nube/registro', { nombre: 'Rehearsal Cloud', password: 'cloud-rehearsal' });
  const cloudSocket = await open(cloud.token);
  const firstSave = await cloudSocket.ok('cloud.save', { nombre: 'AGNU', datos: { paises: [{ nombre: 'Spain' }] } });
  assert.equal((await cloudSocket.ok('cloud.save', { nombre: 'AGNU', datos: { paises: [] } })).id, firstSave.id);
  assert.deepEqual((await cloudSocket.ok('cloud.load', { id: firstSave.id })).datos, { paises: [] });
  assert.equal((await cloudSocket.ok('cloud.list', {})).comites.length, 1);
  assert.deepEqual(await cloudSocket.ok('cloud.delete', { id: firstSave.id }), { eliminado: true });
  await cloudSocket.ok('cloud.signOut', {});
  await admin.query(`INSERT INTO cuentas_nube(clave,nombre,password_hash)
    VALUES('imported-rehearsal','Imported rehearsal',$1)`, [require('bcryptjs').hashSync('imported-pass', 4)]);
  await login('/nube/acceso', { nombre: 'Imported rehearsal', password: 'imported-pass' });
  assert.match((await admin.query("SELECT password_hash FROM cuentas_nube WHERE clave='imported-rehearsal'")).rows[0].password_hash, /^scrypt:/);

  // A connected session is renewed with the application role's grants, so a conference day longer
  // than half a session's lifetime keeps everyone signed in. Short lifetimes make it happen now.
  renewing = createServer(app, serverEnv, { persistDelay: 50, sessionLifetime: 1600, cloudSessionLifetime: 1600 });
  const short = 'http://127.0.0.1:' + (await renewing.start(0)).port;
  const orgShort = (await post(short, '/conferencias/rehearsal/acceso', { role: 'org', pin: 'org-rehearsal' })).data;
  const cloudShort = (await post(short, '/nube/acceso', { nombre: 'Rehearsal Cloud', password: 'cloud-rehearsal' })).data;
  for (const signedIn of [orgShort, cloudShort]) {
    const client = await connect(short, signedIn.token);
    clients.push(client);
    const renewed = await client.waitFor(entry => entry.event === 'session-renewed', 3000);
    assert.ok(renewed.data.expiresAt > signedIn.expiresAt);
    const stored = await admin.query('SELECT expira_en FROM sesiones WHERE token_hash=$1', [renewing.sessions.digestOf(signedIn.token)]);
    assert.equal(new Date(stored.rows[0].expira_en).getTime(), renewed.data.expiresAt, 'the renewal is stored, so a restart keeps it');
  }
  assert.deepEqual(refused, [], 'statements refused to the application role');
  console.log('PostgreSQL rehearsal verified');
});
