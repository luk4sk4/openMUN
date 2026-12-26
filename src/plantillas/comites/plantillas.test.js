import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const carpeta = new URL('./', import.meta.url);
const plantillas = readdirSync(carpeta).filter(f => f.endsWith('.json')).map(f => [f, JSON.parse(readFileSync(new URL(f, carpeta), 'utf8'))]);

test('only the Security Council and the Cold War cabinet have a veto: no other template gives it', () => {
  const conVeto = plantillas.filter(([, p]) => p.paises.some(pais => pais.veto)).map(([f]) => f).sort();
  assert.deepEqual(conVeto, ['crisis.json', 'security_council.json']);
  for (const [f, p] of plantillas) if (conVeto.includes(f)) assert.equal(p.paises.filter(pais => pais.veto).length, 5, f);
});

test('no template has a country twice', () => {
  for (const [f, { paises }] of plantillas) assert.equal(new Set(paises.map(p => p.nombre.toLowerCase())).size, paises.length, f);
});
