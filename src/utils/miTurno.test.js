import assert from 'node:assert/strict';
import { test } from 'node:test';
import { puestoEnLista } from './miTurno.js';

test('the place of a delegation in a speakers list', () => {
  const cola = [{ nombre: 'Chile' }, 'España', { nombre: 'Kenia' }, { nombre: 'España' }];
  assert.equal(puestoEnLista(cola, 'chile'), 0);
  assert.equal(puestoEnLista(cola, ' España '), 1, 'the first of its turns');
  assert.equal(puestoEnLista(cola, 'Kenia'), 2);
  assert.equal(puestoEnLista(cola, 'Francia'), null);
  for (const nada of [undefined, null, '']) assert.equal(puestoEnLista(cola, nada), null);
  assert.equal(puestoEnLista(undefined, 'Chile'), null);
});
