import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aplicarEnmiendaAArticulos, enmiendaDePropuesta, enmiendaLista } from './resolutionUtils.js';

const articulo = { id: 'art1', texto: 'same phrase\nthen same phrase.' };
const articulos = [articulo];
const inicio = articulo.texto.lastIndexOf('same phrase');
const seleccion = {
  articuloId: articulo.id,
  textoOriginal: 'same phrase',
  rangoTexto: { texto: articulo.texto, inicio, fin: inicio + 'same phrase'.length }
};

test('selected amendments affect only the selected occurrence and preserve line breaks', () => {
  const reemplazo = { ...seleccion, tipo: 'modificacion', textoPropuesto: 'new $& phrase' };
  const supresion = { ...seleccion, tipo: 'supresion' };
  const adicion = { ...seleccion, tipo: 'adicion', textoPropuesto: ', amended' };

  assert.equal(enmiendaLista(articulo, reemplazo), true);
  assert.equal(enmiendaLista({ ...articulo, id: 'art2' }, reemplazo), false);
  assert.equal(enmiendaLista(articulo, { ...reemplazo, textoPropuesto: seleccion.textoOriginal }), false);
  assert.equal(aplicarEnmiendaAArticulos(articulos, reemplazo)[0].texto, 'same phrase\nthen new $& phrase.');
  assert.equal(aplicarEnmiendaAArticulos(articulos, supresion)[0].texto, 'same phrase\nthen .');
  assert.equal(aplicarEnmiendaAArticulos(articulos, adicion)[0].texto, 'same phrase\nthen same phrase, amended.');
  const cursor = { ...adicion, rangoTexto: { ...seleccion.rangoTexto, inicio: 0, fin: 0 }, textoPropuesto: 'First: ' };
  assert.equal(aplicarEnmiendaAArticulos(articulos, cursor)[0].texto, 'First: same phrase\nthen same phrase.');
});

test('stale and invalid ranges leave the resolution unchanged', () => {
  const cambio = { ...seleccion, tipo: 'supresion' };
  const actualizados = [{ ...articulo, texto: 'Updated ' + articulo.texto }];
  assert.equal(aplicarEnmiendaAArticulos(actualizados, cambio), actualizados);
  assert.equal(aplicarEnmiendaAArticulos(articulos, { ...cambio, articuloId: 'missing' }), articulos);
  assert.equal(aplicarEnmiendaAArticulos(articulos, {
    ...cambio, rangoTexto: { ...seleccion.rangoTexto, fin: articulo.texto.length + 1 }
  }), articulos);
});

test('whole-clause deletion and existing unpositioned proposals still work', () => {
  const completa = {
    ...seleccion,
    tipo: 'supresion',
    rangoTexto: { texto: articulo.texto, inicio: 0, fin: articulo.texto.length }
  };
  assert.equal(aplicarEnmiendaAArticulos(articulos, completa)[0].suprimido, true);

  const anterior = { articuloId: articulo.id, tipo: 'modificacion', textoOriginal: 'same phrase', textoPropuesto: 'updated' };
  assert.equal(aplicarEnmiendaAArticulos(articulos, anterior)[0].texto, 'updated\nthen same phrase.');
  const nueva = { tipo: 'adicion', textoPropuesto: ' New clause ' };
  assert.equal(enmiendaLista(undefined, nueva), true);
  assert.equal(aplicarEnmiendaAArticulos(articulos, nueva)[1].texto, 'New clause');
});

test('a delegation finds its proposal among the amendments although the server gives it another id', () => {
  const propuesta = { id: 'prop_1', paisProponente: 'España', tipo: 'adicion', articuloId: null, textoPropuesto: 'y potable', timestamp: 1 };
  const admitida = { id: 'x9', paisProponente: 'España', tipo: 'adicion', articuloId: null, textoOriginal: '', textoPropuesto: 'y potable', justificacion: '', estado: 'pendiente' };
  assert.equal(enmiendaDePropuesta(propuesta, [{ ...admitida, paisProponente: 'Chile' }, admitida]), admitida);
  assert.equal(enmiendaDePropuesta(propuesta, [{ ...admitida, textoPropuesto: 'otra' }]), null);
  assert.equal(enmiendaDePropuesta(propuesta), null);
});
