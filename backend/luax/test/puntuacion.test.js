// The scoring rules shared by the server and the browser (src/shared/puntuacion.mjs), on their own.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fc = require('fast-check');
const P = require('../src/shared/puntuacion.mjs');
const { reduceDebate, diffOps, applyOps, followRenames } = require('../src/shared/debate.mjs');
const { privateState } = require('../src/services/committeeState');

const AT = Date.UTC(2026, 11, 1, 10);
const ANA = 'm' + 'a'.repeat(12);
const BEA = 'm' + 'b'.repeat(12);
const mark = n => n.toString(16).padStart(16, '0');
const paises = [{ id: 'fr', nombre: 'Francia' }, { id: 'cl', nombre: 'Chile' }, { id: 7, nombre: 'Perú' }];
const freeze = value => {
  if (value && typeof value === 'object') { Object.freeze(value); Object.values(value).forEach(freeze); }
  return value;
};
const base = puntuacion => freeze({ paises, ...(puntuacion && { puntuacion }) });
const run = (state, type, payload, at = AT) => freeze(reduceDebate(state, { type, payload, id: 'x', at }));
const chain = (state, ...actions) => actions.reduce((s, [type, payload, at]) => run(s, type, payload, at), state);
const refusal = (state, type, payload, at = AT) => P.aplicarPuntuacion(state.puntuacion, { type, payload, at }, { paises: state.paises }).motivo;

test('a tick is one entry; sent again it changes nothing, and undoing it leaves no trace', () => {
  const once = run(base(), 'puntuarMarca', { a: ANA, id: mark(1), d: 'fr', t: 'poi', h: AT - 1000 });
  assert.deepEqual(once.puntuacion.marcas, { [mark(1)]: { d: 'fr', t: 'poi', a: ANA, h: AT - 1000 } });
  assert.deepEqual(once.puntuacion.criterios.map(c => c.id), ['ora', 'con', 'dip', 'lid', 'red', 'pro', 'pp'], 'the first change writes the defaults');
  assert.equal(run(once, 'puntuarMarca', { a: BEA, id: mark(1), d: 'cl', t: 'roi' }), once, 'the same id is the same tick');
  const undone = run(once, 'quitarMarca', { a: BEA, id: mark(1) });
  assert.deepEqual(undone.puntuacion.marcas, {});
  assert.equal(run(undone, 'quitarMarca', { a: ANA, id: mark(1) }), undone, 'undoing twice undoes once');
  assert.equal(run(base(), 'quitarMarca', { id: mark(9) }).puntuacion, undefined, 'and creates nothing');
});

test('one tick travels as one small operation', () => {
  const before = run(base(), 'puntuarMarca', { a: ANA, id: mark(1), d: 'fr', t: 'poi' });
  const after = run(before, 'puntuarMarca', { a: ANA, id: mark(2), d: 'cl', t: 'roi' });
  const ops = diffOps(before, after);
  assert.deepEqual(ops.map(op => op[0]), [['puntuacion', 'marcas', mark(2)]]);
  assert.ok(JSON.stringify(ops).length < 160);
});

test('the time of a tick is its own when it is credible, and the server time otherwise', () => {
  const hour = h => run(base(), 'puntuarMarca', { a: ANA, id: mark(1), d: 'fr', t: 'poi', h }).puntuacion.marcas[mark(1)].h;
  // As old as a browser keeps what it could not send: a weekend without the room is not the time of the tick.
  assert.equal(hour(AT - P.VIDA_COLA + 1000), AT - P.VIDA_COLA + 1000);
  for (const h of [AT - P.VIDA_COLA - 3600e3, AT + 120e3, -5, 'x', NaN, undefined]) assert.equal(hour(h), AT);
});

