// Committees that are not UN ones: the rules a template brings (src/shared/camara.mjs), its majorities,
// the order of the debate and the characters of a crisis.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { reduceDebate, resultadoVotacion, puedeAbstenerse, puedeVotar, turnoDe, relojEn, parcheInverso, RELOJ_INICIAL } = require('../src/shared/debate.mjs');
const { normalizarCamara, ajustesDeMayoria, mayoriaActiva, esParlamento, tienePersonajes, habilidadesDe } = require('../src/shared/camara.mjs');
const { aplicarInverso, inverso } = require('../src/shared/deshacer.mjs');
const { publicState } = require('../src/services/committeeState');

const AT = Date.UTC(2026, 11, 27, 10, 0, 0);
const act = (state, type, payload = {}, at = AT, id = type + at) => reduceDebate(state, { type, payload, id, at });
const CONGRESO = { tipo: 'parlamento', disposicion: 'hemiciclo', unidad: 'escaños',
  mayorias: [{ nombre: 'Simple', regla: 'mas_si_que_no' }, { nombre: 'Absoluta', votos: 176 }],
  turnos: [{ nombre: 'Candidato', segundos: 0 }, { nombre: 'Portavoces', segundos: 600 }] };
const grupos = () => [['pp', 133], ['psoe', 120], ['vox', 60], ['mixto', 37]].map(([id, escanos]) => ({ id, nombre: id.toUpperCase(), bandera: '🇪🇸', escanos, estatus: 'Presente' }));
const cargado = (extra = {}) => act({}, 'cargarPlantilla', { paises: grupos(), camara: CONGRESO, temas: ['Investidura', 'Vivienda'], nombre: 'Congreso', ...extra });
const votar = (state, votos) => act(state, 'registrarVotos', { votos });

test('a template brings its delegations, rules, name and topics in one action, and one undo takes them back', () => {
  const antes = { paises: [{ id: 'fr', nombre: 'Francia', estatus: 'Presente' }], nombreComite: '', votacionSesion: { asunto: 'DR 1', votos: { fr: 'favor' } },
    agendaSesion: { establecida: false, temaActual: '', temasPropuestos: [] } };
  const despues = act(antes, 'cargarPlantilla', { paises: grupos(), camara: CONGRESO, temas: ['Investidura'], nombre: 'Congreso' });
  assert.equal(despues.camara.mayorias.length, 2);
  assert.deepEqual([despues.nombreComite, despues.agendaSesion.temasPropuestos[0].titulo], ['Congreso', 'Investidura']);
  assert.equal(despues.votacionSesion.tipoMayoria, 'relativa', 'the first majority of the chamber is the one in use');
  const vuelta = act(despues, 'deshacer', { parches: [parcheInverso(antes, despues, AT)] }, AT + 1);
  assert.deepEqual([vuelta.paises, vuelta.nombreComite, vuelta.agendaSesion], [antes.paises, '', antes.agendaSesion]);
  assert.equal(normalizarCamara(vuelta.camara), null, 'and the rules go with it');
});

test('a template never replaces a name or topics the chairs wrote, and a UN one takes the rules away', () => {
  const propio = act({ nombreComite: 'Mi comité', agendaSesion: { temaActual: 'Agua', temasPropuestos: [] } }, 'cargarPlantilla', { paises: grupos(), camara: CONGRESO, temas: ['Otro'], nombre: 'Congreso' });
  assert.deepEqual([propio.nombreComite, propio.agendaSesion.temaActual, propio.agendaSesion.temasPropuestos], ['Mi comité', 'Agua', []]);
  const onu = act(cargado({ camara: { ...CONGRESO, sinAbstencion: true } }), 'cargarPlantilla', { paises: [{ id: 'fr', nombre: 'Francia' }] });
  assert.equal(onu.camara, null);
  assert.deepEqual([onu.votacionSesion.tipoMayoria, onu.votacionSesion.minimoFavor, onu.votacionSesion.sinAbstencion], ['simple', null, false]);
  const sinReglas = act({ votacionSesion: { asunto: 'DR 1' } }, 'cargarPlantilla', { paises: [{ id: 'fr', nombre: 'Francia' }] });
  assert.deepEqual([sinReglas.votacionSesion, 'camara' in sinReglas], [{ asunto: 'DR 1' }, false], 'a UN committee works as always');
});

