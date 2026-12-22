import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mensajeErrorServidor } from './mensajesServidor.js';

const textos = lang => JSON.parse(readFileSync(new URL(`../languages/${lang}.json`, import.meta.url)));
const t = dict => key => key.split('.').reduce((o, k) => o?.[k], dict);
const servidor = readFileSync(new URL('../../backend/luax/src/realtime/handlers/committee.js', import.meta.url), 'utf8');

test('every reason the server gives a delegate for a refusal is shown in the interface language', () => {
  const es = textos('es'), en = textos('en');
  const motivos = [...servidor.matchAll(/throw httpError\(409,([\s\S]*?)\);/g)].flatMap(m => [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]))
    .filter(texto => /delegación|votación|bandeja/i.test(texto) && !/Vuelve a entrar|dispositivo/i.test(texto));
  assert.ok(motivos.length >= 5, 'the reasons are read from the server code');
  for (const message of motivos) {
    const error = { status: 409, message };
    assert.notEqual(mensajeErrorServidor(error, t(en)), message, message);
    assert.ok(mensajeErrorServidor(error, t(en)) && mensajeErrorServidor(error, t(es)), message);
  }
});
