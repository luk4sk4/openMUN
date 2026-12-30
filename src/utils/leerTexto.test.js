import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodificarTexto } from './leerTexto.js';

const LINE = 'delegado,Íñigo Peña,Organización,España';

test('a sheet keeps its accents, whichever way the spreadsheet saved it', () => {
  const utf8 = new TextEncoder().encode(LINE);
  assert.equal(decodificarTexto(utf8), LINE);
  assert.equal(decodificarTexto(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8])), LINE);
  assert.equal(decodificarTexto(Uint8Array.from(LINE, letter => letter.charCodeAt(0))), LINE);
});