test('emptying the list takes the rules away: the next committee is another one', () => {
  const vacio = act(cargado({ camara: { ...CONGRESO, sinAbstencion: true } }), 'setPaises', { paises: [] });
  assert.deepEqual([vacio.paises, vacio.camara, vacio.votacionSesion.tipoMayoria, vacio.votacionSesion.sinAbstencion], [[], null, 'simple', false]);
  assert.equal(act(cargado(), 'setPaises', { paises: grupos().slice(0, 2) }).camara.mayorias.length, 2, 'a shorter list is still the same chamber');
});

test('half plus one of those present counts who is in the room, and the template keeps its own numbers', () => {
  const camara = { tipo: 'parlamento', mayorias: [{ nombre: 'Presentes', regla: 'mitad_presentes' }, { nombre: 'Absoluta', votos: 176, parte: 'mitad' }, { nombre: 'Fija', votos: 200, fija: true }, { nombre: 'Rara', votos: 9, parte: 'constructor' }] };
  let state = cargado({ camara });
  assert.deepEqual(state.camara.mayorias, [{ nombre: 'Presentes', regla: 'mitad_presentes' }, { nombre: 'Absoluta', parte: 'mitad', votos: 176 }, { nombre: 'Fija', votos: 200, fija: true }, { nombre: 'Rara', votos: 9 }], 'an unknown share is only a number');
  state = act(state, 'setPaises', { paises: state.paises.map(p => p.id === 'pp' ? { ...p, estatus: 'Ausente' } : p) });
  assert.equal(resultadoVotacion(state.paises, state.votacionSesion).requeridos, 109, 'half plus one of the 217 present');
  state = act(state, 'setPaises', { paises: state.paises.filter(p => p.id !== 'pp') });
  assert.deepEqual(state.camara.mayorias.slice(1, 3).map(m => m.votos), [109, 200]);
});

test('each majority of a chamber counts its own way', () => {
  const con = (mayoria, votos) => {
    const state = votar(act(cargado(), 'configurarVotacion', { ajustes: ajustesDeMayoria(mayoria) }), votos);
    return resultadoVotacion(state.paises, state.votacionSesion);
  };
  const masSies = { psoe: 'favor', mixto: 'favor', pp: 'contra', vox: 'abstencion' };
  assert.deepEqual([con(CONGRESO.mayorias[0], masSies).estado, con(CONGRESO.mayorias[1], masSies).estado], ['aprobada', 'rechazada'], '157 to 133: enough for a simple one, not for 176');
  assert.equal(con(CONGRESO.mayorias[1], { ...masSies, vox: 'favor' }).estado, 'aprobada');
  assert.equal(con(CONGRESO.mayorias[1], masSies).requeridos, 176);
  const parcial = con(CONGRESO.mayorias[0], { pp: 'contra' });
  assert.deepEqual([parcial.requeridos, parcial.estado], [134, 'en_curso']);
  assert.equal(con(CONGRESO.mayorias[0], { pp: 'abstencion', psoe: 'abstencion', vox: 'abstencion', mixto: 'abstencion' }).estado, 'rechazada', 'nobody in favour');
  // The motion of censure of the European Parliament: two thirds of the votes and a majority of the members.
  assert.equal(con({ regla: 'dos_tercios_emitidos', votos: 176 }, { pp: 'favor', mixto: 'contra', psoe: 'abstencion', vox: 'abstencion' }).estado, 'rechazada', '133 of 170 is two thirds, but not 176');
  assert.equal(con({ regla: 'unanimidad_bloques' }, { pp: 'favor', psoe: 'favor', vox: 'favor', mixto: 'contra' }).estado, 'rechazada');
});

