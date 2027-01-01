import assert from 'node:assert/strict';
import { test } from 'node:test';
import { posicionEnPase } from './usePaseAsistencia.js';

const lista = ['Argelia', 'España', 'Ñandú', 'Omán', 'Zambia'].map((nombre, i) => ({ id: `p${i}`, nombre }));
test('the roll call follows the delegation, whatever number it has now', () => {
  assert.equal(posicionEnPase(lista, { id: 'p1', nombre: 'España' }), 1);
  assert.equal(posicionEnPase([{ id: 'n', nombre: 'Bolivia' }, ...lista], { id: 'p1', nombre: 'España' }), 2);
  assert.equal(posicionEnPase(lista, { id: 'p1', nombre: 'España (renombrada)' }), 1);
});
test('a delegation that left gives way to the next one in Spanish order, and after the last one it is over', () => {
  assert.equal(posicionEnPase(lista, { id: 'x', nombre: 'Estonia' }), 2);
  assert.equal(posicionEnPase(lista, { id: 'x', nombre: 'Omán' }), 4);
  assert.equal(posicionEnPase(lista, { id: 'x', nombre: 'Zimbabue' }), 5);
  assert.equal(posicionEnPase([], { id: 'x', nombre: 'Chile' }), 0);
});
