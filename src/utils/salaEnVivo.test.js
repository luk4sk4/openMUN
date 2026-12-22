import assert from 'node:assert/strict';
import { test } from 'node:test';
import { motivoSinAbstencion, resultadoEnvio } from './salaEnVivo.js';

test('a delegation may abstain only in a substantive vote and when not present and voting', () => {
  const presente = { nombre: 'Chad', estatus: 'Presente' };
  const votando = { nombre: 'Peru', estatus: 'Presente y Votando' };
  assert.equal(motivoSinAbstencion(presente, { tipoVotacion: 'substantive' }), null);
  assert.equal(motivoSinAbstencion(votando, { tipoVotacion: 'substantive' }), 'ui.presentAndVotingCannotAbstain2');
  assert.equal(motivoSinAbstencion(presente, { tipoVotacion: 'procedural' }), 'ui.proceduralVoteAbstentionsAreNotAllowed');
  assert.equal(motivoSinAbstencion(presente, {}), 'ui.proceduralVoteAbstentionsAreNotAllowed', 'a vote is procedural until the Mesa says otherwise');
});

test('an amendment the server refused is not reported as a lost connection', () => {
  assert.equal(resultadoEnvio(true, true), 'enviado');
  assert.equal(resultadoEnvio(false, true), 'rechazado');
  assert.equal(resultadoEnvio(false, false), 'sin-conexion');
});
