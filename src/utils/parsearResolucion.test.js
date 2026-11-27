import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsearResolucion } from './resolutionUtils.js';

test('Markdown emphasis does not leak into the clause text', () => {
  const articulos = parsearResolucion([
    '### CLÁUSULAS PREAMBULATORIAS',
    '',
    '*Reafirmando* los propósitos de la Carta,',
    '',
    '### CLÁUSULAS OPERATIVAS',
    '',
    '**Artículo 1.** *Insta* a todos los Estados,',
    '**2.** __Exhorta__ a la cooperación,',
    '*Solicita* al Secretario General un ***informe***.'
  ].join('\n'));
  assert.deepEqual(articulos.map(a => a.texto), [
    'Reafirmando los propósitos de la Carta,',
    'Insta a todos los Estados,',
    'Exhorta a la cooperación,',
    'Solicita al Secretario General un informe.'
  ]);
});

test('an English preambulatory heading is not kept as preamble text', () => {
  const [preambulo] = parsearResolucion('### PREAMBULATORY CLAUSES\n\n*Reaffirming* the Charter,\n\n### OPERATIVE CLAUSES\n\n**Article 1.** *Urges* all States.');
  assert.equal(preambulo.texto, 'Reaffirming the Charter,');
});

test('asterisks and underscores that are not emphasis stay in the text', () => {
  const [articulo] = parsearResolucion('Artículo 1. Fija la cuota 5 * 3 del fondo_global_2027 y la nota*.');
  assert.equal(articulo.texto, 'Fija la cuota 5 * 3 del fondo_global_2027 y la nota*.');
});
