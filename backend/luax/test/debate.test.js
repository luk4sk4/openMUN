// The debate rules the server applies to every committee (src/shared/debate.mjs). Each action is
// checked on its own: what it changes, and that it leaves its input untouched.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { reduceDebate, normalizarAjustes, SESSION_ACTIONS, CHAIR_ONLY_KEYS, speakingOutcome, normalizarVoto, diffOps, applyOps,
  relojEn, RELOJ_INICIAL, resultadoVotacion, puedeAbstenerse, turnoDe, votosDe } = require('../src/shared/debate.mjs');
const { AMPLIAR, TIPOS_BASE, compararMociones, sePuedeAmpliar, tipoDe, tiposDeMocion } = require('../src/shared/mociones.mjs');
const { aplicarInverso, inverso } = require('../src/shared/deshacer.mjs');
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
  assert.deepEqual(CHAIR_ONLY_KEYS, ['registroIntervenciones', 'historicoMociones', 'historicoEnmiendas', 'historicoVotaciones', 'puntuacion', 'ajustesHistorico']);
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

test('the corrections of the history table add up, and a malformed one changes nothing', () => {
  const adjust = (state, tipo, clave, cambio) => run('ajustarHistorico', { tipo, clave, cambio }, state);
  let state = base();
  for (const by of [1, 1, -3]) state = adjust(state, 'discursosExtra', 'TODOS_es', by);
  state = adjust(state, 'tiempoExtra', '2026-12-25_sesion_5_es', 30);
  assert.deepEqual(state.ajustesHistorico, { discursosExtra: { TODOS_es: -1 }, tiempoExtra: { '2026-12-25_sesion_5_es': 30 } });
  assert.equal(adjust(state, 'preguntasExtra', 'TODOS_es', -1), state, 'questions never go below zero');
  for (const [tipo, clave, cambio] of [['otro', 'TODOS_es', 1], ['discursosExtra', '', 1], ['discursosExtra', '__proto__', 1],
    ['discursosExtra', 'TODOS_es', '1'], ['discursosExtra', 'TODOS_es', 0.5], ['tiempoExtra', 'TODOS_es', 1e9]]) {
    assert.equal(adjust(state, tipo, clave, cambio), state, [tipo, clave, cambio].join());
  }
  assert.deepEqual(normalizarAjustes({ discursosExtra: { a: 1, b: 'x' }, tiempoExtra: [], otro: { a: 1 } }), { discursosExtra: { a: 1 } });
  assert.deepEqual(normalizarAjustes('x'), {});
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
  assert.deepEqual(run('registrarVotos', { votos: { fr: 'contra', es: null } }).votacionSesion.votos, { fr: 'contra' }, 'several votes at once');
  const configured = run('configurarVotacion', { ajustes: { tipoVotacion: 'procedural', asunto: 'Nueva' } }).votacionSesion;
  assert.equal(configured.asunto, 'Nueva');
  assert.deepEqual(configured.derechos, {});
  assert.deepEqual(run('resetearVotacion').votacionSesion.votos, {});
});

test('the first vote of a new committee is on a text: abstentions and veto count before anybody chooses', () => {
  const room = deepFreeze({ paises: base().paises, tipoSesion: 'formal' });
  const vote = run('registrarVotoPais', { countryIdentifier: 'fr', voto: 'contra' }, run('abrirVotacion', { asunto: 'Resolution 1' }, room));
  assert.deepEqual([vote.votacionSesion.tipoVotacion, vote.votacionSesion.tipoMayoria, vote.votacionSesion.aplicarVeto], ['substantive', 'simple', true]);
  assert.equal(resultadoVotacion(vote.paises, vote.votacionSesion).vetada, true, 'France has the veto');
  assert.equal(puedeAbstenerse({ estatus: 'Presente' }, vote.votacionSesion), true);
  for (const [type, payload] of [['contarManos', { voto: 'abstencion', cambio: 1 }], ['configurarVotacion', { ajustes: { asunto: 'X' } }], ['resetearVotacion', {}],
    ['registrarVotoPais', { countryIdentifier: 'fr', voto: 'abstencion' }]]) {
    assert.equal(run(type, payload, room).votacionSesion.tipoVotacion, 'substantive', type);
  }
});

test('a vote is counted by one rule: veto and abstention exist only in a substantive vote', () => {
  const room = ['fr', 'es', 'cl', 'pe'].map(id => ({ id, nombre: id, estatus: 'Presente', veto: id === 'fr' }));
  const count = (votos, sesion = {}, paises = room) => resultadoVotacion(paises, { tipoVotacion: 'substantive', tipoMayoria: 'simple', aplicarVeto: true, votos, ...sesion });
  const against = { fr: 'contra', es: 'favor', cl: 'favor', pe: 'favor' };
  assert.deepEqual([count(against).estado, count(against).vetos.map(p => p.id)], ['vetada', ['fr']]);
  assert.equal(count(against, { tipoVotacion: 'procedural' }).estado, 'aprobada', 'nobody vetoes a procedural vote');
  assert.equal(count(against, { aplicarVeto: false }).estado, 'aprobada');
  assert.equal(count({ fr: 'favor', es: 'favor', cl: 'favor' }).estado, 'en_curso', 'not decided while somebody has not voted');
  assert.equal(count({}).estado, 'sin_votos');
  const abstained = count({ fr: 'favor', es: 'favor', cl: 'contra', pe: 'abstencion' });
  assert.deepEqual([abstained.estado, abstained.base, abstained.requeridos], ['aprobada', 3, 2], 'abstentions leave the base');
  const procedural = count({ fr: 'favor', es: 'favor', cl: 'favor', pe: 'abstencion' }, { tipoVotacion: 'procedural' });
  assert.deepEqual([procedural.abstencion, procedural.pendientes, procedural.requeridos], [0, 1, 3]);
  const tie = { fr: 'favor', es: 'favor', cl: 'contra', pe: 'contra' };
  assert.equal(count(tie, { aplicarVeto: false }).estado, 'rechazada', 'a tie does not pass');
  assert.equal(count({ fr: 'favor', es: 'favor', cl: 'favor', pe: 'contra' }, { tipoMayoria: '2/3' }).estado, 'aprobada');
  assert.equal(count(tie, { tipoMayoria: '2/3' }).estado, 'rechazada');
  assert.equal(count({ fr: 'favor', es: 'favor', cl: 'favor', pe: 'abstencion' }, { tipoMayoria: 'consensus' }).estado, 'aprobada');
  assert.equal(count({ fr: 'abstencion', es: 'abstencion', cl: 'abstencion', pe: 'abstencion' }).estado, 'rechazada', 'all abstaining approves nothing');
  assert.equal(count({ fr: 'contra_derechos', es: 'favor' }).vetada, true);
  assert.equal(count({ es: 'favor' }, {}, [{ ...room[0], estatus: 'Ausente' }, room[1]]).asistentes, 1);
  assert.equal(resultadoVotacion(undefined, undefined).estado, 'sin_votos');
});

