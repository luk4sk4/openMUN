import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as XLSX from 'xlsx';
import { MOTIVOS_PUNTUACION, normalizarPuntuacion, PLANTILLAS_PUNTUACION, puntuacionInicial, reducePuntuacion } from '../../backend/luax/src/shared/puntuacion.mjs';
import { calculateSpeakerScoreStats } from './speakerNotes.js';
import { calcularPuntuacion, notasDeLaRubrica, pendientesDe, proponerPremios, redondearNota, ultimaMarcaDe } from './puntuacion.js';
import { criteriosParaCompartir, hojasDelLibro, leerCriterios, puntuacionCSV, puntuacionExcel } from './puntuacionExport.js';
import { leerCSV } from './csv.js';
import { mensajeErrorServidor } from './mensajesServidor.js';

const S1 = Date.UTC(2026, 11, 1, 9);
const S2 = Date.UTC(2026, 11, 1, 16);
const ANA = 'm' + 'a'.repeat(12);
const BEA = 'm' + 'b'.repeat(12);
const paises = [{ id: 'fr', nombre: 'Francia' }, { id: 'cl', nombre: 'Chile' }, { id: 'pe', nombre: 'Perú' }];
const textos = Object.fromEntries(['es', 'en'].map(lang => [lang, JSON.parse(readFileSync(new URL(`../languages/${lang}.json`, import.meta.url), 'utf8'))]));
const t = (clave, valores = {}) => String(clave.split('.').reduce((nodo, parte) => nodo?.[parte], textos.es) ?? clave)
  .replace(/{{(\w+)}}/g, (_, nombre) => valores[nombre]);

let id = 0;
// Un comité y lo que la Mesa hace en él: [['puntuarNota', datos, hora?], …].
function comite(acciones = [], estado = {}) {
  const base = { paises, agendaSesion: { sesionesDebate: [S1, S2] }, registroIntervenciones: [], historicoMociones: [], mociones: [], ...estado };
  base.puntuacion = acciones.reduce((p, [type, payload, at = S1 + 1000]) => reducePuntuacion(p, { type, at, payload: { a: ANA,
    ...(type === 'puntuarMarca' && { id: (++id).toString(16).padStart(16, '0'), h: at }), ...payload } }, { paises: base.paises }), base.puntuacion ?? null);
  return base;
}
const nota = (d, s, c, v, a = ANA) => ['puntuarNota', { d, s, c, v, a }];
const tick = (d, tipo, at) => ['puntuarMarca', { d, t: tipo }, at];
const discurso = (pais, en, i) => ({ id: en + i, pais, fecha: new Date(en + i).toISOString() });
const ficha = (calculo, delegacion) => calculo.delegaciones.find(f => f.id === delegacion);
const todos = (d, v) => ['ora', 'con', 'dip', 'lid', 'red', 'pro', 'pp'].map(c => nota(d, 0, c, v));

test('the worked example of the contract gives 7.16', () => {
  const estado = comite([
    ['aplicarPlantillaPuntuacion', { criterios: [{ id: 'ora', p: 2 }, { id: 'dip', p: 1 }, { id: 'red', p: 1 }] }],
    nota('fr', S1, 'ora', 8), nota('fr', S1, 'ora', 6, BEA), nota('fr', S2, 'ora', 9), nota('fr', S1, 'dip', 7),
    tick('fr', 'poi'), tick('fr', 'poi'), tick('fr', 'poi', S2 + 5000), tick('fr', 'amon', S2 + 6000)
  ], {
    registroIntervenciones: [...[1, 2, 3, 4].map(i => discurso('Francia', S1, i)), discurso('Francia', S2, 1)],
    historicoMociones: [{ id: 'm1', proponente: 'Francia', estado: 'Aprobada', fecha: new Date(S1 + 9).toISOString() }]
  });
  const f = ficha(calcularPuntuacion(estado), 'fr');
  assert.equal(f.rubrica.toFixed(3), '7.667');
  assert.equal(f.cobertura, 0.75);
  assert.deepEqual(f.sesiones.map(s => [s.puntos, s.nota]), [[10, 10], [1, 1.25]]);
  assert.equal(f.participacion, 5.625);
  assert.equal(f.final, 7.16);
  assert.equal(f.estado, 'incompleta');
  assert.deepEqual(f.discrepancias.map(d => [d.criterio, d.s]), [['ora', S1]]);
  assert.deepEqual(f.evaluadores.sort(), [ANA, BEA]);
});