test('the majority in use is known from the vote, not kept apart', () => {
  assert.equal(mayoriaActiva(cargado().camara, cargado().votacionSesion), 0);
  assert.equal(mayoriaActiva(CONGRESO, { tipoMayoria: 'simple', minimoFavor: 176 }), 1);
  assert.equal(mayoriaActiva(CONGRESO, { tipoMayoria: '2/3' }), -1);
  assert.equal(mayoriaActiva(null, {}), -1);
});

test('nobody abstains in the Commons, by name or by hands', () => {
  const state = cargado({ camara: { ...CONGRESO, sinAbstencion: true } });
  assert.equal(puedeAbstenerse(state.paises[0], state.votacionSesion), false);
  assert.deepEqual(votar(state, { pp: 'abstencion' }).votacionSesion.votos, {});
  assert.equal(act(state, 'contarManos', { voto: 'abstencion', cambio: 1 }), state);
});

test('each speaker of the order has its own time, on the clock and in the log', () => {
  const listo = act(cargado(), 'cargarTurnos', { turnos: [{ nombre: 'PP', segundos: 900 }, { nombre: 'Mixto', segundos: 300 }, { nombre: 'pp', segundos: 5 }, { nombre: 'Nadie', segundos: 60 }] });
  assert.deepEqual(listo.oradoresCola.map(o => [o.nombre, o.tiempoCedido]), [['PP', 900], ['MIXTO', 300]], 'once each, and only who is in the committee');
  assert.equal(listo.relojDebateState.segundosRestantes, 900);
  const corre = act(listo, 'controlarRelojDebate', { comando: 'start', payload: { modo: 'GSL' } });
  const turno = turnoDe(corre.relojDebateState, AT + 100_000, 'GSL', corre.oradoresCola[0]);
  assert.deepEqual([turno.tiempoAsignado, turno.tiempoHablado], [900, 100]);
  let next = act(corre, 'pasarSiguienteOrador', { modo: 'GSL', oradorId: corre.oradoresCola[0].id, ...turno }, AT + 100_000);
  next = act(next, 'controlarRelojDebate', { comando: 'next_speaker', payload: { modo: 'GSL' } }, AT + 100_000);
  assert.deepEqual([next.relojDebateState.segundosRestantes, next.relojDebateState.corriendo], [300, false], 'the next one starts with theirs');
  // The chair changes this turn by hand: the log does not count the difference as spoken.
  const corto = act(next, 'controlarRelojDebate', { comando: 'set_preset', payload: { modo: 'GSL', segundos: 60 } }, AT + 100_000);
  const cambiado = turnoDe(corto.relojDebateState, AT + 100_000, 'GSL', corto.oradoresCola[0]);
  assert.deepEqual([cambiado.tiempoAsignado, cambiado.tiempoHablado], [60, 0]);
  assert.equal(act(cargado(), 'cargarTurnos', { turnos: [{ nombre: 'Nadie' }] }).oradoresCola, undefined, 'an order with nobody in it changes nothing');
});

test('a phase puts its time on the clock; one without a limit leaves it alone', () => {
  const state = { ...cargado(), relojDebateState: { ...RELOJ_INICIAL, corriendo: true, timestamp: AT } };
  const portavoces = act(state, 'iniciarFase', { indice: 1 });
  assert.deepEqual([portavoces.camara.fase, relojEn(portavoces.relojDebateState, AT).segundosRestantes, portavoces.relojDebateState.corriendo], [1, 600, false]);
  const libre = act(state, 'iniciarFase', { indice: 0 });
  assert.deepEqual([libre.camara.fase, libre.relojDebateState], [0, state.relojDebateState]);
  assert.equal(act(state, 'iniciarFase', { indice: 9 }), state);
  assert.equal(act({ paises: [] }, 'iniciarFase', { indice: 0 }).camara, undefined);
});

