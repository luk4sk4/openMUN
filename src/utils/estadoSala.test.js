import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cuentaAtras, haEmpezado, minutosSegundos, puestoEnCola, resumenSala, sinTurnos } from './estadoSala.js';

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

test('a caucus without turns counts the total, and has no speaker nor queue', () => {
  const reloj = { segundosRestantes: 1, tiempoOradorSeg: 2, tiempoTotalSeg: 3 };
  const cases = [[{ tipo: 'Caucus Moderado', tiempoOrador: 45 }, 2], [{ tipo: 'Tour de Table', tiempoOrador: 60 }, 2], [{ tipo: 'Caucus No Moderado' }, 3],
    [{ tipo: 'Consulta General (abierta)' }, 3], [{ tipo: 'Foto', personalizada: true, tiempoOrador: 0 }, 3], [{ tipo: 'Ronda', personalizada: true, tiempoOrador: 30 }, 2]];
  for (const [caucus, seconds] of cases) {
    assert.equal(cuentaAtras('CAUCUS', caucus, reloj), seconds, caucus.tipo);
    const sala = resumenSala({ ...base, caucusActivo: { ...caucus, activo: true } });
    assert.deepEqual([sala.libre, sala.orador?.nombre], sinTurnos(caucus) ? [true, undefined] : [false, 'Chile'], caucus.tipo);
  }
  assert.equal(cuentaAtras('GSL', { tipo: 'Caucus No Moderado' }, reloj), 1);
  assert.equal(sinTurnos(null), false);
});

test('the place in a list as the committee stores it: names or objects, or no list yet', () => {
  const cola = [{ nombre: 'Chile' }, 'España', { nombre: 'Kenia' }, { nombre: 'España' }];
  assert.deepEqual(['chile', ' España ', 'Kenia', 'Francia', undefined, ''].map(pais => puestoEnCola(cola, pais)), [0, 1, 2, null, null, null]);
  assert.equal(puestoEnCola(undefined, 'Chile'), null);
});

test('the first of a list has the floor when their clock starts, not before', () => {
  const orador = { nombre: 'Francia' };
  const parado = { modo: 'GSL', corriendo: false, tiempoInicial: 60, segundosRestantes: 60, timestamp: 1 };
  assert.equal(haEmpezado(parado, 'GSL', orador), false);
  assert.equal(haEmpezado({ ...parado, corriendo: true }, 'GSL', orador), true);
  assert.equal(haEmpezado({ ...parado, segundosRestantes: 41 }, 'GSL', orador), true, 'paused halfway');
  assert.equal(haEmpezado({ ...parado, corriendo: true }, 'CAUCUS', orador), false, 'the other list');
  assert.equal(haEmpezado({ ...parado, corriendo: true }, 'GSL', undefined), false);
  assert.equal(haEmpezado({ ...parado, segundosRestantes: 20 }, 'GSL', { ...orador, tiempoCedido: 20 }), false, 'given 20 seconds, none used');
});

test('the room sees the debate on a point of the agenda while somebody speaks in it or it is voted', () => {
  const con = debate => resumenSala({ ...base, agendaSesion: { temasPropuestos: [{ id: 'a', titulo: 'Agua' }, { id: 'b', titulo: 'Paz', debate }] } });
  const turnos = [{ id: 't1', nombre: 'Francia', postura: 'favor' }];
  assert.equal(con(undefined).escena, 'debate');
  assert.equal(con({ fase: 'debate', turnos, turnoActivo: null }).escena, 'debate', 'nobody has the floor yet');
  const hablando = con({ fase: 'debate', turnos, turnoActivo: 't1', reloj: { restante: 60, fin: null } });
  assert.deepEqual([hablando.escena, hablando.agenda.titulo, hablando.agenda.orador.nombre], ['agenda', 'Paz', 'Francia']);
  const votando = con({ fase: 'votacion', turnos, turnoActivo: null, favor: 1, contra: 0 });
  assert.deepEqual([votando.escena, votando.agenda.orador, votando.agenda.favor], ['agenda', null, 1]);
  assert.equal(con({ fase: 'resultado', turnos, turnoActivo: null }).escena, 'debate');
});
