// Applying an amendment (src/shared/resolution.mjs): only to the text it was made on, letter by letter
// (line breaks and spaces aside), and never to another place. What cannot be applied returns the same
// clauses, so the amendment stays pending with a conflict (src/shared/debate.mjs, resolverEnmienda).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { aplicarEnmiendaAArticulos, reemplazarTextoConTolerancia } = require('../src/shared/resolution.mjs');
const { reduceDebate } = require('../src/shared/debate.mjs');

const clause = (texto, extra = {}) => ({ id: 'a1', numero: 1, prefijo: 'Artículo 1.', texto, ...extra });
const amendment = (tipo, textoOriginal, textoPropuesto = '', extra = {}) => ({ id: 'e1', estado: 'pendiente', tipo, articuloId: 'a1',
  textoOriginal, textoPropuesto, ...extra });

test('an amendment whose text is no longer in the clause changes nothing and stays pending', () => {
  const cases = {
    'a text as long as the clause, but another one': [clause('Condena el uso de la fuerza.'), amendment('modificacion', 'Aprueba el uso de la fuerza.', 'Lamenta.')],
    'a clause that kept its words but not their case': [clause('Insta a los estados y a los  Estados.'), amendment('modificacion', 'los ESTADOS.', 'todos.')],
    'the same words without their punctuation': [clause('Pide paz; y ayuda.'), amendment('modificacion', '. paz .', 'guerra')],
    'a removal from a clause with several lines': [clause('Decide:\n a) crear un fondo;\n b) financiarlo.'), amendment('supresion', 'disolver el fondo')],
    'an addition after a text that is gone': [clause('Decide crear un fondo.'), amendment('adicion', 'disolver el fondo', 'cada año')],
    'a clause already suppressed': [clause('[CLÁUSULA SUPRIMIDA]', { suprimido: true }), amendment('modificacion', 'cooperar', 'colaborar')],
    'a clause that was removed': [{ ...clause('Insta a cooperar.'), id: 'a2' }, amendment('modificacion', 'cooperar', 'colaborar')],
    'an addition to a clause that was removed': [{ ...clause('Insta a cooperar.'), id: 'a2' }, amendment('adicion', '', 'siempre')]
  };
  for (const [name, [articulo, enmienda]] of Object.entries(cases)) {
    const articulos = [articulo];
    assert.equal(aplicarEnmiendaAArticulos(articulos, enmienda), articulos, name);
    const state = reduceDebate({ enmiendasSesion: { articulos, enmiendas: [enmienda] } },
      { type: 'resolverEnmiendaResolucion', payload: { enmiendaId: 'e1', nuevoEstado: 'aceptada' }, id: 'act', at: 1 });
    assert.deepEqual([state.enmiendasSesion.enmiendas[0].estado, state.enmiendasSesion.enmiendas[0].conflicto], ['pendiente', 'texto'], name);
    assert.deepEqual(state.enmiendasSesion.articulos, articulos, name);
  }
});

test('replacement patterns in a proposed text are written as they are', () => {
  const texts = ["cuesta $' y $& y $` y $1 y $$"];
  for (const text of texts) {
    assert.equal(aplicarEnmiendaAArticulos([clause('Decide pagar hoy.')], amendment('modificacion', 'pagar', text))[0].texto, `Decide ${text} hoy.`);
    assert.equal(aplicarEnmiendaAArticulos([clause('Decide  pagar\nya hoy.')], amendment('modificacion', 'Decide pagar\nya', text))[0].texto, `${text} hoy.`);
    assert.equal(aplicarEnmiendaAArticulos([clause('Decide\r\npagar hoy.')], amendment('modificacion', 'Decide\npagar', text))[0].texto, `${text} hoy.`);
    assert.equal(aplicarEnmiendaAArticulos([clause('Decide pagar hoy.')], amendment('adicion', 'pagar', text))[0].texto, `Decide pagar ${text} hoy.`);
  }
});

test('spaces and line endings do not matter, and the exact place is the one that changes', () => {
  // An earlier passage that differs only in case is not the amended one.
  assert.equal(reemplazarTextoConTolerancia('los estados y los  Estados', 'los Estados', 'todos'), 'los estados y todos');
  assert.equal(reemplazarTextoConTolerancia('uno  dos', 'uno dos', 'tres'), 'tres');
  assert.equal(reemplazarTextoConTolerancia('uno dos', 'cuatro', 'tres'), 'uno dos');
  // The whole clause, or an amendment that names no text, still replaces or suppresses it all.
  assert.equal(aplicarEnmiendaAArticulos([clause('Uno  dos.')], amendment('supresion', 'Uno dos.'))[0].suprimido, true);
  assert.equal(aplicarEnmiendaAArticulos([clause('Uno.')], amendment('modificacion', '', 'Dos.'))[0].texto, 'Dos.');
  assert.equal(aplicarEnmiendaAArticulos([clause('Uno.')], amendment('adicion', '', 'Dos.'))[0].texto, 'Uno. Dos.');
  // Without a clause, the one that holds the text is found; when none does, nothing changes.
  const articulos = [clause('Uno.'), { ...clause('Dos $ tres.'), id: 'a2' }];
  assert.equal(aplicarEnmiendaAArticulos(articulos, amendment('modificacion', 'tres', "$'", { articuloId: null }))[1].texto, "Dos $ $'.");
  assert.equal(aplicarEnmiendaAArticulos(articulos, amendment('supresion', 'cuatro', '', { articuloId: null })), articulos);
});
