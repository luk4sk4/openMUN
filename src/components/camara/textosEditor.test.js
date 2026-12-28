import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXTOS, textosEditor } from './textosEditor.js';
import { DISPOSICIONES } from '../../../backend/luax/src/shared/camara.mjs';
import { CLASES_MAYORIA } from '../../utils/camaraPropia.js';

const huecos = texto => [...texto.matchAll(/\{\{(\w+)\}\}/g)].map(m => m[1]).sort();

test('the editor says the same in Spanish and in English', () => {
  assert.deepEqual(Object.keys(TEXTOS.en).sort(), Object.keys(TEXTOS.es).sort());
  for (const [clave, texto] of Object.entries(TEXTOS.es)) assert.deepEqual(huecos(TEXTOS.en[clave]), huecos(texto), clave);
  assert.equal(textosEditor('en-GB')('total_grupos', { total: 513, n: 20 }), '513 seats in 20 groups');
});

test('every text the editor asks for exists, and none is left over', () => {
  const codigo = ['./EditorCamara.jsx', './piezasEditor.jsx', '../../utils/camaraPropia.js'].map(ruta => readFileSync(new URL(ruta, import.meta.url), 'utf8')).join('\n');
  for (const [, clave] of codigo.matchAll(/\btx\('(\w+)'/g)) assert.ok(clave in TEXTOS.es, clave);
  const calculadas = ['detenido', 'fuera', ...DISPOSICIONES, ...CLASES_MAYORIA.flatMap(c => [`clase_${c}`, `nombre_${c}`])];
  for (const clave of calculadas) assert.ok(clave in TEXTOS.es, clave);
  assert.deepEqual(Object.keys(TEXTOS.es).filter(clave => !calculadas.includes(clave) && !codigo.includes(`'${clave}'`)), []);
});
