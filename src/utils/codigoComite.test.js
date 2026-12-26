import test from 'node:test';
import assert from 'node:assert/strict';
import { codigoComite } from './codigoComite.js';

test('a committee code can be said aloud: words, or initials when the name is long', () => {
  assert.equal(codigoComite('MIMUN', 'Consejo de Seguridad'), 'mimun-consejo-seguridad');
  assert.equal(codigoComite('mimun', 'Organización Mundial de la Salud'), 'mimun-oms');
  assert.equal(codigoComite('mimun', 'United Nations Office on Drugs and Crime'), 'mimun-unodc');
  assert.equal(codigoComite('mimun', 'ACNUR'), 'mimun-acnur');
});

test('two committees never share a code, and any name gives a valid one', () => {
  assert.equal(codigoComite('m', 'OMS', ['m-oms']), 'm-oms-2');
  assert.equal(codigoComite('m', 'OMS', ['m-oms', 'm-oms-2']), 'm-oms-3');
  for (const nombre of ['联合国', '', '   ', 'x'.repeat(300), 'Aaaaaaaaaaaaaaaaaaaaaa Bbbbbbbbbbbbbbbb', '💧', 'De la'])
    assert.match(codigoComite('c'.repeat(64), nombre, []), /^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$/);
});