test('each evaluator writes only their own sheet, one criterion at a time', () => {
  const state = chain(base(),
    ['puntuarNota', { a: ANA, d: 'fr', s: 100, c: 'ora', v: 8 }], ['puntuarNota', { a: BEA, d: 'fr', s: 100, c: 'ora', v: 6.5 }],
    ['puntuarNota', { a: ANA, d: 'fr', s: 100, c: 'dip', v: 0 }], ['anotarHoja', { a: ANA, d: 'fr', s: 100, c: 'Buen tono' }],
    ['anotarHoja', { a: ANA, d: 'fr', s: 200, f: true }]);
  const { hojas, evaluadores } = state.puntuacion;
  assert.deepEqual(hojas[P.claveHoja('fr', ANA)].s, [{ s: 100, v: [['dip', 0], ['ora', 8]], c: 'Buen tono' }, { s: 200, v: [], f: 1 }]);
  assert.deepEqual(hojas[P.claveHoja('fr', BEA)].s, [{ s: 100, v: [['ora', 6.5]] }]);
  assert.deepEqual(evaluadores, [{ id: ANA, n: '' }, { id: BEA, n: '' }]);
  const emptied = chain(state, ['puntuarNota', { a: BEA, d: 'fr', s: 100, c: 'ora', v: null }]);
  assert.equal(emptied.puntuacion.hojas[P.claveHoja('fr', BEA)], undefined, 'a sheet with nothing left is removed, not kept as zeros');
  assert.equal(run(state, 'puntuarNota', { a: ANA, d: 'fr', s: 100, c: 'ora', v: 8 }), state);
});

test('a single-score criterion is kept outside the sessions, and numeric ids work', () => {
  const state = chain(base(), ['aplicarPlantillaPuntuacion', { criterios: P.PLANTILLAS_PUNTUACION.asamblea }],
    ['puntuarNota', { a: ANA, d: 7, s: 500, c: 'pp', v: 9 }]);
  assert.deepEqual(state.puntuacion.hojas[P.claveHoja('7', ANA)], { d: '7', a: ANA, s: [{ s: 0, v: [['pp', 9]] }] });
  const old = freeze({ paises: [{ nombre: 'France' }] });
  assert.equal(run(old, 'puntuarNota', { a: ANA, d: 'France', s: 0, c: 'ora', v: 5 }).puntuacion.hojas[P.claveHoja('France', ANA)].d, 'France',
    'a committee whose delegations have no id uses their name');
});

test('what is not valid is refused with its reason and changes nothing', () => {
  const state = run(base(), 'puntuarMarca', { a: ANA, id: mark(1), d: 'fr', t: 'poi' });
  const cases = [
    ['puntuarMarca', { a: ANA, id: mark(2), d: 'xx', t: 'poi' }, 'delegacion'],
    ['puntuarMarca', { a: ANA, id: mark(2), d: 'fr', t: 'nope' }, 'tipo'],
    ['puntuarMarca', { a: ANA, id: 'opinion', d: 'fr', t: 'poi' }, 'valor'],
    ['puntuarMarca', { id: mark(2), d: 'fr', t: 'poi' }, 'evaluador'],
    ['puntuarMarca', { a: ANA, id: mark(2), d: 'fr', t: 'moc', x: 'disc:1' }, 'valor'],
    ['puntuarMarca', { a: ANA, id: mark(2), d: 'fr', t: 'poi', x: 'disc:1' }, 'valor'],
    ['puntuarMarca', { a: ANA, id: mark(2), d: 'fr', t: 'amon', m: 'x'.repeat(201) }, 'texto'],
    ['puntuarNota', { a: ANA, d: 'fr', s: 0, c: 'nope', v: 5 }, 'criterio'],
    ...[11, -1, 7.3, '8', NaN, undefined].map(v => ['puntuarNota', { a: ANA, d: 'fr', s: 0, c: 'ora', v }, 'nota']),
    ['puntuarNota', { a: ANA, d: 'fr', s: -1, c: 'ora', v: 5 }, 'valor'],
    ['anotarHoja', { a: ANA, d: 'fr', s: 0, c: 'x'.repeat(501) }, 'texto'],
    ['guardarElementoPuntuacion', { lista: 'criterios', id: 'nuevo', cambios: {} }, 'valor'],
    ['guardarElementoPuntuacion', { lista: 'constructor', id: 'nuevo', cambios: { n: 'x' } }, 'valor'],
    ['guardarElementoPuntuacion', { lista: 'tipos', id: 'otro', cambios: { n: 'Otro', auto: 'discurso' } }, 'valor'],
    ['guardarElementoPuntuacion', { lista: 'premios', id: 'mejor', cambios: { d: 'xx' } }, 'delegacion'],
    ['ajustarPuntuacion', { cambios: { pesoRubrica: 101 } }, 'valor'],
    ['ajustarPuntuacion', { cambios: { cerrada: true } }, 'evaluador'],
    ['aplicarPlantillaPuntuacion', { criterios: [] }, 'valor'],
    ['nombrarEvaluador', { a: ANA, n: ' ' }, 'valor']
  ];
  for (const [type, payload, motivo] of cases) {
    assert.equal(refusal(state, type, payload), motivo, type + ' ' + JSON.stringify(payload));
    assert.equal(run(state, type, payload), state);
  }
  for (const motivo of new Set(cases.map(c => c[2]))) assert.ok(P.MOTIVOS_PUNTUACION[motivo]);
});

