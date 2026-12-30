import test from 'node:test';
import assert from 'node:assert/strict';
import { ALTO, ANCHO, asientos, bordesDe, coloresDe, repartirTiempo, trazo } from './hemiciclo.js';

const grupos = lista => lista.map((escanos, i) => ({ id: `g${i}`, escanos, bloque: i ? 'Oposición' : 'Gobierno' }));

test('every seat has its place inside the drawing and none covers another', () => {
  for (const disposicion of ['hemiciclo', 'enfrentada', 'circulo', 'aula']) {
    for (const lista of [[1], [2, 2], [14, 7], [900, 900, 180], [1, 1, 1], [9, 6], [133, 120, 60, 37], [405, 118, 72, 55], [188, 136, 200, 196]]) {
      const { porGrupo, radio } = asientos(grupos(lista), disposicion);
      lista.forEach((n, i) => assert.equal(porGrupo.get(`g${i}`).length, n));
      const puntos = [...porGrupo.values()].flat();
      for (const { x, y } of puntos) assert.ok(x - radio >= 0 && x + radio <= ANCHO && y - radio >= -1 && y + radio <= ALTO + 1, `${disposicion} ${lista}: ${x}, ${y}, r ${radio}`);
      puntos.forEach((a, i) => puntos.slice(i + 1).forEach(b => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > radio * 1.6, `${disposicion} ${lista}: two seats together`)));
    }
  }
});

test('a group without a colour gets one, different from its neighbours, and its own colour is kept', () => {
  const estados = Array.from({ length: 27 }, (_, i) => ({ id: `e${i}` }));
  const colores = [...coloresDe(estados).values()];
  colores.forEach((color, i) => { assert.match(color, /^#[0-9a-f]{6}$/); assert.notEqual(color, colores[i + 1]); });
  assert.equal(coloresDe([{ id: 'ecr', color: '#1f3f77' }]).get('ecr'), '#1f3f77');
  assert.match(coloresDe([{ id: 'x', color: 'red;}' }]).get('x'), /^#/, 'what is not a colour is never painted');
});

test('the codes of the states go around the seats, in order and without touching', () => {
  for (const [estados, cada] of [[27, 4], [28, 2], [27, 1], [40, 3], [12, 60]]) {
    const lista = grupos(Array(estados).fill(cada));
    const { porGrupo, radio } = asientos(lista, 'hemiciclo');
    const bordes = [...bordesDe(lista, radio).values()];
    assert.equal(bordes.length, estados);
    bordes.forEach(({ x, y }, i) => {
      assert.ok(x >= -16 && x <= ANCHO + 16 && y >= -22 && y <= ALTO, `${x}, ${y}`);
      for (const p of [...porGrupo.values()].flat()) assert.ok(Math.hypot(p.x - x, p.y - y) > radio + 8);
      if (i) assert.ok(x > bordes[i - 1].x && Math.hypot(x - bordes[i - 1].x, y - bordes[i - 1].y) >= 23, `${estados} × ${cada}: two codes together`);
    });
  }
  const pequenos = grupos([200, 1, 1, 1, 200]);
  assert.ok(bordesDe(pequenos, 5).size < 5, 'with no room, a code is left out');
});

test('a round table is a ring with room for the count, and a classroom is rows above it', () => {
  const mesa = asientos(grupos([5, 4, 5]), 'circulo');
  for (const { x, y } of [...mesa.porGrupo.values()].flat()) assert.ok(Math.abs(Math.hypot(x - ANCHO / 2, y - ALTO / 2) - 160) < 1);
  for (const { x, y } of [...asientos(grupos([200, 313]), 'circulo').porGrupo.values()].flat()) assert.ok(Math.hypot(x - ANCHO / 2, y - ALTO / 2) > 85);
  const clase = [...asientos(grupos([20, 13]), 'aula').porGrupo.values()].flat();
  assert.ok(new Set(clase.map(p => p.y)).size > 1 && clase.every(p => p.y < ALTO - 125));
});

test('in the Commons the government faces everybody else', () => {
  const { porGrupo } = asientos(grupos([405, 118, 72, 55]), 'enfrentada');
  assert.ok(porGrupo.get('g0').every(p => p.y > ALTO / 2));
  for (const id of ['g1', 'g2', 'g3']) assert.ok(porGrupo.get(id).every(p => p.y < ALTO / 2));
  assert.match(trazo([{ x: 10, y: 10 }], 2), /^M8 10a2 2/);
});

test('the time of a debate is shared without going over it', () => {
  assert.deepEqual(repartirTiempo([133, 120, 60, 37], 2400, 'igual'), [600, 600, 600, 600]);
  const porEscanos = repartirTiempo([133, 120, 60, 37], 2400, 'escanos');
  assert.deepEqual([...porEscanos].sort((a, b) => b - a), porEscanos, 'more seats, more time');
  assert.ok(porEscanos.reduce((a, b) => a + b, 0) <= 2400);
  assert.ok(Math.min(...porEscanos) >= 180, 'the smallest group still has time to say something');
  assert.deepEqual(repartirTiempo([], 600, 'escanos'), []);
  assert.deepEqual(repartirTiempo([1, 1], 0, 'igual'), [0, 0]);
});
