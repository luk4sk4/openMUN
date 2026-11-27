// The debate rules the server applies to every committee (src/shared/debate.mjs). Each action is
// checked on its own: what it changes, and that it leaves its input untouched.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { reduceDebate, SESSION_ACTIONS, CHAIR_ONLY_KEYS, speakingOutcome, normalizarVoto, diffOps, applyOps,
  compararMocionesDisruptividad, relojEn, RELOJ_INICIAL } = require('../src/shared/debate.mjs');
const { sessionActions } = require('../src/services/policy');

const AT = Date.UTC(2026, 10, 27, 10, 0, 0);
const deepFreeze = value => {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const item of Object.values(value)) deepFreeze(item);
  }
  return value;
};
const base = () => deepFreeze({
  tipoSesion: 'formal',
  paises: [
    { id: 'fr', nombre: 'Francia', bandera: '🇫🇷', estatus: 'Presente', veto: true },
    { id: 'es', nombre: 'España', bandera: '🇪🇸', estatus: 'Presente y Votando' },
    { id: 'cl', nombre: 'Chile', bandera: '🇨🇱', estatus: 'Ausente' }
  ],
  oradoresCola: [{ id: 'o1', nombre: 'Francia', bandera: '🇫🇷' }, { id: 'o2', nombre: 'España', bandera: '🇪🇸' }],
  oradoresCaucus: [{ id: 'c1', nombre: 'Chile', bandera: '🇨🇱' }, { id: 'c2', nombre: 'Francia', bandera: '🇫🇷' }],
  mociones: [{ id: 'm1', tipo: 'Caucus Moderado', proponente: 'Francia', tema: 'Agua', tiempoTotal: 600, tiempoOrador: 60 }],
  historicoMociones: [{ id: 'm1', tipo: 'Caucus Moderado', tema: 'Agua', estado: 'Pendiente' }],
  registroIntervenciones: [],
  caucusActivo: { activo: false },
  votacionSesion: { asunto: 'Moción', tipoVotacion: 'substantive', tipoMayoria: 'simple', aplicarVeto: true, votos: { es: 'favor' }, derechos: {} },
  agendaSesion: { establecida: true, temaActual: 'A', temasPropuestos: [{ id: 't1', titulo: 'A', estado: 'En Discusión' }, { id: 't2', titulo: 'B', estado: 'Pendiente' }] },
  nombreComite: 'AGNU',
  relojGSLState: { segundosRestantes: 20, tiempoInicial: 60, corriendo: true },
  enmiendasSesion: { tituloProyecto: 'R1', textoResolucion: 'texto', articulos: [{ id: 'a1', texto: 'uno' }], enmiendas: [{ id: 'e1', estado: 'pendiente', textoPropuesto: 'dos' }] },
  roomSettings: { allowLiveVoting: true, speakerRequestMode: 'approval', caucusRequestMode: 'direct', allowMotions: true },
  speakingRequests: [{ id: 'r1', country: 'España', speechType: 'GSL' }, { id: 'r2', country: 'Francia', speechType: 'MOTION', details: { tema: 'Energía', tiempoTotal: 300 } }],
  enmiendasPropuestas: [{ id: 'p1', paisProponente: 'Chile' }]
});
const run = (type, payload = {}, state = base()) => reduceDebate(state, { type, payload, id: 'act-1', at: AT });
const names = items => items.map(item => item.nombre);

test('the server accepts exactly the actions the shared rules know', () => {
  assert.deepEqual([...sessionActions].sort(), [...SESSION_ACTIONS].sort());
  assert.deepEqual(CHAIR_ONLY_KEYS, ['registroIntervenciones', 'historicoMociones']);
});

test('an unknown action or a malformed one changes nothing', () => {
  const state = base();
  assert.equal(reduceDebate(state, { type: 'nope', payload: {} }), state);
  assert.equal(reduceDebate(state, null), state);
  for (const type of SESSION_ACTIONS) {
    assert.doesNotThrow(() => reduceDebate(state, { type, payload: null, id: 'x', at: AT }), type);
    assert.doesNotThrow(() => reduceDebate({}, { type, payload: { paises: 'x', id: 5, index: 'a' }, id: 'x', at: AT }), type);
  }
});

test('session type', () => {
  assert.equal(run('cambiarTipoSesion', { tipo: 'MODERADO' }).tipoSesion, 'moderado');
});