test('the configuration: only the fields sent change, nothing is deleted and order is kept', () => {
  let state = chain(base(), ['guardarElementoPuntuacion', { lista: 'criterios', id: 'ora', cambios: { p: 2 } }],
    ['guardarElementoPuntuacion', { lista: 'criterios', id: 'ora', cambios: { n: 'Speaking' } }],
    ['guardarElementoPuntuacion', { lista: 'criterios', id: 'tono', cambios: { n: 'Tono' }, antesDe: 'con' }]);
  assert.deepEqual(state.puntuacion.criterios.slice(0, 3), [{ id: 'ora', p: 2, n: 'Speaking' }, { id: 'tono', p: 1, n: 'Tono' }, { id: 'con', p: 1 }]);
  state = chain(state, ['guardarElementoPuntuacion', { lista: 'criterios', id: 'ora', cambios: { n: null }, antesDe: null }]);
  assert.deepEqual(state.puntuacion.criterios.at(-1), { id: 'ora', p: 2 }, 'a built-in one gets its translated name back');
  assert.equal(refusal(state, 'guardarElementoPuntuacion', { lista: 'criterios', id: 'tono', cambios: { n: '' } }), 'valor', 'your own needs a name');

  state = chain(state, ['puntuarNota', { a: ANA, d: 'fr', s: 0, c: 'tono', v: 9 }],
    ['aplicarPlantillaPuntuacion', { criterios: P.PLANTILLAS_PUNTUACION.rapida, ajustes: { pesoRubrica: 60 } }]);
  assert.deepEqual(state.puntuacion.criterios.filter(c => !c.x).map(c => c.id), ['ora', 'con', 'dip']);
  assert.equal(state.puntuacion.criterios.find(c => c.id === 'tono').x, true);
  assert.deepEqual(state.puntuacion.hojas[P.claveHoja('fr', ANA)].s[0].v, [['tono', 9]], 'archiving keeps the scores');
  assert.equal(state.puntuacion.ajustes.pesoRubrica, 60);
  state = run(state, 'puntuarNota', { a: BEA, d: 'fr', s: 0, c: 'tono', v: 7 });
  assert.equal(state.puntuacion.hojas[P.claveHoja('fr', BEA)].s[0].v[0][1], 7, 'a score sent just after another chair archived it is kept');

  let full = base();
  for (let i = 0; i < 34; i++) full = run(full, 'guardarElementoPuntuacion', { lista: 'criterios', id: 'c' + i, cambios: { n: 'C' + i } });
  assert.equal(refusal(full, 'guardarElementoPuntuacion', { lista: 'criterios', id: 'last', cambios: { n: 'x' } }), 'limite');
});

test('closed, it only opens again', () => {
  const closed = run(base(), 'ajustarPuntuacion', { a: ANA, an: 'Ana', cambios: { cerrada: true } });
  assert.deepEqual(closed.puntuacion.ajustes.cerrada, { a: ANA, h: AT });
  assert.deepEqual(closed.puntuacion.evaluadores, [{ id: ANA, n: 'Ana' }]);
  assert.equal(run(closed, 'ajustarPuntuacion', { a: BEA, cambios: { cerrada: true } }, AT + 5), closed);
  for (const [type, payload] of [['puntuarMarca', { a: ANA, id: mark(1), d: 'fr', t: 'poi' }], ['puntuarNota', { a: ANA, d: 'fr', s: 0, c: 'ora', v: 5 }],
    ['ajustarPuntuacion', { a: ANA, cambios: { cerrada: true, objetivo: 9 } }], ['nombrarEvaluador', { a: ANA, n: 'Eva' }]]) {
    assert.equal(refusal(closed, type, payload), 'cerrada', type);
  }
  const open = run(closed, 'ajustarPuntuacion', { a: BEA, cambios: { cerrada: null } });
  assert.equal(open.puntuacion.ajustes.cerrada, null);
});

