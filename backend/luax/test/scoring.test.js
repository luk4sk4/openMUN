// Scoring the delegations through the real server: several chairs at once, who each score belongs
// to, what is refused, what survives a restart and what an import or a full committee does to it.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');
const { claveHoja, normalizarPuntuacion } = require('../src/shared/puntuacion.mjs');
const { applyOps } = require('../src/shared/debate.mjs');

const SEAT = 'm' + '1'.repeat(12);
const OTHER = 'm' + '2'.repeat(12);
const mark = n => n.toString(16).padStart(16, '0');
const PAISES = [{ id: 'fr', nombre: 'France' }, { id: 'es', nombre: 'Spain' }, { id: 'it', nombre: 'Italy' }];

// One server for the whole file; each test has a conference of its own.
let server;
let rooms = 0;
before(async () => { server = await startServer({ limits: { rate: 10_000, burst: 10_000 } }); }, { timeout: 120_000 });
after(() => server?.close());

async function room(datos = {}) {
  const cid = 's' + ++rooms;
  const org = await server.connect((await server.post('/conferencias/registro', { id: 'sc' + rooms, nombre: 'Scoring', pin_admin: 'sc-org-pin' })).data.token);
  await org.ok('committee.create', { id: cid, nombre: 'S1', pin_mesa: 'chair-s1-pin', datos_json: { paises: PAISES, ...datos } });
  const { perfiles } = await org.ok('profiles.import', { perfiles: [{ rol: 'chair', nombre: 'Ana', comiteId: cid }, { rol: 'chair', nombre: 'Bea', comiteId: cid }] });
  const enter = async token => {
    const client = await server.connect(token);
    client.joined = await client.ok('committee.join', { comiteId: cid });
    client.act = (action, payload, id) => client.rpc('committee.command', { comiteId: cid, type: 'SESSION_ACTION', payload: { action, payload, ...(id && { id }) } });
    client.state = async () => (await client.ok('committee.command', { comiteId: cid, type: 'REQUEST_FULL_SYNC', payload: {} })).state;
    // The state this browser builds from what it was sent on entering and every push since.
    client.followed = () => client.pushes('luax-state').reduce((state, push) => push.steps
      ? push.steps.reduce((s, [revision, ops]) => revision > client.joined.revision ? applyOps(s, ops) : s, state) : push.state, client.joined.sessionState);
    return client;
  };
  const [ana, bea] = await Promise.all(perfiles.map(async p => enter((await server.post('/acceso', { codigo: p.codigo })).data.token)));
  const pin = await enter((await server.post('/comites/' + cid + '/acceso', { pin: 'chair-s1-pin' })).data.token);
  const clients = [org, ana, bea, pin];
  return { cid, org, ana, bea, pin, enter, async close() { clients.forEach(c => c.close()); } };
}

test('two chairs score the same delegation at once and nothing of either is lost', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const sent = [];
    for (let i = 0; i < 20; i++) {
      sent.push(r.ana.act('puntuarMarca', { id: mark(100 + i), d: 'fr', t: 'poi' }), r.bea.act('puntuarMarca', { id: mark(200 + i), d: 'fr', t: 'roi' }));
    }
    for (const [i, c] of ['ora', 'con', 'dip'].entries()) {
      sent.push(r.ana.act('puntuarNota', { d: 'fr', s: 1000, c, v: 9 - i }), r.bea.act('puntuarNota', { d: 'fr', s: 1000, c, v: 5 + i }));
    }
    sent.push(r.ana.act('anotarHoja', { d: 'fr', s: 1000, c: 'From Ana' }), r.bea.act('guardarElementoPuntuacion', { lista: 'criterios', id: 'lid', cambios: { p: 3 } }));
    for (const answer of await Promise.all(sent)) assert.ok(answer.ok, JSON.stringify(answer));
    await settle(400);
    const { puntuacion } = await r.org.ok('committee.get', { comiteId: r.cid }).then(x => x.datos_json);
    assert.equal(Object.keys(puntuacion.marcas).length, 40);
    const [a, b] = [r.ana.joined.evaluador, r.bea.joined.evaluador];
    assert.deepEqual([a.n, b.n], ['Ana', 'Bea']);
    assert.match(a.id, /^p[0-9a-f]{12}$/);
    assert.deepEqual(puntuacion.hojas[claveHoja('fr', a.id)], { d: 'fr', a: a.id, s: [{ s: 1000, v: [['con', 8], ['dip', 7], ['ora', 9]], c: 'From Ana' }] });
    assert.deepEqual(puntuacion.hojas[claveHoja('fr', b.id)].s[0].v, [['con', 6], ['dip', 7], ['ora', 5]]);
    assert.deepEqual(puntuacion.evaluadores, [a, b].sort((x, y) => x.id < y.id ? -1 : 1));
    assert.equal(puntuacion.criterios.find(x => x.id === 'lid').p, 3);
    // Every chair ends with exactly that, from the pushes alone.
    for (const chair of [r.ana, r.bea, r.pin]) assert.deepEqual(chair.followed().puntuacion, puntuacion);
  } finally { await r.close(); }
});

