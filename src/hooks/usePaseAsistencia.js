import { useSyncExternalStore } from 'react';

// Por dónde va el pase de lista de Comienzo, en esta pestaña del navegador: el widget se destruye al
// cambiar de pestaña del panel, así que no puede guardarlo él. Se recuerda la delegación a la que toca y
// no su número, porque la lista puede crecer o encoger a mitad.
export const CLAVE_PASE = 'openmun_pase_asistencia';
const salaActual = () => {
  try { return (localStorage.getItem('openmun_current_comite_id') || '').toLowerCase(); } catch { return ''; }
};
const leer = () => {
  try {
    const guardado = JSON.parse(sessionStorage.getItem(CLAVE_PASE));
    return guardado?.id && typeof guardado.nombre === 'string' ? guardado : null;
  } catch { return null; }
};

let turno = leer();
const oyentes = new Set();
const suscribir = (oyente) => {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
};

// La delegación a la que toca; sin ella, el pase de lista se cierra y se olvida.
export function llamarEnPase(pais) {
  turno = pais ? { sala: salaActual(), id: pais.id, nombre: pais.nombre } : null;
  try {
    if (turno) sessionStorage.setItem(CLAVE_PASE, JSON.stringify(turno));
    else sessionStorage.removeItem(CLAVE_PASE);
  } catch { /* vale hasta recargar */ }
  for (const oyente of oyentes) oyente();
}

// El de otra sala no vale; pasar de Local a Online a mitad del pase (o al revés) sí lo conserva.
const vigente = () => {
  const sala = salaActual();
  return turno && turno.sala && sala && turno.sala !== sala ? null : turno;
};
export const usePaseAsistencia = () => useSyncExternalStore(suscribir, vigente, vigente);

// Su sitio en la lista, que va por orden alfabético. Si ya no está, el de la siguiente; tras la última, el final.
export function posicionEnPase(lista, llamada) {
  const posicion = lista.findIndex(p => p.id === llamada.id);
  if (posicion >= 0) return posicion;
  const siguiente = lista.findIndex(p => p.nombre.localeCompare(llamada.nombre, 'es') > 0);
  return siguiente >= 0 ? siguiente : lista.length;
}