test('votes from the chair', () => {
  assert.deepEqual(run('registrarVotoPais', { countryIdentifier: 'francia', voto: 'A favor' }).votacionSesion.votos, { es: 'favor', fr: 'favor' });
  const rights = run('registrarVotoPais', { countryIdentifier: 'fr', voto: 'contra_derechos' }).votacionSesion;
  assert.equal(rights.votos.fr, 'contra');
  assert.equal(rights.derechos.fr, true);
  const state = base();
  assert.equal(run('registrarVotoPais', { countryIdentifier: 'cl', voto: 'favor_derechos' }, state), state,
    'an absent delegation cannot vote with rights');
  assert.equal(run('registrarVotoPais', { countryIdentifier: 'es', voto: null }).votacionSesion.votos.es, undefined);
  const configured = run('configurarVotacion', { ajustes: { tipoVotacion: 'procedural', asunto: 'Nueva' } }).votacionSesion;
  assert.equal(configured.asunto, 'Nueva');
  assert.deepEqual(configured.derechos, {});
  assert.deepEqual(run('resetearVotacion').votacionSesion.votos, {});
});

test('delegation list', () => {
  assert.deepEqual(names(run('setPaises', { paises: [{ nombre: 'Perú' }] }).paises), ['Perú']);
  assert.equal(run('cambiarEstatusPais', { id: 'cl', nuevoEstatus: 'Presente' }).paises[2].estatus, 'Presente');
  assert.equal(run('actualizarPais', { id: 'es', nuevosCampos: { bandera: 'X' } }).paises[1].bandera, 'X');
  assert.deepEqual(names(run('eliminarPais', { id: 'fr' }).paises), ['España', 'Chile']);
  assert.ok(run('resetearAsistencia').paises.every(p => p.estatus === 'Ausente'));
  assert.equal(run('toggleVetoPais', { id: 'fr' }).paises[0].veto, false);
  assert.deepEqual(names(run('ordenarPaisesAlfabetico').paises), ['Chile', 'España', 'Francia']);
  assert.deepEqual(names(run('reordenarPaises', { fromIndex: 0, toIndex: 2 }).paises), ['España', 'Chile', 'Francia']);
  const state = base();
  assert.equal(run('reordenarPaises', { fromIndex: 0, toIndex: 9 }, state), state, 'an index out of range changes nothing');
});

test('general speakers list', () => {
  const added = run('agregarOrador', { paisObj: { nombre: 'Chile' } }).oradoresCola;
  assert.deepEqual(added.at(-1), { id: 'act-1', nombre: 'Chile', bandera: '🇨🇱' }, 'the new speaker takes the action id and the delegation flag');
  assert.equal(run('agregarOrador', { paisObj: 'francia' }).oradoresCola.length, 2, 'a delegation is listed once');
  assert.equal(run('agregarOrador', { paisObj: { nombre: 'Perú', banderaSugerida: '🇵🇪' } }).oradoresCola.at(-1).bandera, '🇵🇪');
  assert.deepEqual(names(run('removerOrador', { id: 'o1' }).oradoresCola), ['España']);
  assert.deepEqual(names(run('removerOrador', { id: 'España' }).oradoresCola), ['Francia']);
  assert.deepEqual(names(run('moverOrador', { index: 0, direccion: 1 }).oradoresCola), ['España', 'Francia']);
  assert.deepEqual(run('vaciarOradoresGSL').oradoresCola, []);
  assert.deepEqual(names(run('ordenarOradoresGSLAlfabetico').oradoresCola), ['España', 'Francia']);
  assert.deepEqual(names(run('reordenarOradoresGSL', { fromIndex: 1, toIndex: 0 }).oradoresCola), ['España', 'Francia']);
});

test('yielding time records the speech and moves the list', () => {
  const toChair = run('cederTiempo', { tipo: 'mesa' });
  assert.deepEqual(names(toChair.oradoresCola), ['España']);
  assert.deepEqual(toChair.registroIntervenciones[0], { id: AT, pais: 'Francia', tiempoAsignado: 60, tiempoHablado: 40, overtime: 0,
    fecha: new Date(AT).toISOString() });
  const overtime = run('cederTiempo', { tipo: 'mesa', segundosRestantes: -5, tiempoInicial: 60 });
  assert.equal(overtime.registroIntervenciones[0].overtime, 5, 'the browser clock can be sent with the action');
  const toDelegate = run('cederTiempo', { tipo: 'delegado', destinoPaisName: 'Chile' });
  assert.deepEqual(names(toDelegate.oradoresCola), ['Chile', 'España']);
  const state = base();
  assert.equal(run('cederTiempo', { tipo: 'preguntas' }, state), state);
});