test('undoing, sending twice and undoing twice each count once', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const { revision } = (await r.ana.act('puntuarMarca', { id: mark(1), d: 'fr', t: 'poi' }, 'a1')).data;
    assert.equal((await r.ana.act('puntuarMarca', { id: mark(1), d: 'fr', t: 'poi' }, 'a1')).data.revision, revision, 'the retry of the same tick');
    assert.equal((await r.bea.act('puntuarMarca', { id: mark(1), d: 'es', t: 'roi' })).data.revision, revision);
    assert.equal(Object.keys((await r.bea.state()).puntuacion.marcas).length, 1);
    const undone = (await r.bea.act('quitarMarca', { id: mark(1) })).data.revision;
    assert.equal(undone, revision + 1, 'another chair may undo it');
    assert.equal((await r.ana.act('quitarMarca', { id: mark(1) })).data.revision, undone);
    assert.deepEqual((await r.ana.state()).puntuacion.marcas, {});
  } finally { await r.close(); }
});

test('nobody scores in the name of another person', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const ana = r.ana.joined.evaluador;
    assert.equal(r.pin.joined.evaluador, null, 'a shared PIN has no person of its own');
    await r.bea.act('puntuarMarca', { id: mark(1), d: 'fr', t: 'poi', a: ana.id, an: 'Fake' });
    await r.pin.act('puntuarMarca', { id: mark(2), d: 'fr', t: 'poi', a: ana.id, an: 'Fake' });
    await r.pin.act('puntuarMarca', { id: mark(3), d: 'fr', t: 'poi', a: SEAT });
    await r.pin.act('nombrarEvaluador', { a: SEAT, n: 'Marta' });
    await r.pin.act('puntuarNota', { a: OTHER, d: 'fr', s: 0, c: 'ora', v: 7 });
    await r.ana.act('nombrarEvaluador', { n: 'Somebody else' });
    const { puntuacion } = await r.ana.state();
    assert.equal(puntuacion.marcas[mark(1)].a, r.bea.joined.evaluador.id);
    assert.match(puntuacion.marcas[mark(2)].a, /^m[0-9a-f]{12}$/);
    assert.equal(puntuacion.marcas[mark(3)].a, SEAT);
    const names = Object.fromEntries(puntuacion.evaluadores.map(e => [e.id, e.n]));
    assert.equal(names[SEAT], 'Marta');
    assert.equal(names[OTHER], '');
    assert.equal(names[ana.id], 'Ana', 'a profile keeps the name the organization gave it');
    assert.ok(!JSON.stringify(puntuacion).includes('Fake'));
  } finally { await r.close(); }
});

test('a refused score says why, and the browser is not told it was done', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const gone = await r.ana.act('puntuarNota', { d: 'xx', s: 0, c: 'ora', v: 5 });
    assert.deepEqual([gone.ok, gone.status], [false, 409]);
    assert.match(gone.error, /delegación ya no está/);
    assert.ok((await r.ana.act('ajustarPuntuacion', { cambios: { cerrada: true } })).ok);
    const closed = await r.bea.act('puntuarNota', { d: 'fr', s: 0, c: 'ora', v: 5 });
    assert.equal(closed.status, 409);
    assert.match(closed.error, /cerrada/);
    assert.ok((await r.bea.act('ajustarPuntuacion', { cambios: { cerrada: null } })).ok);
    assert.ok((await r.bea.act('puntuarNota', { d: 'fr', s: 0, c: 'ora', v: 5 })).ok);
  } finally { await r.close(); }
});

