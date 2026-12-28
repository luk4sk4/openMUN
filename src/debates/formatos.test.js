import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FORMATOS, colocar, duracion, fallo, golpes, leerTiempo, mismosTurnos, momento, normalizarFormato, rango, reglasDe, reloj, tramo } from './formatos.js';
import { TEXTOS } from './textos.js';

const { ac, bp, ws } = FORMATOS;

test('points of information open after the first minute and close before the last', () => {
  assert.deepEqual([0, 59, 60, 359, 360, 420].map(s => momento(bp, 0, s)), ['inicio', 'inicio', 'abierto', 'abierto', 'final', 'fin']);
  assert.equal(momento(ws, 0, 419), 'abierto');
  assert.equal(momento(ws, 6, 100), 'sin', 'a reply has no points');
  assert.equal(duracion(ws, 6), 240);
});

test('the bell rings once at each end of the window and twice at the end, even if the clock skips', () => {
  assert.deepEqual([[59.9, 60.1], [359.8, 360], [419.9, 420.2], [100, 101], [420.2, 421]].map(([a, b]) => golpes(bp, 0, a, b)), [1, 1, 2, 0, 0]);
  assert.equal(golpes(bp, 0, 300, 500), 2, 'a phone that slept wakes up past the end');
  assert.equal(golpes(ws, 7, 59, 61), 0, 'a reply has no points');
  assert.equal(golpes(ws, 7, 239, 240), 2);
});

test('in World Schools the Opposition replies first', () => {
  assert.deepEqual(ws.orden.slice(6).map(d => d.equipo), ['O', 'P']);
  assert.deepEqual(rango(ws, 6), [30, 40]);
});

test('two teams never share a place', () => {
  let puestos = colocar(bp, {}, 'CAG', 1);
  puestos = colocar(bp, puestos, 'CAO', 2);
  puestos = colocar(bp, puestos, 'CBG', 1);
  assert.deepEqual(puestos, { CAG: undefined, CAO: 2, CBG: 1 });
  puestos = colocar(bp, puestos, 'CAG', 3);
  assert.equal(puestos.CBO, 4, 'the last one left takes the place left');
  assert.deepEqual(colocar(bp, puestos, 'CBO', 1), { CAG: 3, CAO: 2, CBG: 4, CBO: 1 });
  assert.deepEqual(colocar(ws, {}, 'O', 1), { O: 1, P: 2 });
});

test('the verdict needs every place, all the marks or none, and marks that agree with the places', () => {
  const puestos = { CAG: 1, CAO: 2, CBG: 3, CBO: 4 };
  assert.deepEqual([fallo(bp, { CAG: 1 }).estado, fallo(bp, { CAG: 1 }).faltan], ['ordenar', 3]);
  assert.equal(fallo(bp, puestos).estado, 'listo', 'a friendly debate can go without marks');
  assert.deepEqual(fallo(bp, puestos).clasificacion.map(c => c.puntos), [3, 2, 1, 0]);
  assert.deepEqual([fallo(bp, puestos, { 0: 80 }).estado, fallo(bp, puestos, { 0: 80 }).faltan], ['notas', 7]);
  const notas = { 0: 80, 2: 80, 1: 78, 3: 78, 4: 76, 6: 76, 5: 74, 7: 74 };
  assert.equal(fallo(bp, puestos, notas).estado, 'listo');
  assert.equal(fallo(bp, puestos, notas).suma.CAG, 160);
  assert.equal(fallo(bp, puestos, { ...notas, 7: 78 }).estado, 'cruzado', 'a tie is not a place');
  assert.equal(fallo(bp, puestos, { ...notas, 7: 120 }).estado, 'notas');
});

test('the academic format is the one of the UC3M rules: 41 minutes, with points only in the two rebuttals', () => {
  assert.equal(ac.orden.reduce((s, d) => s + d.segundos, 0), 41 * 60);
  assert.deepEqual(ac.orden.map(d => d.equipo).join(' '), 'AF EC EC AF AF EC AF EC AF EC EC AF');
  assert.deepEqual(ac.orden.flatMap((_, i) => (tramo(ac, i) ? [i] : [])), [4, 5, 6, 7]);
  assert.equal(momento(ac, 4, 0), 'abierto', 'nothing is protected');
  assert.equal(golpes(ac, 4, 0, 1), 0, 'the bell stays quiet when the speech opens with points');
});

