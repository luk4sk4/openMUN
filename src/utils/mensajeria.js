// A quién puede escribir cada persona en las notas del comité, sin React para poder probarlo.
import { noteSenderRole } from '../services/liveRoom.js';

const DESTINO_DEL_ROL = { chair: 'CHAIR', secretariat: 'SECRETARIA', staff: 'STAFF', backroom: 'BACKROOM' };

// A quién va la respuesta a una nota: al rol que la escribió o a su delegación.
export function destinoRespuesta(nota) {
  return DESTINO_DEL_ROL[noteSenderRole(nota)] || nota?.from || '';
}

// El nombre de quien escribe o recibe una nota, en el idioma de la pantalla. Las delegaciones ya lo son.
const NOMBRE_DEL_DESTINO = { CHAIR: 'ui.chair', SECRETARIA: 'messaging.secretariat', SECRETARIAT: 'messaging.secretariat', STAFF: 'messaging.staff', BACKROOM: 'messaging.backroom', TODOS: 'ui.entireRoom' };
export function nombreEnNota(quien, t) {
  const clave = NOMBRE_DEL_DESTINO[quien];
  return clave ? t(clave) : quien;
}

// Lo que el servidor acepta (sendNote en backend/luax/src/realtime/handlers/committee.js): los ajustes
// de la sala limitan solo a las delegaciones, que siempre pueden escribir al Backroom.
export function destinosPermitidos(rol, ajustes = {}) {
  const delegado = rol === 'delegate';
  const aOtros = !delegado || ajustes?.allowDelegateNotes !== false;
  return {
    roles: [
      ...(!delegado || ajustes?.allowChairNotes !== false ? ['CHAIR', 'SECRETARIA'] : []),
      ...(aOtros ? ['STAFF'] : []),
      'BACKROOM',
      ...(delegado ? [] : ['TODOS'])
    ],
    delegaciones: aOtros
  };
}

export function puedeEscribirA(destino, permitidos) {
  const rol = String(destino || '').trim().toUpperCase();
  if (!rol) return false;
  return [...Object.values(DESTINO_DEL_ROL), 'TODOS'].includes(rol) ? permitidos.roles.includes(rol) : permitidos.delegaciones;
}