test('it survives a restart, and an old committee without it opens and scores as any other', { timeout: 60_000 }, async () => {
  const r = await room({ registroIntervenciones: [{ id: 1, pais: 'France', tiempoHablado: 30 }] });
  try {
    assert.equal(r.ana.joined.sessionState.puntuacion ?? null, null);
    await r.ana.act('puntuarNota', { d: 'fr', s: 0, c: 'ora', v: 8.5 });
    await r.ana.act('puntuarMarca', { id: mark(1), d: 'es', t: 'poi' });
    const before = await r.ana.state();
    await settle(300);
    server.server.live.drop(r.cid);
    const again = await r.org.ok('committee.get', { comiteId: r.cid });
    assert.deepEqual(again.datos_json.puntuacion, before.puntuacion);
    assert.equal(again.datos_json.registroIntervenciones[0].pais, 'France');
  } finally { await r.close(); }
});

test('an import brings its scoring, replaces the old one when it says so, and leaves it alone when it does not', { timeout: 60_000 }, async () => {
  const saved = normalizarPuntuacion({ marcas: { [mark(5)]: { d: 'fr', t: 'poi', a: SEAT, h: 5 } }, evaluadores: [{ id: SEAT, n: 'Marta' }] });
  const r = await room({ puntuacion: { ...saved, extra: 'x' }, historicoEnmiendas: [{ id: 'e1', paisProponente: 'France', estado: 'aceptada' }] });
  const update = datos_json => r.org.rpc('committee.update', { comiteId: r.cid, datos_json });
  const now = async () => (await r.ana.state());
  try {
    assert.deepEqual((await now()).puntuacion, saved, 'cleaned on the way in');
    assert.ok((await update({ nombreComite: 'Edited' })).ok);
    assert.deepEqual((await now()).puntuacion, saved, 'an edit of the organization keeps it');
    const newer = await update({ puntuacion: { v: 2 } });
    assert.equal(newer.status, 400);
    assert.match(newer.error, /versión más nueva/);
    // The import renames a delegation: what it did, and its scoring, stay its own.
    assert.ok((await update({ paises: [{ id: 'fr', nombre: 'French Republic' }, PAISES[1], PAISES[2]] })).ok);
    const renamed = await now();
    assert.equal(renamed.historicoEnmiendas[0].paisProponente, 'French Republic');
    assert.equal(renamed.puntuacion.marcas[mark(5)].d, 'fr');
    assert.ok((await update({ puntuacion: null })).ok);
    assert.equal((await now()).puntuacion ?? null, null, 'a backup made before scoring empties it');
    assert.ok((await r.ana.act('puntuarMarca', { id: mark(6), d: 'es', t: 'poi' })).ok);
    await settle(200);
    assert.deepEqual(r.bea.followed().puntuacion, (await now()).puntuacion);
  } finally { await r.close(); }
});

test('a tick undone by another chair does not come back when its lost answer makes the browser send it again', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const first = await r.ana.act('puntuarMarca', { id: mark(1), d: 'fr', t: 'poi' }, 'lost-1');
    assert.ok((await r.bea.act('quitarMarca', { id: mark(1) })).ok);
    const again = await r.ana.act('puntuarMarca', { id: mark(1), d: 'fr', t: 'poi' }, 'lost-1');
    assert.deepEqual(again.data, first.data);
    assert.deepEqual((await r.ana.state()).puntuacion.marcas, {});
    // A refusal is not remembered: once it can be done, the same action is.
    assert.equal((await r.ana.act('puntuarMarca', { id: mark(2), d: 'gone', t: 'poi' }, 'lost-2')).status, 409);
    await r.ana.act('agregarPais', { pais: { id: 'gone', nombre: 'Gabon' } });
    assert.ok((await r.ana.act('puntuarMarca', { id: mark(2), d: 'gone', t: 'poi' }, 'lost-2')).ok);
  } finally { await r.close(); }
});

