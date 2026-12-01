// Committee documents: replacement and versions, the approved resolution, limits, type detection,
// quotas, free disk space, downloads, retention and the sweep of files no row names.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { startServer } = require('./support/harness');
const { samples, upload, download, zip } = require('./support/documents');
const { cleanup } = require('../src/db/cleanup');
const { detectFormat, cleanName, contentDisposition, createUploadBudget } = require('../src/services/documents');

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'openmun-documents-test-'));
const filesIn = folder => fs.existsSync(folder) ? fs.readdirSync(folder).sort() : [];

// One conference with committees k1 (France, Spain) and k2, its organization, a chair of k1 and
// delegates of France and Spain with personal codes.
async function room(options = {}) {
  const dir = options.env?.DOCUMENTS_DIR ?? scratch();
  const server = await startServer({ ...options, env: { DOCUMENTS_DIR: dir, ...options.env } });
  const registered = await server.post('/conferencias/registro', { id: 'conf', nombre: 'Conf', pin_admin: 'org-pin-12' });
  const tokens = { org: registered.data.token };
  const org = await server.connect(tokens.org);
  await org.ok('committee.create', { id: 'k1', nombre: 'K1', pin_mesa: 'chair-pin-1',
    datos_json: { paises: [{ nombre: 'France' }, { nombre: 'Spain' }] } });
  await org.ok('committee.create', { id: 'k2', nombre: 'K2', datos_json: { paises: [{ nombre: 'Peru' }] } });
  const { perfiles } = await org.ok('profiles.import', { perfiles: [
    { rol: 'delegate', nombre: 'France', comiteId: 'k1', pais: 'France' },
    { rol: 'delegate', nombre: 'Spain', comiteId: 'k1', pais: 'Spain' }] });
  tokens.france = (await server.post('/acceso', { codigo: perfiles[0].codigo })).data.token;
  tokens.spain = (await server.post('/acceso', { codigo: perfiles[1].codigo })).data.token;
  tokens.chair = (await server.post('/comites/k1/acceso', { pin: 'chair-pin-1' })).data.token;
  const clients = { org, chair: await server.connect(tokens.chair), france: await server.connect(tokens.france),
    spain: await server.connect(tokens.spain) };
  const send = (who, query, body = samples.pdf(), extra) => upload(server.base, tokens[who], 'k1', query, body, extra);
  return {
    server, dir, tokens, clients, send, profiles: perfiles,
    fetch: (who, documentId) => download(server.base, tokens[who], documentId),
    list: async (who = 'org') => (await clients[who].ok('documents.list', { comiteId: 'k1' })).documentos,
    async close() {
      for (const client of Object.values(clients)) client.close();
      await server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

test('file types come from the bytes, names are cleaned and kept with the right extension', async () => {
  const dir = scratch();
  try {
    const check = async (bytes, name) => {
      const file = path.join(dir, 'sample');
      await fsp.writeFile(file, bytes);
      return detectFormat(file, name);
    };
    assert.equal(await check(samples.pdf(), ''), 'pdf');
    assert.equal(await check(samples.docx(), 'x.pdf'), 'docx', 'the extension never overrides the bytes');
    assert.equal(await check(samples.odt(), ''), 'odt');
    assert.equal(await check(samples.doc(), ''), 'doc');
    for (const [kind, bytes] of Object.entries({ xlsx: samples.xlsx(), ods: samples.ods(), png: samples.png(), html: samples.html(),
      zip: zip([{ name: 'notes.txt', data: 'hello' }]) })) {
      assert.equal(await check(bytes, 'disguised.docx'), null, kind + ' is refused');
    }
    // A ZIP whose directory cannot be read is taken by its extension, and only as DOCX or ODT.
    const damaged = samples.docx().subarray(0, 80);
    assert.equal(await check(damaged, 'paper.docx'), 'docx');
    assert.equal(await check(damaged, 'paper.zip'), null);

    assert.equal(cleanName('../../etc/Informe final.PDF', 'pdf'), 'Informe final.pdf');
    assert.equal(cleanName('C:\\Users\\x\\Posición\u202e.docx', 'docx'), 'Posición.docx');
    assert.equal(cleanName('paper.pdf', 'docx'), 'paper.docx', 'a wrong known extension is replaced');
    assert.equal(cleanName('acta.v2', 'odt'), 'acta.v2.odt');
    assert.equal(cleanName('', 'pdf'), 'documento.pdf');
    assert.equal(cleanName('...', 'doc'), 'documento.doc');
    assert.equal(cleanName('a\u0000b\nc"d<e>.pdf', 'pdf'), 'ab cde.pdf');
    const long = cleanName('x'.repeat(300) + '.docx', 'docx');
    assert.equal(long.length, 120);
    assert.ok(long.endsWith('.docx'));
    assert.equal(contentDisposition('Guía "final".pdf'),
      `attachment; filename="Gu_a _final_.pdf"; filename*=UTF-8''Gu%C3%ADa%20%22final%22.pdf`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('a guide and a position paper are replaced in place, with a new version, and the old file goes', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const first = await r.send('org', { tipo: 'guia', nombre: 'Guía v1.pdf', titulo: 'Guía de estudio' });
    assert.equal(first.status, 201);
    const content = samples.pdf(2000);
    const second = await r.send('chair', { tipo: 'guia', nombre: 'Guía v2.pdf' }, content);
    assert.equal(second.status, 201);
    assert.equal(second.data.documento.id, first.data.documento.id, 'the same document');
    assert.deepEqual([second.data.documento.version, second.data.documento.titulo, second.data.documento.nombre,
      second.data.documento.subidoPorRol], [2, 'Guía de estudio', 'Guía v2.pdf', 'chair']);
    assert.equal(filesIn(path.join(r.dir, 'conf')).length, 1, 'only the newest file stays on disk');
    const fetched = await r.fetch('spain', first.data.documento.id);
    assert.ok(fetched.body.equals(content));

    // France sends a paper (the query cannot file it under another delegation); the chair corrects it.
    const paper = await r.send('france', { tipo: 'posicion', nombre: 'posicion.docx', pais: 'Spain' }, samples.docx());
    assert.deepEqual([paper.status, paper.data.documento.pais, paper.data.documento.estado], [201, 'France', 'pendiente']);
    await r.clients.chair.ok('documents.review', { comiteId: 'k1', id: paper.data.documento.id, comentario: 'Cita fuentes.' });
    const correction = await r.send('chair', { tipo: 'correccion', pais: 'FRANCE', nombre: 'correccion.pdf' });
    assert.equal(correction.status, 201);
    assert.equal(correction.data.documento.pais, 'France');
    let mine = await r.list('france');
    assert.deepEqual(mine.filter(doc => doc.tipo === 'posicion').map(doc => [doc.estado, doc.comentario]), [['revisado', 'Cita fuentes.']],
      'a correction marks the paper reviewed');

    // The new version overwrites the paper and waits for review; the feedback stays visible.
    const again = await r.send('france', { tipo: 'posicion', nombre: 'posicion v2.odt' }, samples.odt());
    assert.equal(again.data.documento.id, paper.data.documento.id);
    assert.deepEqual([again.data.documento.version, again.data.documento.estado, again.data.documento.comentario,
      again.data.documento.mime], [2, 'pendiente', 'Cita fuentes.', 'application/vnd.oasis.opendocument.text']);
    mine = await r.list('france');
    assert.equal(mine.find(doc => doc.tipo === 'correccion').id, correction.data.documento.id, 'the last correction stays');
    const corrected = await r.send('chair', { tipo: 'correccion', pais: 'France' });
    assert.deepEqual([corrected.data.documento.id, corrected.data.documento.version], [correction.data.documento.id, 2]);
    assert.equal(filesIn(path.join(r.dir, 'conf')).length, 3, 'guide, paper and correction: one file each');
    assert.equal(filesIn(path.join(r.dir, '.tmp')).length, 0, 'no temporary file is left behind');

    // A correction needs a paper; a delegation can only send while it is on the committee's list.
    const unnamed = await r.send('spain', { tipo: 'posicion' }, samples.doc());
    assert.equal(unnamed.data.documento.nombre, 'Posición Spain.doc');
    await r.clients.spain.ok('documents.delete', { comiteId: 'k1', id: unnamed.data.documento.id });
    const missing = await r.send('chair', { tipo: 'correccion', pais: 'Spain' });
    assert.deepEqual([missing.status, missing.data.error], [404, 'Esta delegación aún no ha enviado su documento de posición.']);
    assert.equal((await r.send('chair', { tipo: 'correccion' })).status, 400);
    await r.clients.org.ok('committee.update', { comiteId: 'k1', datos_json: { paises: [{ nombre: 'France' }] } });
    const removed = await r.send('spain', { tipo: 'posicion' });
    assert.deepEqual([removed.status, removed.data.error],
      [409, 'Tu delegación ya no está en la lista del comité. Pide a la organización que actualice tu perfil.']);
    // The same check holds while the committee is live in memory.
    await r.clients.chair.ok('committee.join', { comiteId: 'k1' });
    await r.clients.chair.ok('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION',
      payload: { action: 'setPaises', payload: { paises: [{ nombre: 'France' }, { nombre: 'Spain' }] } } });
    assert.equal((await r.send('spain', { tipo: 'posicion' })).status, 201);
  } finally {
    await r.close();
  }
});

test('one resolution is approved at a time, drafts are capped at ten and need a title', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    assert.deepEqual(await r.send('france', { tipo: 'resolucion' }),
      { status: 400, data: { error: 'Escribe un título para el borrador de resolución (máximo 200 caracteres).' } });
    assert.equal((await r.send('france', { tipo: 'resolucion', titulo: 'x'.repeat(201) })).status, 400);
    const drafts = [];
    for (let n = 1; n <= 10; n++) {
      const result = await r.send(n % 2 ? 'france' : 'chair', { tipo: 'resolucion', titulo: 'Proyecto ' + n });
      assert.equal(result.status, 201, JSON.stringify(result.data));
      assert.deepEqual([result.data.documento.estado, result.data.documento.version], ['borrador', 1]);
      drafts.push(result.data.documento);
    }
    assert.equal(drafts[0].pais, 'France');
    assert.equal(drafts[0].nombre, 'Proyecto 1.pdf', 'a file sent without a name is named after its title');
    assert.equal(drafts[1].pais, null, 'a draft the Mesa uploads has no delegation');
    const full = await r.send('spain', { tipo: 'resolucion', titulo: 'Once' });
    assert.deepEqual(full, { status: 409, data: { error: 'Este comité ya tiene 10 borradores de resolución. Borra alguno antes de subir otro.' } });

    const state = async () => Object.fromEntries((await r.list()).filter(doc => doc.tipo === 'resolucion').map(doc => [doc.titulo, doc.estado]));
    await r.clients.chair.ok('documents.review', { comiteId: 'k1', id: drafts[2].id, estado: 'aprobada' });
    // The approved one no longer counts as a draft.
    const eleventh = await r.send('spain', { tipo: 'resolucion', titulo: 'Once' });
    assert.equal(eleventh.status, 201);
    const approved = await r.clients.org.ok('documents.review', { comiteId: 'k1', id: drafts[5].id, estado: 'aprobada', comentario: 'Aprobada por mayoría' });
    assert.deepEqual([approved.documento.estado, approved.documento.comentario], ['aprobada', 'Aprobada por mayoría']);
    let states = await state();
    assert.equal(Object.values(states).filter(value => value === 'aprobada').length, 1);
    assert.equal(states['Proyecto 6'], 'aprobada');
    assert.equal(states['Proyecto 3'], 'borrador', 'approving another one returns the previous one to draft');
    // Concurrent approvals still leave exactly one.
    await Promise.all(drafts.slice(6).map(draft => r.clients.chair.ok('documents.review', { comiteId: 'k1', id: draft.id, estado: 'aprobada' })));
    states = await state();
    assert.equal(Object.values(states).filter(value => value === 'aprobada').length, 1);
    await r.clients.chair.ok('documents.review', { comiteId: 'k1', id: drafts[9].id, estado: 'borrador' });
    assert.equal(Object.values(await state()).filter(value => value === 'aprobada').length, 0, 'an approval can be withdrawn');
    assert.equal((await r.clients.chair.rpc('documents.review', { comiteId: 'k1', id: drafts[0].id, estado: 'aprobado' })).status, 400);
    assert.equal((await r.clients.chair.rpc('documents.review', { comiteId: 'k1', id: drafts[0].id })).status, 400);
    assert.equal((await r.clients.chair.rpc('documents.review', { comiteId: 'k1', id: drafts[0].id, comentario: 'x'.repeat(4001) })).status, 400);
    assert.equal((await r.clients.chair.rpc('documents.review', { comiteId: 'k1', id: 'not-an-id', estado: 'aprobada' })).status, 404);
  } finally {
    await r.close();
  }
});

test('sizes, types and empty files are refused with a reason, and nothing stays on disk', { timeout: 60_000 }, async () => {
  const r = await room({ env: { DOCUMENTS_POSICION_MB: '0.01' } });
  try {
    const limit = Math.round(0.01 * 1024 * 1024);
    const declared = await r.send('france', { tipo: 'posicion' }, samples.pdf(limit + 1));
    assert.equal(declared.status, 413);
    assert.match(declared.data.error, /^El archivo pesa más de 10 KB, el máximo para un documento de posición\./);
    // Without a declared length the server stops at the limit, and the answer still arrives.
    const bytes = samples.pdf(limit * 3);
    const stream = new ReadableStream({ start(controller) {
      for (let at = 0; at < bytes.length; at += 4096) controller.enqueue(bytes.subarray(at, at + 4096));
      controller.close();
    } });
    const streamed = await r.send('france', { tipo: 'posicion' }, stream);
    assert.equal(streamed.status, 413);
    assert.equal((await r.send('france', { tipo: 'posicion' }, samples.pdf(limit))).status, 201, 'exactly the limit fits');
    assert.equal((await r.send('chair', { tipo: 'guia' }, samples.pdf(limit * 3))).status, 201, 'each kind has its own limit');
    assert.deepEqual(await r.send('chair', { tipo: 'guia' }, samples.png(), { type: 'application/pdf' }),
      { status: 415, data: { error: 'Solo se admiten PDF, Word (.docx, .doc) u OpenDocument (.odt).' } });
    assert.equal((await r.send('chair', { tipo: 'guia' }, samples.xlsx())).status, 415);
    assert.deepEqual(await r.send('chair', { tipo: 'guia' }, Buffer.alloc(0)), { status: 400, data: { error: 'El archivo está vacío.' } });
    assert.equal((await r.send('chair', { tipo: 'otro' })).status, 400);
    assert.equal(filesIn(path.join(r.dir, '.tmp')).length, 0);
    assert.equal(filesIn(path.join(r.dir, 'conf')).length, 2);
    // The organization reads the limits it works with.
    const listed = await r.clients.org.ok('documents.list', { comiteId: 'k1' });
    assert.deepEqual(listed.limites, { guia: 25 * 1024 * 1024, posicion: limit, correccion: 10 * 1024 * 1024, resolucion: 5 * 1024 * 1024 });
  } finally {
    await r.close();
  }
});

test('a conference quota, the free-space floor and the upload budget refuse with a reason', { timeout: 60_000 }, async () => {
  let free = 10 * 1024 ** 3;
  const r = await room({ env: { DOCUMENTS_QUOTA_MB: '0.05' }, documents: { statfs: async () => ({ bavail: free / 4096, bsize: 4096 }) } });
  try {
    const quota = Math.round(0.05 * 1024 * 1024);
    assert.equal((await r.send('chair', { tipo: 'guia' }, samples.pdf(30_000))).status, 201);
    const over = await r.send('france', { tipo: 'posicion' }, samples.pdf(30_000));
    assert.deepEqual(over, { status: 507, data: { error: 'Esta conferencia ha llegado a su espacio para documentos (51 KB). ' +
      'Borra documentos antiguos o pide más espacio.' } });
    // A replacement counts only what it adds.
    assert.equal((await r.send('chair', { tipo: 'guia' }, samples.pdf(quota - 100))).status, 201);
    const { cuota } = await r.clients.chair.ok('documents.list', { comiteId: 'k1' });
    assert.deepEqual(cuota, { usado: quota - 100, total: quota });
    assert.equal((await r.send('chair', { tipo: 'guia' }, samples.pdf(1000))).status, 201);

    free = 1024 ** 3;
    const full = await r.send('france', { tipo: 'posicion' }, samples.pdf(1000));
    assert.deepEqual(full, { status: 507, data: { error: 'El servidor no tiene espacio libre para más documentos ahora mismo. Avisa a la organización.' } });
  } finally {
    await r.close();
  }

  const budget = createUploadBudget({ perMinute: 3, now: () => clock });
  let clock = 0;
  for (let n = 0; n < 3; n++) budget('session');
  assert.throws(() => budget('session'), { status: 429 });
  budget('other session');
  clock = 60_000;
  budget('session');

  const burst = await room();
  try {
    for (let n = 0; n < 30; n++) assert.equal((await burst.send('chair', { tipo: 'guia' }, samples.pdf(100))).status, 201);
    const refused = await burst.send('chair', { tipo: 'guia' }, samples.pdf(100));
    assert.deepEqual(refused, { status: 429, data: { error: 'Has subido demasiados documentos en poco tiempo. Espera un minuto y vuelve a intentarlo.' } });
    assert.equal((await burst.send('org', { tipo: 'guia' }, samples.pdf(100))).status, 201, 'the budget is per session');
  } finally {
    await burst.close();
  }
});

test('downloads stream the stored file with its type, name and private headers', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const content = samples.pdf(300_000);
    const sent = await r.send('chair', { tipo: 'guia', nombre: 'Guía de estudio – Ñandú.pdf' }, content, { type: 'text/html' });
    assert.equal(sent.data.documento.mime, 'application/pdf', 'the detected type is stored, not the one sent');
    const fetched = await r.fetch('france', sent.data.documento.id);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.headers.get('content-type'), 'application/pdf');
    assert.equal(fetched.headers.get('content-length'), String(content.length));
    assert.equal(fetched.headers.get('content-disposition'),
      `attachment; filename="Gu_a de estudio _ _and_.pdf"; filename*=UTF-8''Gu%C3%ADa%20de%20estudio%20%E2%80%93%20%C3%91and%C3%BA.pdf`);
    assert.equal(fetched.headers.get('cache-control'), 'private, no-store');
    assert.equal(fetched.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(fetched.headers.get('access-control-expose-headers'), 'Content-Disposition');
    assert.ok(fetched.body.equals(content));
    assert.equal(createHash('sha256').update(fetched.body).digest('hex'),
      (await r.server.db.query('SELECT sha256 FROM documentos WHERE id=$1', [sent.data.documento.id])).rows[0].sha256);

    assert.equal((await r.fetch('france', '00000000-0000-4000-8000-000000000000')).status, 404);
    assert.equal((await r.fetch('france', 'not-a-uuid')).status, 404);
    fs.rmSync(path.join(r.dir, 'conf'), { recursive: true });
    const gone = await r.fetch('france', sent.data.documento.id);
    assert.deepEqual([gone.status, gone.data.error], [404, 'El archivo de este documento ya no está en el servidor. Pide que lo vuelvan a subir.']);
  } finally {
    await r.close();
  }
});