test('a character out of the story does not vote, whatever the roll call says', () => {
  const state = act(cargado(), 'actualizarPais', { id: 'pp', nuevosCampos: { situacion: 'detenido' } });
  assert.equal(puedeVotar(state.paises[0], state.votacionSesion), false);
  assert.equal(resultadoVotacion(state.paises, state.votacionSesion).asistentes, 217);
  assert.equal(puedeVotar({ estatus: 'Presente', situacion: 'inventada' }), true);
});

test('the server keeps only well-formed rules and the public fields of a character', () => {
  const camara = normalizarCamara({ ...CONGRESO, clave: 'x', fase: 7, partidos: [{ nombre: 'A', escanos: 3, color: 'url(http://x)' }], mayorias: [{ nombre: 'Rara', regla: 'otra' }, { nombre: 'Absoluta', votos: 176 }], etiquetas: { favor: 'Aye', contra: 'No' } });
  assert.deepEqual([camara.clave, camara.fase, camara.partidos[0].color, camara.mayorias], [undefined, null, '', [{ nombre: 'Absoluta', votos: 176 }]]);
  assert.deepEqual(normalizarCamara(camara), camara, 'and reads back what it wrote');
  for (const nada of [null, {}, [], 'x', { tipo: 'otro' }]) assert.equal(normalizarCamara(nada), null);
  const limpio = publicState({ camara: { ...CONGRESO, clave: 'x' }, paises: [{ id: 'a', nombre: 'A', cargo: 'Papa', poderes: 'Bula', poderUsado: true, bloque: 'B', color: '#112233', siglas: 'A', situacion: 'fuera', objetivo: 'secreto' }] });
  assert.equal('clave' in limpio.camara, false);
  assert.deepEqual(Object.keys(limpio.paises[0]), ['id', 'nombre', 'cargo', 'poderes', 'poderUsado', 'bloque', 'color', 'siglas', 'situacion'], 'a secret written in the delegation never leaves');
});

test('a chamber keeps the countries that elect it, and nothing else in them', () => {
  const camara = normalizarCamara({ ...CONGRESO, miembros: [{ nombre: ' Francia ', bandera: 'fr', escanos: 81, clave: 'x' }, { nombre: 'Rara', bandera: 'https://espia.example/x.png', escanos: 3 }, { nombre: 'Sin', escanos: 0 }, null] });
  assert.deepEqual(camara.miembros, [{ nombre: 'Francia', bandera: 'fr', escanos: 81 }, { nombre: 'Rara', bandera: 'un', escanos: 3 }]);
  assert.deepEqual(normalizarCamara(camara), camara);
  assert.equal('miembros' in normalizarCamara({ ...CONGRESO, miembros: 'x' }), false);
});

test('the majorities of a chamber follow the votes the chair gives, and one undo brings them back', () => {
  const lista = [{ id: 'a', nombre: 'A', escanos: 200, estatus: 'Presente' }, { id: 'b', nombre: 'B', escanos: 150, estatus: 'Presente' }];
  const camara = { tipo: 'parlamento', escanos: 350, mayorias: [{ nombre: 'Simple', regla: 'mas_si_que_no' }, { nombre: 'Absoluta', votos: 176 }, { nombre: 'Tres quintos', votos: 210 }] };
  const votos = state => state.camara.mayorias.map(m => m.votos);
  let state = act({ paises: [] }, 'cargarPlantilla', { paises: lista, camara });
  assert.deepEqual(votos(state), [undefined, 176, 210]);
  state = act(state, 'configurarVotacion', { ajustes: ajustesDeMayoria(state.camara.mayorias[1]) });
  const menos = act(state, 'asignarVotos', { votos: { a: 185 } });
  assert.deepEqual(votos(menos), [undefined, 168, 201]);
  assert.equal(menos.votacionSesion.minimoFavor, 168, 'the vote that was by absolute majority still is');
  assert.deepEqual(normalizarCamara(menos.camara), menos.camara, 'and it survives being stored');
  const vuelta = act(menos, 'asignarVotos', { votos: { a: 200 } });
  assert.deepEqual([vuelta.camara, vuelta.votacionSesion.minimoFavor], [state.camara, 176], 'back to the same seats, back to the same rules');
  const deshecho = aplicarInverso(menos, inverso(state, menos));
  assert.deepEqual([deshecho.camara, deshecho.votacionSesion, deshecho.paises], [state.camara, state.votacionSesion, state.paises]);
  // A number the chair wrote by hand is theirs.
  const aMano = act(act(state, 'configurarVotacion', { ajustes: { minimoFavor: 190 } }), 'asignarVotos', { votos: { a: 100 } });
  assert.equal(aMano.votacionSesion.minimoFavor, 190);
  // The nine votes of the Security Council do not depend on how many are in the list.
  const consejo = act({ paises: [] }, 'cargarPlantilla', { paises: lista.map(({ escanos, ...p }) => p), camara: { tipo: 'parlamento', mayorias: [{ nombre: 'Nueve', votos: 9 }] } });
  assert.deepEqual(votos(act(consejo, 'eliminarPais', { id: 'a' })), [9]);
});