test('a chair with the PIN cannot rewrite through a backup what a personal profile signed; the organization can', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    await r.ana.act('puntuarNota', { d: 'fr', s: 0, c: 'ora', v: 9 });
    await r.pin.act('puntuarNota', { a: SEAT, d: 'fr', s: 0, c: 'ora', v: 6 });
    const ana = claveHoja('fr', r.ana.joined.evaluador.id);
    const file = structuredClone((await r.pin.state()).puntuacion);
    file.hojas[ana].s[0].v[0][1] = 1;
    file.hojas[claveHoja('fr', SEAT)].s[0].v[0][1] = 7;
    const load = (who, puntuacion) => who.ok('committee.update', { comiteId: r.cid, datos_json: { puntuacion } });
    await load(r.pin, file);
    let { hojas } = (await r.ana.state()).puntuacion;
    assert.equal(hojas[ana].s[0].v[0][1], 9);
    assert.equal(hojas[claveHoja('fr', SEAT)].s[0].v[0][1], 7);
    await load(r.pin, null);
    ({ hojas } = (await r.ana.state()).puntuacion);
    assert.deepEqual(Object.keys(hojas), [ana]);
    await settle(300);
    server.server.live.drop(r.cid);
    assert.equal((await r.org.ok('committee.get', { comiteId: r.cid })).datos_json.puntuacion.hojas[ana].s[0].v[0][1], 9, 'nor in what is stored');
    await load(r.org, file);
    assert.equal((await r.org.ok('committee.get', { comiteId: r.cid })).datos_json.puntuacion.hojas[ana].s[0].v[0][1], 1);
  } finally { await r.close(); }
});

test('an edit that brings the delegations with new ids keeps their scores', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    await r.ana.act('puntuarMarca', { id: mark(1), d: 'fr', t: 'poi' });
    await r.org.ok('committee.update', { comiteId: r.cid, datos_json: { paises: [{ id: 'new1', nombre: 'France' }, { id: 'new2', nombre: 'Peru' }] } });
    assert.deepEqual((await r.ana.state()).paises.map(c => c.id), ['fr', 'new2']);
  } finally { await r.close(); }
});

// 200 delegations with everything: what one committee may ever hold.
function heavy(bytes) {
  const p = normalizarPuntuacion({ marcas: {} });
  for (let i = 0, size = JSON.stringify(p).length; size < bytes; i++) {
    const a = 'm' + (i % 8).toString(16).padStart(12, '0');
    const d = 'pais' + Math.floor(i / 8);
    const sheet = { d, a, s: [{ s: 1, v: [['con', 5], ['ora', 5]], c: 'x'.repeat(480) }] };
    p.hojas[claveHoja(d, a)] = sheet;
    size += JSON.stringify(sheet).length + 20;
  }
  return p;
}

test('a full scoring refuses to grow with its own message, and the debate goes on', { timeout: 60_000 }, async () => {
  const r = await room({ puntuacion: heavy(690 * 1024), registroIntervenciones: Array.from({ length: 900 }, (_, id) => ({ id, pais: 'France', nota: 'y'.repeat(300) })) });
  try {
    let refused;
    for (let i = 0; i < 40 && !refused; i++) {
      const answer = await r.ana.act('anotarHoja', { d: 'fr', s: i, c: 'z'.repeat(500) });
      if (!answer.ok) refused = answer;
    }
    assert.equal(refused.status, 413);
    assert.match(refused.error, /tamaño máximo/);
    const size = Buffer.byteLength(JSON.stringify((await r.ana.state()).puntuacion));
    assert.ok(size <= 700 * 1024 && size > 680 * 1024);
    assert.ok((await r.ana.act('anotarHoja', { d: 'fr', s: 0, c: '' })).ok, 'and can always be made smaller');
    for (let i = 0; i < 3; i++) {
      assert.ok((await r.ana.act('registrarIntervencion', { oradorNombre: 'Spain', tiempoAsignado: 60, tiempoHablado: i, overtime: 0 })).ok);
    }
    const state = await r.ana.state();
    assert.equal(state.registroIntervenciones[0].tiempoHablado, 2);
    assert.ok(Object.keys(state.puntuacion.hojas).length > 1000, 'the scoring is never trimmed to make room for the logs');
  } finally { await r.close(); }
});

test('a quick room opens with a full committee: public state and the chairs\' own, 1 MB each', { timeout: 60_000 }, async () => {
  const datos_json = { paises: PAISES, puntuacion: heavy(650 * 1024), mociones: [{ id: 'm', tema: 't'.repeat(500 * 1024) }] };
  const created = await server.post('/conferencias/registro', { id: 'quick', nombre: 'Q', pin_admin: 'quick-pin', comite: { id: 'q1', nombre: 'Q', datos_json } });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const org = await server.connect(created.data.token);
  const read = (await org.ok('committee.get', { comiteId: 'q1' })).datos_json;
  assert.deepEqual(read.puntuacion, datos_json.puntuacion);
  assert.equal(read.mociones.length, 1);
  org.close();
  assert.equal((await server.post('/acceso', { codigo: 'x'.repeat(1200 * 1024) })).status, 413, 'the rest of the API keeps its 1 MB');
});