test('next speaker advances once even when two chairs press it together', () => {
  const first = run('pasarSiguienteOrador', { modo: 'GSL', oradorId: 'o1', tiempoAsignado: 60, tiempoHablado: 45, overtime: 0 });
  assert.deepEqual(names(first.oradoresCola), ['España']);
  assert.equal(first.registroIntervenciones[0].pais, 'Francia');
  assert.equal(run('pasarSiguienteOrador', { modo: 'GSL', oradorId: 'o1' }, first), first, 'the second press finds another speaker first');
  const caucus = run('pasarSiguienteOrador', { modo: 'CAUCUS', tiempoAsignado: 45, tiempoHablado: 50, overtime: 5 });
  assert.deepEqual(names(caucus.oradoresCaucus), ['Francia']);
  assert.equal(caucus.registroIntervenciones[0].overtime, 5);
});

test('caucus speakers list', () => {
  assert.deepEqual(names(run('agregarOradorCaucus', { paisObj: { nombre: 'España' } }).oradoresCaucus), ['Chile', 'Francia', 'España']);
  const last = run('agregarOradorCaucus', { paisObj: { nombre: 'España' } },
    deepFreeze({ ...base(), oradoresCaucus: [{ id: 'c1', nombre: 'Chile', esProponenteUltimo: true }] }));
  assert.deepEqual(names(last.oradoresCaucus), ['España', 'Chile'], 'a proposer speaking last stays last');
  assert.deepEqual(names(run('removerOradorCaucus', { id: 'c1' }).oradoresCaucus), ['Francia']);
  assert.deepEqual(names(run('avanzarOradorCaucus').oradoresCaucus), ['Francia']);
  assert.deepEqual(run('vaciarOradoresDebate').oradoresCaucus, []);
  assert.deepEqual(names(run('ordenarOradoresDebateAlfabetico').oradoresCaucus), ['Chile', 'Francia']);
  assert.deepEqual(names(run('reordenarOradoresDebate', { fromIndex: 1, toIndex: 0 }).oradoresCaucus), ['Francia', 'Chile']);
  assert.deepEqual(names(run('moverOradorCaucus', { index: 1, direccion: -1 }).oradoresCaucus), ['Francia', 'Chile']);
  assert.deepEqual(run('setCaucusActivo', { caucus: { activo: true, tema: 'X' } }).caucusActivo, { activo: true, tema: 'X' });
});

test('agenda and debate sessions', () => {
  const sessions = run('actualizarSesionesDebate', { sesiones: [AT, 5, 5, -1], ultimaActividad: AT }).agendaSesion;
  assert.deepEqual(sessions.sesionesDebate, [5, AT]);
  assert.equal(sessions.ultimaActividadDebate, AT);
  const agenda = run('establecerAgenda', { temaActual: 'C' }).agendaSesion;
  assert.deepEqual(agenda.temasPropuestos, [{ id: 't1', titulo: 'C', estado: 'En Discusión' }]);
  assert.deepEqual(run('cambiarTemaActual', { nuevoTema: 'B' }).agendaSesion.temasPropuestos.map(t => t.estado), ['Pendiente', 'En Discusión']);
  const next = run('irASiguienteTema');
  assert.equal(next.agendaSesion.temaActual, 'B');
  assert.deepEqual(next.agendaSesion.temasPropuestos.map(t => t.estado), ['Concluido', 'En Discusión']);
  assert.deepEqual(next.votacionSesion.votos, {}, 'a new topic starts a new vote');
  assert.equal(run('setNombreComite', { nombreComite: 'CSNU' }).nombreComite, 'CSNU');
});

