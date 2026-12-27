// Decisiones de la sala en vivo que toman las pantallas, sin React: así se pueden probar solas.
import { mensajeErrorServidor } from './mensajesServidor.js';
import { esSustantiva, puedeAbstenerse } from './votacion.js';

// Por qué esta delegación no puede abstenerse en la votación abierta (clave de traducción), o null.
export function motivoSinAbstencion(pais, votacionSesion) {
  if (puedeAbstenerse(pais, votacionSesion)) return null;
  if (votacionSesion?.sinAbstencion === true) return 'voting.noAbstentionsHere';
  return esSustantiva(votacionSesion)
    ? 'ui.presentAndVotingCannotAbstain2'
    : 'ui.proceduralVoteAbstentionsAreNotAllowed';
}

// Qué pasó con lo que una delegación envió: 'enviado', 'sin-conexion' (no salió de aquí) o
// 'rechazado' (el servidor dijo que no, y su motivo ya se mostró).
export function resultadoEnvio(enviado, conectado) {
  if (enviado) return 'enviado';
  return conectado ? 'rechazado' : 'sin-conexion';
}

// ── La delegación de esta persona ──
// Este navegador recuerda la última que el servidor confirmó en cada sala, para volver a pedirla.
// Nunca la da por buena: solo se muestra la que confirma el servidor.
const paisValido = c => typeof c === 'string' && !['', 'null', 'undefined'].includes(c.trim());
const claveDelegacion = sala => `openmun_country_${String(sala || '').trim().toUpperCase()}`;

export function delegacionGuardada(sala, almacen = localStorage) {
  const guardada = [sala && almacen.getItem(claveDelegacion(sala)), almacen.getItem('openmun_last_country')].find(paisValido);
  return guardada ? guardada.trim() : '';
}

export function guardarDelegacion(sala, pais, almacen = localStorage) {
  if (!paisValido(pais)) {
    almacen.removeItem('openmun_last_country');
    if (sala) almacen.removeItem(claveDelegacion(sala));
    return;
  }
  almacen.setItem('openmun_last_country', pais.trim());
  if (sala) almacen.setItem(claveDelegacion(sala), pais.trim());
}

// Al entrar: { pais } es la delegación que se muestra (la que da el servidor, o ninguna), pedir la que
// hay que volver a pedirle y olvidar dice si la guardada ya no vale (la tiene otra persona).
export function delegacionAlEntrar({ country, countryMessage } = {}, guardada = '') {
  if (paisValido(country)) return { pais: country.trim(), pedir: '', olvidar: false };
  if (countryMessage) return { pais: '', pedir: '', olvidar: true };
  return { pais: '', pedir: guardada, olvidar: false };
}

// Tras una respuesta del servidor sobre la delegación: la que queda ('' si ninguna) o null si no
// cambia nada (el servidor no llegó a decidir).
export function delegacionTrasRespuesta({ success, country } = {}) {
  if (success) return paisValido(country) ? country.trim() : '';
  if (country === undefined) return null;
  return paisValido(country) ? country.trim() : '';
}

// Los mensajes del servidor que solo aparecen en la sala; el resto, como en toda la aplicación.
export function mensajeErrorSala(error, t, contexto) {
  if (/se guarda 5 minutos para su dispositivo/i.test(error?.message || error?.error || '')) return t('connection.errors.delegationHeld');
  return mensajeErrorServidor(error, t, contexto);
}

// La sesión de este rol que la pestaña aún tiene en esa sala (al recargar), o null: con ella se vuelve
// a entrar sin pedir la contraseña. acceso: luaxAccess.
export function sesionGuardada(acceso, sala, rol, conferenciaId = null) {
  const comite = String(sala || '').trim().toLowerCase();
  return (comite && acceso?.socketSession(comite, conferenciaId, rol)) || null;
}

// La pantalla con la que se abre un enlace (?mode=…&room=…&local=true), o 'chair'.
export function pantallaInicial({ mode, room, local }, tieneSesion) {
  if (['delegate', 'backroom', 'join'].includes(mode)) return mode;
  // Secretaría y Staff piden su contraseña, salvo en la pestaña que abre la Mesa o al recargar la suya.
  if (['secretariat', 'staff'].includes(mode)) return local || tieneSesion(mode) ? mode : 'join';
  return room ? 'join' : 'chair';
}

// Qué dice la barra de conexión: null (nada), 'sesion' (la de Mesa terminó), 'reconectando' o 'fuera'
// (no se pudo entrar o volver a entrar). La pantalla de entrada y la de las delegaciones ya explican
// ellas mismas que no se pudo entrar.
export function avisoDeConexion({ status, viewMode, sesionTerminada, mesaEnSala }) {
  if (sesionTerminada?.mesa && status !== 'connected') return 'sesion';
  if (status === 'reconnecting') return 'reconectando';
  if (status === 'error' && (['secretariat', 'staff', 'backroom'].includes(viewMode) || (viewMode === 'chair' && mesaEnSala))) return 'fuera';
  return null;
}
