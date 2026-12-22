import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  motivoSinAbstencion, resultadoEnvio, delegacionGuardada, guardarDelegacion, delegacionAlEntrar, delegacionTrasRespuesta, mensajeErrorSala,
  sesionGuardada, pantallaInicial, avisoDeConexion
} from './salaEnVivo.js';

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

const almacen = (inicial = {}) => {
  const datos = new Map(Object.entries(inicial));
  return { datos, getItem: k => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v), removeItem: k => datos.delete(k) };
};

test('on entering, only the delegation the server gives is shown', () => {
  assert.deepEqual(delegacionAlEntrar({ country: 'Chad' }, 'Peru'), { pais: 'Chad', pedir: '', olvidar: false });
  assert.deepEqual(delegacionAlEntrar({ country: null }, 'Peru'), { pais: '', pedir: 'Peru', olvidar: false },
    'the saved one is asked for, not shown');
  assert.deepEqual(delegacionAlEntrar({ country: null, countryMessage: 'La tiene otra persona' }, 'Peru'), { pais: '', pedir: '', olvidar: true });
  assert.deepEqual(delegacionAlEntrar({}, ''), { pais: '', pedir: '', olvidar: false });
});

test('a delegation the server refuses or gives to someone else is forgotten in this browser', () => {
  assert.equal(delegacionTrasRespuesta({ success: true, country: 'Chad' }), 'Chad');
  assert.equal(delegacionTrasRespuesta({ success: true, country: null }), '', 'released');
  assert.equal(delegacionTrasRespuesta({ success: false, country: null }), '', 'taken by someone else');
  assert.equal(delegacionTrasRespuesta({ success: false, country: 'Peru' }), 'Peru', 'refused a change: the confirmed one stays');
  assert.equal(delegacionTrasRespuesta({ success: false }), null, 'a lost connection decides nothing');

  const local = almacen();
  guardarDelegacion('mun-abc', 'Chad', local);
  assert.equal(delegacionGuardada('MUN-ABC', local), 'Chad', 'the room code may be typed in any case');
  guardarDelegacion('MUN-ABC', '', local);
  assert.equal(local.datos.size, 0, 'both copies go');
  assert.equal(delegacionGuardada('MUN-ABC', almacen({ openmun_last_country: 'null' })), '');
});

test('a delegation kept for its device is explained in the language of the interface', () => {
  assert.equal(mensajeErrorSala({ status: 409, error: 'Esa delegación se desconectó hace un momento y se guarda 5 minutos para su dispositivo. Si era…' }, k => k),
    'connection.errors.delegationHeld');
  assert.equal(mensajeErrorSala({ status: 403, message: 'Acceso denegado' }, k => k), 'connection.errors.forbidden');
});

test('reloading Secretariat or Staff keeps the screen while the tab holds that role\'s session', () => {
  const acceso = { socketSession: (comite, conf, rol) => (comite === 'mun-abc' && conf === 'conf' && rol === 'staff' ? { token: 't' } : null) };
  const tiene = room => rol => Boolean(sesionGuardada(acceso, room, rol, 'conf'));
  assert.equal(pantallaInicial({ mode: 'staff', room: 'MUN-ABC' }, tiene('MUN-ABC')), 'staff');
  assert.equal(pantallaInicial({ mode: 'secretariat', room: 'MUN-ABC' }, tiene('MUN-ABC')), 'join', 'another role\'s session does not count');
  assert.equal(pantallaInicial({ mode: 'staff', room: 'MUN-XYZ' }, tiene('MUN-XYZ')), 'join', 'nor another room\'s');
  assert.equal(pantallaInicial({ mode: 'staff', room: null }, tiene(null)), 'join');
  assert.equal(pantallaInicial({ mode: 'staff', local: true }, () => false), 'staff', 'the tab the Mesa opens');
  assert.equal(pantallaInicial({ mode: 'delegate', room: 'MUN-ABC' }, () => false), 'delegate');
  assert.equal(pantallaInicial({ mode: null, room: 'MUN-ABC' }, () => false), 'join');
  assert.equal(pantallaInicial({}, () => false), 'chair');
  assert.equal(sesionGuardada(null, 'MUN-ABC', 'staff'), null, 'without a server');
});

test('being out of the room is said on every screen that would otherwise look normal', () => {
  const aviso = datos => avisoDeConexion({ sesionTerminada: null, mesaEnSala: false, ...datos });
  for (const viewMode of ['secretariat', 'staff', 'backroom']) assert.equal(aviso({ status: 'error', viewMode }), 'fuera');
  assert.equal(aviso({ status: 'error', viewMode: 'chair', mesaEnSala: true }), 'fuera');
  assert.equal(aviso({ status: 'error', viewMode: 'chair' }), null, 'a Mesa that never got in is told where it pressed the button');
  assert.equal(aviso({ status: 'error', viewMode: 'join' }), null, 'the form says it');
  assert.equal(aviso({ status: 'reconnecting', viewMode: 'delegate' }), 'reconectando');
  assert.equal(aviso({ status: 'disconnected', viewMode: 'chair', sesionTerminada: { mesa: true } }), 'sesion');
  assert.equal(aviso({ status: 'connected', viewMode: 'staff' }), null);
});