// ── The chamber the chairs write themselves (configurarCamara) ──
const BRASIL = { tipo: 'parlamento', unidad: 'escaños', mayorias: [{ nombre: 'Simple', regla: 'mas_si_que_no' }, { nombre: 'Absoluta', votos: 257 }, { nombre: 'Enmienda (3/5)', votos: 308 }],
  turnos: [{ nombre: 'Relator', segundos: 1200 }, { nombre: 'Bancadas', segundos: 300 }] };
const propios = () => [['PL', 'Partido Liberal', 99], ['FE', 'Federação Brasil', 80], ['OT', 'Outros', 334]].map(([siglas, nombre, escanos]) => ({ id: siglas, nuevo: true, siglas, nombre, escanos, color: '#112233' }));
const crear = (state = {}, extra = {}) => act(state, 'configurarCamara', { camara: BRASIL, grupos: propios(), ...extra });

test('a chair opens a chamber of their own, without a template: the Câmara dos Deputados', () => {
  const state = crear();
  assert.deepEqual(state.paises.map(p => [p.id, p.nombre, p.escanos, p.estatus, 'nuevo' in p]), [['PL', 'Partido Liberal', 99, 'Ausente', false], ['FE', 'Federação Brasil', 80, 'Ausente', false], ['OT', 'Outros', 334, 'Ausente', false]]);
  assert.deepEqual([state.camara.escanos, state.votacionSesion.tipoMayoria], [513, 'relativa']);
  const presentes = act(act(state, 'setPaises', { paises: state.paises.map(p => ({ ...p, estatus: 'Presente' })) }), 'configurarVotacion', { ajustes: ajustesDeMayoria(BRASIL.mayorias[2]) });
  const sies = votar(presentes, { OT: 'favor' });
  assert.deepEqual([resultadoVotacion(sies.paises, sies.votacionSesion).requeridos, resultadoVotacion(votar(sies, { PL: 'contra', FE: 'contra' }).paises, votar(sies, { PL: 'contra', FE: 'contra' }).votacionSesion).estado], [308, 'aprobada']);
  // The numbers written with those seats follow them, like the ones of a template.
  assert.deepEqual(act(state, 'eliminarPais', { id: 'PL' }).camara.mayorias.map(m => m.votos), [undefined, 208, 249]);
});