test('motions', () => {
  const added = run('agregarMocion', { mocionData: { tipo: 'Caucus No Moderado', proponente: 'España', tema: 'Paz', tiempoTotal: 300 } });
  assert.deepEqual(added.mociones.map(m => m.id), ['act-1', 'm1'], 'the most disruptive motion goes first');
  assert.equal(added.historicoMociones[0].estado, 'Pendiente');
  const active = run('activarMocion', { mocion: base().mociones[0] });
  assert.equal(active.caucusActivo.activo, true);
  assert.equal(active.caucusActivo.timestampActivacion, AT);
  assert.deepEqual(names(active.oradoresCaucus), ['Francia'], 'a moderated caucus opens with its proposer');
  assert.equal(active.historicoMociones[0].estado, 'Aprobada');
  assert.deepEqual(active.mociones, []);
  const tour = run('activarMocion', { mocion: { id: 'x', tipo: 'Tour de Table' } });
  assert.deepEqual(names(tour.oradoresCaucus), ['España', 'Francia'], 'a tour de table lists present delegations alphabetically');
  const approved = run('votarMocion', { id: 'm1', nuevoEstado: 'Aprobada' });
  assert.equal(approved.caucusActivo.tema, 'Agua');
  const failed = run('votarMocion', { id: 'm1', nuevoEstado: 'Fallida' });
  assert.deepEqual(failed.mociones, []);
  assert.equal(failed.historicoMociones[0].estado, 'Fallida');
  assert.deepEqual(run('eliminarMocion', { id: 'm1' }).mociones, []);
  const two = deepFreeze({ ...base(), mociones: [{ id: 'a', tipo: 'Caucus Moderado' }, { id: 'b', tipo: 'Caucus No Moderado' }] });
  assert.deepEqual(run('reordenarMociones', { fromIndex: 1, toIndex: 0 }, two).mociones.map(m => m.id), ['b', 'a']);
  assert.deepEqual(run('ordenarMocionesDisruptividad', {}, two).mociones.map(m => m.id), ['b', 'a']);
  assert.ok(compararMocionesDisruptividad({ tipo: 'X', fecha: '2026-01-01' }, { tipo: 'X', fecha: '2026-01-02' }) < 0, 'older first on a tie');
});

test('speech log and clock', () => {
  const logged = run('registrarIntervencion', { oradorNombre: 'Chile', tiempoAsignado: 60, tiempoHablado: 61, overtime: 1 });
  assert.equal(logged.registroIntervenciones[0].pais, 'Chile');
  assert.deepEqual(run('actualizarRelojGSL', { segundosRestantes: 5, tiempoInicial: 90, corriendo: false }).relojGSLState,
    { segundosRestantes: 5, tiempoInicial: 90, corriendo: false });
});

test('draft resolution and its amendments', () => {
  assert.equal(run('setEnmiendasSesion', { enmiendasSesion: { tituloProyecto: 'Otro' } }).enmiendasSesion.tituloProyecto, 'Otro');
  const saved = run('guardarResolucionEnmiendas', { titulo: 'R2', texto: 'nuevo', articulos: [{ id: 'b1', texto: 'nuevo' }] }).enmiendasSesion;
  assert.deepEqual([saved.tituloProyecto, saved.textoResolucion, saved.articulos[0].id], ['R2', 'nuevo', 'b1']);
  const added = run('agregarEnmiendaResolucion', { enmiendaData: { paisProponente: 'Chile', textoPropuesto: 'tres', rangoTexto: { inicio: 0, fin: 1, texto: 'x' } } });
  assert.equal(added.enmiendasSesion.enmiendas[0].id, 'act-1');
  assert.equal(added.enmiendasSesion.enmiendas[0].estado, 'pendiente');
  assert.deepEqual(added.enmiendasSesion.enmiendas[0].rangoTexto, { inicio: 0, fin: 1, texto: 'x' });
  const accepted = run('resolverEnmiendaResolucion', { enmiendaId: 'e1', nuevoEstado: 'aceptada', articulos: [{ id: 'a1', texto: 'dos' }], textoResolucion: 'dos' });
  assert.equal(accepted.enmiendasSesion.textoResolucion, 'dos');
  assert.deepEqual(accepted.enmiendasSesion.enmiendas[0].articulosPrevios, [{ id: 'a1', texto: 'uno' }]);
  const undone = run('resolverEnmiendaResolucion', { enmiendaId: 'e1', nuevoEstado: 'pendiente' }, accepted);
  assert.equal(undone.enmiendasSesion.textoResolucion, 'texto', 'undoing restores the previous text');
  assert.deepEqual(undone.enmiendasSesion.articulos, [{ id: 'a1', texto: 'uno' }]);
  const state = base();
  assert.equal(run('resolverEnmiendaResolucion', { enmiendaId: 'e1', nuevoEstado: 'aceptada' }, state), state,
    'accepting needs the amended text');
  assert.deepEqual(run('eliminarEnmiendaResolucion', { enmiendaId: 'e1' }).enmiendasSesion.enmiendas, []);
  assert.deepEqual(run('eliminar_propuesta_enmienda', { id: 'p1' }).enmiendasPropuestas, []);
});

