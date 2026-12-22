// Decisiones de la sala en vivo que toman las pantallas, sin React: así se pueden probar solas.
import { puedeAbstenerse } from './votacion.js';

// Por qué esta delegación no puede abstenerse en la votación abierta (clave de traducción), o null.
export function motivoSinAbstencion(pais, votacionSesion) {
  if (puedeAbstenerse(pais, votacionSesion)) return null;
  return votacionSesion?.tipoVotacion === 'substantive'
    ? 'ui.presentAndVotingCannotAbstain2'
    : 'ui.proceduralVoteAbstentionsAreNotAllowed';
}

// Qué pasó con lo que una delegación envió: 'enviado', 'sin-conexion' (no salió de aquí) o
// 'rechazado' (el servidor dijo que no, y su motivo ya se mostró).
export function resultadoEnvio(enviado, conectado) {
  if (enviado) return 'enviado';
  return conectado ? 'rechazado' : 'sin-conexion';
}
