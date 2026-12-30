// What this browser keeps of the committee: writes that never break the page, and a copy of the
// committee that was here before going into another one.
import { SESSION_STORAGE_KEYS, limpiarDatosSesionPrevia } from './sessionValidator.js';

const ANTERIOR = 'openmun_comite_anterior';
const DE_PARTICIPANTE = new Set(['delegate', 'staff', 'backroom', 'secretariat', 'observer']);
const mismo = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const leer = (clave, almacen) => { try { return JSON.parse(almacen.getItem(clave)); } catch { return null; } };

let avisado = false;
// false when it did not fit: the page goes on, and the Mesa is told once that a reload would lose it.
// avisar: false when whoever saves tells it in their own words.
export function guardar(clave, valor, almacen = localStorage, avisar = true) {
  try {
    almacen.setItem(clave, typeof valor === 'string' ? valor : JSON.stringify(valor));
    return true;
  } catch (error) {
    console.warn(`[openMUN] No se pudo guardar ${clave} en este navegador:`, error?.message || error);
    if (avisar && !avisado && typeof window !== 'undefined') {
      avisado = true;
      window.dispatchEvent(new CustomEvent('openmun_sin_espacio'));
    }
    return false;
  }
}

// The committee this browser holds, if there is work in it that would be lost: a room keeps its own.
function trabajoLocal(almacen) {
  if (DE_PARTICIPANTE.has(almacen.getItem('openmun_user_role'))) return null;
  const sala = almacen.getItem('openmun_sala_en_vivo');
  if (sala && mismo(sala, almacen.getItem('openmun_current_comite_id'))) return null;
  const hay = ['openmun_paises', 'openmun_oradores', 'openmun_intervenciones', 'openmun_mociones', 'openmun_historico_votaciones']
    .some(clave => leer(clave, almacen)?.length > 0);
  if (!hay && !leer('openmun_enmiendas', almacen)?.articulos?.length) return null;
  const datos = {};
  for (const clave of SESSION_STORAGE_KEYS) {
    const valor = almacen.getItem(clave);
    if (valor !== null) datos[clave] = valor;
  }
  return { nombre: almacen.getItem('openmun_comite') || '', fecha: Date.now(), datos };
}

// Before going into the committee `destino`: what is here belongs to another one, so it is put away and
// removed. Only once the server let this person in: a mistyped code must not touch it.
export function dejarComite(destino, almacen = localStorage) {
  const anterior = almacen.getItem('openmun_current_comite_id') || almacen.getItem('openmun_last_room_id');
  if (anterior && mismo(anterior, destino)) return false;
  const copia = trabajoLocal(almacen);
  if (!anterior && !copia) return false;
  limpiarDatosSesionPrevia([], almacen);
  if (copia) guardar(ANTERIOR, copia, almacen); // after removing it, so that it fits
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('storage'));
    window.dispatchEvent(new CustomEvent('openmun_session_cleared'));
    if (copia) window.dispatchEvent(new CustomEvent('openmun_comite_guardado', { detail: { nombre: copia.nombre } }));
  }
  return true;
}

export function comiteAnterior(almacen = localStorage) {
  const copia = leer(ANTERIOR, almacen);
  return copia?.datos ? { nombre: copia.nombre, fecha: copia.fecha } : null;
}

// Brings it back and puts away the one there is now, so going back and forth loses nothing.
export function recuperarComiteAnterior(almacen = localStorage) {
  const copia = leer(ANTERIOR, almacen);
  if (!copia?.datos) return false;
  const actual = trabajoLocal(almacen);
  limpiarDatosSesionPrevia([], almacen);
  almacen.removeItem('openmun_sala_en_vivo');
  almacen.removeItem(ANTERIOR);
  for (const clave of SESSION_STORAGE_KEYS) if (typeof copia.datos[clave] === 'string') guardar(clave, copia.datos[clave], almacen);
  if (actual) guardar(ANTERIOR, actual, almacen);
  return true;
}

export function olvidarComiteAnterior(almacen = localStorage) {
  try { almacen.removeItem(ANTERIOR); } catch { /* nothing kept */ }
}