test('delegate votes follow the room settings', () => {
  assert.equal(run('votoDelegacion', { country: 'Francia', vote: 'favor' }).votacionSesion.votos.fr, 'favor');
  const closed = deepFreeze({ ...base(), roomSettings: { allowLiveVoting: false } });
  assert.equal(run('votoDelegacion', { country: 'Francia', vote: 'favor' }, closed), closed);
  const state = base();
  assert.equal(run('votoDelegacion', { country: 'Francia', vote: 'maybe' }, state), state);
  assert.equal(normalizarVoto('Abstención'), 'abstencion');
});

test('delegate requests to speak follow the room settings', () => {
  assert.deepEqual(speakingOutcome(base(), 'GSL'), { success: true, mode: 'approval', speechType: 'GSL' });
  assert.deepEqual(speakingOutcome(base(), 'CAUCUS'), { success: true, mode: 'direct', speechType: 'CAUCUS' });
  assert.deepEqual(speakingOutcome({ roomSettings: { allowMotions: false } }, 'MOTION').mode, 'disabled');
  assert.deepEqual(speakingOutcome({}, 'POINT').mode, 'point');
  const requested = run('solicitarPalabra', { country: 'Chile', speechType: 'GSL', details: { country: 'Chile' } });
  assert.deepEqual(requested.speakingRequests[0], { id: 'act-1', country: 'Chile', bandera: '🇨🇱', speechType: 'GSL', type: 'GSL',
    details: { country: 'Chile' }, timestamp: AT });
  const again = run('solicitarPalabra', { country: 'Chile', speechType: 'GSL' }, requested);
  assert.equal(again.speakingRequests.filter(r => r.country === 'Chile').length, 1, 'a repeated request replaces the previous one');
  assert.deepEqual(names(run('solicitarPalabra', { country: 'España', speechType: 'CAUCUS' }).oradoresCaucus), ['Chile', 'Francia', 'España'],
    'a direct caucus request joins the list');
  const disabled = deepFreeze({ ...base(), roomSettings: { speakerRequestMode: 'disabled' } });
  assert.equal(run('solicitarPalabra', { country: 'Chile', speechType: 'GSL' }, disabled), disabled);
});

test('moderators process requests from the server copy, not from the client', () => {
  const accepted = run('procesarSolicitud', { requestId: 'r1', decision: 'accept', requestData: { country: 'Chile' } });
  assert.deepEqual(accepted.speakingRequests.map(r => r.id), ['r2']);
  assert.deepEqual(names(accepted.oradoresCola), ['Francia', 'España'], 'España was already listed');
  const motion = run('procesarSolicitud', { requestId: 'r2', decision: 'accept' });
  assert.equal(motion.mociones.find(m => m.id === 'act-1').tema, 'Energía');
  const rejected = run('procesarSolicitud', { requestId: 'r2', decision: 'reject' });
  assert.deepEqual(rejected.mociones, base().mociones);
  assert.deepEqual(rejected.speakingRequests.map(r => r.id), ['r1']);
  const state = base();
  assert.equal(run('procesarSolicitud', { requestId: 'missing', decision: 'accept' }, state), state);
});

test('amendment proposals and room settings', () => {
  const proposed = run('proponerEnmienda', { country: 'España', tipo: 'adicion', textoPropuesto: 'nuevo', extra: 'dropped' });
  assert.deepEqual(proposed.enmiendasPropuestas[0], { id: 'act-1', paisProponente: 'España', timestamp: AT, tipo: 'adicion',
    articuloId: null, articuloNumero: '', textoOriginal: '', textoPropuesto: 'nuevo', justificacion: '' });
  const settings = run('actualizarAjustesSala', { settings: { allowLiveVoting: false, unknown: 1, allowMotions: 'yes' } }).roomSettings;
  assert.equal(settings.allowLiveVoting, false);
  assert.equal(settings.allowMotions, true, 'a value of the wrong type is ignored');
  assert.equal('unknown' in settings, false);
});