test('a parliament votes with the seats of each party, and everybody else with one vote', () => {
  const seats = { pp: 133, psoe: 117, vox: 52, fa: 9, erc: 11, bildu: 7, ab: 7, pnv: 5, junts: 5, mixto: 4 };
  const chamber = Object.entries(seats).map(([id, escanos]) => ({ id, nombre: id, estatus: 'Presente', escanos }));
  const count = (votos, sesion = {}, paises = chamber) => resultadoVotacion(paises, { tipoVotacion: 'substantive', tipoMayoria: 'simple', votos, ...sesion });
  const vote = favor => Object.fromEntries(chamber.map(p => [p.id, favor.includes(p.id) ? 'favor' : 'contra']));
  const right = count(vote(['pp', 'vox']));
  assert.deepEqual([right.favor, right.contra, right.asistentes, right.requeridos, right.estado], [185, 165, 350, 176, 'aprobada'], 'two parties of ten carry it');
  assert.equal(count(vote(['psoe', 'fa', 'erc', 'bildu', 'ab', 'pnv', 'junts', 'mixto'])).estado, 'rechazada', 'eight parties, 165 seats');
  // 175 to 175 is a tie; one more seat passes, also as a fixed number of votes in favour.
  const halves = other => [{ id: 'a', nombre: 'a', estatus: 'Presente', escanos: 175 }, { id: 'b', nombre: 'b', estatus: 'Presente', escanos: other }];
  assert.equal(count({ a: 'favor', b: 'contra' }, {}, halves(175)).estado, 'rechazada');
  assert.equal(count({ a: 'favor', b: 'contra' }, {}, halves(174)).estado, 'aprobada');
  assert.equal(count({ a: 'favor', b: 'contra' }, { minimoFavor: 176 }, halves(174)).estado, 'rechazada');
  assert.equal(count(vote(['pp', 'vox']), { tipoMayoria: '2/3' }).requeridos, 234);
  const abstained = count({ ...vote(['psoe']), pp: 'abstencion' });
  assert.deepEqual([abstained.abstencion, abstained.base], [133, 217], 'an abstention takes its seats out of the base');
  const half = count({ pp: 'favor' });
  assert.deepEqual([half.emitidos, half.pendientes, half.sinVotar, half.finalizada], [133, 217, 9, false]);
  assert.equal(count(vote(['pp']), {}, chamber.map(p => p.id === 'vox' ? { ...p, estatus: 'Ausente' } : p)).asistentes, 298, 'an absent party brings no seats');

  // Whatever is not a number of votes is one vote.
  for (const escanos of [undefined, null, 0, -3, 1.5, '40', 1001, NaN]) assert.equal(votosDe({ escanos }), 1, String(escanos));

  // The chair hands them out, all at once; the log keeps what each vote was worth.
  const state = { paises: chamber, votacionSesion: { asunto: 'Ley', tipoVotacion: 'substantive', tipoMayoria: 'simple', votos: vote(['pp', 'vox']) } };
  const changed = run('asignarVotos', { votos: { pp: 100, vox: 0, psoe: '9', nobody: 5 } }, state);
  assert.deepEqual(changed.paises.map(p => p.escanos), [100, ...Object.values(seats).slice(1)], 'only valid numbers of delegations in the list');
  assert.equal(run('asignarVotos', { votos: { pp: 133 } }, state), state);
  assert.equal(run('asignarVotos', {}, state), state);
  const closed = run('cerrarVotacion', {}, changed).historicoVotaciones[0];
  assert.deepEqual([closed.estado, closed.favor, closed.contra, closed.votos[0]], ['rechazada', 152, 165, { pais: 'pp', voto: 'favor', votos: 100 }]);
});

test('the chair sets the rules of a vote: a minimum in favour, observers and the last word', () => {
  const room = Array.from({ length: 15 }, (_, i) => ({ id: 'p' + i, nombre: 'P' + i, estatus: 'Presente', veto: i < 5 }));
  const votes = (favor, contra) => Object.fromEntries(room.map((p, i) => [p.id, i < favor ? 'favor' : i < favor + contra ? 'contra' : 'abstencion']));
  const count = (votos, sesion = {}, paises = room) => resultadoVotacion(paises, { tipoVotacion: 'substantive', tipoMayoria: 'simple', aplicarVeto: true, votos, ...sesion });
  assert.equal(count(votes(8, 0)).estado, 'aprobada', 'no minimum unless the chair asks for one');
  const minimum = count(votes(8, 0), { minimoFavor: 9 });
  assert.deepEqual([minimum.estado, minimum.requeridos, minimum.porMinimo], ['rechazada', 9, true]);
  assert.equal(count(votes(9, 0), { minimoFavor: 9 }).estado, 'aprobada');
  assert.deepEqual([count(votes(15, 0), { minimoFavor: 3 }).requeridos, count(votes(15, 0), { minimoFavor: 3 }).porMinimo], [8, false], 'the majority still counts');

  // Observers vote on procedure, not on the text; the others decide.
  const observing = room.map((p, i) => i === 14 ? { ...p, observador: true } : p);
  assert.equal(count({}, {}, observing).asistentes, 14);
  assert.equal(count({}, { tipoVotacion: 'procedural' }, observing).asistentes, 15);
  const state = { paises: observing, votacionSesion: { tipoVotacion: 'substantive', votos: {} } };
  assert.equal(run('registrarVotoPais', { countryIdentifier: 'p14', voto: 'favor' }, state), state);
  assert.equal(run('votoDelegacion', { country: 'P14', vote: 'contra' }, state), state);

  // The chair has the last word: without consensus, without a majority, over a veto or before everybody votes.
  assert.equal(count(votes(9, 1), { tipoMayoria: 'consensus' }).estado, 'rechazada');
  const passed = count(votes(9, 1), { tipoMayoria: 'consensus', decision: 'aprobada' });
  assert.deepEqual([passed.estado, passed.aprobada, passed.finalizada, passed.decidida, passed.contra], ['aprobada', true, true, true, 1]);
  assert.equal(count({ p0: 'contra' }, { decision: 'aprobada' }).vetada, false);
  assert.equal(count(votes(15, 0), { decision: 'rechazada' }).aprobada, false);
  assert.equal(count(votes(15, 0), { decision: 'whatever' }).decidida, false);
  const decided = run('configurarVotacion', { ajustes: { decision: 'rechazada', minimoFavor: 9 } }, state);
  assert.deepEqual([decided.votacionSesion.decision, decided.votacionSesion.minimoFavor], ['rechazada', 9]);
  const again = run('resetearVotacion', {}, decided).votacionSesion;
  assert.deepEqual([again.decision, again.minimoFavor], [null, 9], 'the decision was for that vote; the minimum is a rule of the committee');
  assert.equal(run('configurarVotacion', { ajustes: { minimoFavor: '9 votes' } }, decided).votacionSesion.minimoFavor, null);
});

test('a vote opens, closes and stays in the log, once', () => {
  const start = deepFreeze({ ...base(), votacionSesion: { asunto: '', tipoVotacion: 'substantive', tipoMayoria: 'simple', votos: {}, derechos: {} } });
  const open = run('abrirVotacion', { asunto: 'Resolution 1' }, start);
  assert.deepEqual([open.tipoSesion, open.votacionSesion.asunto, typeof open.votacionSesion.ronda], ['votacion', 'Resolution 1', 'string']);
  assert.equal(run('abrirVotacion', { asunto: 'Other' }, open), open, 'already open: two chairs pressing it at once');
  const partial = run('votoDelegacion', { country: 'Francia', vote: 'favor' }, open);
  const recess = run('cambiarTipoSesion', { tipo: 'receso' }, partial);
  assert.deepEqual([recess.tipoSesion, recess.historicoVotaciones, recess.votacionSesion.votos], ['receso', undefined, { fr: 'favor' }], 'a half-done vote waits');

  const voted = run('registrarVotoPais', { countryIdentifier: 'es', voto: 'favor_derechos' }, partial);
  const closed = run('cerrarVotacion', {}, voted);
  assert.equal(closed.tipoSesion, 'formal', 'back to where the debate was');
  assert.deepEqual(closed.historicoVotaciones.map(({ asunto, estado, favor, contra, asistentes, votos, tema }) => ({ asunto, estado, favor, contra, asistentes, votos, tema })),
    [{ asunto: 'Resolution 1', estado: 'aprobada', favor: 2, contra: 0, asistentes: 2, tema: 'A',
      votos: [{ pais: 'Francia', voto: 'favor' }, { pais: 'España', voto: 'favor', conDerechos: true }] }]);
  assert.deepEqual([closed.votacionSesion.cerrada.estado, closed.votacionSesion.cerrada.favor], ['aprobada', 2], 'the delegations see the result');
  assert.equal(run('votoDelegacion', { country: 'Francia', vote: 'contra' }, closed), closed, 'too late');
  assert.equal(run('cerrarVotacion', {}, closed), closed);

  // A chair puts a vote right after closing it: the same vote is counted again, not one more.
  const fixed = run('resetearVotacion', {}, run('registrarVotoPais', { countryIdentifier: 'es', voto: 'contra' }, closed));
  assert.deepEqual(fixed.historicoVotaciones.map(v => [v.estado, v.favor, v.contra]), [['rechazada', 1, 1]]);
  // The next vote starts clean when it is prepared or opened.
  assert.deepEqual(run('configurarVotacion', { ajustes: { asunto: 'Resolution 2' } }, closed).votacionSesion.votos, {});
  assert.deepEqual(run('abrirVotacion', {}, closed).votacionSesion.votos, {});
  assert.equal(run('abrirVotacion', {}, closed).historicoVotaciones.length, 1);

  // Without the button: a vote that ended is written down when the next one starts, or the next topic.
  for (const next of ['resetearVotacion', 'irASiguienteTema']) assert.equal(run(next, {}, voted).historicoVotaciones.length, 1, next);
  assert.equal(run('resetearVotacion', {}, partial).historicoVotaciones, undefined, 'one that did not end is not');
  // Closed with votes missing: counted with the ones there are, over the whole room.
  assert.equal(run('cerrarVotacion', {}, partial).historicoVotaciones[0].estado, 'rechazada');
  assert.equal(run('cerrarVotacion', {}, open).historicoVotaciones, undefined, 'nobody voted');
  assert.equal(run('cerrarVotacion', {}, run('configurarVotacion', { ajustes: { decision: 'aprobada' } }, open)).historicoVotaciones[0].decidida, true);
});