test('a committee that is already going gets a chamber, and nobody loses their place', () => {
  const antes = { paises: [{ id: 'fr', nombre: 'Francia', bandera: 'fr', estatus: 'Presente', equipo: 'A' }, { id: 'es', nombre: 'España', estatus: 'Presente y Votando' }], votacionSesion: { asunto: 'DR 1', votos: { fr: 'favor', es: 'abstencion' }, ronda: 'r1' } };
  const state = act(antes, 'configurarCamara', { camara: { ...BRASIL, sinAbstencion: true }, grupos: [{ id: 'es', escanos: 3, bloque: 'Norte', bandera: null }, { id: 'x1', nuevo: true, nombre: 'Chile', escanos: 2 }] });
  assert.deepEqual(state.paises.map(p => [p.nombre, p.estatus, p.escanos]), [['España', 'Presente y Votando', 3], ['Chile', 'Ausente', 2], ['Francia', 'Presente', undefined]], 'in the order written; whoever was not in it goes last');
  assert.equal(state.paises[2].equipo, 'A');
  assert.deepEqual([state.votacionSesion.votos, state.votacionSesion.asunto, state.votacionSesion.ronda], [{ fr: 'favor' }, 'DR 1', 'r1'], 'only the abstention goes, because there are none now');
  assert.deepEqual(act(state, 'configurarCamara', { camara: BRASIL, quitar: ['fr'] }).paises.map(p => p.nombre), ['España', 'Chile']);
  const deshecho = aplicarInverso(state, inverso(antes, state));
  assert.deepEqual([deshecho.paises, normalizarCamara(deshecho.camara), deshecho.votacionSesion], [antes.paises, null, antes.votacionSesion]);
});

test('an edited chamber keeps the phase, and the majority being voted even if its number changes', () => {
  let state = act(act(crear(), 'iniciarFase', { indice: 1 }), 'configurarVotacion', { ajustes: ajustesDeMayoria(BRASIL.mayorias[1]) });
  const camara = { ...state.camara, turnos: [{ nombre: 'Apertura', segundos: 60 }, ...state.camara.turnos], mayorias: [{ nombre: 'Absoluta', votos: 260 }, BRASIL.mayorias[0]] };
  const editada = act(state, 'configurarCamara', { camara });
  assert.deepEqual([editada.camara.turnos[editada.camara.fase].nombre, editada.votacionSesion.minimoFavor], ['Bancadas', 260]);
  assert.equal(act(state, 'configurarCamara', { camara: { ...camara, turnos: [], mayorias: camara.mayorias.slice(1) } }).votacionSesion.tipoMayoria, 'relativa', 'one that is gone leaves the first');
  state = act(state, 'configurarVotacion', { ajustes: { minimoFavor: 190 } });
  assert.equal(act(state, 'configurarCamara', { camara }).votacionSesion.minimoFavor, 190, 'a number written by hand stays');
  const sin = act(editada, 'configurarCamara', { camara: null });
  assert.deepEqual([sin.camara, sin.votacionSesion.tipoMayoria, sin.votacionSesion.minimoFavor, sin.paises.length], [null, 'simple', null, 3], 'without rules it is an ordinary committee with the same list');
});

test('the editor cannot add what it was not asked to, nor empty a name', () => {
  const state = crear();
  assert.equal(act(state, 'configurarCamara', { camara: state.camara, grupos: [{ id: 'fantasma', nombre: 'Nadie' }] }).paises.length, 3, 'one that somebody else removed does not come back');
  const roto = act(state, 'configurarCamara', { camara: state.camara, grupos: [{ id: 'PL', nombre: '  ', estatus: 'Presente', objetivo: 'secreto' }] });
  assert.deepEqual([roto.paises[0].nombre, roto.paises[0].estatus, roto.paises[0].objetivo], ['Partido Liberal', 'Ausente', undefined]);
  const repetido = act(state, 'configurarCamara', { camara: state.camara, grupos: [{ id: 'n', nuevo: true, nombre: 'outros' }] });
  assert.equal(repetido.paises.filter(p => /outros/i.test(p.nombre)).length, 1, 'one name, one vote');
  for (const raro of [null, 'x', { grupos: 'x', quitar: 3 }, { camara: 'x', grupos: [null, 3, {}] }]) assert.equal(act({ paises: grupos() }, 'configurarCamara', raro).paises.length, 4);
});