test('changes travel as small operations and rebuild the same state', () => {
  const before = base();
  const after = run('votoDelegacion', { country: 'Francia', vote: 'favor' }, before);
  const ops = diffOps(before, after);
  assert.deepEqual(ops, [[['votacionSesion', 'votos', 'fr'], 'favor']], 'one vote is one operation');
  assert.deepEqual(applyOps(before, ops), after);
  assert.equal(applyOps(before, ops).paises, before.paises, 'untouched branches keep their identity');
  const removed = diffOps({ a: { b: 1, c: 2 } }, { a: { b: 1 } });
  assert.deepEqual(removed, [[['a', 'c']]]);
  assert.deepEqual(applyOps({ a: { b: 1, c: 2 } }, removed), { a: { b: 1 } });
  const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => ['k' + i, i]));
  assert.deepEqual(diffOps({ v: { votos: many } }, { v: { votos: {} } }), [[['v'], { votos: {} }]], 'a large change travels whole');
  assert.deepEqual(applyOps({}, [[['__proto__', 'x'], 1]]), {}, 'prototype keys are ignored');
  for (const type of SESSION_ACTIONS) {
    const next = run(type, { id: 'o1', index: 0, direccion: 1, fromIndex: 0, toIndex: 1, nuevoEstado: 'Aprobada', modo: 'GSL', tipo: 'mesa' });
    assert.deepEqual(applyOps(before, diffOps(before, next)), next, type);
  }
});

test('the debate clock is one starting point every chair counts down from', () => {
  const clock = (state, comando, payload = {}, at = AT) =>
    reduceDebate(state, { type: 'controlarRelojDebate', payload: { comando, payload }, id: 'c', at }).relojDebateState;
  const stopped = deepFreeze({ ...base(), caucusActivo: { activo: false } });
  const started = clock(stopped, 'start', { segundosRestantes: 60, tiempoInicial: 60, modo: 'GSL' });
  assert.deepEqual([started.corriendo, started.segundosRestantes, started.timestamp, started.modo], [true, 60, AT, 'GSL']);
  assert.equal(relojEn(started, AT + 12_400).segundosRestantes, 48, 'anyone works out the time left from the starting point');
  const running = deepFreeze({ ...stopped, relojDebateState: started });
  const paused = clock(running, 'pause', {}, AT + 12_400);
  assert.deepEqual([paused.corriendo, paused.segundosRestantes, paused.timestamp], [false, 48, AT + 12_400]);
  const adjusted = clock(running, 'adjust', { delta: 15 }, AT + 2_500);
  assert.equal(adjusted.timestamp, AT + 2_000, 'a running clock keeps its fraction of a second');
  assert.equal(relojEn(adjusted, AT + 2_500).segundosRestantes, 73);
  assert.equal(clock(running, 'toggle', {}, AT + 1_000).corriendo, false);
  assert.equal(clock(stopped, 'toggle').corriendo, true);
  const reset = clock(running, 'reset', { tiempoInicial: 90 }, AT + 5_000);
  assert.deepEqual([reset.corriendo, reset.segundosRestantes], [false, 90]);
  const preset = clock(stopped, 'set_preset', { segundos: 120 });
  assert.deepEqual([preset.tiempoInicial, preset.segundosRestantes, preset.corriendo], [120, 120, false]);
  assert.equal(clock(running, 'next_speaker', { modo: 'GSL' }, AT + 30_000).segundosRestantes, 60);
  const synced = clock(stopped, 'sync', { modo: 'CAUCUS', tiempoOradorSeg: 30, limiteOradorSeg: 30, tiempoTotalSeg: 300,
    tiempoTotalInicial: 300, corriendo: true, source: 'main', signal: 'start', timestamp: 1 });
  assert.deepEqual([synced.modo, synced.tiempoOradorSeg, synced.tiempoTotalInicial, synced.corriendo, synced.timestamp], ['CAUCUS', 30, 300, true, AT]);
  assert.equal('source' in synced || 'signal' in synced, false, 'only clock values are kept');
  const caucus = relojEn(synced, AT + 10_000);
  assert.deepEqual([caucus.tiempoOradorSeg, caucus.tiempoTotalSeg, caucus.segundosRestantes], [20, 290, 60],
    'a caucus counts down its own times, not the general list');
  assert.equal(clock(stopped, 'start', { segundosRestantes: 1e9 }).segundosRestantes, 60, 'absurd values are ignored');
  const state = base();
  assert.equal(reduceDebate(state, { type: 'controlarRelojDebate', payload: { comando: 'explode' }, at: AT }), state);
  assert.deepEqual(relojEn(undefined, AT), RELOJ_INICIAL);
});

test('activating a motion sets the caucus clock for every chair', () => {
  const active = run('activarMocion', { mocion: base().mociones[0] });
  assert.deepEqual([active.relojDebateState.modo, active.relojDebateState.corriendo, active.relojDebateState.tiempoOradorSeg,
    active.relojDebateState.tiempoTotalSeg], ['CAUCUS', false, 60, 600]);
});
