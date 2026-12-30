// The debate action log (schema 9, table acciones_debate): an acknowledged vote or chair action is
// stored before its answer, so a server that dies before writing the snapshot loses nothing; the
// next start applies the logged actions again, the same way every time; and a log write that fails
// is answered as a failure, never as ok.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server');
const { env, post, connect, settle } = require('./support/harness');
const { createTestDatabase } = require('./support/database');
const { createLive } = require('../src/realtime/live');

const ACTIONS = 30;
const countries = ['France', 'Spain', 'Italy'];

async function serve(db, options) {
  const server = createServer(db, env, options);
  const { port } = await server.start(0);
  return { server, base: 'http://127.0.0.1:' + port };
}

// A conference with one committee, a chair and three profile delegates in the room.
async function room(base) {
  const org = (await post(base, '/conferencias/registro', { id: 'wal', nombre: 'WAL', pin_admin: 'wal-org-pin' })).data;
  const orgClient = await connect(base, org.token, { record: false });
  await orgClient.ok('committee.create', { id: 'k1', nombre: 'K1', datos_json: { paises: countries.map(nombre => ({ nombre })),
    roomSettings: { allowLiveVoting: true } } });
  const { perfiles } = await orgClient.ok('profiles.import', { perfiles: [{ rol: 'chair', nombre: 'Chair', comiteId: 'k1' },
    ...countries.map(pais => ({ rol: 'delegate', nombre: pais, comiteId: 'k1', pais }))] });
  const people = [];
  for (const profile of perfiles) {
    const client = await connect(base, (await post(base, '/acceso', { codigo: profile.codigo })).data.token, { record: false });
    await client.ok('committee.join', { comiteId: 'k1' });
    people.push(client);
  }
  return { orgToken: org.token, orgClient, chair: people[0], delegates: people.slice(1), all: [orgClient, ...people] };
}

const stored = async db => (await db.query(`SELECT debate_revision, estado_debate FROM comites WHERE id='k1'`)).rows[0];
const logged = async db => Number((await db.query(`SELECT count(*)::int AS n FROM acciones_debate WHERE comite_id='k1'`)).rows[0].n);

test('actions acknowledged but never snapshotted come back on the next start, the same way every time', { timeout: 120_000 }, async () => {
  const db = await createTestDatabase();
  const open = [];
  // The first server never writes its snapshot in time: it stands for a process killed right after
  // answering (it is closed only at the end, when a newer snapshot is already stored).
  const first = await serve(db, { persistDelay: 3_600_000 });
  let second;
  try {
    const r = await room(first.base);
    open.push(...r.all);
    const before = await stored(db);
    await r.chair.ok('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION', payload: { action: 'configurarVotacion', payload: { ajustes: { votos: {} } } } });
    for (const delegate of r.delegates) await delegate.ok('committee.command', { comiteId: 'k1', type: 'CAST_VOTE', payload: { vote: 'favor' } });
    for (let i = 0; i < ACTIONS; i++) {
      await r.chair.ok('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION',
        payload: { action: 'agregarMocion', id: 'm' + i, payload: { mocionData: { tipo: 'Caucus moderado', proponente: countries[i % 3] } } } });
    }
    await r.chair.ok('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION',
      payload: { action: 'registrarIntervencion', payload: { oradorNombre: 'Spain', tiempoAsignado: 60, tiempoHablado: 40, overtime: 0 } } });
    // A score too: it is private, but logged and applied again like the rest.
    await r.chair.ok('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION',
      payload: { action: 'puntuarNota', payload: { d: 'Spain', s: 0, c: 'ora', v: 8 } } });
    const expected = (await r.orgClient.ok('committee.get', { comiteId: 'k1' })).datos_json;
    const after = await stored(db);
    assert.equal(after.debate_revision, before.debate_revision, 'no snapshot was written');
    assert.equal(await logged(db), 1 + countries.length + ACTIONS + 2, 'every acknowledged action is in the log');
    assert.equal(expected.mociones.length, ACTIONS);

    // Loading twice applies them again identically and writes nothing (dying half-way changes nothing).
    const quiet = { enqueue: () => Promise.resolve({}), settle: async () => {}, pending: () => false };
    const views = [];
    for (let i = 0; i < 2; i++) {
      const entry = await createLive(db, quiet).get('k1');
      views.push(JSON.stringify({ state: entry.state, private: entry.private, revision: entry.revision }));
    }
    assert.equal(views[0], views[1]);
    assert.deepEqual(JSON.parse(views[0]).private.puntuacion, expected.puntuacion);
    assert.equal(Object.keys(expected.puntuacion.hojas).length, 1);
    assert.deepEqual(await stored(db), after);
    assert.equal(await logged(db), 1 + countries.length + ACTIONS + 2);

    // The next server recovers them at startup: its snapshot holds them and the log is emptied.
    second = await serve(db, { persistDelay: 50 });
    const recovered = await stored(db);
    assert.equal(Number(recovered.debate_revision), JSON.parse(views[0]).revision);
    assert.equal(await logged(db), 0);
    const reader = await connect(second.base, r.orgToken, { record: false });
    open.push(reader);
    assert.deepEqual((await reader.ok('committee.get', { comiteId: 'k1' })).datos_json, expected);
    assert.deepEqual(Object.values(recovered.estado_debate.state.votacionSesion.votos), ['favor', 'favor', 'favor']);
  } finally {
    open.forEach(client => client.close());
    if (second) await second.server.close();
    await first.server.close();
    await db.end();
  }
});

test('a debate action whose log write fails is answered as a failure, and still reaches the snapshot', { timeout: 60_000 }, async () => {
  const db = await createTestDatabase();
  let failing = false;
  const query = db.query.bind(db);
  db.query = (sql, params) => failing && sql.includes('INSERT INTO acciones_debate')
    ? Promise.reject(Object.assign(new Error('disk full'), { code: '53100' })) : query(sql, params);
  const { server, base } = await serve(db, { persistDelay: 3_600_000 });
  let r;
  try {
    r = await room(base);
    failing = true;
    const answer = await r.chair.rpc('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION',
      payload: { action: 'setNombreComite', payload: { nombreComite: 'Unconfirmed' } } });
    assert.equal(answer.ok, false);
    assert.equal(answer.status, 503);
    assert.match(answer.error, /No se pudo confirmar que este cambio quedara guardado/);
    // The room already shows it, so it is written with the snapshot right away instead of being lost.
    let row;
    for (let i = 0; i < 100 && (row = await stored(db)).estado_debate.state.nombreComite !== 'Unconfirmed'; i++) await settle(20);
    assert.equal(row.estado_debate.state.nombreComite, 'Unconfirmed');
    failing = false;
    assert.equal((await r.chair.rpc('committee.command', { comiteId: 'k1', type: 'SESSION_ACTION',
      payload: { action: 'setNombreComite', payload: { nombreComite: 'Confirmed' } } })).ok, true);
  } finally {
    r?.all.forEach(client => client.close());
    await server.close();
    await db.end();
  }
});