test('at most 24 evaluators', () => {
  let state = base();
  const seat = n => 'm' + n.toString(16).padStart(12, '0');
  for (let i = 0; i < 24; i++) state = run(state, 'nombrarEvaluador', { a: seat(i), n: 'E' + i });
  assert.equal(refusal(state, 'puntuarMarca', { a: seat(99), id: mark(1), d: 'fr', t: 'poi' }), 'evaluadores');
  assert.equal(refusal(state, 'puntuarMarca', { a: seat(3), id: mark(1), d: 'fr', t: 'poi' }), undefined);
});

test('reading an old, foreign or damaged value never fails and keeps what is valid', () => {
  for (const value of [undefined, null, [], 'x', 5, {}]) assert.equal(P.normalizarPuntuacion(value), null);
  const read = P.normalizarPuntuacion({
    ajustes: { pesoRubrica: 900, objetivo: 'x', cerrada: { a: 'z' } },
    criterios: [{ id: 'ora', p: 500 }, { id: 'ora', p: 1 }, { id: '__proto__' }, { id: 'mio', n: 'Mío\u0000 \ud800', p: 3, d: 'y'.repeat(900) }, null],
    tipos: [{ id: 'disc', p: 2, tope: 3, auto: 'discurso' }, { id: 'otro', n: 'Otro', p: 1, tope: 1, auto: 'discurso' }],
    marcas: { [mark(1)]: { d: 'fr', t: 'disc', a: ANA, h: AT }, pin: { d: 'fr', t: 'disc', a: ANA, h: AT }, [mark(2)]: { d: 'fr', t: 'gone', a: ANA, h: AT },
      [mark(3)]: { d: 'fr', t: 'disc', a: ANA, h: AT, x: 5 } },
    hojas: { whatever: { d: 'fr', a: ANA, s: [{ s: 0, v: [['ora', 30], ['nope', 3], ['mio', 7.4]], c: 'z'.repeat(900) }] } }
  });
  assert.equal(read.ajustes.pesoRubrica, 100);
  assert.equal(read.ajustes.cerrada, null);
  assert.deepEqual(read.criterios.map(c => [c.id, c.p]), [['ora', 100], ['mio', 3]]);
  assert.equal(read.criterios[1].n, 'Mío');
  assert.equal(read.criterios[1].d.length, 200);
  assert.deepEqual(read.tipos.map(t => t.auto), ['discurso', undefined], 'two types never count the same fact');
  assert.deepEqual(Object.keys(read.marcas), [mark(1)]);
  const [part] = read.hojas[P.claveHoja('fr', ANA)].s;
  assert.deepEqual(part.v, [['mio', 7.5], ['ora', 10]]);
  assert.equal(part.c.length, 500);
  const newer = freeze({ v: 2, algo: true });
  assert.equal(P.normalizarPuntuacion(newer), newer, 'a newer version is not degraded');
  assert.equal(refusal({ paises, puntuacion: newer }, 'puntuarMarca', { a: ANA, id: mark(1), d: 'fr', t: 'poi' }), 'version');
});

