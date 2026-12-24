import { useSyncExternalStore } from 'react';

// Lo que comparten las piezas de puntuar en este navegador: si las notas están ocultas (el portátil de
// la Mesa se proyecta a menudo) y qué se ve en la pestaña Info. Las claves con «__» no viajan en copias.
const OCULTAS = 'openmun__ocultar_notas';
const VISTA = 'openmun_info_vista';
const leer = (almacen, clave) => {
  try { return window[almacen].getItem(clave); } catch { return null; }
};

let estado = { ocultas: leer('localStorage', OCULTAS) === '1', vista: leer('sessionStorage', VISTA) === 'puntuacion' ? 'puntuacion' : 'historico' };
const oyentes = new Set();
const suscribir = (oyente) => {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
};

export function cambiarPuntuarUi(cambios) {
  estado = { ...estado, ...cambios };
  try {
    localStorage.setItem(OCULTAS, estado.ocultas ? '1' : '0');
    sessionStorage.setItem(VISTA, estado.vista);
  } catch { /* vale hasta recargar */ }
  for (const oyente of oyentes) oyente();
}
export const usePuntuarUi = () => useSyncExternalStore(suscribir, () => estado);

// Un widget no conoce las pestañas: se lo pide al panel de la Mesa (Dashboard).
export const irAPestana = pestana => window.dispatchEvent(new CustomEvent('openmun_ir_a_pestana', { detail: pestana }));