test('what is missing is said, never counted as a zero', () => {
  const con = (acciones, estado) => ficha(calcularPuntuacion(comite(acciones, estado)), 'fr');
  const nada = con([tick('fr', 'poi')]);
  assert.deepEqual([nada.final, nada.rubrica, nada.estado, nada.clasifica, nada.participacion], [null, null, 'sinEvaluar', false, 1.25]);
  const pocas = con([nota('fr', 0, 'ora', 9), nota('fr', 0, 'dip', 9)]);
  assert.deepEqual([pocas.final, pocas.estado, pocas.clasifica], [9, 'provisional', false]);
  const mitad = con([nota('fr', 0, 'ora', 9), nota('fr', 0, 'dip', 9), nota('fr', 0, 'red', 9), nota('fr', 0, 'pp', 9)]);
  assert.deepEqual([mitad.final, mitad.estado, mitad.clasifica, mitad.criteriosConNota, mitad.criteriosQuePesan], [9, 'incompleta', true, 4, 7]);
  const sinHechos = con(todos('fr', 8));
  assert.deepEqual([sinHechos.final, sinHechos.participacion, sinHechos.estado], [8, null, 'completa']);
  const soloHechos = con([['ajustarPuntuacion', { cambios: { pesoRubrica: 0 } }], tick('cl', 'poi'), tick('fr', 'poi'), tick('fr', 'poi')]);
  assert.deepEqual([soloHechos.final, soloHechos.clasifica], [2.5, true]);
  const cero = con([nota('fr', 0, 'ora', 0), nota('fr', 0, 'dip', 0), nota('fr', 0, 'red', 0)]);
  assert.equal(cero.final, 0, 'a zero somebody gave is a zero');
});

test('silence in an active session counts, an absence does not, and an idle session exists for nobody', () => {
  const base = [...todos('fr', 8), ...todos('cl', 8), tick('fr', 'poi')];
  const callada = calcularPuntuacion(comite(base));
  assert.equal(ficha(callada, 'cl').participacion, 0);
  assert.equal(callada.delegaciones[0].sesiones.length, 1, 'the second session had no facts');
  const ausente = calcularPuntuacion(comite([...base, ['anotarHoja', { d: 'cl', s: S1, f: true }]]));
  assert.equal(ficha(ausente, 'cl').participacion, null);
  assert.equal(ficha(ausente, 'cl').final, 8);
});

test('speaking a lot does not win: speeches alone reach 7.5 of participation at most', () => {
  const registroIntervenciones = Array.from({ length: 50 }, (_, i) => discurso('Francia', S1, i));
  assert.equal(ficha(calcularPuntuacion(comite([], { registroIntervenciones })), 'fr').participacion, 7.5);
});

test('automatic facts: once each, following the motion, apart from the ticks by hand', () => {
  const mocion = estado => ({ id: 'm1', proponente: ' francia', estado, fecha: new Date(S1 + 5).toISOString() });
  const contar = (estado, acciones = []) => Object.fromEntries(ficha(calcularPuntuacion(comite(acciones, estado)), 'fr').tipos
    .filter(x => x.automaticas || x.aMano || x.descartadas).map(x => [x.id, [x.automaticas, x.aMano, x.descartadas]]));
  assert.deepEqual(contar({ mociones: [mocion('Pendiente')], historicoMociones: [mocion('Pendiente')] }), { moc: [1, 0, 0] });
  assert.deepEqual(contar({ mociones: [], historicoMociones: [mocion('Aprobada')] }), { moc: [1, 0, 0], mocok: [1, 0, 0] });
  assert.deepEqual(contar({ mociones: [mocion('Fallida')], historicoMociones: [mocion('Aprobada')] }), { moc: [1, 0, 0] }, 'the live copy decides');
  assert.deepEqual(contar({ historicoMociones: [mocion('Aprobada')] }, [tick('fr', 'moc'), ['puntuarMarca', { d: 'fr', t: 'moc', x: 'moc:m1' }],
    ['puntuarMarca', { d: 'fr', t: 'moc', x: 'moc:m1' }], ['puntuarMarca', { d: 'fr', t: 'moc', x: 'moc:gone' }]]), { moc: [0, 1, 1], mocok: [1, 0, 0] });
  const enmienda = { id: 'e1', paisProponente: 'Francia', estado: 'pendiente', fecha: S1 };
  assert.deepEqual(contar({ historicoEnmiendas: [enmienda], enmiendasSesion: { enmiendas: [{ ...enmienda, estado: 'aceptada' }] } }), { enm: [1, 0, 0], enmok: [1, 0, 0] });
  assert.deepEqual(contar({ historicoMociones: [mocion('Aprobada')] }, [['guardarElementoPuntuacion', { lista: 'tipos', id: 'moc', cambios: { x: true } }]]), { mocok: [1, 0, 0] });
});

