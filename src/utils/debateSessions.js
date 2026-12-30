export const DEBATE_BREAK_MS = 30 * 60 * 1000;

// Shared with the server, which applies the debate actions (backend/luax/src/shared/debate.mjs).
export { normalizarSesionesDebate } from '../../backend/luax/src/shared/debate.mjs';

export function fechaRegistro(item) {
  const fecha = Date.parse(item?.fecha);
  if (Number.isFinite(fecha)) return fecha;
  const id = Number(item?.id);
  return id > 1000000000000 ? id : null;
}

export function sesionDelRegistro(item, sesiones) {
  const fecha = fechaRegistro(item);
  return sesiones.findLast(inicio => fecha !== null && inicio <= fecha) ?? 'SIN_SESION';
}

// ultimoInicio: si la Mesa ya abrió otra sesión a mano después de la última actividad, no hay nada que preguntar.
export function necesitaConfirmarSesion(ultimaActividad, ahora = Date.now(), ultimoInicio = 0) {
  return Number.isFinite(ultimaActividad) && ultimoInicio <= ultimaActividad && ahora - ultimaActividad >= DEBATE_BREAK_MS;
}
