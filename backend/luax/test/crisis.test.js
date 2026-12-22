// The crisis room held by the server (src/realtime/crisis.js): who receives each event, prepared and
// scheduled events, the shared clock, receipts, replies, images and what survives a restart.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');
const { cleanup } = require('../src/db/cleanup');
const { clockMinutes } = require('../src/shared/crisis.mjs');

async function room(options) {
  const server = await startServer(options);
  const { post } = server;
  const alpha = await post('/conferencias/registro', { id: 'alpha', nombre: 'Alpha', pin_admin: 'alpha-org-pin', pin_acceso: 'alpha-access' });
  const org = await server.connect(alpha.data.token);
  await org.ok('committee.create', { id: 'c1', nombre: 'Crisis', datos_json: { paises: [{ nombre: 'France' }, { nombre: 'Spain' }, { nombre: 'Cuba' }] } });
  await org.ok('committee.create', { id: 'c2', nombre: 'Other', datos_json: { paises: [{ nombre: 'Peru' }] } });
  const { perfiles } = await org.ok('profiles.import', { perfiles: [
    { rol: 'backroom', nombre: 'Backroom', comiteId: 'c1' },
    { rol: 'chair', nombre: 'Chair', comiteId: 'c1' },
    { rol: 'staff', nombre: 'Staff', comiteId: 'c1' },
    { rol: 'delegate', nombre: 'France', comiteId: 'c1', pais: 'France' },
    { rol: 'delegate', nombre: 'Spain', comiteId: 'c1', pais: 'Spain' },
    { rol: 'delegate', nombre: 'Peru', comiteId: 'c2', pais: 'Peru' }
  ] });
  org.close();
  const names = ['backroom', 'chair', 'staff', 'france', 'spain', 'peru'];
  const tokens = {};
  const c = {};
  for (const [index, name] of names.entries()) {
    tokens[name] = (await post('/acceso', { codigo: perfiles[index].codigo })).data.token;
    c[name] = await server.connect(tokens[name]);
    await c[name].ok('committee.join', { comiteId: name === 'peru' ? 'c2' : 'c1' });
  }
  const command = (name, type, payload = {}) => c[name].ok('committee.command', { comiteId: name === 'peru' ? 'c2' : 'c1', type, payload });
  const attempt = (name, type, payload = {}) => c[name].rpc('committee.command', { comiteId: name === 'peru' ? 'c2' : 'c1', type, payload });
  const crisisPushes = name => c[name].pushes('luax-message', 'CRISIS').map(push => push.payload);
  const sawEvent = (name, title) => crisisPushes(name).some(push => (push.events || []).some(event => event.title === title));
  return { server, tokens, c, command, attempt, crisisPushes, sawEvent,
    async close(options) {
      for (const client of Object.values(c)) client.close();
      await server.close(options);
    } };
}

const event = (title, extra = {}) => ({ title, severity: 'ultima', topic: 'militar', source: 'Inteligencia', text: 'Detalles', scope: 'sala', ...extra });