// ── Properties: any sequence of actions ──────────────────────────────────────────────────────
const actionArb = fc.oneof(
  fc.record({ id: fc.integer({ min: 0, max: 30 }).map(mark), d: fc.constantFrom('fr', 'cl', 7), t: fc.constantFrom('poi', 'roi', 'amon', 'disc'), a: fc.constantFrom(ANA, BEA) })
    .map(p => ['puntuarMarca', p]),
  fc.integer({ min: 0, max: 30 }).map(n => ['quitarMarca', { id: mark(n) }]),
  fc.record({ d: fc.constantFrom('fr', 'cl', 7), s: fc.constantFrom(0, 100, 200), c: fc.constantFrom('ora', 'dip', 'red'), a: fc.constantFrom(ANA, BEA),
    v: fc.option(fc.integer({ min: 0, max: 20 }).map(n => n / 2)) }).map(p => ['puntuarNota', p]),
  fc.record({ d: fc.constantFrom('fr', 'cl'), s: fc.constantFrom(0, 100), a: fc.constantFrom(ANA, BEA), c: fc.string({ maxLength: 20, unit: 'binary' }) }).map(p => ['anotarHoja', p]),
  fc.record({ lista: fc.constant('criterios'), id: fc.constantFrom('ora', 'dip'), cambios: fc.record({ p: fc.integer({ min: 0, max: 100 }), x: fc.boolean() }, { requiredKeys: [] }) })
    .map(p => ['guardarElementoPuntuacion', p]),
  fc.record({ cambios: fc.record({ pesoRubrica: fc.integer({ min: 0, max: 100 }), objetivo: fc.integer({ min: 1, max: 50 }) }, { requiredKeys: [] }) }).map(p => ['ajustarPuntuacion', p])
);
// What an action writes: actions with different targets must give the same result in any order.
const target = ([type, p]) => type.endsWith('Marca') ? 'marca ' + p.id : type === 'puntuarNota' ? ['nota', p.d, p.s, p.c, p.a].join()
  : type === 'anotarHoja' ? ['hoja', p.d, p.s, p.a].join() : type === 'guardarElementoPuntuacion' ? 'item ' + p.id : 'ajustes';

test('every action repeated leaves the same state; the result is already normal and passes the server filter untouched', () => {
  fc.assert(fc.property(fc.array(actionArb, { maxLength: 40 }), actions => {
    let state = base();
    for (const action of actions) {
      const next = run(state, ...action);
      assert.equal(run(next, ...action), next);
      assert.deepEqual(applyOps(state, diffOps(state, next)), next);
      state = next;
    }
    if (!state.puntuacion) return;
    assert.deepEqual(P.normalizarPuntuacion(state.puntuacion), state.puntuacion);
    assert.deepEqual(privateState({ puntuacion: state.puntuacion }).puntuacion, state.puntuacion);
  }), { numRuns: 200 });
});

test('actions on different records or fields give the same state in any order', () => {
  const arb = fc.uniqueArray(actionArb, { selector: target, minLength: 2, maxLength: 25 })
    .chain(actions => fc.tuple(fc.constant(actions), fc.shuffledSubarray(actions, { minLength: actions.length })));
  fc.assert(fc.property(arb, ([actions, shuffled]) => {
    // Both start with the evaluators known: whoever scores first is added either way.
    assert.deepEqual(chain(base(), ...actions), chain(base(), ...shuffled));
  }), { numRuns: 300 });
});

test('hostile payloads never throw', () => {
  fc.assert(fc.property(fc.constantFrom(...P.PUNTUACION_ACTIONS), fc.anything(), fc.anything(), (type, payload, previous) => {
    P.reducePuntuacion(previous, { type, payload, at: AT }, { paises });
    P.normalizarPuntuacion(previous);
  }), { numRuns: 2000 });
});

// ── What the room logs ───────────────────────────────────────────────────────────────────────
test('the amendments of a draft are still known after opening another one', () => {
  const add = (id, paisProponente) => ['agregarEnmiendaResolucion', { enmiendaData: { id, paisProponente } }];
  // e0 was there before this version: the committee has no history of it yet.
  const state = freeze({ paises, enmiendasSesion: { articulos: [{ id: 'a1', texto: 'uno dos', prefijo: '1.' }], enmiendas: [{ id: 'e0', paisProponente: 'Perú', estado: 'aceptada' }] } });
  const opened = chain(state, add('e1', 'Francia'), add('e2', 'Chile'),
    ['resolverEnmiendaResolucion', { enmiendaId: 'e1', nuevoEstado: 'rechazada' }],
    ['setEnmiendasSesion', { enmiendasSesion: { articulos: [], enmiendas: [] } }], add('e3', 'Francia'));
  assert.deepEqual(opened.enmiendasSesion.enmiendas.map(e => e.id), ['e3']);
  assert.deepEqual(opened.historicoEnmiendas.map(e => [e.id, e.paisProponente, e.estado]),
    [['e3', 'Francia', 'pendiente'], ['e2', 'Chile', 'pendiente'], ['e1', 'Francia', 'rechazada'], ['e0', 'Perú', 'aceptada']]);
  assert.equal(run(opened, 'guardarResolucionEnmiendas', { titulo: 'Otro' }).historicoEnmiendas, opened.historicoEnmiendas);
});

