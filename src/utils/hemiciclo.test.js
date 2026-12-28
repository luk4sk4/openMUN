import test from 'node:test';
import assert from 'node:assert/strict';
import { ALTO, ANCHO, asientos, repartirTiempo, trazo } from './hemiciclo.js';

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