test('a room event reaches the whole committee and only it; a private one only the delegations it names', { timeout: 60_000 }, async () => {
  const w = await room();
  try {
    const { event: open } = await w.command('backroom', 'CRISIS_PUBLISH', { item: event('Rampas de misiles', { countries: ['france', 'Cuba'] }) });
    assert.deepEqual(open.countries, ['France', 'Cuba'], 'delegations are stored as the committee lists them');
    await settle();
    for (const name of ['backroom', 'chair', 'staff', 'france', 'spain']) assert.ok(w.sawEvent(name, 'Rampas de misiles'), name);
    assert.equal(w.sawEvent('peru', 'Rampas de misiles'), false, 'another committee hears nothing');
    assert.equal(w.crisisPushes('france').at(-1).onAir, open.id, 'a room event goes on screen');

    const { event: secret } = await w.command('chair', 'CRISIS_PUBLISH', { item: event('Oferta reservada', { scope: 'implicadas', countries: ['France'] }) });
    await settle();
    assert.ok(w.sawEvent('france', 'Oferta reservada'));
    assert.ok(w.sawEvent('backroom', 'Oferta reservada'));
    for (const name of ['spain', 'staff', 'peru']) assert.equal(w.sawEvent(name, 'Oferta reservada'), false, name);
    assert.equal((await w.command('spain', 'CRISIS_STATE')).events.some(item => item.id === secret.id), false);
    assert.equal((await w.command('france', 'CRISIS_STATE')).onAir, open.id, 'a private event never replaces what the room sees');
    assert.equal((await w.attempt('chair', 'CRISIS_PROJECT', { id: secret.id })).status, 409);
    assert.equal((await w.attempt('chair', 'CRISIS_PUBLISH', { item: event('Sin destino', { scope: 'implicadas' }) })).status, 400);
    assert.equal((await w.attempt('chair', 'CRISIS_PUBLISH', { item: event('Fantasma', { countries: ['Atlantis'] }) })).status, 400);

    // Delegates and staff never read prepared events, receipts or anyone else's replies.
    await w.command('backroom', 'CRISIS_PREPARE', { item: event('Borrador secreto') });
    await settle();
    for (const name of ['france', 'spain', 'staff']) {
      const view = await w.command(name, 'CRISIS_STATE');
      assert.equal('prepared' in view, false, name);
      assert.equal('receipts' in view, false, name);
      assert.equal(w.crisisPushes(name).some(push => 'prepared' in push), false, name);
    }
    assert.equal((await w.command('chair', 'CRISIS_STATE')).prepared[0].title, 'Borrador secreto');
    assert.equal((await w.attempt('staff', 'CRISIS_PUBLISH', { item: event('No') })).status, 403);
    assert.equal((await w.attempt('france', 'CRISIS_CLOCK', { running: true })).status, 403);

    // The join answer carries each person's view.
    const rejoined = await w.c.spain.ok('committee.join', { comiteId: 'c1' });
    assert.deepEqual(rejoined.crisis.events.map(item => item.title), ['Rampas de misiles']);
  } finally {
    await w.close();
  }
});

test('a scheduled event goes out by itself when the shared clock reaches its time', { timeout: 60_000 }, async () => {
  const w = await room();
  try {
    const { clock } = await w.command('backroom', 'CRISIS_CLOCK', { set: 600, running: true, speed: 60 });
    assert.equal(clock.speed, 60);
    await settle();
    assert.deepEqual(w.crisisPushes('spain').at(-1).clock, clock, 'every screen gets the same clock');
    const { prepared } = await w.command('backroom', 'CRISIS_PREPARE', { item: event('Cuarentena naval'), when: 601 });
    const released = await w.c.france.waitFor(e => e.event === 'luax-message' && e.data.type === 'CRISIS' &&
      (e.data.payload.events || []).some(item => item.title === 'Cuarentena naval'), 5000);
    const issued = released.data.payload.events.find(item => item.title === 'Cuarentena naval');
    assert.equal(issued.at, 601, 'it carries the time it was planned for');
    const view = await w.command('chair', 'CRISIS_STATE');
    assert.equal(view.prepared.some(item => item.id === prepared.id), false);
    assert.equal(view.onAir, issued.id);

    // A jump past a scheduled time releases it at once; a paused clock keeps the rest waiting.
    await w.command('backroom', 'CRISIS_CLOCK', { running: false });
    await w.command('backroom', 'CRISIS_PREPARE', { item: event('Tras el salto'), when: 700 });
    await w.command('backroom', 'CRISIS_PREPARE', { item: event('Mucho después'), when: 5000 });
    await w.command('backroom', 'CRISIS_CLOCK', { jump: 120 });
    await settle();
    const after = await w.command('chair', 'CRISIS_STATE');
    assert.ok(after.events.some(item => item.title === 'Tras el salto'));
    assert.deepEqual(after.prepared.map(item => item.title), ['Mucho después']);
    assert.ok(Math.abs(clockMinutes(after.clock) - 721) < 2);
  } finally {
    await w.close();
  }
});