test('what happens just before the first clock is part of the first session', () => {
  const estado = comite([...todos('fr', 8), tick('fr', 'poi', S1 - 60_000)], { registroIntervenciones: [discurso('Francia', S1, 1)],
    historicoMociones: [{ id: 'm1', proponente: 'Francia', estado: 'Pendiente', fecha: new Date(S1 - 90_000).toISOString() }] });
  const f = ficha(calcularPuntuacion(estado), 'fr');
  assert.deepEqual(f.sesiones.map(s => [s.s, s.puntos]), [[S1, 4]]);
  const vieja = calcularPuntuacion(comite([tick('fr', 'poi', S1 - 13 * 3600_000)]));
  assert.deepEqual(ficha(vieja, 'fr').sesiones.map(s => s.s), [0], 'the day before is not');
});

test('a speaker skipped without speaking and a motion deleted before the vote do not score by themselves', () => {
  const saltado = { ...discurso('Francia', S1, 1), tiempoHablado: 0 };
  const retirada = { id: 'm1', proponente: 'Francia', estado: 'Retirada', fecha: new Date(S1 + 5).toISOString() };
  const calculo = calcularPuntuacion(comite([], { registroIntervenciones: [saltado], historicoMociones: [retirada] }));
  const f = ficha(calculo, 'fr');
  assert.deepEqual(f.sesiones, [], 'nor do they make the session count for the others');
  assert.deepEqual(f.hechos.map(h => h.fuera), ['sinHablar', 'retirada'], 'they are still shown');
  assert.equal(ficha(calcularPuntuacion(comite([], { registroIntervenciones: [{ ...saltado, tiempoHablado: 12 }] })), 'fr').sesiones[0].puntos, 2);
});

test('a criterion made single-score counts one score per person, never a mean with old ones out of sight', () => {
  const unico = ['guardarElementoPuntuacion', { lista: 'criterios', id: 'ora', cambios: { u: true } }];
  const antes = [nota('fr', S1, 'ora', 4), nota('fr', S2, 'ora', 6), nota('fr', S2, 'ora', 8, BEA), unico];
  const ora = acciones => ficha(calcularPuntuacion(comite(acciones)), 'fr').criterios[0];
  assert.deepEqual(ora(antes).sesiones.map(s => [s.s, s.notas]), [[0, [{ a: ANA, nota: 6 }, { a: BEA, nota: 8 }]]]);
  const estado = comite([...antes, nota('fr', S2, 'ora', 9)]);
  assert.deepEqual(ficha(calcularPuntuacion(estado), 'fr').criterios[0].sesiones[0].notas.find(n => n.a === ANA).nota, 9);
  const borrada = comite([...antes, nota('fr', 0, 'ora', null)]);
  assert.deepEqual(ficha(calcularPuntuacion(borrada), 'fr').criterios[0].sesiones[0].notas.map(n => n.a), [BEA], 'removed, no older one comes back');
});

test('with every weight at 0 it says so, and a removed delegation keeps its name', () => {
  const ceros = ['ora', 'con', 'dip', 'lid', 'red', 'pro', 'pp'].map(id => ['guardarElementoPuntuacion', { lista: 'criterios', id, cambios: { p: 0 } }]);
  assert.equal(calcularPuntuacion(comite([...ceros, ...todos('fr', 8)])).sinPesos, true);
  assert.equal(calcularPuntuacion(comite([...ceros, ['ajustarPuntuacion', { cambios: { pesoRubrica: 0 } }]])).sinPesos, false);
  const estado = comite(todos('fr', 8));
  const sin = { ...estado, paises: paises.slice(1), puntuacion: { ...estado.puntuacion, bajas: [{ d: 'fr', n: 'Francia' }] } };
  assert.equal(calcularPuntuacion(sin).eliminadas[0].nombre, 'Francia');
});