test('a renamed delegation keeps its speeches, motions, amendments and place in the lists', () => {
  const state = freeze({ paises, registroIntervenciones: [{ id: 1, pais: 'francia ' }, { id: 2, pais: 'Chile' }], historicoMociones: [{ id: 'm', proponente: 'Francia' }],
    mociones: [{ id: 'm', proponente: 'Francia' }], enmiendasSesion: { enmiendas: [{ id: 'e', paisProponente: 'Francia', estado: 'pendiente' }] },
    oradoresCola: [{ id: 'o', nombre: 'Francia' }], speakingRequests: [{ id: 'r', country: 'Francia' }], caucusActivo: { proponente: 'Francia' } });
  const next = run(state, 'actualizarPais', { id: 'fr', nuevosCampos: { nombre: 'Francia Libre' } });
  assert.deepEqual(next.registroIntervenciones.map(i => i.pais), ['Francia Libre', 'Chile']);
  assert.deepEqual([next.historicoMociones[0].proponente, next.mociones[0].proponente, next.enmiendasSesion.enmiendas[0].paisProponente,
    next.historicoEnmiendas[0].paisProponente, next.oradoresCola[0].nombre, next.speakingRequests[0].country, next.caucusActivo.proponente], Array(7).fill('Francia Libre'));
  const swapped = run(state, 'setPaises', { paises: [{ id: 'fr', nombre: 'Chile' }, { id: 'cl', nombre: 'Francia' }] });
  assert.equal(swapped.registroIntervenciones, state.registroIntervenciones, 'two names exchanged move nothing');
  assert.equal(followRenames(state, state.paises), state);
  assert.equal(run(state, 'cambiarEstatusPais', { id: 'fr', nuevoEstatus: 'Presente' }).mociones, state.mociones);
});

const nota = (d, s, c, v, a = ANA) => ['puntuarNota', { a, d, s, c, v }];
const partes = (state, d, a = ANA) => state.puntuacion.hojas[P.claveHoja(d, a)]?.s;

test('the scores given before the first clock move to the first session; single-score criteria and the general comment stay', () => {
  const antes = chain(base(), ['guardarElementoPuntuacion', { lista: 'criterios', id: 'pp', cambios: { u: true } }],
    nota('fr', 0, 'ora', 8), nota('fr', 0, 'pp', 7), ['anotarHoja', { a: ANA, d: 'fr', s: 0, c: 'Bien' }]);
  const despues = run(antes, 'actualizarSesionesDebate', { sesiones: [AT + 1000], ultimaActividad: AT + 1000 });
  assert.deepEqual(partes(despues, 'fr'), [{ s: 0, v: [['pp', 7]], c: 'Bien' }, { s: AT + 1000, v: [['ora', 8]] }]);
  const segunda = run(chain(despues, nota('fr', 0, 'con', 5)), 'actualizarSesionesDebate', { sesiones: [AT + 1000, AT + 9000], ultimaActividad: AT + 9000 });
  assert.ok(partes(segunda, 'fr')[0].v.some(([c]) => c === 'con'), 'only the first one');
});