test('receipts and replies reach the managers, and a reply only comes from a delegation the event names', { timeout: 60_000 }, async () => {
  const w = await room();
  try {
    const { event: room } = await w.command('backroom', 'CRISIS_PUBLISH', { item: event('Para todos', { countries: ['France'] }) });
    await w.command('france', 'CRISIS_ACK', { ids: [room.id] });
    await w.command('spain', 'CRISIS_ACK', { ids: [room.id, 'ev-unknown'] });
    await w.command('france', 'CRISIS_ACK', { ids: [room.id] });
    await settle();
    assert.deepEqual(w.crisisPushes('backroom').at(-1).receipts[room.id], { received: 2, of: 3 });
    assert.equal(w.crisisPushes('france').some(push => push.receipts), false, 'delegations do not see who received it');

    const { reply } = await w.command('france', 'CRISIS_REPLY', { id: room.id, text: 'Pedimos una sesión cerrada' });
    assert.equal(reply.country, 'France');
    assert.equal((await w.attempt('spain', 'CRISIS_REPLY', { id: room.id, text: 'Yo también' })).status, 403);
    await settle();
    assert.ok(w.crisisPushes('chair').some(push => push.replies?.[0]?.text === 'Pedimos una sesión cerrada'));
    assert.ok(w.crisisPushes('france').some(push => push.replies?.[0]?.text === 'Pedimos una sesión cerrada'));
    assert.equal(w.crisisPushes('spain').some(push => push.replies), false);
    assert.deepEqual((await w.command('spain', 'CRISIS_STATE')).replies, []);
    for (let i = 1; i < 5; i++) await w.command('france', 'CRISIS_REPLY', { id: room.id, text: 'Otra ' + i });
    assert.equal((await w.attempt('france', 'CRISIS_REPLY', { id: room.id, text: 'Sexta' })).status, 409);

    await w.command('chair', 'CRISIS_UPDATE', { id: room.id, status: 'resuelto' });
    assert.equal((await w.attempt('france', 'CRISIS_REPLY', { id: room.id, text: 'Tarde' })).status, 409);

    // Replies are messages: they go one calendar month after they were sent.
    await w.server.db.query("UPDATE crisis_respuestas SET creado_en=now() - interval '1 month' - interval '1 day'");
    assert.equal((await cleanup(w.server.db)).crisisReplies, 5);
  } finally {
    await w.close();
  }
});

test('the crisis survives a restart, and removing an event can be undone', { timeout: 60_000 }, async () => {
  const w = await room();
  let second;
  try {
    const { event: first } = await w.command('backroom', 'CRISIS_PUBLISH', { item: event('Primero') });
    await w.command('backroom', 'CRISIS_PREPARE', { item: event('Preparado'), when: null });
    await w.command('backroom', 'CRISIS_SETTINGS', { channel: 'Canal de la sala' });
    await w.command('france', 'CRISIS_ACK', { ids: [first.id] });
    const { event: removed, receipts } = await w.command('chair', 'CRISIS_REMOVE', { id: first.id });
    await settle();
    assert.ok(w.crisisPushes('spain').some(push => push.removed?.includes(first.id)));
    await w.command('chair', 'CRISIS_RESTORE', { event: removed, receipts });
    await w.command('chair', 'CRISIS_PROJECT', { id: first.id });
    await settle(2500);
    await w.close({ keepDatabase: true });

    second = await startServer({ db: w.server.db });
    const chair = await second.connect(w.tokens.chair);
    const { crisis } = await chair.ok('committee.join', { comiteId: 'c1' });
    assert.deepEqual(crisis.events.map(item => [item.id, item.title]), [[first.id, 'Primero']]);
    assert.equal(crisis.onAir, first.id);
    assert.deepEqual(crisis.prepared.map(item => item.title), ['Preparado']);
    assert.equal(crisis.channel, 'Canal de la sala');
    assert.deepEqual(crisis.receipts[first.id], { received: 1, of: 3 });
    chair.close();
  } finally {
    if (second) await second.close();
  }
});

