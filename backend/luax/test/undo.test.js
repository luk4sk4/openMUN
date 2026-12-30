// Undo: an action is taken back without losing what happened after it, whoever did it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { reduceDebate, parcheInverso, relojEn, RELOJ_INICIAL, SESSION_ACTIONS } = require('../src/shared/debate.mjs');
const { DESHACIBLES, CLAVES_DESHACER, inverso, aplicarInverso } = require('../src/shared/deshacer.mjs');
const { step, createDebate } = require('../src/realtime/debate');

const AT = Date.UTC(2026, 11, 26, 10, 0, 0);
const NAMES = ['Francia', 'España', 'Chile', 'Kenia'];
const base = () => ({
  tipoSesion: 'formal',
  paises: NAMES.map((nombre, i) => ({ id: 'p' + i, nombre, bandera: '', estatus: i === 3 ? 'Ausente' : 'Presente' })),
  oradoresCola: ['Francia', 'España', 'Chile'].map((nombre, i) => ({ id: 'o' + i, nombre, bandera: '' })),
  oradoresCaucus: [], registroIntervenciones: [],
  mociones: [{ id: 'm1', tipo: 'Caucus Moderado', proponente: 'Chile', tema: 'Agua', tiempoTotal: 600, tiempoOrador: 60 },
    { id: 'm2', tipo: 'Caucus No Moderado', proponente: 'España', tema: 'Pan', tiempoTotal: 300 }],
  historicoMociones: [{ id: 'm1', estado: 'Pendiente', tema: 'Agua' }],
  caucusActivo: { activo: false }, agendaSesion: { establecida: true, temaActual: 'Agua', temasPropuestos: [] },
  votacionSesion: { asunto: 'DR 1', tipoVotacion: 'substantive', votos: { p0: 'favor', p1: 'contra' }, derechos: {}, ronda: 'r0' },
  relojDebateState: { ...RELOJ_INICIAL, corriendo: true, segundosRestantes: 60, timestamp: AT - 20_000 }
});
const act = (state, type, payload = {}, at = AT, id = type + at) => reduceDebate(state, { type, payload, id, at });
const undo = (state, before, after, at = AT) => act(state, 'deshacer', { parches: [parcheInverso(before, after, at)] }, at + 5000);
const names = items => items.map(item => item.nombre);

test('every action that can be undone goes back exactly when nothing happened after it', () => {
  const cases = { vaciarOradoresGSL: {}, removerOrador: { id: 'o1' }, resetearAsistencia: {}, asignarVotos: { votos: { p0: 133, p1: 117 } }, resetearVotacion: {}, eliminarPais: { id: 'p1' },
    eliminarMocion: { id: 'm1' }, vaciarMociones: { ids: ['m1', 'm2'] }, configurarMociones: { tipos: [{ id: 'Suspender la sesión' }] }, votarMocion: { id: 'm1', nuevoEstado: 'Aprobada' }, cambiarEstatusPais: { id: 'p3', nuevoEstatus: 'Presente' },
    activarMocion: { mocion: base().mociones[0] }, ordenarPaisesAlfabetico: {}, reordenarMociones: { id: 'm1', fromIndex: 0, toIndex: 1 },
    pasarSiguienteOrador: { modo: 'GSL', oradorId: 'o0', tiempoAsignado: 60, tiempoHablado: 20 }, registrarVotoPais: { countryIdentifier: 'p1', voto: 'favor' },
    actualizarPais: { id: 'p0', nuevosCampos: { nombre: 'República Francesa' } }, cederTiempo: { tipo: 'mesa', segundosRestantes: 30 } };
  for (const [type, payload] of Object.entries(cases)) {
    const before = base();
    const after = act(before, type, payload);
    assert.notDeepEqual(after, before, type + ' changes something');
    const undone = undo(after, before, after);
    for (const key of [...CLAVES_DESHACER, 'relojDebateState']) assert.deepEqual(undone[key], before[key], type + ' → ' + key);
  }
});

