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

test('guides add up to ten; a paper and its Mesa correction share one file, each upload a new version', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const first = await r.send('org', { tipo: 'guia', nombre: 'Guía v1.pdf', titulo: 'Guía de estudio' });
    assert.deepEqual([first.status, first.data.documento.publico], [201, true], 'a guide starts public');
    const content = samples.pdf(2000);
    const second = await r.send('chair', { tipo: 'guia', nombre: 'Anexo.pdf', publico: '0' }, content);
    assert.equal(second.status, 201);
    assert.notEqual(second.data.documento.id, first.data.documento.id, 'a second guide is another document');
    assert.deepEqual([second.data.documento.version, second.data.documento.titulo, second.data.documento.nombre,
      second.data.documento.subidoPorRol, second.data.documento.publico], [1, null, 'Anexo.pdf', 'chair', false]);
    const untitled = await r.send('chair', { tipo: 'guia', titulo: 'Temas' });
    assert.equal(untitled.data.documento.nombre, 'Temas.pdf', 'a guide sent without a name is named after its title');
    assert.equal((await r.send('chair', { tipo: 'guia', publico: 'quizá' })).status, 400);
    for (let n = 3; n < 10; n++) assert.equal((await r.send('chair', { tipo: 'guia' })).status, 201);
    assert.deepEqual(await r.send('org', { tipo: 'guia' }),
      { status: 409, data: { error: 'Este comité ya tiene 10 guías de estudio. Borra alguna antes de subir otra.' } });
    assert.equal(filesIn(path.join(r.dir, 'conf')).length, 10);
    assert.equal((await r.list('spain')).filter(doc => doc.tipo === 'guia').length, 9, 'the private guide stays with the Mesa');
    assert.equal((await r.fetch('spain', second.data.documento.id)).status, 404);
    assert.ok((await r.fetch('chair', second.data.documento.id)).body.equals(content));

    // France sends a paper (the query cannot file it under another delegation); the chair corrects it
    // by sending the corrected file, which replaces France's: one file per delegation.
    const paper = await r.send('france', { tipo: 'posicion', nombre: 'posicion.docx', pais: 'Spain' }, samples.docx());
    assert.deepEqual([paper.status, paper.data.documento.pais, paper.data.documento.estado, paper.data.documento.publico],
      [201, 'France', 'pendiente', false]);
    await r.clients.chair.ok('documents.review', { comiteId: 'k1', id: paper.data.documento.id, comentario: 'Cita fuentes.' });
    const before = filesIn(path.join(r.dir, 'conf')).length;
    const corrected = samples.pdf(3000);
    const correction = await r.send('chair', { tipo: 'correccion', pais: 'FRANCE', nombre: 'corregido.pdf' }, corrected);
    assert.equal(correction.status, 201);
    assert.deepEqual([correction.data.documento.id, correction.data.documento.tipo, correction.data.documento.pais,
      correction.data.documento.version, correction.data.documento.estado, correction.data.documento.comentario,
      correction.data.documento.nombre, correction.data.documento.subidoPorRol],
    [paper.data.documento.id, 'posicion', 'France', 2, 'revisado', 'Cita fuentes.', 'corregido.pdf', 'chair']);
    assert.equal(filesIn(path.join(r.dir, 'conf')).length, before, 'the corrected file replaced the delegation\'s');
    assert.ok((await r.fetch('france', paper.data.documento.id)).body.equals(corrected), 'France downloads the corrected file');
    // tipo=posicion with a delegation does the same for the organization and the Mesa.
    const byOrg = await r.send('org', { tipo: 'posicion', pais: 'France' }, samples.odt());
    assert.deepEqual([byOrg.data.documento.id, byOrg.data.documento.version], [paper.data.documento.id, 3]);

    // The delegation's new version overwrites it and waits for review; the feedback stays visible.
    const again = await r.send('france', { tipo: 'posicion', nombre: 'posicion v4.odt' }, samples.odt());
    assert.equal(again.data.documento.id, paper.data.documento.id);
    assert.deepEqual([again.data.documento.version, again.data.documento.estado, again.data.documento.comentario,
      again.data.documento.mime], [4, 'pendiente', 'Cita fuentes.', 'application/vnd.oasis.opendocument.text']);
    assert.deepEqual((await r.list('france')).filter(doc => doc.tipo === 'posicion').map(doc => doc.id), [paper.data.documento.id]);
    assert.equal(filesIn(path.join(r.dir, 'conf')).length, before);
    assert.equal(filesIn(path.join(r.dir, '.tmp')).length, 0, 'no temporary file is left behind');

    // A correction needs a paper; a delegation can only send while it is on the committee's list.
    const unnamed = await r.send('spain', { tipo: 'posicion' }, samples.doc());
    assert.equal(unnamed.data.documento.nombre, 'Posición Spain.doc');
    await r.clients.spain.ok('documents.delete', { comiteId: 'k1', id: unnamed.data.documento.id });
    const missing = await r.send('chair', { tipo: 'correccion', pais: 'Spain' });
    assert.deepEqual([missing.status, missing.data.error], [404, 'Esta delegación aún no ha enviado su documento de posición.']);
    assert.equal((await r.send('org', { tipo: 'posicion', pais: 'Spain' })).status, 404, 'nor the Mesa sends a paper for one');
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

test('the Mesa adds the paper a delegation gave it by another route, in the delegation\'s name', { timeout: 60_000 }, async () => {
  const r = await room();
  const add = (who, query, body) => r.send(who, { tipo: 'posicion', recibido: '1', ...query }, body);
  const paper = async who => (await r.list(who)).find(doc => doc.tipo === 'posicion' && doc.pais === 'Spain');
  try {
    const body = samples.pdf(2500);
    const added = await add('chair', { pais: ' spain ', nombre: 'por correo.pdf' }, body);
    assert.equal(added.status, 201);
    const { id, pais, estado, version, recibido, subidoPorRol, publico } = added.data.documento;
    assert.deepEqual({ pais, estado, version, recibido, subidoPorRol, publico },
      { pais: 'Spain', estado: 'pendiente', version: 1, recibido: true, subidoPorRol: 'chair', publico: false });
    assert.equal((await paper('spain')).id, id, 'the delegation finds it as its own');
    assert.ok((await r.fetch('spain', id)).body.equals(body));
    assert.equal((await r.fetch('france', id)).status, 404, 'and it is as private as any other');

    // A newer one arrives by email. What the chair has on screen is what it replaces.
    const newer = await add('org', { pais: 'Spain', version: '1' }, samples.docx());
    assert.deepEqual([newer.status, newer.data.documento.version, newer.data.documento.recibido, newer.data.documento.estado], [201, 2, true, 'pendiente']);
    const own = await r.send('spain', { tipo: 'posicion' }, samples.odt());
    assert.deepEqual([own.data.documento.version, own.data.documento.recibido], [3, false]);
    for (const version of ['2', '0', undefined, 'x']) {
      const late = await add('chair', { pais: 'Spain', ...(version && { version }) });
      assert.deepEqual([late.status, late.data.error], [409, 'El documento de esta delegación acaba de cambiar. Míralo antes de sustituirlo.']);
    }
    assert.equal((await paper('chair')).version, 3, 'what the delegation sent is still there');
    const corrected = await r.send('chair', { tipo: 'correccion', pais: 'Spain' });
    assert.deepEqual([corrected.data.documento.version, corrected.data.documento.recibido, corrected.data.documento.estado], [4, false, 'revisado']);

    // Two chairs add the same one at once: one gets in, the other is told.
    const both = await Promise.all([add('chair', { pais: 'France' }), add('org', { pais: 'France' })]);
    assert.deepEqual(both.map(result => result.status).sort(), [201, 409]);

    assert.deepEqual((await add('chair', { pais: 'Atlantis' })).status, 409, 'only for a delegation of the committee');
    assert.equal((await add('chair', {})).status, 400);
    // A delegation cannot pass its paper off as received, nor send another's.
    const claimed = await add('spain', { pais: 'France', version: '4' });
    assert.deepEqual([claimed.data.documento.pais, claimed.data.documento.recibido, claimed.data.documento.subidoPorRol], ['Spain', false, 'delegate']);
    assert.equal(filesIn(path.join(r.dir, '.tmp')).length, 0);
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
    assert.deepEqual(listed.limites, { guia: 25 * 1024 * 1024, posicion: limit, correccion: 10 * 1024 * 1024, resolucion: 5 * 1024 * 1024,
      normas: 25 * 1024 * 1024, normas_comite: 25 * 1024 * 1024 });
    // The Mesa's correction of a paper has the correction's limit.
    assert.equal((await r.send('chair', { tipo: 'correccion', pais: 'France' }, samples.pdf(limit * 3))).status, 201);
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
    assert.equal((await r.send('france', { tipo: 'posicion' }, samples.pdf(quota - 30_000 - 100))).status, 201);
    const { cuota } = await r.clients.chair.ok('documents.list', { comiteId: 'k1' });
    assert.deepEqual(cuota, { usado: quota - 100, total: quota });
    // A replacement counts only what it adds.
    assert.equal((await r.send('france', { tipo: 'posicion' }, samples.pdf(quota - 30_000))).status, 201);
    assert.equal((await r.send('chair', { tipo: 'correccion', pais: 'France' }, samples.pdf(1000))).status, 201);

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
    for (let n = 0; n < 30; n++) assert.equal((await burst.send('france', { tipo: 'posicion' }, samples.pdf(100))).status, 201);
    const refused = await burst.send('france', { tipo: 'posicion' }, samples.pdf(100));
    assert.deepEqual(refused, { status: 429, data: { error: 'Has subido demasiados documentos en poco tiempo. Espera un minuto y vuelve a intentarlo.' } });
    assert.equal((await burst.send('spain', { tipo: 'posicion' }, samples.pdf(100))).status, 201, 'the budget is per session');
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
    assert.deepEqual(await cleanup(db), { messages: 0, crisisReplies: 0, conferences: 0, crisisImages: 0, drafts: 1, cloudSaves: 0, cloudAccounts: 0 });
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

test('the Mesa and the organization make guides and position papers public or private', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const guide = (await r.send('chair', { tipo: 'guia', publico: 'false' })).data.documento;
    const france = (await r.send('france', { tipo: 'posicion' })).data.documento;
    const spain = (await r.send('spain', { tipo: 'posicion' })).data.documento;
    const ids = async who => (await r.list(who)).map(doc => doc.id).sort();
    assert.deepEqual(await ids('spain'), [spain.id], 'a private guide and another delegation\'s private paper stay hidden');
    const shown = await r.clients.chair.ok('documents.visibility', { comiteId: 'k1', id: guide.id, publico: true });
    assert.deepEqual([shown.cambiados, shown.documentos[0].publico], [1, true]);
    assert.deepEqual(await ids('spain'), [guide.id, spain.id].sort());
    // France's paper made public: Spain reads it, by list and download alike.
    await r.clients.org.ok('documents.visibility', { comiteId: 'k1', id: france.id, publico: true });
    assert.deepEqual(await ids('spain'), [guide.id, spain.id, france.id].sort());
    assert.equal((await r.fetch('spain', france.id)).status, 200);
    assert.equal((await r.send('france', { tipo: 'posicion' })).data.documento.publico, true, 'a new version keeps its visibility');
    // Every paper of the committee at once; only the ones that change count.
    assert.equal((await r.clients.chair.ok('documents.visibility', { comiteId: 'k1', tipo: 'posicion', publico: true })).cambiados, 1);
    assert.equal((await r.fetch('france', spain.id)).status, 200);
    assert.equal((await r.clients.chair.ok('documents.visibility', { comiteId: 'k1', tipo: 'posicion', publico: false })).cambiados, 2);
    assert.deepEqual(await ids('spain'), [guide.id, spain.id].sort());
    assert.equal((await r.fetch('spain', france.id)).status, 404);
    assert.equal((await r.fetch('france', france.id)).status, 200, 'a delegation always reads its own paper');
    // Delegations never decide; only guides and papers have a visibility, and it is a boolean.
    assert.equal((await r.clients.france.rpc('documents.visibility', { comiteId: 'k1', id: france.id, publico: true })).status, 403);
    const draft = (await r.send('france', { tipo: 'resolucion', titulo: 'P' })).data.documento;
    assert.equal((await r.clients.chair.rpc('documents.visibility', { comiteId: 'k1', id: draft.id, publico: true })).status, 400);
    assert.equal((await r.clients.chair.rpc('documents.visibility', { comiteId: 'k1', id: guide.id, publico: 'sí' })).status, 400);
    assert.equal((await r.clients.chair.rpc('documents.visibility', { comiteId: 'k1', id: guide.id })).status, 400);
  } finally {
    await r.close();
  }
});

test('the conference rules reach the whole conference; special rules reach their committee only', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const { perfiles } = await r.clients.org.ok('profiles.import', { perfiles: [{ rol: 'delegate', nombre: 'Peru', comiteId: 'k2', pais: 'Peru' }] });
    r.tokens.peru = (await r.server.post('/acceso', { codigo: perfiles[0].codigo })).data.token;
    r.clients.peru = await r.server.connect(r.tokens.peru);
    const inK2 = async who => (await r.clients[who].ok('documents.list', { comiteId: 'k2' })).documentos;
    // Only the organization uploads the conference's rules, through any committee; a new upload replaces them.
    assert.equal((await r.send('chair', { tipo: 'normas' })).status, 403);
    assert.equal((await r.send('france', { tipo: 'normas' })).status, 403);
    const rules = (await r.send('org', { tipo: 'normas' })).data.documento;
    assert.deepEqual([rules.tipo, rules.nombre, rules.version], ['normas', 'Normas de la conferencia.pdf', 1]);
    const again = (await upload(r.server.base, r.tokens.org, 'k2', { tipo: 'normas', nombre: 'Reglamento.pdf' }, samples.pdf())).data.documento;
    assert.deepEqual([again.id, again.version, again.nombre], [rules.id, 2, 'Reglamento.pdf']);
    for (const who of ['org', 'chair', 'france', 'spain']) assert.ok((await r.list(who)).some(doc => doc.id === rules.id), who);
    assert.deepEqual((await inK2('peru')).map(doc => doc.id), [rules.id]);
    assert.equal((await r.fetch('france', rules.id)).status, 200);

    // Special rules: the organization or the committee's chair, one file per committee, read by that committee.
    assert.equal((await r.send('france', { tipo: 'normas_comite' })).status, 403);
    const special = (await r.send('chair', { tipo: 'normas_comite' })).data.documento;
    assert.equal(special.nombre, 'Normas especiales.pdf');
    const replaced = (await r.send('org', { tipo: 'normas_comite', nombre: 'Crisis.pdf' })).data.documento;
    assert.deepEqual([replaced.id, replaced.version, replaced.nombre], [special.id, 2, 'Crisis.pdf']);
    assert.ok((await r.list('spain')).some(doc => doc.id === special.id));
    assert.equal((await download(r.server.base, r.tokens.peru, special.id)).status, 404, 'another committee does not read them');
    assert.deepEqual((await inK2('peru')).map(doc => doc.tipo), ['normas']);
    assert.equal(filesIn(path.join(r.dir, 'conf')).length, 2, 'one file each');

    // Deletion: special rules by the chair or the organization; the conference's rules by the organization.
    assert.equal((await r.clients.france.rpc('documents.delete', { comiteId: 'k1', id: special.id })).status, 403);
    assert.equal((await r.clients.chair.rpc('documents.delete', { comiteId: 'k1', id: rules.id })).status, 403);
    await r.clients.chair.ok('documents.delete', { comiteId: 'k1', id: special.id });
    await r.clients.org.ok('documents.delete', { comiteId: 'k2', id: rules.id });
    assert.deepEqual(await r.list('spain'), []);
    assert.equal(filesIn(path.join(r.dir, 'conf')).length, 0);
  } finally {
    await r.close();
  }
});

