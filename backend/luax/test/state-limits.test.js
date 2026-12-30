// The 1 MB state limit must never empty a committee, lock its chairs out or let a late backup
// overwrite what the server keeps.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, settle } = require('./support/harness');
const { privateState, backupState, chairState } = require('../src/services/committeeState');

const big = bytes => 'x'.repeat(bytes);

test('stored state is read whatever its size; a browser backup keeps only private keys', () => {
  const huge = { notes: [big(1100 * 1024)] };
  assert.throws(() => privateState(huge), { status: 413 });
  assert.equal(privateState(huge, { limit: false }).notes[0].length, 1100 * 1024);
  assert.deepEqual(chairState(huge, { paises: [{ nombre: 'Chad' }] }).paises, [{ nombre: 'Chad' }]);
  assert.equal(chairState(huge, {}).notes.length, 1, 'chairs read a backup over 1 MB');
  assert.deepEqual(chairState('not an object', { nombreComite: 'A' }), { nombreComite: 'A' }, 'an unreadable backup hides only itself');
  const backup = backupState({ paises: [{ nombre: 'Chad', delegado: 'x' }], mociones: [], registroIntervenciones: [{ pais: 'old' }],
    historicoMociones: [], notasOradores: [{ text: 'mine' }], ajustesHistorico: { tiempoExtra: { fr: 5 } }, version: '2.0' },
  ['registroIntervenciones', 'historicoMociones']);
  assert.deepEqual(backup, { notasOradores: [{ text: 'mine' }], ajustesHistorico: { tiempoExtra: { fr: 5 } }, version: '2.0' },
    'the chairs\' history adjustments are private: only the backup saves them');
  // A public key an older autosave left in the backup never shows instead of the live state.
  const view = chairState({ enmiendasSesion: { stale: true }, nombreComite: 'Old', ajustesHistorico: { a: 1 }, notasOradores: [] },
    { nombreComite: 'Live' });
  assert.deepEqual(view, { nombreComite: 'Live', ajustesHistorico: { a: 1 }, notasOradores: [] });
  // The adjustments are the backup's alone: a copy an older version left in the public state never covers them.
  assert.deepEqual(chairState({ ajustesHistorico: { a: 1 } }, { ajustesHistorico: { a: 2 } }).ajustesHistorico, { a: 1 });
  assert.equal(chairState({}, { ajustesHistorico: { a: 2 } }).ajustesHistorico, undefined);
  // An older browser sending the whole state over 1 MB still saves its private part.
  assert.deepEqual(backupState({ mociones: [{ tema: big(1100 * 1024) }], notes: ['n'] }, []), { notes: ['n'] });
});

async function room() {
  const server = await startServer();
  const org = await server.post('/conferencias/registro', { id: 'big', nombre: 'Big', pin_admin: 'big-org-pin' });
  const orgSocket = await server.connect(org.data.token);
  await orgSocket.ok('committee.create', { id: 's1', nombre: 'S1', datos_json: { paises: [{ nombre: 'France' }] } });
  const chair = await server.connect((await orgSocket.ok('committee.session', { comiteId: 's1', role: 'chair' })).token);
  const act = (action, payload) => chair.rpc('committee.command', { comiteId: 's1', type: 'SESSION_ACTION', payload: { action, payload } });
  const stored = async () => (await server.db.query('SELECT estado_debate, private_state, debate_revision FROM comites WHERE id=$1', ['s1'])).rows[0];
  return { server, orgSocket, chair, act, stored, async close() { orgSocket.close(); chair.close(); await server.close(); } };
}

test('a stored state over 1 MB opens as it is and is never replaced by an empty one', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const mociones = [1, 2, 3].map(n => ({ id: 'm' + n, tema: big(400 * 1024) }));
    await r.server.db.query(`UPDATE comites SET estado_debate=$1, private_state=private_state || $2 WHERE id='s1'`,
      [{ version: 2, state: { paises: [{ nombre: 'France' }], mociones } }, { notes: [big(1100 * 1024)] }]);
    const joined = await r.chair.ok('committee.join', { comiteId: 's1' });
    assert.equal(joined.sessionState.mociones.length, 3, 'the stored motions are there');
    assert.equal(joined.sessionState.notes[0].length, 1100 * 1024, 'chairs enter with a private backup over 1 MB');
    assert.equal((await r.chair.ok('committee.get', { comiteId: 's1' })).datos_json.mociones.length, 3);

    // Over the limit, an action that makes it bigger is refused and changes nothing...
    const refused = await r.act('setNombreComite', { nombreComite: 'Bigger' });
    assert.equal(refused.status, 413);
    assert.match(refused.error, /máximo de 1 MB/);
    // ...and one that makes it smaller goes through and is stored.
    assert.ok((await r.act('eliminarMocion', { id: 'm1' })).ok);
    await settle(300);
    assert.deepEqual((await r.stored()).estado_debate.state.mociones.map(m => m.id), ['m2', 'm3']);
    assert.ok((await r.act('eliminarMocion', { id: 'm2' })).ok);
    assert.ok((await r.act('setNombreComite', { nombreComite: 'Now it fits' })).ok);
  } finally {
    await r.close();
  }
});