test('undoing the first agenda of a committee leaves it without one', () => {
  const before = { ...base(), agendaSesion: undefined };
  const after = act(before, 'establecerAgenda', { temaActual: 'Agua' });
  assert.equal(after.agendaSesion.temaActual, 'Agua');
  assert.deepEqual(undo(after, before, after).agendaSesion, {});
});

test('undoing an extension takes its time back while the caucus goes on', () => {
  const before = { ...base(), mociones: [{ id: 'ext', tipo: 'Ampliar caucus', ampliacion: true, tiempoTotal: 300 }],
    caucusActivo: { activo: true, tipo: 'Caucus Moderado', tiempoTotal: 600, tiempoOrador: 60 },
    relojDebateState: { ...RELOJ_INICIAL, modo: 'CAUCUS', corriendo: true, tiempoTotalSeg: 100, tiempoTotalInicial: 600, timestamp: AT - 10_000 } };
  const after = act(before, 'votarMocion', { id: 'ext', nuevoEstado: 'Aprobada' });
  assert.equal(relojEn(after.relojDebateState, AT + 5000).tiempoTotalSeg, 385);
  const undone = undo(after, before, after);
  const reloj = relojEn(undone.relojDebateState, AT + 5000);
  assert.deepEqual([reloj.tiempoTotalSeg, reloj.corriendo, undone.caucusActivo.tiempoTotal, undone.mociones.length], [85, true, 600, 1]);
});

test('undoing keeps what others did afterwards', () => {
  let before = base();
  let after = act(before, 'vaciarOradoresGSL');
  let later = act(after, 'agregarOrador', { paisObj: { nombre: 'Kenia' } }, AT + 1000);
  assert.deepEqual(names(later.oradoresCola), ['Kenia']);
  assert.deepEqual(names(undo(later, before, after).oradoresCola), ['Francia', 'España', 'Chile', 'Kenia']);

  // The speaker who was passed by mistake comes back first; the one added meanwhile stays last.
  after = act(before, 'pasarSiguienteOrador', { modo: 'GSL', oradorId: 'o0', tiempoAsignado: 60, tiempoHablado: 20 });
  later = act(after, 'agregarOrador', { paisObj: { nombre: 'Kenia' } }, AT + 1000);
  const back = undo(later, before, after);
  assert.deepEqual(names(back.oradoresCola), ['Francia', 'España', 'Chile', 'Kenia']);
  assert.deepEqual(back.registroIntervenciones, [], 'and the speech that never ended leaves the log');

  // Votes cast after a reset by mistake win over the old ones.
  after = act(before, 'resetearVotacion');
  later = act(after, 'registrarVotoPais', { countryIdentifier: 'p1', voto: 'favor' }, AT + 1000);
  assert.deepEqual(undo(later, before, after).votacionSesion.votos, { p0: 'favor', p1: 'favor' });

  // Already put back by hand: nobody is in the list twice.
  after = act(before, 'removerOrador', { id: 'o1' });
  later = act(after, 'agregarOrador', { paisObj: { nombre: 'España' } }, AT + 1000);
  assert.deepEqual(names(undo(later, before, after).oradoresCola), ['Francia', 'Chile', 'España']);

  // Changed again: the later value stays.
  after = act(before, 'cambiarEstatusPais', { id: 'p3', nuevoEstatus: 'Presente' });
  later = act(after, 'cambiarEstatusPais', { id: 'p3', nuevoEstatus: 'Presente y Votando' }, AT + 1000);
  assert.equal(undo(later, before, after), later);
});

