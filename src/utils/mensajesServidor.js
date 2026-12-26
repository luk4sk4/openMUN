import { MOTIVOS_PUNTUACION } from '../../backend/luax/src/shared/puntuacion.mjs';

// Mensajes claros para los errores del servidor de OpenMUN. El servidor responde con un estado
// (401, 403, 429…) y un texto técnico en español; aquí se convierten en algo que cualquier
// persona entiende y que dice qué hacer, en el idioma de la interfaz.
//   contexto 'join': entrar en una sala con código y contraseña.
//   contexto 'chair': iniciar la sala como Mesa.
// Motivos por los que el servidor rechaza lo que envía una delegación.
const MOTIVOS = [
  [/votación procedimental no hay abstenciones/i, 'connection.errors.noProceduralAbstention'],
  [/presente y votando.*no puede abstenerse/i, 'connection.errors.presentAndVoting'],
  [/figura como ausente/i, 'connection.errors.markedAbsent'],
  [/votación cambió mientras votabas/i, 'connection.errors.voteChanged'],
  [/ya ha cerrado esta votación/i, 'connection.errors.voteClosed'],
  [/votación a mano alzada/i, 'voting.byHands'],
  [/delegación es observadora/i, 'voting.observerNoVote'],
  [/ya no está en la lista del comité/i, 'connection.errors.delegationGone'],
  [/documento de esta delegación acaba de cambiar/i, 'documents.position.changedMeanwhile'],
  [/no admite cambios en sus firmas/i, 'documents.endorsements.approvedMeanwhile'],
  [/bandeja de la Mesa está llena/i, 'connection.errors.trayFull'],
  [/demasiadas (enmiendas|propuestas) pendientes/i, 'connection.errors.tooManyPending'],
  [/ya no se puede deshacer/i, 'undo.gone'],
  [/no queda nada que deshacer/i, 'undo.changed'],
  [/movió el reloj mientras no tenías conexión/i, 'connection.errors.clockMoved'],
  [/pide un PIN de acceso/i, 'connection.errors.accessPinNeeded'],
  [/falta la contraseña de este rol/i, 'connection.errors.rolePasswordNeeded'],
  [/texto es demasiado largo/i, 'connection.errors.textTooLong']
];
const MOTIVOS_DE_PUNTUAR = new Map(Object.entries(MOTIVOS_PUNTUACION).map(([motivo, texto]) => [texto, 'scoring.errors.' + motivo]));
const SIN_RED = /Failed to fetch|NetworkError|Load failed|Sin conexión con el servidor|timed out|Tiempo de conexión agotado|Servicio no disponible/i;

export function mensajeErrorServidor(error, t, contexto = 'general') {
  const status = typeof error === 'object' ? error?.status : undefined;
  const texto = typeof error === 'string' ? error : (error?.message || error?.error || '');
  if (/Delegación ocupada|ya está conectada en otro dispositivo/i.test(texto)) return t('connection.errors.delegationTaken');
  if (/Delegación asignada a un perfil|tiene código personal/i.test(texto)) return t('connection.errors.delegationHasProfile');
  if (MOTIVOS_DE_PUNTUAR.has(texto)) return t(MOTIVOS_DE_PUNTUAR.get(texto));
  const motivo = MOTIVOS.find(([patron]) => patron.test(texto));
  if (motivo) return t(motivo[1]);
  if (status === 429 || /Demasiados intentos/i.test(texto)) return t('connection.errors.tooMany');
  // El servidor escribe para quien usa la app sus 503 concretos (sesiones llenas, no se pudo guardar).
  if (status === 503 && texto && !SIN_RED.test(texto)) return texto;
  if (status === 503 || SIN_RED.test(texto)) return t('connection.errors.network');
  if (/solo admite códigos de perfil/i.test(texto)) return t('connection.errors.profileOnly');
  if (status === 401 || /Sesión (no disponible|inválida)|Credencial inválida/i.test(texto)) {
    if (contexto === 'join') return t('connection.errors.joinCredentials');
    if (contexto === 'chair') return t('connection.chairSessionMissing');
    return t('connection.errors.sessionExpired');
  }
  // Un 403 con motivo propio (p. ej. «Solo la organización puede cambiar el PIN de Mesa») se muestra tal cual.
  if (status === 403 && texto && !/Acceso denegado|Acción no permitida/i.test(texto)) return texto;
  if (status === 403 || /Acceso denegado|Acción no permitida/i.test(texto)) return t('connection.errors.forbidden');
  if (status === 404) return contexto === 'join' ? t('connection.errors.roomNotFound') : t('connection.errors.notFound');
  if (/Identificador inválido/i.test(texto)) return contexto === 'join' ? t('connection.errors.roomCodeInvalid') : t('connection.errors.generic');
  if (!status && !texto) return t('connection.errors.generic');
  // 400 y 409 traen ya un motivo concreto y legible del servidor (p. ej. «El PIN de Mesa debe…»).
  return texto && !/No se pudo completar la operación/.test(texto) ? texto : t('connection.errors.generic');
}