test('every time can change, and a protected part longer than the speech leaves it without points', () => {
  const corto = normalizarFormato({ ...bp, abre: 30, final: 15, orden: bp.orden.map(d => ({ ...d, segundos: 180 })) });
  assert.deepEqual([tramo(corto, 0), momento(corto, 0, 29), momento(corto, 0, 30), momento(corto, 0, 165)], [[30, 165], 'inicio', 'abierto', 'final']);
  assert.equal(tramo({ ...corto, abre: 200 }, 0), null);
  assert.deepEqual(['7', '1:30', '1,5', '0.5', ' 10 ', '', '1:75', 'ocho', '-3', null].map(leerTiempo), [420, 90, 90, 30, 600, null, null, null, null, null]);
});

test('a format of your own is checked before it is used', () => {
  const mio = { preparacion: 600, abre: 0, final: 0, punto: 20, notas: [1, 10], nombrePunto: 'Pregunta', puntos: [2, 'x'], equipos: [{ id: 'e1', nombre: ' Rojo ' }, { id: 'e2', nombre: 'Azul' }, { id: 'e3', nombre: 'Verde' }],
    orden: [{ nombre: 'Apertura', equipo: 'e1', segundos: 90, puntos: true, tarea: '' }, { nombre: 'Respuesta', equipo: 'e2', segundos: 60 }] };
  const limpio = normalizarFormato(mio);
  assert.deepEqual([limpio.equipos[0].nombre, limpio.puntos, limpio.orden[0].tarea, limpio.orden[1]], ['Rojo', [2, 0, 0], '', { equipo: 'e2', segundos: 60, puntos: false, mitad: false, nombre: 'Respuesta' }]);
  assert.deepEqual(normalizarFormato(limpio), limpio, 'checking it twice changes nothing');
  for (const [clave, r] of Object.entries(FORMATOS)) assert.deepEqual(normalizarFormato(r), r, clave);
  const malos = { nada: null, sinEquipos: { ...mio, equipos: [mio.equipos[0]] }, repetido: { ...mio, equipos: [mio.equipos[0], mio.equipos[0]] }, sinDiscursos: { ...mio, orden: [] },
    equipoAjeno: { ...mio, orden: [{ nombre: 'x', equipo: 'e9', segundos: 60 }] }, sinNombre: { ...mio, orden: [{ equipo: 'e1', segundos: 60 }] }, tiempo: { ...mio, orden: [{ nombre: 'x', equipo: 'e1', segundos: 'mucho' }] },
    notas: { ...mio, notas: [10, 10] }, punto: { ...mio, punto: 0 }, preparacion: { ...mio, preparacion: undefined } };
  for (const [clave, r] of Object.entries(malos)) assert.equal(normalizarFormato(r), null, clave);
  assert.equal(reglasDe({ ajustes: { bp: limpio } }, 'bp'), limpio);
  assert.equal(reglasDe({ propios: [{ id: 'x1', ...limpio }] }, 'x1').punto, 20);
  assert.ok(mismosTurnos(bp, { ...bp, abre: 0, orden: bp.orden.map(d => ({ ...d, segundos: 10, nombre: 'Otro' })) }));
  assert.ok(!mismosTurnos(bp, { ...bp, orden: bp.orden.slice(1) }));
});

test('the clock reads in minutes, and every role, team and motion has its text in both languages', () => {
  assert.deepEqual([reloj(0), reloj(59.9), reloj(420)], ['0:00', '0:59', '7:00']);
  const claves = o => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? claves(v).map(x => `${k}.${x}`) : [k]);
  assert.deepEqual(claves(TEXTOS.en), claves(TEXTOS.es));
  assert.equal(TEXTOS.en.mociones.length, TEXTOS.es.mociones.length);
  for (const clave of Object.keys(FORMATOS)) for (const textos of Object.values(TEXTOS)) assert.ok(textos.formatos[clave], clave);
  for (const textos of Object.values(TEXTOS)) for (const { orden, equipos } of Object.values(FORMATOS)) {
    for (const { papel } of orden) assert.equal(textos.papeles[papel].length, 2, papel);
    for (const { id } of equipos) assert.ok(textos.equipos[id], id);
  }
});
