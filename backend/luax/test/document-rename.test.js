// A delegation renamed by the Mesa keeps its documents: they are stored under its name, so they move
// with it (src/services/documents.js, moveDocuments; called from src/realtime/debate.js).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');
const { samples, upload, download } = require('./support/documents');

async function room(options) {
  const server = await startServer(options);
  const registered = await server.post('/conferencias/registro', { id: 'ren', nombre: 'Rename', pin_admin: 'rename-org-pin' });
  const org = await server.connect(registered.data.token);
  await org.ok('committee.create', { id: 'k1', nombre: 'K1', datos_json: {
    paises: [{ id: 'fr', nombre: 'France' }, { id: 'es', nombre: 'Spain' }, { id: 'it', nombre: 'Italy' }] } });
  const chairToken = (await org.ok('committee.session', { comiteId: 'k1', role: 'chair' })).token;
  const chair = await server.connect(chairToken);
  await chair.ok('committee.join', { comiteId: 'k1' });
  const clients = [org, chair];
  const r = {
    server, org, chair,
    act: (action, payload) => chair.ok('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION', payload: { action, payload } }),
    async delegate(country) {
      const { token } = (await server.post('/comites/k1/participantes', { role: 'delegate' })).data;
      const client = await server.connect(token);
      clients.push(client);
      await client.ok('committee.join', { comiteId: 'k1' });
      const own = {
        client, token,
        choose: name => client.ok('committee.command', { comiteId: 'k1', type: 'SELECT_COUNTRY', payload: { country: name } }),
        send: async query => (await upload(server.base, token, 'k1', query, samples.pdf())).data.documento,
        list: async () => (await client.ok('documents.list', { comiteId: 'k1' })).documentos,
        paper: async () => (await own.list()).find(doc => doc.tipo === 'posicion')
      };
      await own.choose(country);
      return own;
    },
    documents: async () => (await org.ok('documents.list', { comiteId: 'k1' })).documentos,
    async papers() {
      return Object.fromEntries((await r.documents()).filter(doc => doc.tipo === 'posicion').map(doc => [doc.pais, doc.id]));
    },
    async close() {
      clients.forEach(client => client.close());
      await server.close();
    }
  };
  return r;
}

test('a renamed delegation finds its paper and its drafts under the new name', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const france = await r.delegate('France');
    const paper = await france.send({ tipo: 'posicion' });
    const draft = await france.send({ tipo: 'resolucion', titulo: 'Proyecto' });
    await r.chair.ok('documents.review', { comiteId: 'k1', id: paper.id, estado: 'aprobado', comentario: 'Bien.' });

    const before = r.chair.pushes('conf-event', 'documents.changed').length;
    await r.act('actualizarPais', { id: 'fr', nuevosCampos: { nombre: 'République française' } });
    await settle();
    assert.equal(r.chair.pushes('conf-event', 'documents.changed').length, before + 1, 'open lists are told to refresh');
    await france.choose('République française');
    const moved = await france.paper();
    assert.deepEqual([moved?.id, moved?.pais, moved?.estado, moved?.comentario, moved?.version],
      [paper.id, 'République française', 'aprobado', 'Bien.', 1]);
    assert.equal((await download(r.server.base, france.token, paper.id)).status, 200);
    assert.equal((await france.list()).find(doc => doc.id === draft.id).pais, 'République française');
    // Its next version replaces the same paper.
    const next = await france.send({ tipo: 'posicion' });
    assert.deepEqual([next.id, next.version], [paper.id, 2]);

    // The whole list replaced, by an action and by an import: the delegation with the same id.
    await r.act('setPaises', { paises: [{ id: 'es', nombre: 'Spain' }, { id: 'fr', nombre: 'Francia' }] });
    await settle();
    assert.deepEqual(await r.papers(), { Francia: paper.id });
    await r.org.ok('committee.update', { comiteId: 'k1', datos_json: { paises: [{ id: 'fr', nombre: 'Gaul' }, { id: 'es', nombre: 'Spain' }] } });
    await settle();
    assert.deepEqual(await r.papers(), { Gaul: paper.id });
  } finally {
    await r.close();
  }
});