test('two delegations with one name get no automatic fact; unknown names and removed delegations are kept apart', () => {
  const estado = comite([...todos('fr', 7), tick('fr', 'poi')], { registroIntervenciones: [discurso('Francia', S1, 1), discurso('Narnia', S1, 2)] });
  estado.paises = [{ id: 'cl', nombre: 'Chile' }, { id: 'x1', nombre: 'Francia' }, { id: 'x2', nombre: 'francia ' }];
  const calculo = calcularPuntuacion(estado);
  assert.deepEqual(calculo.avisos, { nombresRepetidos: ['francia '], sinDelegacion: ['Narnia'] });
  assert.ok(calculo.delegaciones.every(f => f.tipos.every(x => x.automaticas === 0)));
  assert.deepEqual(calculo.eliminadas.map(f => [f.id, f.marcas.length]), [['fr', 1]]);
  assert.equal(calculo.clasificacion.length, 0);
  const vuelve = calcularPuntuacion({ ...estado, paises });
  assert.equal(ficha(vuelve, 'fr').estado, 'completa', 'back with the same id, it recovers everything');
});

test('ties are shown as ties and awards are only proposed', () => {
  const estado = comite([...todos('fr', 9), ...todos('cl', 8), ...todos('pe', 8), nota('pe', 0, 'ora', 10), nota('pe', 0, 'con', 6)]);
  const calculo = calcularPuntuacion(estado);
  assert.deepEqual(calculo.clasificacion.map(c => [c.id, c.puesto, c.empate]), [['fr', 1, false], ['cl', 2, true], ['pe', 2, true]]);
  assert.deepEqual(proponerPremios(calculo).map(p => [p.propuesta, p.empate]), [['fr', []], [null, ['cl', 'pe']], [null, ['cl', 'pe']]]);

  const decidir = (premio, d) => ['guardarElementoPuntuacion', { lista: 'premios', id: premio, cambios: { d } }];
  const conPremios = (...acciones) => proponerPremios(calcularPuntuacion(comite(acciones, estado)));
  const [mejor, destacada, mencion] = conPremios(decidir('mejor', 'fr'), decidir('destac', 'pe'));
  assert.deepEqual([mejor.coincide, destacada.coincide], [true, true]);
  assert.equal(mencion.propuesta, 'cl');
  assert.equal(conPremios(decidir('mejor', 'cl'))[0].coincide, false);
  const desierto = conPremios(decidir('mejor', ''));
  assert.deepEqual([desierto[0].decidido, desierto[1].propuesta], ['', 'fr'], 'a void award does not use up a place');
  const oradora = conPremios(['guardarElementoPuntuacion', { lista: 'premios', id: 'voz', cambios: { n: 'Mejor oradora', c: 'ora' } }]).at(-1);
  assert.equal(oradora.propuesta, 'pe');
});

test('who is still to be assessed, and the last tick of each person', () => {
  const estado = comite([nota('fr', S1, 'ora', 8), nota('cl', S1, 'ora', 8, BEA), tick('fr', 'poi', S1 + 10), tick('cl', 'roi', S1 + 20), ['puntuarMarca', { d: 'pe', t: 'poi', a: BEA }, S1 + 30]]);
  const calculo = calcularPuntuacion(estado);
  assert.deepEqual(pendientesDe(calculo, ANA).map(f => f.id), ['cl', 'pe']);
  assert.deepEqual(pendientesDe(calculo, ANA, S2).map(f => f.id), ['fr', 'cl', 'pe']);
  assert.equal(ultimaMarcaDe(estado.puntuacion, ANA).t, 'roi');
  assert.equal(ultimaMarcaDe(null, ANA), null);
});

test('the average of the history counts the scores given in Scoring, each in its session', () => {
  const estado = comite([nota('fr', S1, 'ora', 8.5), nota('fr', S1, 'ora', 6, BEA), nota('fr', S2, 'con', 0), nota('fr', 0, 'pp', 9), nota('xx', S1, 'ora', 1)]);
  const notas = notasDeLaRubrica({ puntuacion: estado.puntuacion, paises, sesiones: [S1, S2], t });
  assert.deepEqual(calculateSpeakerScoreStats(notas, 'Francia'), { average: 5.9, count: 4, scores: notas.map(n => n.nota) });
  assert.deepEqual(notas.filter(n => n.timestamp === S2).map(n => [n.pais, n.nota, n.tema]), [['Francia', 0, t('scoring.criteria.con')]]);
  assert.equal(new Set(notas.map(n => n.id)).size, 4);
  assert.deepEqual(notasDeLaRubrica({ puntuacion: null, paises, t }), []);
});

