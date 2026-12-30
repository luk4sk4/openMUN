import test from 'node:test';
import assert from 'node:assert/strict';
import { claveHoja, puntuacionInicial } from '../../backend/luax/src/shared/puntuacion.mjs';
import { contarPuntuacion } from './contarPuntuacion.js';
import { calcularPuntuacion } from './puntuacion.js';
import { imprimible, puntuacionPDF } from './puntuacionPdf.js';

const t = (key, values) => key + (values ? ' ' + Object.values(values).join(' ') : '');
const text = buffer => Buffer.from(buffer).toString('latin1');

test('names the PDF fonts cannot draw lose the accent, never the whole line', () => {
  assert.equal(imprimible('Côte d’Ivoire · España — 7,5 €'), 'Côte d’Ivoire · España — 7,5 €');
  assert.equal(imprimible('Muş, Łódź, Đà Nẵng'), 'Mus, Lódz, Dà Nang');
  assert.equal(imprimible('日本 🇪🇸'), '?? ??');
  assert.equal(imprimible(null), '');
});

test('the PDF has a summary and a sheet per delegation; the comments one has neither scores nor who has none', async () => {
  const paises = [{ id: 'a', nombre: '=1+1' }, { id: 'b', nombre: 'Kenia' }];
  const puntuacion = { ...puntuacionInicial(), hojas: { [claveHoja('a', 'm000000000001')]: { d: 'a', a: 'm000000000001', s: [{ s: 0, v: [['ora', 8]], c: 'Muy bien' }] } } };
  const calculo = calcularPuntuacion({ paises, puntuacion });
  const all = text(await puntuacionPDF(calculo, { t, comite: 'Consejo', idioma: 'es' }));
  assert.match(all, /^%PDF-/);
  assert.equal(all.match(/\/Type \/Page\b/g).length, 3);
  assert.match(all, /=1\+1/);
  const comments = text(await puntuacionPDF(calculo, { t, soloComentarios: true }));
  assert.equal(comments.match(/\/Type \/Page\b/g).length, 1);
  assert.match(comments, /Muy bien/);
  assert.doesNotMatch(comments, /Kenia|confidential|8,00/);
});

test('what a load would replace: scores, comments and ticks, and nothing when there is no scoring', () => {
  assert.deepEqual(contarPuntuacion(null), { notas: 0, ticks: 0, total: 0 });
  const p = { hojas: { x: { s: [{ v: [['ora', 8], ['dip', 5]], c: 'Bien' }, { v: [] }] } }, marcas: { m: {}, n: {} } };
  assert.deepEqual(contarPuntuacion(p), { notas: 3, ticks: 2, total: 5 });
});
