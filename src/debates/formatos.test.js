import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FORMATOS, colocar, duracion, fallo, golpes, momento, rango, reloj } from './formatos.js';
import { TEXTOS } from './textos.js';

test('points of information open after the first minute and close before the last', () => {
  assert.deepEqual([0, 59, 60, 359, 360, 420].map(s => momento('bp', 0, s)), ['inicio', 'inicio', 'abierto', 'abierto', 'final', 'fin']);
  assert.equal(momento('ws', 0, 419), 'abierto');
  assert.equal(momento('ws', 6, 100), 'replica');
  assert.equal(duracion('ws', 6), 240);
});

test('the bell rings once at each end of the window and twice at the end, even if the clock skips', () => {
  assert.deepEqual([[59.9, 60.1], [359.8, 360], [419.9, 420.2], [100, 101], [420.2, 421]].map(([a, b]) => golpes('bp', 0, a, b)), [1, 1, 2, 0, 0]);
  assert.equal(golpes('bp', 0, 300, 500), 2, 'a phone that slept wakes up past the end');
  assert.equal(golpes('ws', 7, 59, 61), 0, 'a reply has no points');
  assert.equal(golpes('ws', 7, 239, 240), 2);
});

test('in World Schools the Opposition replies first', () => {
  assert.deepEqual(FORMATOS.ws.orden.slice(6).map(([, equipo]) => equipo), ['O', 'P']);
  assert.deepEqual(rango('ws', 6), [30, 40]);
});

test('two teams never share a place', () => {
  let puestos = colocar('bp', {}, 'CAG', 1);
  puestos = colocar('bp', puestos, 'CAO', 2);
  puestos = colocar('bp', puestos, 'CBG', 1);
  assert.deepEqual(puestos, { CAG: undefined, CAO: 2, CBG: 1 });
  puestos = colocar('bp', puestos, 'CAG', 3);
  assert.equal(puestos.CBO, 4, 'the last one left takes the place left');
  assert.deepEqual(colocar('bp', puestos, 'CBO', 1), { CAG: 3, CAO: 2, CBG: 4, CBO: 1 });
  assert.deepEqual(colocar('ws', {}, 'O', 1), { O: 1, P: 2 });
});

test('the verdict needs every place, all the marks or none, and marks that agree with the places', () => {
  const puestos = { CAG: 1, CAO: 2, CBG: 3, CBO: 4 };
  assert.deepEqual([fallo('bp', { CAG: 1 }).estado, fallo('bp', { CAG: 1 }).faltan], ['ordenar', 3]);
  assert.equal(fallo('bp', puestos).estado, 'listo', 'a friendly debate can go without marks');
  assert.deepEqual(fallo('bp', puestos).clasificacion.map(c => c.puntos), [3, 2, 1, 0]);
  assert.deepEqual([fallo('bp', puestos, { 0: 80 }).estado, fallo('bp', puestos, { 0: 80 }).faltan], ['notas', 7]);
  const notas = { 0: 80, 2: 80, 1: 78, 3: 78, 4: 76, 6: 76, 5: 74, 7: 74 };
  assert.equal(fallo('bp', puestos, notas).estado, 'listo');
  assert.equal(fallo('bp', puestos, notas).suma.CAG, 160);
  assert.equal(fallo('bp', puestos, { ...notas, 7: 78 }).estado, 'cruzado', 'a tie is not a place');
  assert.equal(fallo('bp', puestos, { ...notas, 7: 120 }).estado, 'notas');
});

test('the clock reads in minutes, and every role, team and motion has its text in both languages', () => {
  assert.deepEqual([reloj(0), reloj(59.9), reloj(420)], ['0:00', '0:59', '7:00']);
  const claves = o => Object.entries(o).flatMap(([k, v]) => v && typeof v === 'object' && !Array.isArray(v) ? claves(v).map(x => `${k}.${x}`) : [k]);
  assert.deepEqual(claves(TEXTOS.en), claves(TEXTOS.es));
  assert.equal(TEXTOS.en.mociones.length, TEXTOS.es.mociones.length);
  for (const textos of Object.values(TEXTOS)) for (const { orden, equipos } of Object.values(FORMATOS)) {
    for (const [papel] of orden) assert.equal(textos.papeles[papel].length, 2, papel);
    for (const equipo of equipos) assert.ok(textos.equipos[equipo], equipo);
  }
});