test('a break stops the clock where it was; other states leave it running', () => {
  const at = 1_000_000;
  const running = { tipoSesion: 'formal', paises: [], relojDebateState: { modo: 'GSL', corriendo: true, segundosRestantes: 60, tiempoInicial: 60, timestamp: at } };
  const go = tipo => reduceDebate(running, { type: 'cambiarTipoSesion', payload: { tipo }, id: 'x', at: at + 15_000 });
  const rest = go('receso');
  assert.deepEqual([rest.tipoSesion, rest.relojDebateState.corriendo, rest.relojDebateState.segundosRestantes], ['receso', false, 45]);
  assert.equal(go('informal').relojDebateState, running.relojDebateState);
});

test('a show of hands is a count without names', () => {
  const start = deepFreeze({ ...base(), votacionSesion: { asunto: 'X', tipoVotacion: 'substantive', tipoMayoria: 'simple', aplicarVeto: true, votos: { es: 'favor' }, derechos: {} } });
  const one = run('contarManos', { voto: 'contra', cambio: 1 }, start);
  assert.deepEqual([one.votacionSesion.manos, one.votacionSesion.votos], [{ favor: 1, contra: 1, abstencion: 0 }, {}], 'it goes on from the votes there were');
  assert.equal(run('contarManos', { voto: 'contra', cambio: 1 }, one), one, 'never more hands than delegations');
  assert.equal(resultadoVotacion(one.paises, one.votacionSesion).vetada, false, 'nobody knows whose hand it was');
  assert.equal(run('votoDelegacion', { country: 'Francia', vote: 'favor' }, one), one);
  assert.deepEqual(run('contarManos', { voto: 'favor', todos: true }, one).votacionSesion.manos, { favor: 2, contra: 0, abstencion: 0 });
  assert.equal(run('contarManos', { voto: 'favor', cambio: -1 }, run('contarManos', { voto: 'favor', cambio: -1 }, one)).votacionSesion.manos.favor, 0);
  const [log] = run('cerrarVotacion', {}, one).historicoVotaciones;
  assert.deepEqual([log.aMano, log.votos, log.favor, log.contra], [true, undefined, 1, 1]);
  assert.equal(run('registrarVotoPais', { countryIdentifier: 'es', voto: 'favor' }, one).votacionSesion.manos, null);
  const procedural = run('configurarVotacion', { ajustes: { tipoVotacion: 'procedural' } }, start);
  assert.equal(run('contarManos', { voto: 'abstencion', cambio: 1 }, procedural), procedural);
});

test('an amendment stays tied to its vote only while the title is its own', () => {
  const amendment = run('configurarVotacion', { ajustes: { asunto: 'Amendment 1', enmiendaId: 'e1' } });
  assert.equal(amendment.votacionSesion.enmiendaId, 'e1');
  assert.equal(run('configurarVotacion', { ajustes: { tipoMayoria: '2/3' } }, amendment).votacionSesion.enmiendaId, 'e1');
  assert.equal(run('configurarVotacion', { ajustes: { asunto: 'Whole draft' } }, amendment).votacionSesion.enmiendaId, null);
});

test('closing the vote of an amendment settles the amendment, and one undo takes both back', () => {
  const enmienda = { id: 'e1', tipo: 'modificacion', articuloId: 'a1', textoOriginal: 'uno', textoPropuesto: 'dos', estado: 'pendiente', paisProponente: 'España' };
  const start = deepFreeze({ ...base(), enmiendasSesion: { tituloProyecto: 'R1', textoResolucion: 'uno', articulos: [{ id: 'a1', numero: 1, prefijo: 'Art. 1', texto: 'uno' }], enmiendas: [enmienda] } });
  const open = run('abrirVotacion', {}, run('configurarVotacion', { ajustes: { asunto: 'Amendment 1', enmiendaId: 'e1', votos: {} } }, start));
  const vote = votos => Object.entries(votos).reduce((state, [countryIdentifier, voto]) => run('registrarVotoPais', { countryIdentifier, voto }, state), open);
  const texto = state => [state.enmiendasSesion.enmiendas[0].estado, state.enmiendasSesion.articulos[0].texto];

  const voted = vote({ fr: 'favor', es: 'favor' });
  assert.deepEqual(texto(voted), ['pendiente', 'uno'], 'not before the chair closes it');
  const passed = run('cerrarVotacion', {}, voted);
  assert.deepEqual(texto(passed), ['aceptada', 'dos']);
  assert.deepEqual(texto(run('cambiarTipoSesion', { tipo: 'formal' }, voted)), ['aceptada', 'dos'], 'leaving the voting mode closes it too');
  assert.deepEqual(texto(run('cerrarVotacion', {}, vote({ fr: 'contra', es: 'favor' }))), ['rechazada', 'uno'], 'vetoed');
  assert.deepEqual(texto(run('cerrarVotacion', {}, open)), ['pendiente', 'uno'], 'nobody voted');

  // The chair settled it by hand before closing: closing does not go back on it.
  const byHand = run('resolverEnmiendaResolucion', { enmiendaId: 'e1', nuevoEstado: 'rechazada' }, voted);
  assert.deepEqual(texto(run('cerrarVotacion', {}, byHand)), ['rechazada', 'uno']);
  // Its clause changed meanwhile: it stays pending and marked, and the vote is closed all the same.
  const edited = run('cerrarVotacion', {}, run('editarArticulo', { articuloId: 'a1', texto: 'otra cosa' }, voted));
  assert.deepEqual([...texto(edited), edited.enmiendasSesion.enmiendas[0].conflicto, edited.votacionSesion.cerrada.estado], ['pendiente', 'otra cosa', 'texto', 'aprobada']);

  const undone = aplicarInverso(passed, inverso(voted, passed));
  assert.deepEqual([texto(undone), undone.tipoSesion], [['pendiente', 'uno'], 'votacion']);

  // A new vote after it is about something else; while the amendment is pending, it is its vote again.
  const again = state => { const { asunto, enmiendaId, votos } = run('abrirVotacion', { asunto: 'Draft' }, state).votacionSesion; return [asunto, enmiendaId, votos]; };
  assert.deepEqual(again(passed), ['Draft', null, {}]);
  assert.deepEqual(again(edited), ['Amendment 1', 'e1', {}]);
});

test('a losing vote with a P5 against is lost, not vetoed', () => {
  const room = ['fr', 'es', 'cl'].map(id => ({ id, nombre: id, estatus: 'Presente', veto: id === 'fr' }));
  const count = votos => resultadoVotacion(room, { tipoVotacion: 'substantive', tipoMayoria: 'simple', aplicarVeto: true, votos }).estado;
  assert.equal(count({ fr: 'contra', es: 'contra', cl: 'favor' }), 'rechazada');
  assert.equal(count({ fr: 'contra', es: 'favor', cl: 'favor' }), 'vetada');
});