test('schema 12 makes each correction its paper\'s newest version and keeps existing guides public', { timeout: 60_000 }, async () => {
  const { createTestDatabase } = require('./support/database');
  const { migrate } = require('../src/db/migrate');
  const db = await createTestDatabase({ upTo: 11 });
  const pin = 'scrypt:' + '0'.repeat(32) + ':' + '0'.repeat(64);
  const file = n => `0000000${n}-0000-4000-8000-000000000000`;
  const row = (tipo, pais, archivo, extra = '') => db.query(`INSERT INTO documentos(conferencia_id,comite_id,tipo,pais,archivo,nombre_archivo,
      mime,tamano,sha256,estado,comentario,subido_por_rol,subido_por,version${extra ? ',subido_en' : ''})
    VALUES('conf','k1',$1,$2,$3,$4,'application/pdf',10,$5,$6,$7,$8,'u',$9${extra ? ",now() + interval '1 minute'" : ''}) RETURNING id`,
  [tipo, pais, archivo, tipo + '.pdf', 'a'.repeat(64), { posicion: 'pendiente' }[tipo] ?? null,
    tipo === 'posicion' ? 'Cita fuentes' : null, tipo === 'correccion' ? 'chair' : 'delegate', tipo === 'posicion' ? 2 : 1]);
  try {
    await db.query(`INSERT INTO conferencias(id,nombre,pin_admin) VALUES('conf','Conf',$1)`, [pin]);
    await db.query(`INSERT INTO comites(id,conferencia_id,nombre) VALUES('k1','conf','K1')`);
    const guide = (await row('guia', null, file(1))).rows[0].id;
    const corrected = (await row('posicion', 'France', file(2))).rows[0].id;
    const alone = (await row('posicion', 'Spain', file(3))).rows[0].id;
    await row('correccion', 'france', file(4), 'later');
    await migrate(db);
    const after = Object.fromEntries((await db.query('SELECT * FROM documentos')).rows.map(doc => [doc.id, doc]));
    assert.deepEqual(Object.keys(after).sort(), [guide, corrected, alone].sort(), 'no correction row is left');
    assert.equal(after[guide].publico, true);
    assert.deepEqual([after[corrected].archivo, after[corrected].nombre_archivo, after[corrected].version, after[corrected].estado,
      after[corrected].comentario, after[corrected].subido_por_rol, after[corrected].publico],
    [file(4), 'correccion.pdf', 3, 'revisado', 'Cita fuentes', 'chair', false]);
    assert.deepEqual([after[alone].archivo, after[alone].version, after[alone].estado], [file(3), 2, 'pendiente']);
    // A second guide and the rules fit the new shape; a correction no longer does.
    await row('guia', null, file(5));
    await assert.rejects(row('correccion', 'Spain', file(6)));
  } finally {
    await db.end();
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