test('rounding follows the decimals a person would see; an empty or newer committee calculates without failing', () => {
  assert.equal(redondearNota(7.155), 7.16);
  assert.equal(redondearNota(1.005), 1.01);
  assert.deepEqual(calcularPuntuacion({}).clasificacion, []);
  const nueva = calcularPuntuacion({ paises, puntuacion: { v: 2 } });
  assert.deepEqual([nueva.otraVersion, nueva.delegaciones], [true, []]);
  assert.equal(calcularPuntuacion({ paises: [{ nombre: 'Chad' }], registroIntervenciones: [discurso('Chad', S1, 1)] }).delegaciones[0].tipos[0].automaticas, 1);
});

test('200 delegations with thousands of ticks calculate quickly', () => {
  const muchos = Array.from({ length: 200 }, (_, i) => ({ id: 'p' + i, nombre: 'País ' + i }));
  const p = puntuacionInicial();
  for (let i = 0; i < 3000; i++) p.marcas[i.toString(16).padStart(16, '0')] = { d: 'p' + i % 200, t: 'poi', a: ANA, h: S1 + i };
  const estado = { paises: muchos, puntuacion: p, agendaSesion: { sesionesDebate: [S1] }, registroIntervenciones: Array.from({ length: 1000 }, (_, i) => discurso('País ' + i % 200, S1, i)) };
  const inicio = performance.now();
  for (let i = 0; i < 5; i++) calcularPuntuacion(estado);
  assert.ok((performance.now() - inicio) / 5 < 250);
});

// ── Exportar ──
const paraExportar = () => comite([
  ['nombrarEvaluador', { n: 'Ana' }], nota('raro', S1, 'ora', 8), nota('raro', S1, 'dip', 7), nota('raro', S1, 'red', 7),
  ['anotarHoja', { d: 'raro', s: S1, c: 'Buen tono, "claro"\n=1+1' }], ['puntuarMarca', { d: 'raro', t: 'amon', m: 'Interrumpe' }],
  ['guardarElementoPuntuacion', { lista: 'premios', id: 'mejor', cambios: { d: 'raro' } }]
], { paises: [{ id: 'raro', nombre: '=1+1' }, ...paises], registroIntervenciones: [discurso('=1+1', S1, 1)] });

test('the CSV reads back as the same table, and a delegation called =1+1 is only a text', () => {
  const calculo = calcularPuntuacion(paraExportar());
  const csv = puntuacionCSV(calculo, { t });
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const [cabecera, fila] = leerCSV(csv);
  assert.equal(fila.length, cabecera.length);
  const celda = nombre => fila[cabecera.indexOf(nombre)];
  assert.equal(celda('Delegación'), "'=1+1");
  assert.equal(celda('Premio'), 'Mejor delegación');
  assert.equal(Number(celda('Nota final')), ficha(calculo, 'raro').final);
  assert.equal(celda('Oratoria (peso 1)'), '8');
  assert.equal(celda('Discurso (automático)'), '1');
  assert.match(celda('Comentarios'), /^Sesión 1, Ana: Buen tono, "claro"/);
  assert.match(puntuacionCSV(calculo, { t, nombres: false }), /Sesión 1, Evaluador 1: /);
  assert.ok(!cabecera.some(texto => /scoring\./.test(texto)), 'every heading has its text');
});

test('a comment that belongs to no session is exported as general, not as one without a session', () => {
  const calculo = calcularPuntuacion(comite([['nombrarEvaluador', { n: 'Ana' }], ['anotarHoja', { d: 'fr', s: S1, c: 'Hoy bien' }], ['anotarHoja', { d: 'fr', s: 0, c: 'Muy constante' }]]));
  const csv = puntuacionCSV(calculo, { t });
  assert.match(csv, /Comentario general, Ana: Muy constante\nSesión 1, Ana: Hoy bien/);
  const comentarios = hojasDelLibro(calculo, { t }).find(([nombre]) => nombre === 'Comentarios')[1];
  assert.deepEqual(comentarios.slice(1), [['Francia', 'Comentario general', 'Ana', 'Muy constante'], ['Francia', 'Sesión 1', 'Ana', 'Hoy bien']]);
});

test('the comments sheet for delegates carries no score, rank, tick or evaluator', async () => {
  const calculo = calcularPuntuacion(paraExportar());
  const hojas = hojasDelLibro(calculo, { t, soloComentarios: true });
  assert.equal(hojas.length, 1);
  assert.deepEqual(hojas[0][1][1], ['=1+1', 'Buen tono, "claro"\n=1+1']);
  assert.ok(!JSON.stringify(hojas).includes('Ana') && !JSON.stringify(hojas).includes('Interrumpe'));
});