test('whoever represents a renamed delegation stays in it, in the room, away or with a personal code', { timeout: 60_000 }, async () => {
  const r = await room();
  const extra = [];
  try {
    const france = await r.delegate('France');
    const spain = await r.delegate('Spain');
    const { perfil } = await r.org.ok('profiles.create', { rol: 'delegate', nombre: 'Ada', comiteId: 'k1', pais: 'Italy' });
    const paper = await france.send({ tipo: 'posicion' });
    spain.client.close(); // its phone locks: the delegation is kept for it
    await settle();

    await r.act('setPaises', { paises: [{ id: 'fr', nombre: 'Francia', estatus: 'Presente' }, { id: 'es', nombre: 'España', estatus: 'Presente' },
      { id: 'it', nombre: 'Italia', estatus: 'Presente' }] });
    await settle();
    const told = france.client.pushes('luax-message').map(m => m.data ?? m).filter(m => m.type === 'SELECT_COUNTRY_RESULT').at(-1);
    assert.deepEqual([told.payload.success, told.payload.country], [true, 'Francia']);
    assert.equal((await france.paper()).id, paper.id, 'finds its paper without choosing again');
    await france.client.ok('committee.command', { comiteId: 'k1', type: 'REQUEST_SPEAKING', payload: { speechType: 'GSL', details: {} } });

    const back = await r.server.connect(spain.token);
    extra.push(back);
    assert.equal((await back.ok('committee.join', { comiteId: 'k1' })).country, 'España');

    const signed = await r.server.post('/acceso', { codigo: perfil.codigo });
    const ada = await r.server.connect(signed.data.token);
    extra.push(ada);
    assert.equal((await ada.ok('committee.join', { comiteId: 'k1' })).country, 'Italia');
    const other = await r.delegate('Francia').then(() => null, error => error);
    assert.ok(other, 'nobody else can take the renamed delegation');
  } finally {
    extra.forEach(client => client.close());
    await r.close();
  }
});

test('a rename never loses a paper: another one under the new name is kept aside, and names in use are respected', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const [france, spain, italy] = [await r.delegate('France'), await r.delegate('Spain'), await r.delegate('Italy')];
    const papers = { france: await france.send({ tipo: 'posicion' }), spain: await spain.send({ tipo: 'posicion' }),
      italy: await italy.send({ tipo: 'posicion' }) };

    // Italy leaves the list and its paper stays; France then takes that name.
    await r.act('eliminarPais', { id: 'it' });
    await r.act('actualizarPais', { id: 'fr', nuevosCampos: { nombre: 'Italy' } });
    await settle();
    assert.deepEqual(await r.papers(), { Italy: papers.france.id, 'Italy (2)': papers.italy.id, Spain: papers.spain.id });
    await italy.client.ok('committee.command', { comiteId: 'k1', type: 'RELEASE_COUNTRY', payload: {} });
    await france.choose('Italy');
    assert.equal((await france.paper()).id, papers.france.id);

    // Two names exchanged, or a name another delegation has: each paper stays with its name.
    await r.act('setPaises', { paises: [{ id: 'fr', nombre: 'Spain' }, { id: 'es', nombre: 'Italy' }] });
    await settle();
    assert.deepEqual(await r.papers(), { Italy: papers.france.id, 'Italy (2)': papers.italy.id, Spain: papers.spain.id });
    for (const { id } of Object.values(papers)) assert.equal((await download(r.server.base, r.org.socket.auth.token, id)).status, 200);
  } finally {
    await r.close();
  }
});

test('documents that could not be moved are moved later, by the next server too if this one dies', { timeout: 60_000 }, async () => {
  const r = await room();
  const { db } = r.server;
  const query = db.query.bind(db);
  try {
    const france = await r.delegate('France');
    const paper = await france.send({ tipo: 'posicion' });
    let down = true;
    db.query = (sql, params) => down && sql.includes('INSERT INTO documentos')
      ? Promise.reject(Object.assign(new Error('disk full'), { code: '53100' })) : query(sql, params);
    await r.act('actualizarPais', { id: 'fr', nuevosCampos: { nombre: 'Francia' } });
    await settle();
    assert.deepEqual(await r.papers(), { France: paper.id });
    down = false;
    for (let i = 0; i < 100 && !(await r.papers()).Francia; i++) await settle(50);
    assert.deepEqual(await r.papers(), { Francia: paper.id });
    // A name no document can carry leaves them where they were, and does not block later renames.
    await r.act('actualizarPais', { id: 'fr', nuevosCampos: { nombre: 'x'.repeat(200) } });
    await settle();
    assert.deepEqual(await r.papers(), { Francia: paper.id });
  } finally {
    db.query = query;
    await r.close();
  }

  // The process dies after the rename is acknowledged and before its documents moved.
  const dying = await room({ persistDelay: 3_600_000 });
  let next;
  try {
    const paper = await (await dying.delegate('France')).send({ tipo: 'posicion' });
    const shared = dying.server.db;
    const run = shared.query.bind(shared);
    let dead = true;
    shared.query = (sql, params) => dead && sql.includes('INSERT INTO documentos')
      ? Promise.reject(Object.assign(new Error('dying'), { code: '53100' })) : run(sql, params);
    await dying.act('actualizarPais', { id: 'fr', nuevosCampos: { nombre: 'Francia' } });
    next = await startServer({ db: { query: run } });
    await settle();
    assert.deepEqual(await dying.papers(), { Francia: paper.id });
    dead = false;
  } finally {
    if (next) await next.close({ keepDatabase: true });
    await dying.close();
  }
});
