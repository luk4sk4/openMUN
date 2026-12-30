import test from 'node:test';
import assert from 'node:assert/strict';
import { codigoSugerido, LARGO_CODIGO } from './codigoConferencia.js';
import { conferenciaDeRuta } from './router.js';

test('a long conference name is suggested as its initials, never cut in the middle', () => {
  assert.equal(codigoSugerido('México MUN'), 'mexicomun');
  assert.equal(codigoSugerido('Harvard National MUN 2026'), 'hnmun2026');
  assert.equal(codigoSugerido('Simulación Escolar de Naciones Unidas 2027'), 'sednu2027');
  assert.equal(codigoSugerido('  '), '');
  assert.ok(codigoSugerido('A B C D E F G H I J K L M N O P Q R S T').length <= LARGO_CODIGO);
});

test('openmun.app/conf/<id> is the address of that conference, and nothing else is', () => {
  assert.equal(conferenciaDeRuta('/conf/HMUN2026'), 'hmun2026');
  assert.equal(conferenciaDeRuta('/conf/h-mun_1/'), 'h-mun_1');
  for (const ruta of ['/', '/conf', '/conf/', '/conf/a/b', '/conf/<b>', '/privacy', '/conference/x']) assert.equal(conferenciaDeRuta(ruta), '', ruta);
});