test('the room refuses to grow its public state past 1 MB but never stops logging speeches', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const log = Array.from({ length: 5000 }, (_, n) => ({ id: n, pais: 'France ' + n, nota: big(200) }));
    await r.server.db.query(`UPDATE comites SET private_state=private_state || $1 WHERE id='s1'`, [{ registroIntervenciones: log }]);
    await r.chair.ok('committee.join', { comiteId: 's1' });
    assert.ok((await r.act('agregarMocion', { mocionData: { tema: big(900 * 1024) } })).ok);
    const refused = await r.act('agregarMocion', { mocionData: { tema: big(200 * 1024) } });
    assert.equal(refused.status, 413, 'a second big motion would take the state over 1 MB');
    assert.equal((await r.chair.ok('committee.command', { comiteId: 's1', type: 'REQUEST_FULL_SYNC', payload: {} })).state.mociones.length, 1);

    // The speech log is over 1 MB: the newest entries that fit are kept, and the debate goes on.
    assert.ok((await r.act('registrarIntervencion', { oradorNombre: 'Newest', tiempoAsignado: 60, tiempoHablado: 30, overtime: 0 })).ok);
    await settle(300);
    const { private_state: privateStored } = await r.stored();
    assert.equal(privateStored.registroIntervenciones[0].pais, 'Newest');
    assert.ok(privateStored.registroIntervenciones.length < 5000);
    assert.ok(Buffer.byteLength(JSON.stringify(privateStored.registroIntervenciones)) <= 1024 * 1024);
  } finally {
    await r.close();
  }
});

test('a late browser backup never replaces the speech log, motions or debate state', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    await r.chair.ok('committee.join', { comiteId: 's1' });
    await r.act('registrarIntervencion', { oradorNombre: 'France', tiempoAsignado: 60, tiempoHablado: 30, overtime: 0 });
    await r.act('setNombreComite', { nombreComite: 'Server name' });
    r.chair.close();
    await settle(300);
    // The room is no longer open in memory when a stale tab sends its backup.
    r.server.server.live.drop('s1');
    const chair = await r.server.connect((await r.orgSocket.ok('committee.session', { comiteId: 's1', role: 'chair' })).token);
    await chair.ok('committee.update', { comiteId: 's1', backupOnly: true, datos_json: {
      nombreComite: 'Stale name', registroIntervenciones: [], historicoMociones: [], paises: [], notasOradores: [{ text: 'kept' }] } });
    const { private_state: privateStored, estado_debate: stored } = await r.stored();
    assert.equal(privateStored.registroIntervenciones.length, 1, 'the speech log survives');
    assert.equal(privateStored.nombreComite, undefined, 'public keys are not copied into the backup');
    assert.deepEqual(privateStored.notasOradores, [{ text: 'kept' }]);
    assert.equal(stored.state.nombreComite, 'Server name');
    const joined = await chair.ok('committee.join', { comiteId: 's1' });
    assert.equal(joined.sessionState.registroIntervenciones.length, 1);
    assert.equal(joined.sessionState.nombreComite, 'Server name');
    chair.close();
  } finally {
    await r.close();
  }
});

test('a stored state that cannot be read keeps the committee closed instead of emptying it', { timeout: 60_000 }, async () => {
  const r = await room();
  try {
    const broken = { version: 2, state: { paises: [5], nombreComite: 'Keep me' } };
    await r.server.db.query('UPDATE comites SET estado_debate=$1 WHERE id=$2', [broken, 's1']);
    const refused = await r.chair.rpc('committee.join', { comiteId: 's1' });
    assert.equal(refused.status, 500);
    assert.match(refused.error, /no se ha modificado nada/);
    assert.deepEqual((await r.stored()).estado_debate, broken, 'nothing was written over it');
  } finally {
    await r.close();
  }
});