test('importing the same list again, or adding back a removed delegation, keeps its scores', () => {
  const puntuado = chain(base(), nota('fr', 0, 'ora', 8), nota('cl', 0, 'ora', 6));
  const otra = run(puntuado, 'setPaises', { paises: [{ id: 'pais_1', nombre: ' francia ' }, { id: 'pais_2', nombre: 'Perú' }, { id: 'pais_3', nombre: 'Italia' }] });
  assert.deepEqual(otra.paises.map(c => c.id), ['fr', 7, 'pais_3']);
  assert.deepEqual(otra.puntuacion.bajas, [{ d: 'cl', n: 'Chile' }]);
  const vuelve = run(otra, 'agregarPais', { pais: { id: 'pais_9', nombre: 'Chile' } });
  assert.equal(vuelve.paises.at(-1).id, 'cl');
  assert.equal(vuelve.puntuacion.bajas, undefined);
  assert.deepEqual(P.normalizarPuntuacion(JSON.parse(JSON.stringify(otra.puntuacion))), otra.puntuacion);
  assert.deepEqual(privateState({ puntuacion: otra.puntuacion }).puntuacion, otra.puntuacion);
  // Two with one name: nobody can tell which is which.
  const dobles = run({ ...puntuado, paises: [...paises, { id: 'f2', nombre: 'Francia' }] }, 'setPaises', { paises: [{ id: 'n1', nombre: 'Francia' }] });
  assert.equal(dobles.paises[0].id, 'n1');
});

test('a motion deleted before its vote is logged as withdrawn; a voted one keeps its result', () => {
  const state = freeze({ mociones: [{ id: 'a' }], historicoMociones: [{ id: 'a', estado: 'Pendiente' }, { id: 'b', estado: 'Fallida' }] });
  assert.deepEqual(run(state, 'eliminarMocion', { id: 'a' }).historicoMociones.map(m => m.estado), ['Retirada', 'Fallida']);
  assert.deepEqual(run(state, 'eliminarMocion', { id: 'b' }).historicoMociones, state.historicoMociones);
});

test('a backup never rewrites what a personal profile signed', () => {
  const P1 = 'p' + '1'.repeat(12);
  const P2 = 'p' + '2'.repeat(12);
  const aqui = chain(base(), ['nombrarEvaluador', { a: P1, n: 'Ana' }], nota('fr', 0, 'ora', 9, P1), ['puntuarMarca', { a: P1, id: mark(1), d: 'fr', t: 'poi' }]).puntuacion;
  const archivo = chain(base(), ['nombrarEvaluador', { a: P1, n: 'Falsa' }], ['nombrarEvaluador', { a: P2, n: 'Eva' }], ['nombrarEvaluador', { a: BEA, n: 'Bea' }],
    nota('fr', 0, 'ora', 1, P1), nota('cl', 0, 'ora', 2, P1), nota('cl', 0, 'ora', 5, P2), nota('cl', 0, 'ora', 7, BEA),
    ['puntuarMarca', { a: P1, id: mark(1), d: 'cl', t: 'amon' }], ['puntuarMarca', { a: P1, id: mark(2), d: 'cl', t: 'amon' }]).puntuacion;
  const r = P.importarPuntuacion(aqui, archivo);
  const de = (d, a) => r.hojas[P.claveHoja(d, a)]?.s[0].v[0][1];
  assert.equal(de('fr', P1), 9);
  assert.equal(de('cl', P1), undefined, 'nothing new in their name');
  assert.equal(de('cl', 'm' + P1.slice(1)), 2);
  assert.equal(de('cl', 'm' + P2.slice(1)), 5);
  assert.equal(de('cl', BEA), 7);
  assert.deepEqual([r.marcas[mark(1)].d, r.marcas[mark(1)].a, r.marcas[mark(2)].a], ['fr', P1, 'm' + P1.slice(1)]);
  assert.equal(r.evaluadores.find(e => e.id === P1).n, 'Ana');
  assert.equal(r.evaluadores.find(e => e.id === 'm' + P2.slice(1)).n, 'Eva (copia)');
  assert.equal(P.importarPuntuacion(aqui, archivo, { propio: P1 }).hojas[P.claveHoja('fr', P1)].s[0].v[0][1], 1, 'their own they may');
  assert.deepEqual(P.importarPuntuacion(aqui, r), r, 'loading it again changes nothing');
  assert.deepEqual(Object.keys(P.importarPuntuacion(aqui, null).hojas), [P.claveHoja('fr', P1)], 'nor does a backup without scoring empty it');
  assert.equal(P.importarPuntuacion(null, null), null);
});