test('a crisis change that cannot be stored still reaches the whole room, and is stored as soon as it can', { timeout: 60_000 }, async () => {
  const w = await room();
  const { db } = w.server;
  const query = db.query.bind(db);
  let down = false;
  db.query = (sql, params) => down && sql.includes('INTO comites_crisis')
    ? Promise.reject(Object.assign(new Error('disk full'), { code: '53100' })) : query(sql, params);
  const storedState = async () => (await query("SELECT estado FROM comites_crisis WHERE comite_id='c1'")).rows[0].estado;
  try {
    const { event: first } = await w.command('backroom', 'CRISIS_PUBLISH', { item: event('Guardado') });
    down = true;
    const refused = await w.attempt('backroom', 'CRISIS_PUBLISH', { item: event('Sin guardar') });
    assert.deepEqual([refused.ok, refused.status], [false, 503]);
    assert.deepEqual((await storedState()).events.map(item => item.title), ['Guardado']);
    // The database answers again: the state is written without anyone touching the crisis.
    down = false;
    for (let i = 0; i < 200 && (await storedState()).events.length < 2; i++) await settle(50);
    assert.deepEqual((await storedState()).events.map(item => item.title), ['Sin guardar', 'Guardado']);

    down = true;
    assert.equal((await w.attempt('chair', 'CRISIS_UPDATE', { id: first.id, status: 'resuelto' })).status, 503);
    assert.equal((await w.attempt('chair', 'CRISIS_SETTINGS', { channel: 'Canal' })).status, 503);
    assert.equal((await w.attempt('chair', 'CRISIS_CLOCK', { set: 600 })).status, 503);
    assert.equal((await w.attempt('chair', 'CRISIS_PREPARE', { item: event('Ya vencido'), when: 600 })).status, 503);
    await settle();
    // What each screen was told adds up to what the server holds.
    const held = await w.command('spain', 'CRISIS_STATE');
    assert.deepEqual(held.events.map(item => item.title), ['Ya vencido', 'Sin guardar', 'Guardado'], 'the scheduled event went out too');
    const told = {};
    for (const push of w.crisisPushes('spain')) {
      for (const item of push.events || []) (told.events ??= {})[item.id] = item;
      for (const key of ['clock', 'channel', 'onAir']) if (push[key] !== undefined) told[key] = push[key];
    }
    assert.deepEqual(told, { events: Object.fromEntries(held.events.map(item => [item.id, item])),
      clock: held.clock, channel: held.channel, onAir: held.onAir });

    down = false;
    await w.command('chair', 'CRISIS_PROJECT', { id: null });
    const { events, channel } = await storedState();
    assert.deepEqual([events, channel], [held.events, 'Canal'], 'the next change stores everything');
  } finally {
    down = false;
    await w.close();
  }
});

test('receipts waiting to be stored are written when the server closes', { timeout: 60_000 }, async () => {
  const w = await room();
  const { db } = w.server;
  let closed = false;
  try {
    const { event: open } = await w.command('backroom', 'CRISIS_PUBLISH', { item: event('Para todos') });
    await w.command('france', 'CRISIS_ACK', { ids: [open.id] });
    await w.close({ keepDatabase: true });
    closed = true;
    assert.deepEqual((await db.query("SELECT estado FROM comites_crisis WHERE comite_id='c1'")).rows[0].estado.receipts, { [open.id]: ['france'] });
  } finally {
    if (closed) await db.end();
    else await w.close();
  }
});

test('old browser events are imported once, as severity and topic', { timeout: 60_000 }, async () => {
  const w = await room();
  try {
    const old = [
      { id: 'ev_1', titulo: 'Ataque', categoria: 'MILITAR', fuente: 'Mando', descripcion: 'Texto', horaSimulada: 'Día 2 · 09:15 hrs',
        paisesInvolucrados: ['France', 'Atlantis'], estado: 'Resuelto' },
      { id: 'ev_2', titulo: 'Ruptura', categoria: 'POLITICA' },
      { titulo: '' }
    ];
    assert.equal((await w.command('chair', 'CRISIS_IMPORT', { events: old })).added, 2);
    assert.equal((await w.command('chair', 'CRISIS_IMPORT', { events: old })).added, 0, 'a second import adds nothing');
    const { events } = await w.command('chair', 'CRISIS_STATE');
    const attack = events.find(item => item.id === 'ev_1');
    assert.deepEqual([attack.severity, attack.topic, attack.status, attack.at, attack.countries], ['importante', 'militar', 'resuelto', 1440 + 555, ['France']]);
    assert.equal(events.find(item => item.id === 'ev_2').topic, 'politico');
  } finally {
    await w.close();
  }
});