test('documents count as activity; drafts expire after a month and the approved resolution stays', { timeout: 60_000 }, async () => {
  const r = await room();
  const db = r.server.db;
  try {
    await db.query(`UPDATE conferencias SET ultimo_cambio=now() - interval '6 months'`);
    const draft = (await r.send('france', { tipo: 'resolucion', titulo: 'Borrador viejo' })).data.documento;
    const recent = (await r.send('spain', { tipo: 'resolucion', titulo: 'Borrador reciente' })).data.documento;
    const approved = (await r.send('chair', { tipo: 'resolucion', titulo: 'Aprobada' })).data.documento;
    const activity = (await db.query('SELECT ultimo_cambio FROM conferencias')).rows[0].ultimo_cambio;
    assert.ok(Date.now() - new Date(activity).getTime() < 60_000, 'an upload counts as conference activity');
    await r.clients.chair.ok('documents.review', { comiteId: 'k1', id: approved.id, estado: 'aprobada' });
    await db.query(`UPDATE documentos SET actualizado_en=now() - interval '1 month' - interval '1 hour' WHERE id IN ($1,$2)`, [draft.id, approved.id]);
    await db.query(`UPDATE conferencias SET ultimo_cambio=now() - interval '6 months'`);
    assert.deepEqual(await cleanup(db), { messages: 0, crisisReplies: 0, conferences: 0, drafts: 1, cloudSaves: 0, cloudAccounts: 0 });
    assert.deepEqual((await r.list()).map(doc => doc.titulo).sort(), ['Aprobada', 'Borrador reciente']);
    const after = (await db.query('SELECT ultimo_cambio FROM conferencias')).rows[0].ultimo_cambio;
    assert.ok(Date.now() - new Date(after).getTime() > 100 * 24 * 3600 * 1000, 'expiring drafts is not activity');
    // A deletion by someone is activity.
    await r.clients.spain.ok('documents.delete', { comiteId: 'k1', id: recent.id });
    const deleted = (await db.query('SELECT ultimo_cambio FROM conferencias')).rows[0].ultimo_cambio;
    assert.ok(Date.now() - new Date(deleted).getTime() < 60_000);
  } finally {
    await r.close();
  }
});

