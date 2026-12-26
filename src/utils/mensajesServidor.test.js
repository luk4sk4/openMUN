import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mensajeErrorServidor } from './mensajesServidor.js';

const textos = lang => JSON.parse(readFileSync(new URL(`../languages/${lang}.json`, import.meta.url)));
const t = dict => key => key.split('.').reduce((o, k) => o?.[k], dict);
const servidor = readFileSync(new URL('../../backend/luax/src/realtime/handlers/committee.js', import.meta.url), 'utf8');

test('entering without the PIN the conference asks for says so, in the interface language', () => {
  const rutas = readFileSync(new URL('../../backend/luax/src/routes/index.js', import.meta.url), 'utf8');
  for (const [message, key] of [['Esta conferencia pide un PIN de acceso', 'accessPinNeeded'], ['Falta la contraseña de este rol', 'rolePasswordNeeded']]) {
    assert.ok(rutas.includes(message), 'as the server says it');
    for (const lang of ['es', 'en']) assert.equal(mensajeErrorServidor({ status: 400, message }, t(textos(lang)), 'join'), textos(lang).connection.errors[key]);
  }
});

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
