import test from 'node:test';
import assert from 'node:assert/strict';
import { leerCSV } from './csv.js';

test('an apostrophe is part of the name, not a quote', () => {
  assert.deepEqual(leerCSV("País,Delegado\nCôte d'Ivoire,Ana\nChile,Seán O'Brien\nPerú,Eva\n"),
    [['País', 'Delegado'], ["Côte d'Ivoire", 'Ana'], ['Chile', "Seán O'Brien"], ['Perú', 'Eva']]);
});

test('quoted cells keep separators, quotes and line breaks; blank lines and the BOM go away', () => {
  assert.deepEqual(leerCSV('\uFEFF"Korea, Republic of";"the ""South"""\r\n\r\n"two\nlines";5" pipe', ';'),
    [['Korea, Republic of', 'the "South"'], ['two\nlines', '5" pipe']]);
  assert.deepEqual(leerCSV('a\t\tb', '\t'), [['a', '', 'b']]);
  assert.deepEqual(leerCSV(''), []);
});