test('the clock of a speaker cut off by mistake goes on as if nothing had happened', () => {
  const before = base();
  const passed = act(before, 'pasarSiguienteOrador', { modo: 'GSL', oradorId: 'o0' });
  const after = act(passed, 'controlarRelojDebate', { comando: 'next_speaker', payload: { modo: 'GSL' } });
  assert.equal(after.relojDebateState.corriendo, false);
  const patches = { parches: [parcheInverso(passed, after, AT), parcheInverso(before, passed, AT)] };
  const back = act(after, 'deshacer', patches, AT + 5000);
  assert.equal(back.relojDebateState.corriendo, true);
  assert.equal(relojEn(back.relojDebateState, AT + 5000).segundosRestantes, 35, '20 s spoken and the 5 s it took to notice');
  // Somebody started the next speaker's clock: it comes back stopped with the time it had left.
  const started = act(after, 'controlarRelojDebate', { comando: 'start', payload: { modo: 'GSL' } }, AT + 1000);
  const stopped = act(started, 'deshacer', patches, AT + 5000).relojDebateState;
  assert.deepEqual([stopped.corriendo, stopped.segundosRestantes], [false, 40]);
});

test('patches are JSON, bounded, and never write outside the debate', () => {
  const before = base();
  const after = act(before, 'vaciarOradoresGSL');
  const patch = JSON.parse(JSON.stringify(parcheInverso(before, after, AT)));
  assert.deepEqual(names(act(after, 'deshacer', { parches: [patch] }).oradoresCola), names(before.oradoresCola));
  const evil = { partes: { puntuacion: { v: 1 }, roomSettings: { v: {} }, votacionSesion: { o: JSON.parse('{"__proto__":{"o":{"x":{"v":1}}}}') } } };
  assert.equal(act(after, 'deshacer', { parches: [evil, null, 7] }), after);
  assert.equal({}.x, undefined);
  assert.equal(inverso([1, 2], [1, 2]), null);
  assert.deepEqual(aplicarInverso([1], inverso([1, 2], [1])), [1, 2]);
  assert.ok([...DESHACIBLES].every(type => SESSION_ACTIONS.includes(type)), 'only actions of a chair');
});

const entryOf = state => ({ id: 'c', conferenceId: 'k', revision: 1, private: { registroIntervenciones: [], historicoMociones: [] }, state, members: new Map(), lastFlush: 0 });
const debateOn = log => createDebate({
  io: { to: () => ({ emit() {}, except: () => ({ emit() {} }) }) },
  live: { record: (entry, revision, action) => { log.push([revision, JSON.parse(JSON.stringify(action))]); return Promise.resolve(); }, apply() {}, followRenames() {} },
  documents: { changedGrouped() {} }
});

test('the server works out the undo by itself, once, and a restart replays it to the same state', () => {
  const log = [];
  const debate = debateOn(log);
  const { registroIntervenciones: _r, historicoMociones: _h, ...state } = base();
  const entry = entryOf(state);
  const send = (type, payload, id) => debate.apply(entry, { type, payload, id, at: AT + log.length * 1000 });
  send('vaciarOradoresGSL', {}, 'a');
  send('agregarOrador', { paisObj: { nombre: 'Kenia' } }, 'b');
  // What the browser says it changed is ignored.
  send('deshacer', { acciones: ['a'], parches: [{ partes: { tipoSesion: { v: 'receso', n: 'formal' } } }] }, 'u');
  assert.deepEqual(names(entry.state.oradoresCola), ['Francia', 'España', 'Chile', 'Kenia']);
  assert.equal(entry.state.tipoSesion, 'formal');
  assert.throws(() => send('deshacer', { acciones: ['a'] }, 'u2'), { status: 409 }, 'once');
  assert.throws(() => send('deshacer', { acciones: ['nope'] }, 'u3'), { status: 409 });
  assert.throws(() => send('deshacer', {}, 'u4'), { status: 409 });
  // Undoing the undo is redoing.
  send('deshacer', { acciones: ['u'] }, 'r');
  assert.deepEqual(names(entry.state.oradoresCola), ['Kenia']);

  const { registroIntervenciones: _r2, historicoMociones: _h2, ...again } = base();
  const replayed = entryOf(again);
  for (const [revision, action] of log) step(replayed, action, revision);
  assert.deepEqual(replayed.state, entry.state);
  for (let i = 0; i < 100; i++) send('cambiarEstatusPais', { id: 'p3', nuevoEstatus: i % 2 ? 'Ausente' : 'Presente' }, 'x' + i);
  assert.ok(entry.done.length <= 60, 'bounded');
});