test('crisis images are stored with the committee and read only by who may see their event', { timeout: 60_000 }, async () => {
  const w = await room();
  const { base } = w.server;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const send = (token, body, committee = 'c1') => fetch(base + '/api/comites/' + committee + '/crisis/imagenes', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream' }, body });
  const read = (token, id) => fetch(base + '/api/crisis/imagenes/' + id, { headers: { Authorization: 'Bearer ' + token } });
  try {
    assert.equal((await send(w.tokens.france, png)).status, 403);
    assert.equal((await send(w.tokens.backroom, Buffer.from('not an image'))).status, 415);
    assert.equal((await send(w.tokens.backroom, png, 'c2')).status, 403);
    assert.equal((await send(w.tokens.backroom, Buffer.alloc(1024 * 1024 + 10, 0xff))).status, 413);
    const uploaded = await (await send(w.tokens.backroom, png)).json();
    assert.equal(uploaded.mime, 'image/png');
    assert.equal((await read(w.tokens.backroom, uploaded.id)).status, 200);
    assert.equal((await read(w.tokens.spain, uploaded.id)).status, 404, 'no event shows it yet');

    await w.command('backroom', 'CRISIS_PUBLISH', { item: event('Con foto', { image: uploaded.id, scope: 'implicadas', countries: ['France'] }) });
    const seen = await read(w.tokens.france, uploaded.id);
    assert.equal(seen.status, 200);
    assert.equal(seen.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await seen.arrayBuffer()), png);
    assert.equal((await read(w.tokens.spain, uploaded.id)).status, 404, 'a delegation the event does not name cannot read it');
    assert.equal((await read(w.tokens.peru, uploaded.id)).status, 404);
    assert.equal((await w.attempt('backroom', 'CRISIS_PUBLISH', { item: event('Foto falsa', { image: '00000000-0000-4000-8000-000000000000' }) })).status, 404);
  } finally {
    await w.close();
  }
});

test('images uploaded and never published go after an hour; one in use, or that an undo may bring back, stays', { timeout: 60_000 }, async () => {
  const w = await room();
  const { base, db } = w.server;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const send = (name, committee) => fetch(base + '/api/comites/' + committee + '/crisis/imagenes', {
    method: 'POST', headers: { Authorization: 'Bearer ' + w.tokens[name], 'Content-Type': 'application/octet-stream' }, body: png });
  const add = async () => (await (await send('backroom', 'c1')).json()).id;
  const left = async cid => (await db.query('SELECT id FROM crisis_imagenes WHERE comite_id=$1', [cid])).rows.map(row => row.id).sort();
  const age = () => db.query("UPDATE crisis_imagenes SET creado_en=now() - interval '2 hours'");
  try {
    const [published, prepared, undone, unused] = [await add(), await add(), await add(), await add()];
    await w.command('backroom', 'CRISIS_PUBLISH', { item: event('Con foto', { image: published }) });
    await w.command('backroom', 'CRISIS_PREPARE', { item: event('Preparado con foto', { image: prepared }) });
    const { event: removed } = await w.command('backroom', 'CRISIS_PUBLISH', { item: event('Por deshacer', { image: undone }) });
    await w.command('backroom', 'CRISIS_REMOVE', { id: removed.id });
    // A committee whose crisis never started, with one abandoned image.
    await db.query("INSERT INTO crisis_imagenes(comite_id,mime,datos) VALUES('c2','image/png',$1)", [png]);
    await age();
    const recent = await add();

    // The crisis is in use: the hourly cleanup leaves its images alone.
    assert.equal((await cleanup(db)).crisisImages, 1);
    assert.deepEqual(await left('c2'), []);
    assert.deepEqual(await left('c1'), [published, prepared, undone, unused, recent].sort());

    // At the limit, a new upload makes room by itself.
    await db.query(`INSERT INTO crisis_imagenes(comite_id,mime,datos,creado_en)
      SELECT 'c1','image/png',$1,now() - interval '2 hours' FROM generate_series(1,55)`, [png]);
    assert.equal((await left('c1')).length, 60);
    const uploaded = await send('backroom', 'c1');
    assert.equal(uploaded.status, 201);
    const added = (await uploaded.json()).id;
    assert.deepEqual(await left('c1'), [published, prepared, undone, recent, added].sort());
    await w.command('backroom', 'CRISIS_RESTORE', { event: removed });
    await w.command('backroom', 'CRISIS_REMOVE', { id: removed.id });

    // Quiet for a while: only what an event or a prepared event shows stays.
    await age();
    await db.query("UPDATE comites_crisis SET actualizado_en=now() - interval '10 minutes'");
    assert.equal((await cleanup(db)).crisisImages, 3);
    assert.deepEqual(await left('c1'), [published, prepared].sort());
    assert.equal((await cleanup(db)).crisisImages, 0);

    // With sixty in use or too recent there is still a limit.
    await db.query("INSERT INTO crisis_imagenes(comite_id,mime,datos) SELECT 'c1','image/png',$1 FROM generate_series(1,58)", [png]);
    assert.equal((await send('backroom', 'c1')).status, 409);
  } finally {
    await w.close();
  }
});
