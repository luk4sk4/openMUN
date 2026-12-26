import test from 'node:test';
import assert from 'node:assert/strict';
import { elegirIdioma } from './elegir.js';

test('the page opens in the language chosen, or in the first one of the browser that it speaks', () => {
  const pick = (saved, ...languages) => elegirIdioma(['es', 'en'], saved, { languages });
  assert.equal(pick(null, 'en-GB', 'es'), 'en');
  assert.equal(pick(null, 'es-MX', 'en'), 'es');
  assert.equal(pick(null, 'fr-FR', 'en-US'), 'en');
  assert.equal(pick(null, 'pt-BR'), 'es');
  assert.equal(pick('es', 'en-US'), 'es', 'what somebody chose here wins');
  assert.equal(pick('xx', 'en-US'), 'en');
  assert.equal(elegirIdioma(['es', 'en'], null, undefined), 'es');
  assert.equal(elegirIdioma(['es', 'en'], null, { languages: ['en-US'], userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }), 'es');
});