test('a chamber may have characters too, with its own places, statuses and resources', () => {
  const camara = normalizarCamara({ ...BRASIL, ambas: true, disposicion: 'aula', situaciones: [{ id: 'herido', nombre: 'Herido', vota: true }, { id: 'preso', nombre: 'Preso' }, { id: 'preso', nombre: 'Otro' }, { id: 'mal id', nombre: 'X' }], recursos: [{ id: 'oro', nombre: 'Oro' }] });
  assert.deepEqual(normalizarCamara(camara), camara, 'it reads back what it wrote');
  assert.deepEqual([esParlamento(camara), tienePersonajes(camara), camara.disposicion, camara.situaciones.map(s => [s.id, s.vota])], [true, true, 'aula', [['herido', true], ['preso', false]]]);
  assert.deepEqual([esParlamento({ tipo: 'personajes' }), tienePersonajes({ tipo: 'parlamento' }), esParlamento(null), tienePersonajes(undefined)], [false, false, false, false]);
  let state = act(crear({}, { camara }), 'setPaises', { paises: crear().paises.map(p => ({ ...p, estatus: 'Presente' })) });
  state = act(state, 'actualizarPais', { id: 'PL', nuevosCampos: { situacion: 'herido', sinVotar: false } });
  state = act(state, 'actualizarPais', { id: 'FE', nuevosCampos: { situacion: 'preso', sinVotar: true } });
  assert.deepEqual(state.paises.map(p => puedeVotar(p, state.votacionSesion)), [true, false, true]);
  // The chair changes what a status means, and removes another.
  const cambio = act(state, 'configurarCamara', { camara: { ...camara, situaciones: [{ id: 'herido', nombre: 'Malherido', vota: false }] } });
  assert.deepEqual(cambio.paises.map(p => [p.situacion ?? null, puedeVotar(p, cambio.votacionSesion)]), [['herido', false], [null, true], [null, true]]);
});

test('powers are spent and resources counted one change at a time', () => {
  const camara = { tipo: 'personajes', recursos: [{ id: 'oro', nombre: 'Oro' }] };
  const lista = [{ id: 'a', nuevo: true, nombre: 'A', recursos: { oro: 3 }, habilidades: [{ texto: 'Veta', usos: 2, gastados: 0 }, { texto: 'Habla con todos', usos: 0 }] }, { id: 'b', nuevo: true, nombre: 'B', poderes: 'Bula' }];
  const state = act({}, 'configurarCamara', { camara, grupos: lista });
  const mover = (s, cambios) => act(s, 'ajustarPersonaje', { cambio: 1, ...cambios });
  // Two chairs press at the same time: both changes count.
  assert.equal(mover(mover(state, { id: 'a', recurso: 'oro' }), { id: 'a', recurso: 'oro' }).paises[0].recursos.oro, 5);
  assert.equal(mover(state, { id: 'a', recurso: 'oro', cambio: -9 }).paises[0].recursos.oro, -6);
  assert.equal(mover(state, { id: 'b', recurso: 'oro' }).paises[1].recursos.oro, 1, 'whoever had none starts at zero');
  let gastado = state;
  for (let i = 0; i < 3; i++) gastado = mover(gastado, { id: 'a', habilidad: 0 });
  assert.deepEqual(habilidadesDe(gastado.paises[0]).map(h => h.gastados), [2, 0], 'no more than its uses');
  assert.equal(mover(state, { id: 'a', habilidad: 1 }), state, 'one without a limit is not spent');
  assert.equal(mover(state, { id: 'b', habilidad: 0 }).paises[1].poderUsado, true, 'the power of a template keeps its mark');
  for (const raro of [{ id: 'z', recurso: 'oro' }, { id: 'a', recurso: 'plata' }, { id: 'a', recurso: 'oro', cambio: 0.5 }, { id: 'a' }]) assert.equal(mover(state, raro), state);
  assert.deepEqual(habilidadesDe({ poderes: 'Bula', poderUsado: true }), [{ texto: 'Bula', usos: 1, gastados: 1 }]);
  assert.deepEqual([habilidadesDe({}), habilidadesDe({ habilidades: [null, { texto: '' }, 3] })], [[], []]);
  assert.deepEqual(Object.keys(publicState({ paises: [state.paises[0]] }).paises[0]).sort(), ['estatus', 'habilidades', 'id', 'nombre', 'recursos', 'veto'], 'the phones see them');
});
