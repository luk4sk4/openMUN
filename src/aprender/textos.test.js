import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTOS } from './textos.js';

const forma = x => (Array.isArray(x) ? x.map(forma) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'id' ? v : forma(v)])) : typeof x);

test('the guide has the same sections, steps, questions and words in both languages', () => {
  assert.deepEqual(forma(TEXTOS.en), forma(TEXTOS.es));
});

test('every section can be linked to, and the right answer of a question is the same in both languages', () => {
  for (const [idioma, { pistas }] of Object.entries(TEXTOS)) {
    const ids = Object.entries(pistas).flatMap(([pista, { secciones }]) => [pista, ...secciones.map(s => s.id)]);
    assert.equal(new Set([...ids, 'cuestionario', 'glosario']).size, ids.length + 2, `${idioma}: no address leads to two places`);
    for (const [pista, { preguntas, glosario }] of Object.entries(pistas)) {
      preguntas.forEach(([texto, opciones, buena, porque], i) => {
        assert.ok(opciones[buena] && porque, texto);
        assert.equal(buena, TEXTOS.es.pistas[pista].preguntas[i][2], texto);
      });
      assert.equal(new Set(glosario.map(([palabra]) => palabra)).size, glosario.length, pista);
    }
  }
});

test('an example keeps its italics in pairs', () => {
  for (const { pistas } of Object.values(TEXTOS)) for (const { secciones } of Object.values(pistas)) for (const s of secciones) {
    for (const linea of s.ejemplo?.lineas || []) assert.equal(linea.split('*').length % 2, 1, linea);
  }
});