test('the sweep deletes files no row names, never a recent upload, and frees deleted committees and conferences', { timeout: 60_000 }, async () => {
  const r = await room();
  const db = r.server.db;
  const folder = path.join(r.dir, 'conf');
  const age = async (file, hours) => { const time = new Date(Date.now() - hours * 3600 * 1000); await fsp.utimes(file, time, time); };
  try {
    const kept = (await r.send('chair', { tipo: 'guia' })).data.documento;
    const inK2 = (await upload(r.server.base, r.tokens.org, 'k2', { tipo: 'guia' }, samples.pdf())).data.documento;
    const stored = filesIn(folder);
    assert.equal(stored.length, 2);
    for (const name of stored) await age(path.join(folder, name), 2);
    const orphan = path.join(folder, '11111111-1111-4111-8111-111111111111');
    const fresh = path.join(folder, '22222222-2222-4222-8222-222222222222');
    const abandoned = path.join(r.dir, '.tmp', 'upload-33333333-3333-4333-8333-333333333333');
    const uploading = path.join(r.dir, '.tmp', 'upload-44444444-4444-4444-8444-444444444444');
    const foreign = path.join(folder, 'operator-notes.txt');
    for (const file of [orphan, fresh, abandoned, uploading, foreign]) await fsp.writeFile(file, 'x');
    for (const file of [orphan, abandoned, foreign]) await age(file, 2);

    assert.deepEqual(await r.server.server.documents.sweep(), { files: 2 });
    assert.deepEqual(filesIn(folder).sort(), [...stored, path.basename(fresh), 'operator-notes.txt'].sort());
    assert.deepEqual(filesIn(path.join(r.dir, '.tmp')), [path.basename(uploading)]);
    assert.ok((await r.fetch('france', kept.id)).body.length > 0, 'a stored document is untouched');

    // Deleting a committee removes its rows; the sweep then frees its files.
    await r.clients.org.ok('committee.delete', { comiteId: 'k2' });
    assert.deepEqual(await r.server.server.documents.sweep(), { files: 1 });
    assert.equal((await r.fetch('org', inK2.id)).status, 404);
    // An expired conference goes with all its files and its folder.
    await fsp.rm(fresh);
    await fsp.rm(foreign);
    await db.query(`UPDATE conferencias SET ultimo_cambio=now() - interval '1 year' - interval '1 day'`);
    const result = await cleanup(db);
    assert.equal(result.conferences, 1);
    await age(folder, 2);
    assert.deepEqual(await r.server.server.documents.sweep(), { files: 1 });
    assert.equal(fs.existsSync(folder), false, 'the empty conference folder is removed too');
  } finally {
    await r.close();
  }
});

test('startup requires an absolute DOCUMENTS_DIR', () => {
  const { createServer } = require('../server');
  const { env } = require('./support/harness');
  const db = { query: async () => ({ rows: [] }) };
  assert.throws(() => createServer(db, { ...env, DOCUMENTS_DIR: '' }), /DOCUMENTS_DIR/);
  assert.throws(() => createServer(db, { ...env, DOCUMENTS_DIR: 'relative/folder' }), /DOCUMENTS_DIR/);
  assert.throws(() => createServer(db, { ...env, DOCUMENTS_QUOTA_MB: '-1' }), /DOCUMENTS_QUOTA_MB/);
});
