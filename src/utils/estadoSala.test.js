import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minutosSegundos, puestoEnCola, resumenSala } from './estadoSala.js';

const paises = [{ id: 1, nombre: 'Francia', estatus: 'Presente' }, { id: 2, nombre: 'China', estatus: 'Presente y Votando' }, { id: 3, nombre: 'Chile', estatus: 'Ausente' }];
const base = { nombreComite: 'CS', paises, agendaSesion: { temaActual: 'Agua' }, oradoresCola: [{ nombre: 'Francia' }, 'China'], oradoresCaucus: [{ nombre: 'Chile' }] };

test('the room shows the clock that runs or, when none does, the debate in progress', () => {
  assert.deepEqual([resumenSala(base).modo, resumenSala(base).orador.nombre, resumenSala(base).tema], ['GSL', 'Francia', 'Agua']);
  const caucus = resumenSala({ ...base, caucusActivo: { activo: true, tema: 'Pozos' } });
  assert.deepEqual([caucus.modo, caucus.orador.nombre, caucus.tema], ['CAUCUS', 'Chile', 'Pozos']);
  assert.equal(resumenSala({ ...base, caucusActivo: { activo: true }, relojDebateState: { corriendo: true, modo: 'GSL' } }).modo, 'GSL');
});

test('scene, quorum and vote', () => {
  assert.deepEqual([resumenSala(base).presentes, resumenSala(base).total, resumenSala(base).escena], [2, 3, 'debate']);
  assert.equal(resumenSala({ ...base, tipoSesion: 'receso' }).escena, 'receso');
  // Voting without a question on the table still shows the debate.
  assert.equal(resumenSala({ ...base, tipoSesion: 'votacion', votacionSesion: { asunto: '' } }).escena, 'debate');
  const voto = resumenSala({ ...base, tipoSesion: 'votacion', votacionSesion: { asunto: 'A/1', votos: { 1: 'favor', 2: 'favor' } } });
  assert.deepEqual([voto.escena, voto.votacion.favor, voto.votacion.estado], ['votacion', 2, 'aprobada']);
});

test('the vote says who is being called, and its result stays a moment after closing', () => {
  const sesion = { asunto: 'A/1', votos: {}, pase: { ronda: 1, indice: 1, pasados: [], terminado: false } };
  const sala = s => resumenSala({ ...base, tipoSesion: 'votacion', votacionSesion: { ...sesion, ...s } }).votacion.enTurno?.nombre;
  assert.deepEqual([sala({}), sala({ pase: { ...sesion.pase, indice: 9 } }), sala({ pase: null }), sala({ cerrada: { estado: 'aprobada' } })], ['Francia', 'Francia', undefined, undefined]);
  const cerrada = { ...base, tipoSesion: 'formal', votacionSesion: { ...sesion, votos: { 1: 'favor' }, cerrada: { estado: 'aprobada' } } };
  assert.deepEqual([resumenSala(cerrada).escena, resumenSala(cerrada, true).escena, resumenSala(cerrada, true).votacion.estado], ['debate', 'votacion', 'rechazada']);
});

test('an empty or missing state shows an empty room', () => {
  for (const state of [undefined, null, {}, { paises: null, oradoresCola: 'x' }]) {
    const r = resumenSala(state);
    assert.deepEqual([r.escena, r.orador, r.total, r.votacion], ['debate', null, 0, null]);
  }
});

test('place in the queue, whatever the case', () => {
  const { cola } = resumenSala(base);
  assert.deepEqual(['francia ', 'China', 'Chile', '', null].map(p => puestoEnCola(cola, p)), [0, 1, null, null, null]);
});

test('minutes and seconds, overtime included', () => {
  assert.deepEqual([65, 0, -5, 3600].map(minutosSegundos), ['01:05', '00:00', '-00:05', '60:00']);
});