test('the workbook opens with its five sheets and no formula', async () => {
  const libro = XLSX.read(await puntuacionExcel(calcularPuntuacion(paraExportar()), { t }), { type: 'array' });
  assert.deepEqual(libro.SheetNames, ['Resumen', 'Notas', 'Ticks', 'Comentarios', 'Criterios']);
  for (const hoja of Object.values(libro.Sheets)) for (const [celda, valor] of Object.entries(hoja)) if (celda[0] !== '!') assert.equal(valor.f, undefined);
  assert.deepEqual(XLSX.utils.sheet_to_json(libro.Sheets.Notas, { header: 1 })[1], ['=1+1', 'Sesión 1', 'Oratoria', 'Ana', 8]);
  const ticks = XLSX.utils.sheet_to_json(libro.Sheets.Ticks, { header: 1 });
  assert.deepEqual(ticks.slice(1).map(f => [f[2], f[3]]), [['Discurso', 'automático'], ['Amonestación', 'a mano']]);
});

test('comments longer than a cell are cut with a notice in the summary, and whole in their own sheet', async () => {
  const seats = Array.from({ length: 24 }, (_, i) => 'm' + (i + 1).toString(16).padStart(12, '0'));
  const estado = comite([0, S1, S2].flatMap(s => seats.map(a => ['anotarHoja', { a, d: 'fr', s, c: 'x'.repeat(500) }])));
  const calculo = calcularPuntuacion(estado);
  const libro = XLSX.read(await puntuacionExcel(calculo, { t }), { type: 'array' });
  const filas = nombre => XLSX.utils.sheet_to_json(libro.Sheets[nombre], { header: 1 });
  assert.match(filas('Resumen')[1].at(-1), /hoja «Comentarios»/);
  assert.equal(filas('Comentarios').length, 73);
  assert.equal(XLSX.read(await puntuacionExcel(calculo, { t, soloComentarios: true }), { type: 'array' }).SheetNames.length, 1);
});

test('the criteria of one committee load in another, without scores or names', () => {
  const origen = comite([['aplicarPlantillaPuntuacion', { criterios: PLANTILLAS_PUNTUACION.crisis, ajustes: { objetivo: 12 } }], ['nombrarEvaluador', { n: 'Ana' }],
    ['guardarElementoPuntuacion', { lista: 'tipos', id: 'pacto', cambios: { n: 'Pacto', p: 2 } }], nota('fr', 0, 'ora', 8)]);
  const archivo = JSON.stringify(criteriosParaCompartir(calcularPuntuacion(origen)));
  assert.ok(!archivo.includes('Ana') && !archivo.includes(ANA));
  const destino = comite([nota('cl', 0, 'con', 6), ['aplicarPlantillaPuntuacion', leerCriterios(archivo)]]).puntuacion;
  assert.deepEqual(destino.criterios.filter(c => !c.x), origen.puntuacion.criterios.filter(c => !c.x));
  assert.deepEqual(destino.tipos, origen.puntuacion.tipos);
  assert.equal(destino.ajustes.objetivo, 12);
  assert.equal(Object.keys(destino.hojas).length, 1, 'the scores that were there stay');
  for (const malo of ['', '{', '{}', '[]', JSON.stringify({ tipo: 'openmun_criterios', v: 1, criterios: [] }), null]) assert.equal(leerCriterios(malo), null);
});

test('every built-in item and every refusal has its text in both languages', () => {
  const serie = puntuacionInicial();
  for (const idioma of Object.values(textos)) {
    for (const c of [...serie.criterios, { id: 'pp' }]) assert.ok(idioma.scoring.criteria[c.id], c.id);
    for (const x of serie.tipos) assert.ok(idioma.scoring.types[x.id], x.id);
    for (const x of serie.premios) assert.ok(idioma.scoring.awards[x.id], x.id);
    for (const x of Object.keys(PLANTILLAS_PUNTUACION)) assert.ok(idioma.scoring.templates[x], x);
    for (const [motivo, message] of Object.entries(MOTIVOS_PUNTUACION)) {
      assert.ok(idioma.scoring.errors[motivo], motivo);
      assert.equal(mensajeErrorServidor({ status: 409, message }, clave => clave), 'scoring.errors.' + motivo);
    }
  }
  assert.equal(normalizarPuntuacion({ criterios: [] }).criterios.length, 0);
});
