import { esAccionPuntuacion, VIDA_COLA } from '../../backend/luax/src/shared/puntuacion.mjs';

// Lo que la Mesa hizo en un comité (el debate y la puntuación) y el servidor aún no ha confirmado, guardado
// en este navegador: sobrevive a recargar y a que caduque la sesión de Mesa, y se envía al volver a esa sala
// (luaxRealtime.js). Cada comité tiene lo suyo y nunca llega a otro.
//
// Cada cambio es una clave propia, así que dos pestañas no se pisan. Llevan «__»: ninguna copia de la
// sesión las lleva ni las trae.
const COLA = 'openmun__cola_puntuacion:'; // + comité + ':' + id de la acción → { n, at, e, message }
// El comité del que es copia lo que hay en pantalla, y con qué perfil se entró: { cid, e }. Al cargar otra
// sesión se olvida, y lo que se puntúe en ella ya no se envía a ninguna sala.
const COMITE = 'openmun__cola_puntuacion_comite';

// Puntuar vale días después; una orden del debate, solo en la misma jornada.
const VIDA_DEBATE = 12 * 3600 * 1000;
export const dePuntuar = message => esAccionPuntuacion(message?.payload?.action);
const vida = ({ message }) => (dePuntuar(message) ? VIDA_COLA : VIDA_DEBATE);

const limpio = cid => String(cid || '').trim().toLowerCase();
const leer = (clave) => {
  try { return JSON.parse(localStorage.getItem(clave)); } catch { return null; }
};
const claves = prefijo => {
  try { return Object.keys(localStorage).filter(clave => clave.startsWith(prefijo)); } catch { return []; }
};
let ultimo = 0; // dos cambios en el mismo milisegundo conservan su orden

export function guardarEnCola(cid, message, evaluador = null) {
  if (!limpio(cid) || !message?.payload?.id) return;
  ultimo = Math.max(Date.now(), ultimo + 0.001);
  try {
    localStorage.setItem(COLA + limpio(cid) + ':' + message.payload.id, JSON.stringify({ n: ultimo, at: Date.now(), e: evaluador, message }));
  } catch { /* sin espacio: queda en memoria, como antes */ }
}

export function quitarDeCola(cid, id) {
  try { localStorage.removeItem(COLA + limpio(cid) + ':' + id); } catch { /* sin almacenamiento */ }
}

// Los mensajes de un comité, en orden. Solo los de quien está ahora: el servidor firma con el perfil de
// quien envía, así que lo de otra persona se guarda hasta que ella vuelva (o caduque).
export function leerCola(cid, evaluador = null) {
  const suyos = [];
  for (const clave of claves(COLA + limpio(cid) + ':')) {
    const item = leer(clave);
    if (!item?.message || !(Date.now() - item.at < vida(item))) localStorage.removeItem(clave);
    else if ((item.e ?? null) === evaluador) suyos.push(item);
  }
  return suyos.sort((a, b) => a.n - b.n);
}

export function copiaDe(cid, evaluador = null) {
  const nuevo = JSON.stringify({ cid: limpio(cid), e: evaluador });
  try { if (localStorage.getItem(COMITE) !== nuevo) localStorage.setItem(COMITE, nuevo); } catch { /* sin almacenamiento */ }
}
export const comiteDeLaCopia = () => leer(COMITE);
export function olvidarCopia() {
  try { localStorage.removeItem(COMITE); } catch { /* sin almacenamiento */ }
}

// Lo hecho aquí sobre un comité que está en el servidor, sin estar en su sala: se le enviará al volver.
export function guardarSinSala(cid, message) {
  const copia = comiteDeLaCopia();
  if (copia?.cid && copia.cid === limpio(cid)) guardarEnCola(cid, message, copia.e ?? null);
}

// Cuántas puntuaciones esperan mientras se está fuera de la sala.
export function pendientesDeEnviar() {
  const cid = comiteDeLaCopia()?.cid;
  return cid ? claves(COLA + cid + ':').filter(clave => dePuntuar(leer(clave)?.message)).length : 0;
}

export function olvidarCola() {
  for (const clave of claves(COLA)) localStorage.removeItem(clave);
  olvidarCopia();
}