test('abstaining is refused where the rules do not allow it', () => {
  const state = base();
  assert.equal(run('registrarVotoPais', { countryIdentifier: 'es', voto: 'abstencion' }, state), state, 'present and voting');
  assert.equal(run('registrarVotoPais', { countryIdentifier: 'fr', voto: 'abstencion' }).votacionSesion.votos.fr, 'abstencion');
  const procedural = deepFreeze({ ...state, votacionSesion: { ...state.votacionSesion, tipoVotacion: 'procedural' } });
  assert.equal(run('registrarVotoPais', { countryIdentifier: 'fr', voto: 'abstencion' }, procedural), procedural);
  assert.equal(run('votoDelegacion', { country: 'Francia', vote: 'abstencion' }, procedural), procedural);
  assert.equal(puedeAbstenerse(state.paises[0], state.votacionSesion), true);
  assert.equal(puedeAbstenerse(state.paises[1], state.votacionSesion), false);
  const abstained = run('registrarVotoPais', { countryIdentifier: 'fr', voto: 'abstencion' });
  assert.deepEqual(run('configurarVotacion', { ajustes: { tipoVotacion: 'procedural' } }, abstained).votacionSesion.votos, { es: 'favor' },
    'a vote that becomes procedural loses its abstentions');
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

test('a delegation is in the list once, however its name is written', () => {
  for (const nombre of ['Francia', 'FRANCIA', ' francia ']) assert.equal(run('agregarPais', { pais: { id: 'x', nombre } }).paises.length, 3, nombre);
  const repeated = run('setPaises', { paises: [{ id: '1', nombre: 'Kenia', estatus: 'Presente' }, { id: '2', nombre: 'Perú' }, { id: '3', nombre: 'kenia' }] });
  assert.deepEqual(repeated.paises.map(p => p.id), ['1', '2'], 'a whole list too: the first one stays');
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
  assert.deepEqual(toChair.registroIntervenciones[0], { id: AT, pais: 'Francia', tiempoAsignado: 60, tiempoHablado: 40, overtime: 0, contexto: 'GSL',
    fecha: new Date(AT).toISOString() });
  const overtime = run('cederTiempo', { tipo: 'mesa', segundosRestantes: -5, tiempoInicial: 60 });
  assert.equal(overtime.registroIntervenciones[0].overtime, 5, 'the browser clock can be sent with the action');
  const toDelegate = run('cederTiempo', { tipo: 'delegado', destinoPaisName: 'Chile' });
  assert.deepEqual(names(toDelegate.oradoresCola), ['Chile', 'España']);
  const state = base();
  // To questions: the same speaker, with the same time, and marked so the whole room sees why.
  const toQuestions = run('cederTiempo', { tipo: 'preguntas' }, state);
  assert.deepEqual([toQuestions.oradoresCola[0], toQuestions.registroIntervenciones], [{ ...state.oradoresCola[0], preguntas: true }, state.registroIntervenciones]);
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

test('passing over a speaker who did not speak is not a speech', () => {
  const skipped = run('pasarSiguienteOrador', { oradorId: 'o1', tiempoAsignado: 60, tiempoHablado: 0, overtime: 0 });
  assert.deepEqual([skipped.oradoresCola.map(o => o.id), skipped.registroIntervenciones], [['o2'], []]);
  assert.equal(run('pasarSiguienteOrador', { oradorId: 'o1', tiempoAsignado: 60, tiempoHablado: 1, overtime: 0 }).registroIntervenciones.length, 1);
});

test('ending the caucus logs whoever had the floor, and the log says it was in a caucus', () => {
  const during = { ...base(), caucusActivo: { activo: true, tipo: 'Caucus Moderado', tiempoTotal: 600, tiempoOrador: 60 },
    relojDebateState: { modo: 'CAUCUS', corriendo: true, tiempoOradorSeg: 45, limiteOradorSeg: 45, tiempoTotalSeg: 600, tiempoTotalInicial: 600, timestamp: AT } };
  const end = (state, at) => reduceDebate(deepFreeze(state), { type: 'setCaucusActivo', payload: { caucus: { ...state.caucusActivo, activo: false } }, id: 'e', at });
  const over = end(during, AT + 12_000);
  assert.deepEqual(over.registroIntervenciones.map(i => [i.pais, i.tiempoHablado, i.tiempoAsignado, i.contexto]), [['Chile', 12, 45, 'CAUCUS']]);
  assert.deepEqual(names(over.caucusActivo.colaAlCerrar), ['Francia'], 'if it is extended, those who had not spoken are next');
  assert.equal(end(over, AT + 13_000).registroIntervenciones.length, 1, 'pressed twice');
  assert.deepEqual(end({ ...during, relojDebateState: { ...during.relojDebateState, corriendo: false } }, AT + 12_000).registroIntervenciones, [], 'nobody had started');
  const contexto = modo => run('pasarSiguienteOrador', { modo, tiempoAsignado: 45, tiempoHablado: 10, overtime: 0 }).registroIntervenciones[0].contexto;
  assert.deepEqual([contexto('CAUCUS'), contexto('GSL')], ['CAUCUS', 'GSL']);
});

test('ending the caucus empties its list, and extending it afterwards brings the list back', () => {
  const during = deepFreeze({ ...base(), caucusActivo: { activo: true, tipo: 'Caucus Moderado', tiempoTotal: 600, tiempoOrador: 60, timestampActivacion: 5 } });
  const over = run('setCaucusActivo', { caucus: { ...during.caucusActivo, activo: false } }, during);
  assert.deepEqual([over.oradoresCaucus, over.oradoresCola.length], [[], 2], 'nobody waits for a turn in a caucus that is over; the general list stays');
  assert.equal(run('setCaucusActivo', { caucus: { ...over.caucusActivo } }, over).caucusActivo.colaAlCerrar.length, 2, 'pressed twice');
  const extended = run('votarMocion', { id: 'x1', nuevoEstado: 'Aprobada' }, { ...over, mociones: [{ id: 'x1', tipo: AMPLIAR, ampliacion: true, tiempoTotal: 300 }] });
  assert.deepEqual([extended.caucusActivo.activo, extended.oradoresCaucus.map(o => o.id), extended.caucusActivo.colaAlCerrar], [true, ['c1', 'c2'], undefined]);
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
  const soloVoto = deepFreeze({ ...base(), mociones: [{ id: 'p1', tipo: 'Suspender la sesión', personalizada: true, tema: 'Receso', tiempoTotal: 0, tiempoOrador: 0 }],
    historicoMociones: [{ id: 'p1', tipo: 'Suspender la sesión', personalizada: true, tema: 'Receso', estado: 'Pendiente' }] });
  const votada = run('votarMocion', { id: 'p1', nuevoEstado: 'Aprobada' }, soloVoto);
  assert.equal(votada.caucusActivo.activo, false, 'a custom motion without time is only approved, no debate opens');
  assert.deepEqual(votada.mociones, []);
  assert.equal(votada.historicoMociones[0].estado, 'Aprobada');
  const conTiempo = run('activarMocion', { mocion: { id: 'p2', tipo: 'Sesión de preguntas', personalizada: true, tema: 'X', tiempoTotal: 300, tiempoOrador: 0 } });
  assert.equal(conTiempo.caucusActivo.activo, true, 'a custom motion with time opens like a caucus');
  assert.equal(conTiempo.caucusActivo.personalizada, true);
  assert.deepEqual(conTiempo.oradoresCaucus, [], 'and starts with an empty speakers list');
  assert.ok(compararMociones({ tipo: 'Caucus Moderado largo', personalizada: true }, { tipo: 'Caucus Moderado' }) > 0,
    'a custom motion goes after the standard ones whatever its name');
  const approved = run('votarMocion', { id: 'm1', nuevoEstado: 'Aprobada' });
  assert.equal(approved.caucusActivo.tema, 'Agua');
  const failed = run('votarMocion', { id: 'm1', nuevoEstado: 'Fallida' });
  assert.deepEqual(failed.mociones, []);
  assert.equal(failed.historicoMociones[0].estado, 'Fallida');
  assert.deepEqual(run('eliminarMocion', { id: 'm1' }).mociones, []);
  const two = deepFreeze({ ...base(), mociones: [{ id: 'a', tipo: 'Caucus Moderado' }, { id: 'b', tipo: 'Caucus No Moderado' }] });
  assert.deepEqual(run('reordenarMociones', { fromIndex: 1, toIndex: 0 }, two).mociones.map(m => m.id), ['b', 'a']);
  assert.deepEqual(run('ordenarMocionesDisruptividad', {}, two).mociones.map(m => m.id), ['b', 'a']);
  assert.ok(compararMociones({ tipo: 'X', fecha: '2026-01-01' }, { tipo: 'X', fecha: '2026-01-02' }) < 0, 'older first on a tie');
});

// What the chairs reported: approving more time used to start the caucus again, without its speakers.
const enCaucus = (extra = {}) => deepFreeze({ ...base(), oradoresCaucus: [{ id: 'c1', nombre: 'Francia' }, { id: 'c2', nombre: 'España' }],
  mociones: [{ id: 'ext', tipo: AMPLIAR, ampliacion: true, proponente: 'España', tema: 'Agua', tiempoTotal: 300, tiempoOrador: 0 }],
  historicoMociones: [{ id: 'ext', tipo: AMPLIAR, ampliacion: true, estado: 'Pendiente' }],
  caucusActivo: { activo: true, tipo: 'Caucus Moderado', tema: 'Agua', proponente: 'Francia', tiempoTotal: 600, tiempoOrador: 60, timestampActivacion: 5 },
  relojDebateState: { ...RELOJ_INICIAL, modo: 'CAUCUS', corriendo: true, tiempoTotalSeg: 100, tiempoTotalInicial: 600, tiempoOradorSeg: 40, limiteOradorSeg: 60, timestamp: AT - 10_400 },
  ...extra });

test('the committee is in informal debate during a caucus and back in formal after it', () => {
  const abierto = run('activarMocion', { mocion: { tipo: 'Caucus Moderado', proponente: 'Francia', tiempoTotal: 600, tiempoOrador: 60 } }, deepFreeze({ ...base(), tipoSesion: 'formal' }));
  assert.equal(abierto.tipoSesion, 'informal');
  const cierre = state => run('setCaucusActivo', { caucus: { ...state.caucusActivo, activo: false } }, deepFreeze(state));
  assert.equal(cierre(abierto).tipoSesion, 'formal');
  assert.equal(cierre({ ...abierto, tipoSesion: 'receso' }).tipoSesion, 'receso', 'a break the chairs called stays');
  assert.equal(run('activarMocion', { mocion: { tipo: 'Tour de Table' } }, deepFreeze({ ...base(), tipoSesion: 'receso' })).tipoSesion, 'receso');
  // A vote opened during the caucus and closed after it.
  const votando = run('abrirVotacion', { asunto: 'Acta' }, deepFreeze(abierto));
  assert.equal(votando.tipoSesion, 'votacion');
  assert.equal(run('cerrarVotacion', {}, deepFreeze(cierre(votando))).tipoSesion, 'formal');
});

test('a motion to extend the caucus adds time without stopping anybody', () => {
  const ampliado = run('votarMocion', { id: 'ext', nuevoEstado: 'Aprobada' }, enCaucus());
  const reloj = relojEn(ampliado.relojDebateState, AT);
  assert.deepEqual([reloj.tiempoTotalSeg, reloj.tiempoTotalInicial, reloj.tiempoOradorSeg, reloj.corriendo], [390, 900, 30, true]);
  assert.equal(relojEn(ampliado.relojDebateState, AT + 600).tiempoTotalSeg, 389, 'the fraction of a second already gone is not given back');
  assert.deepEqual(names(ampliado.oradoresCaucus), ['Francia', 'España'], 'the list stays, and so does who is speaking');
  assert.deepEqual([ampliado.caucusActivo.tipo, ampliado.caucusActivo.tiempoTotal, ampliado.caucusActivo.timestampActivacion], ['Caucus Moderado', 900, 5]);
  assert.deepEqual([ampliado.mociones, ampliado.historicoMociones[0].estado], [[], 'Aprobada']);

  // Time over: it counts from the new time, not from below zero.
  const agotado = run('votarMocion', { id: 'ext', nuevoEstado: 'Aprobada' }, enCaucus({ relojDebateState: { ...enCaucus().relojDebateState, tiempoTotalSeg: 3 } }));
  assert.equal(relojEn(agotado.relojDebateState, AT).tiempoTotalSeg, 300);

  // Proposed once the caucus was closed: it opens again with the time that was voted, stopped.
  const cerrado = enCaucus({ caucusActivo: { ...enCaucus().caucusActivo, activo: false }, relojDebateState: { ...RELOJ_INICIAL, modo: 'GSL', corriendo: true, timestamp: AT - 5000 } });
  const reabierto = run('votarMocion', { id: 'ext', nuevoEstado: 'Aprobada' }, cerrado);
  assert.deepEqual([reabierto.caucusActivo.activo, reabierto.caucusActivo.tema, reabierto.caucusActivo.tiempoTotal, reabierto.caucusActivo.timestampActivacion], [true, 'Agua', 300, AT]);
  const parado = reabierto.relojDebateState;
  assert.deepEqual([parado.modo, parado.corriendo, parado.tiempoTotalSeg, parado.tiempoOradorSeg, parado.segundosRestantes], ['CAUCUS', false, 300, 60, 55]);

  // Nothing to extend: it is only approved.
  const sinCaucus = run('votarMocion', { id: 'ext', nuevoEstado: 'Aprobada' }, enCaucus({ caucusActivo: { activo: false, tiempoTotal: 600 } }));
  assert.deepEqual([sinCaucus.caucusActivo.activo, sinCaucus.historicoMociones[0].estado], [false, 'Aprobada']);
  assert.deepEqual([{ activo: true, tiempoTotal: 0 }, null, { activo: true, tiempoTotal: 60 }].map(sePuedeAmpliar), [false, false, true], 'a tour de table has no total time');

  // Asked for by a delegation, it reaches the board as what it is.
  const pedida = deepFreeze({ ...enCaucus({ mociones: [] }), speakingRequests: [{ id: 'r1', country: 'Francia', speechType: 'MOTION',
    details: { tipo: AMPLIAR, ampliacion: true, tema: 'Agua', tiempoTotal: 120 } }] });
  const [enPizarra] = run('procesarSolicitud', { requestId: 'r1', decision: 'accept' }, pedida).mociones;
  assert.deepEqual([enPizarra.tipo, enPizarra.ampliacion, enPizarra.tiempoTotal, enPizarra.proponente], [AMPLIAR, true, 120, 'Francia']);
});

test('each committee has its own motions, in its own order', () => {
  assert.deepEqual(tiposDeMocion(undefined), TIPOS_BASE.map(tipo => ({ ...tipo })), 'nothing set: the usual ones');
  const sucia = tiposDeMocion([{ id: ' Suspender la sesión ', formato: 'votacion', tiempoTotal: 60 }, { id: 'suspender LA sesión' }, null, 'x', { id: '' },
    { id: 'Debate de clausura', formato: 'turnos', tiempoTotal: -1, tiempoOrador: 1e9 }, { id: 'Caucus Moderado', formato: 'votacion', oculto: true, tiempoTotal: 1200 }]);
  assert.deepEqual(sucia.slice(0, 3), [
    { id: 'Suspender la sesión', formato: 'votacion', tiempoTotal: 0, tiempoOrador: 0, personalizada: true },
    { id: 'Debate de clausura', formato: 'turnos', tiempoTotal: 600, tiempoOrador: 60, personalizada: true },
    { id: 'Caucus Moderado', formato: 'turnos', tiempoTotal: 1200, tiempoOrador: 60, oculto: true }]);
  assert.equal(sucia.length, 2 + TIPOS_BASE.length, 'the usual ones are never lost');
  assert.equal(tiposDeMocion(Array.from({ length: 500 }, (_, i) => ({ id: 'T' + i }))).length, 30 + TIPOS_BASE.length);

  const configurado = run('configurarMociones', { tipos: [{ id: 'Suspender la sesión' }, { id: 'Caucus Moderado' }] });
  assert.equal(configurado.agendaSesion.temaActual, base().agendaSesion.temaActual, 'the agenda stays');
  const suspender = run('agregarMocion', { mocionData: { tipo: 'Suspender la sesión', personalizada: true, tema: 'Comida' } }, configurado);
  assert.deepEqual(suspender.mociones.map(m => m.tipo), ['Suspender la sesión', 'Caucus Moderado'], 'the committee votes it first');
  const otra = run('agregarMocion', { mocionData: { tipo: 'Otra cosa', personalizada: true } }, suspender);
  assert.equal(otra.mociones.at(-1).tipo, 'Otra cosa', 'one that is not in the list goes last');
  assert.equal(tipoDe({ tipo: 'Consulta General (Cadena / Ping-Pong)' }).id, 'Consulta General');
  assert.equal(tipoDe({ tipo: 'Caucus Moderado', personalizada: true }), undefined, 'a name of its own is not a usual type');

  // With turns, whoever proposed it opens the list, as in a moderated caucus.
  const conTurnos = run('activarMocion', { mocion: { id: 'p3', tipo: 'Debate de clausura', personalizada: true, proponente: 'España', tiempoTotal: 300, tiempoOrador: 30 } });
  assert.deepEqual(names(conTurnos.oradoresCaucus), ['España']);
});

test('the hands counted are kept, and the motions that were not voted leave the board together', () => {
  const contada = run('votarMocion', { id: 'm1', nuevoEstado: 'Aprobada', votos: { favor: 4, contra: 9 } });
  assert.deepEqual([contada.historicoMociones[0].votosFavor, contada.historicoMociones[0].votosContra, contada.historicoMociones[0].estado], [4, 9, 'Aprobada'],
    'the chairs announce the result, whatever the count');
  const rara = run('votarMocion', { id: 'm1', nuevoEstado: 'Fallida', votos: { favor: 'muchos', contra: -3 } }).historicoMociones[0];
  assert.deepEqual([rara.votosFavor, rara.votosContra], [0, 0]);
  const varias = deepFreeze({ ...base(), mociones: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], historicoMociones: ['a', 'b', 'c'].map(id => ({ id, estado: 'Pendiente' })) });
  const limpia = run('vaciarMociones', { ids: ['a', 'c', 'zz'] }, varias);
  assert.deepEqual([limpia.mociones.map(m => m.id), limpia.historicoMociones.map(m => m.estado)], [['b'], ['No votada', 'Pendiente', 'No votada']],
    'one added meanwhile by another chair stays');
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
  // An amendment whose text cannot be applied stays pending, marked.
  const unusable = run('resolverEnmiendaResolucion', { enmiendaId: 'e1', nuevoEstado: 'aceptada' });
  assert.equal(unusable.enmiendasSesion.enmiendas[0].estado, 'pendiente');
  assert.equal(unusable.enmiendasSesion.enmiendas[0].conflicto, 'texto');
  assert.deepEqual(unusable.enmiendasSesion.articulos, base().enmiendasSesion.articulos);

  // Amendments accepted before the server worked out the text kept a full copy; undoing still works.
  const legacy = deepFreeze({ ...base(), enmiendasSesion: { textoResolucion: 'dos', articulos: [{ id: 'a1', texto: 'dos' }],
    enmiendas: [{ id: 'e1', estado: 'aceptada', articulosPrevios: [{ id: 'a1', texto: 'uno' }], textoResolucionPrevio: 'texto' }] } });
  const undone = run('resolverEnmiendaResolucion', { enmiendaId: 'e1', nuevoEstado: 'pendiente' }, legacy);
  assert.equal(undone.enmiendasSesion.textoResolucion, 'texto', 'undoing restores the previous text');
  assert.deepEqual(undone.enmiendasSesion.articulos, [{ id: 'a1', texto: 'uno' }]);
  assert.equal(undone.enmiendasSesion.enmiendas[0].articulosPrevios, undefined);
  assert.deepEqual(run('eliminarEnmiendaResolucion', { enmiendaId: 'e1' }).enmiendasSesion.enmiendas, []);
  assert.deepEqual(run('eliminar_propuesta_enmienda', { id: 'p1' }).enmiendasPropuestas, []);
});

test('two chairs accepting amendments at once both reach the text, and undoing one keeps the others', () => {
  const clausulas = [
    { id: 'a1', numero: 1, prefijo: 'Artículo 1.', texto: 'Insta a los Estados a cooperar.' },
    { id: 'a2', numero: 2, prefijo: 'Artículo 2.', texto: 'Decide seguir ocupándose.' }
  ];
  const start = deepFreeze({ ...base(), enmiendasSesion: { tituloProyecto: 'R1', textoResolucion: '', articulos: clausulas, enmiendas: [
    { id: 'e1', estado: 'pendiente', tipo: 'modificacion', articuloId: 'a1', textoOriginal: 'cooperar', textoPropuesto: 'colaborar' },
    { id: 'e2', estado: 'pendiente', tipo: 'modificacion', articuloId: 'a2', textoOriginal: 'seguir ocupándose', textoPropuesto: 'mantener la cuestión' },
    { id: 'e3', estado: 'pendiente', tipo: 'modificacion', articuloId: 'a1', textoOriginal: 'cooperar', textoPropuesto: 'actuar' },
    { id: 'e4', estado: 'pendiente', tipo: 'adicion', textoPropuesto: 'Pide un informe.' },
    { id: 'e5', estado: 'pendiente', tipo: 'modificacion', articuloId: 'a1', rangoTexto: { texto: 'Insta a los Estados a cooperar.', inicio: 22, fin: 30 }, textoPropuesto: 'unir fuerzas' }
  ] } });
  const textos = state => state.enmiendasSesion.articulos.map(a => a.texto);
  const estado = (state, id) => state.enmiendasSesion.enmiendas.find(e => e.id === id);
  const accept = (id, state) => run('resolverEnmiendaResolucion', { enmiendaId: id, nuevoEstado: 'aceptada' }, state);
  const undo = (id, state) => run('resolverEnmiendaResolucion', { enmiendaId: id, nuevoEstado: 'pendiente' }, state);

  const both = accept('e2', accept('e1', start));
  assert.deepEqual(textos(both), ['Insta a los Estados a colaborar.', 'Decide mantener la cuestión.']);
  assert.match(both.enmiendasSesion.textoResolucion, /colaborar[\s\S]*mantener la cuestión/);
  assert.equal(accept('e1', both), both, 'accepting twice changes nothing');

  const late = accept('e3', both);
  assert.equal(estado(late, 'e3').estado, 'pendiente', 'its text is no longer in the clause');
  assert.equal(estado(late, 'e3').conflicto, 'texto');
  assert.deepEqual(textos(late), textos(both));
  assert.equal(estado(accept('e5', both), 'e5').conflicto, 'texto', 'a marked range applies only to the text it was made on');
  assert.deepEqual(textos(accept('e5', start)), ['Insta a los Estados a unir fuerzas.', 'Decide seguir ocupándose.']);

  const firstUndone = undo('e1', both);
  assert.deepEqual(textos(firstUndone), ['Insta a los Estados a cooperar.', 'Decide mantener la cuestión.'], 'the later amendment stays');
  assert.equal(estado(firstUndone, 'e2').estado, 'aceptada');

  const added = run('resolverEnmiendaResolucion', { enmiendaId: 'e4', nuevoEstado: 'aceptada', etiquetas: { articulo: 'Article {n}.' } }, both);
  assert.deepEqual(added.enmiendasSesion.articulos.at(-1), { id: 'art_act-1', numero: 3, prefijo: 'Article 3.', texto: 'Pide un informe.', modificado: true });
  assert.deepEqual(textos(undo('e4', added)), textos(both), 'undoing an added clause removes it');

  const editedAgain = run('editarArticulo', { articuloId: 'a1', texto: 'Insta a todos.' }, both);
  const waits = undo('e1', editedAgain);
  assert.equal(estado(waits, 'e1').estado, 'aceptada', 'a clause changed again after the amendment is not rolled back');
  assert.equal(estado(waits, 'e1').conflicto, 'posterior');
  assert.deepEqual(textos(waits), ['Insta a todos.', 'Decide mantener la cuestión.']);
  assert.ok(JSON.stringify(both.enmiendasSesion).length < JSON.stringify(start.enmiendasSesion).length * 3,
    'an accepted amendment keeps only the clause it changed, not a copy of the whole text');
});

test('one clause is edited, removed or added against the current text', () => {
  const start = deepFreeze({ ...base(), enmiendasSesion: { articulos: [{ id: 'a1', numero: 1, prefijo: 'Artículo 1.', texto: 'uno' },
    { id: 'a2', numero: 2, prefijo: 'Artículo 2.', texto: 'dos' }] } });
  const edited = run('editarArticulo', { articuloId: 'a2', texto: ' DOS ', prefijo: '' }, start);
  assert.deepEqual(edited.enmiendasSesion.articulos[1], { id: 'a2', numero: 2, prefijo: 'Artículo 2.', texto: 'DOS', modificado: true });
  assert.match(edited.enmiendasSesion.textoResolucion, /\*\*Artículo 2\.\*\* DOS/);
  // Another chair edits clause 1 at the same moment: both edits stay.
  const both = run('editarArticulo', { articuloId: 'a1', texto: 'UNO' }, edited);
  assert.deepEqual(both.enmiendasSesion.articulos.map(a => a.texto), ['UNO', 'DOS']);
  assert.deepEqual(run('eliminarArticulo', { articuloId: 'a1' }, both).enmiendasSesion.articulos.map(a => a.id), ['a2']);
  const added = run('agregarArticulo', { articulo: { prefijo: 'Artículo 3.', texto: 'tres' } }, both);
  assert.deepEqual(added.enmiendasSesion.articulos.at(-1), { prefijo: 'Artículo 3.', id: 'art_act-1', numero: 3, texto: 'tres', modificado: true });
  assert.equal(run('editarArticulo', { articuloId: 'zz', texto: 'x' }, start), start);
  assert.equal(run('agregarArticulo', { articulo: { texto: '  ' } }, start), start);
});

test('approving a delegation proposal moves it to the amendments once', () => {
  const approved = run('aceptarPropuestaEnmienda', { id: 'p1', enmiendaData: { tipo: 'adicion', textoPropuesto: 'Nuevo' } });
  assert.deepEqual(approved.enmiendasPropuestas, []);
  assert.deepEqual([approved.enmiendasSesion.enmiendas[0].id, approved.enmiendasSesion.enmiendas[0].paisProponente,
    approved.enmiendasSesion.enmiendas[0].estado], ['p1', 'Chile', 'pendiente']);
  assert.equal(run('aceptarPropuestaEnmienda', { id: 'p1' }, approved), approved, 'a second approval changes nothing');
  const same = run('agregarEnmiendaResolucion', { enmiendaData: { id: 'p1' } }, approved);
  assert.equal(same, approved, 'an amendment id is added once');
});

test('pressed twice, or by two chairs at once, it happens once', () => {
  const yielded = run('cederTiempo', { tipo: 'mesa', oradorId: 'o1' });
  assert.deepEqual(names(yielded.oradoresCola), ['España']);
  assert.equal(run('cederTiempo', { tipo: 'mesa', oradorId: 'o1' }, yielded), yielded);
  const caucus = run('avanzarOradorCaucus', { oradorId: 'c1' });
  assert.deepEqual(names(caucus.oradoresCaucus), ['Francia']);
  assert.equal(run('avanzarOradorCaucus', { oradorId: 'c1' }, caucus), caucus);
  const next = run('irASiguienteTema', { temaActual: 'A' });
  assert.equal(next.agendaSesion.temaActual, 'B');
  assert.equal(run('irASiguienteTema', { temaActual: 'A' }, next), next, 'topic B is not concluded without being discussed');
});

test('moves name the item, so a list another chair changed meanwhile moves the right one', () => {
  // Chair B advanced the list while chair A dragged España (seen at index 1) to the top.
  const advanced = run('pasarSiguienteOrador', { oradorId: 'o1' });
  const withThree = run('agregarOrador', { paisObj: { nombre: 'Chile' } }, advanced);
  const moved = run('reordenarOradoresGSL', { id: 'act-1', fromIndex: 2, toIndex: 0 }, withThree);
  assert.deepEqual(names(moved.oradoresCola), ['Chile', 'España']);
  assert.deepEqual(names(run('moverOradorCaucus', { id: 'c2', index: 0, direccion: -1 }).oradoresCaucus), ['Francia', 'Chile']);
  const state = base();
  assert.equal(run('reordenarOradoresGSL', { id: 'gone', fromIndex: 0, toIndex: 1 }, state), state, 'an item that is gone does not move');

  const delegation = run('agregarPais', { pais: { nombre: 'Perú', bandera: '🇵🇪' } });
  assert.deepEqual(delegation.paises.at(-1), { estatus: 'Ausente', nombre: 'Perú', bandera: '🇵🇪', id: 'act-1' });
  assert.deepEqual(delegation.paises.slice(0, 3), base().paises, 'the roll call of the others is untouched');
  assert.equal(run('agregarPais', { pais: { id: 'fr', nombre: 'Francia' } }, state), state, 'the same delegation is added once');

  const manual = deepFreeze({ ...base(), mociones: [{ id: 'x', tipo: 'Caucus Simple' }, { id: 'y', tipo: 'Caucus Moderado' }] });
  const motion = run('agregarMocion', { mocionData: { tipo: 'Caucus Simple' } }, manual);
  assert.equal(motion.mociones.length, 3);
  assert.deepEqual(motion.mociones.filter(m => m.id !== 'act-1').map(m => m.id), ['x', 'y'], 'the order set by hand stays');
});

test('a full request tray keeps the oldest requests and refuses the new one', () => {
  const full = deepFreeze({ ...base(), speakingRequests: Array.from({ length: 300 }, (_, i) => ({ id: 'r' + i, country: 'P' + i, speechType: 'GSL' })),
    enmiendasPropuestas: Array.from({ length: 300 }, (_, i) => ({ id: 'p' + i })) });
  assert.equal(run('solicitarPalabra', { country: 'Chile', speechType: 'GSL' }, full), full);
  assert.equal(run('proponerEnmienda', { country: 'Chile', textoPropuesto: 'x' }, full), full);
  const own = deepFreeze({ ...base(), enmiendasPropuestas: Array.from({ length: 10 }, (_, i) => ({ id: 'p' + i, paisProponente: 'Chile' })) });
  assert.equal(run('proponerEnmienda', { country: 'Chile', textoPropuesto: 'x' }, own), own, 'one delegation has at most ten pending');
  assert.equal(run('proponerEnmienda', { country: 'España', textoPropuesto: 'x' }, own).enmiendasPropuestas.length, 11);
});

test('a vote cast before the chairs reset the vote does not land in the new one', () => {
  const reset = run('resetearVotacion');
  assert.equal(reset.votacionSesion.ronda, 'act-1');
  const late = reduceDebate(reset, { type: 'votoDelegacion', payload: { country: 'Francia', vote: 'favor', ronda: 'older' }, id: 'v', at: AT });
  assert.equal(late, reset);
  const current = reduceDebate(reset, { type: 'votoDelegacion', payload: { country: 'Francia', vote: 'favor', ronda: 'act-1' }, id: 'v', at: AT });
  assert.equal(current.votacionSesion.votos.fr, 'favor');
  assert.equal(run('irASiguienteTema').votacionSesion.ronda !== undefined, true, 'a new topic starts a new vote');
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

test('a delegation without a stored flag never takes the UN one: the screens find its flag by name', () => {
  const state = deepFreeze({ ...base(), paises: [{ id: 'fr', nombre: 'Francia', estatus: 'Presente' }], oradoresCola: [], oradoresCaucus: [],
    speakingRequests: ['GSL', 'CAUCUS', 'MOTION'].map(speechType => ({ id: speechType, country: 'Francia', bandera: null, speechType })) });
  const accept = requestId => run('procesarSolicitud', { requestId, decision: 'accept' }, state);
  assert.equal(accept('GSL').oradoresCola[0].bandera, '');
  assert.equal(accept('CAUCUS').oradoresCaucus[0].bandera, '');
  assert.equal(accept('MOTION').mociones.find(m => m.id === 'act-1').bandera, '');
  const direct = deepFreeze({ ...state, roomSettings: { speakerRequestMode: 'direct', caucusRequestMode: 'direct' } });
  assert.equal(run('solicitarPalabra', { country: 'Francia', speechType: 'GSL' }, direct).oradoresCola[0].bandera, '');
  assert.equal(run('solicitarPalabra', { country: 'Francia', speechType: 'CAUCUS' }, direct).oradoresCaucus[0].bandera, '');
  const speaking = deepFreeze({ ...state, oradoresCola: [{ id: 'o1', nombre: 'Chile', bandera: '🇨🇱' }] });
  assert.equal(run('cederTiempo', { tipo: 'delegado', destinoPaisName: 'Francia' }, speaking).oradoresCola[0].bandera, '');
});

test('moderators process requests from the server copy, not from the client', () => {
  const accepted = run('procesarSolicitud', { requestId: 'r1', decision: 'accept', requestData: { country: 'Chile' } });
  assert.deepEqual(accepted.speakingRequests.map(r => r.id), ['r2']);
  assert.deepEqual(names(accepted.oradoresCola), ['Francia', 'España'], 'España was already listed');
  const motion = run('procesarSolicitud', { requestId: 'r2', decision: 'accept' });
  assert.equal(motion.mociones.find(m => m.id === 'act-1').tema, 'Energía');
  assert.equal(motion.mociones.find(m => m.id === 'act-1').solicitudId, 'r2', 'the delegation can follow what becomes of its request');
  assert.equal(motion.mociones.find(m => m.id === 'act-1').personalizada, undefined);
  const custom = deepFreeze({ ...base(), speakingRequests: [{ id: 'r3', country: 'España', speechType: 'MOTION',
    details: { tipo: 'Suspender la sesión', personalizada: true, tema: 'Receso' } }] });
  const customMotion = run('procesarSolicitud', { requestId: 'r3', decision: 'accept' }, custom).mociones.find(m => m.id === 'act-1');
  assert.equal(customMotion.tipo, 'Suspender la sesión');
  assert.equal(customMotion.personalizada, true, "a delegate's custom motion stays custom once accepted");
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

test('the general list and the caucus keep their own times', () => {
  const reloj = (state, comando, payload, at) => reduceDebate(state, { type: 'controlarRelojDebate', payload: { comando, payload }, id: 'c', at });
  // The general list ran 20 s when the caucus starts: it keeps its 40 s while the caucus counts.
  let state = reloj(base(), 'start', { modo: 'GSL' }, AT);
  state = reloj(state, 'start', { modo: 'CAUCUS', limiteOradorSeg: 45, tiempoOradorSeg: 45 }, AT + 20_000);
  let now = relojEn(state.relojDebateState, AT + 25_000);
  assert.deepEqual([now.modo, now.segundosRestantes, now.tiempoOradorSeg], ['CAUCUS', 40, 40]);
  // Touching the stopped clock neither stops the running one nor changes its times.
  state = reloj(state, 'adjust', { modo: 'GSL', delta: 15 }, AT + 25_000);
  now = relojEn(state.relojDebateState, AT + 30_000);
  assert.deepEqual([now.modo, now.corriendo, now.segundosRestantes, now.tiempoOradorSeg], ['CAUCUS', true, 55, 35]);
  state = reloj(state, 'reset', { modo: 'GSL' }, AT + 30_000);
  now = relojEn(state.relojDebateState, AT + 30_000);
  assert.deepEqual([now.corriendo, now.segundosRestantes, now.tiempoOradorSeg], [true, 60, 35]);
  const caucusReset = reloj(state, 'reset', { modo: 'CAUCUS' }, AT + 30_000).relojDebateState;
  assert.deepEqual([caucusReset.corriendo, caucusReset.segundosRestantes, caucusReset.tiempoOradorSeg, caucusReset.tiempoTotalSeg], [false, 60, 45, 600]);
  // The pause button without a mode is for the clock that runs.
  assert.equal(reloj(state, 'pause', {}, AT + 30_000).relojDebateState.modo, 'CAUCUS');
  // A preset set from the caucus clock changes the caucus turn only.
  const preset = reloj(base(), 'set_preset', { modo: 'CAUCUS', segundos: 30 }, AT).relojDebateState;
  assert.deepEqual([preset.limiteOradorSeg, preset.tiempoOradorSeg, preset.tiempoInicial, preset.segundosRestantes], [30, 30, 60, 60]);
});

test('approving a motion keeps the general list time that is left, and ending the caucus stops its clock', () => {
  const started = reduceDebate(base(), { type: 'controlarRelojDebate', payload: { comando: 'start', payload: { modo: 'GSL' } }, id: 'c', at: AT });
  const active = reduceDebate(started, { type: 'activarMocion', payload: { mocion: base().mociones[0] }, id: 'm', at: AT + 25_000 });
  assert.equal(active.relojDebateState.segundosRestantes, 35);
  const running = reduceDebate(active, { type: 'controlarRelojDebate', payload: { comando: 'start', payload: { modo: 'CAUCUS' } }, id: 'c', at: AT + 25_000 });
  const ended = reduceDebate(running, { type: 'setCaucusActivo', payload: { caucus: { ...running.caucusActivo, activo: false } }, id: 'e', at: AT + 30_000 });
  assert.deepEqual([ended.relojDebateState.corriendo, ended.relojDebateState.modo, ended.relojDebateState.segundosRestantes], [false, 'GSL', 35]);
  assert.equal(ended.relojDebateState.tiempoTotalSeg, ended.relojDebateState.tiempoTotalInicial, 'what was left of that caucus does not stay on screen');
});

test('the log gives each speaker the time they had', () => {
  const reloj = (state, comando, payload, at) => reduceDebate(state, { type: 'controlarRelojDebate', payload: { comando, payload }, id: 'c', at });
  let state = reloj(base(), 'start', { modo: 'GSL' }, AT);
  state = reloj(state, 'adjust', { modo: 'GSL', delta: 15 }, AT + 10_000);
  assert.deepEqual(turnoDe(state.relojDebateState, AT + 80_000, 'GSL', state.oradoresCola[0]),
    { tiempoAsignado: 75, tiempoRestante: -5, tiempoHablado: 80, overtime: 5 }, 'the added seconds count as time given');
  assert.equal(turnoDe(reloj(state, 'next_speaker', { modo: 'GSL' }, AT + 80_000).relojDebateState, AT + 80_000, 'GSL').tiempoAsignado, 60,
    'and only for that speaker');
  // France speaks 20 s and yields 40 s to Chile, which speaks 30 s: 50 s in total, not 70.
  state = reloj(base(), 'start', { modo: 'GSL' }, AT);
  const turno = turnoDe(state.relojDebateState, AT + 20_000, 'GSL', state.oradoresCola[0]);
  state = reduceDebate(state, { type: 'cederTiempo', payload: { tipo: 'delegado', destinoPaisName: 'Chile', oradorId: 'o1',
    segundosRestantes: turno.tiempoRestante, tiempoInicial: turno.tiempoAsignado }, id: 'y', at: AT + 20_000 });
  assert.deepEqual([state.registroIntervenciones[0].tiempoHablado, state.oradoresCola[0].tiempoCedido], [20, 40]);
  state = reloj(state, 'sync', { modo: 'GSL', segundosRestantes: 40, corriendo: true }, AT + 20_000);
  assert.deepEqual(turnoDe(state.relojDebateState, AT + 50_000, 'GSL', state.oradoresCola[0]),
    { tiempoAsignado: 40, tiempoRestante: 10, tiempoHablado: 30, overtime: 0 });
});

test('approving a motion marks only that motion, even with another on the same topic', () => {
  const twins = deepFreeze({ ...base(), historicoMociones: [{ id: 'm2', tema: 'Agua', estado: 'Fallida' }, { id: 'm1', tema: 'Agua', estado: 'Pendiente' }] });
  assert.deepEqual(run('activarMocion', { mocion: base().mociones[0] }, twins).historicoMociones.map(m => m.estado), ['Fallida', 'Aprobada']);
});

test('choosing another topic does not reopen the concluded ones', () => {
  const state = deepFreeze({ ...base(), agendaSesion: { establecida: true, temaActual: 'B', temasPropuestos: [
    { id: 't1', titulo: 'A', estado: 'Concluido' }, { id: 't2', titulo: 'B', estado: 'En Discusión' }, { id: 't3', titulo: 'C', estado: 'Pendiente' }] } });
  assert.deepEqual(run('cambiarTemaActual', { nuevoTema: 'C' }, state).agendaSesion.temasPropuestos.map(t => t.estado), ['Concluido', 'Pendiente', 'En Discusión']);
});

test('activating a motion sets the caucus clock for every chair', () => {
  const active = run('activarMocion', { mocion: base().mociones[0] });
  assert.deepEqual([active.relojDebateState.modo, active.relojDebateState.corriendo, active.relojDebateState.tiempoOradorSeg,
    active.relojDebateState.tiempoTotalSeg], ['CAUCUS', false, 60, 600]);
});
