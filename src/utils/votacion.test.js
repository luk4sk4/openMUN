import test from 'node:test';
import assert from 'node:assert/strict';
import { avanzarPaseLista, delegacionParaMano, listaPaseLista, PASE_INICIAL } from './votacion.js';

const sala = [
  { id: 'us', nombre: 'Estados Unidos', estatus: 'Presente y Votando', veto: true },
  { id: 'es', nombre: 'España', estatus: 'Presente' },
  { id: 'cl', nombre: 'Chile', estatus: 'Presente' }
];

test('roll call: those who pass are called again, once, in a list that does not move', () => {
  const votos = { cl: ['pasar', 'favor'], es: ['contra'], us: ['pasar', 'contra'] };
  const llamados = [];
  let pase = PASE_INICIAL;
  while (!pase.terminado) {
    const lista = listaPaseLista(sala, pase);
    const pais = lista[pase.indice];
    llamados.push(`${pase.ronda}${pais.id}`);
    pase = avanzarPaseLista(pase, pais.id, votos[pais.id].shift(), lista.length);
  }
  assert.deepEqual(llamados, ['1cl', '1es', '1us', '2cl', '2us']);
});

test('roll call: the only country that passed, called last, still gets its second round', () => {
  assert.deepEqual(avanzarPaseLista({ ...PASE_INICIAL, indice: 2 }, 'us', 'pasar', 3), { ronda: 2, indice: 0, pasados: ['us'], terminado: false });
  assert.equal(avanzarPaseLista({ ...PASE_INICIAL, indice: 2 }, 'us', 'favor', 3).terminado, true, 'nobody passed: it ends after one round');
});

test('show of hands: one more hand never changes a vote already cast', () => {
  const sesion = votos => ({ tipoVotacion: 'substantive', votos });
  assert.equal(delegacionParaMano(sala, sesion({ us: 'favor' }), 'contra').id, 'es');
  assert.equal(delegacionParaMano(sala, sesion({ us: 'favor', es: 'contra', cl: 'favor' }), 'contra'), null);
  assert.equal(delegacionParaMano(sala, sesion({}), 'contra').id, 'es', 'a raised hand does not use a veto while others are left');
  assert.equal(delegacionParaMano(sala, sesion({ es: 'favor', cl: 'favor' }), 'contra').id, 'us');
  assert.equal(delegacionParaMano(sala, sesion({ es: 'favor', cl: 'favor' }), 'abstencion'), null, 'present and voting cannot abstain');
});
