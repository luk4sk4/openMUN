// Lo que propuso esta delegación, guardado en su navegador: recargar la página (o que el móvil la cierre)
// no se lo lleva; cerrar la pestaña, sí. La Mesa le dice qué pasó con cada una (MY_REQUESTS, speechType 'AMENDMENT').
import { guardar } from './almacen.js';

const clave = (sala, pais) => `openmun_mis_enmiendas_${sala}_${pais}`;

export function leerEnviadas(sala, pais, almacen = sessionStorage) {
  if (!sala || !pais) return [];
  try {
    const lista = JSON.parse(almacen.getItem(clave(sala, pais)));
    return Array.isArray(lista) ? lista : [];
  } catch { return []; }
}

export function guardarEnviadas(sala, pais, lista, almacen = sessionStorage) {
  if (sala && pais) guardar(clave(sala, pais), JSON.stringify(lista), almacen);
  return lista;
}

// Las que la Mesa dejó fuera quedan marcadas; la misma lista si no hay nada nuevo que marcar.
export function marcarDescartadas(enviadas, respuestas) {
  const fuera = respuestas.filter(r => r.speechType === 'AMENDMENT' && r.outcome === 'reject').map(r => r.tema);
  const toca = p => !p.descartada && fuera.includes(String(p.textoPropuesto || p.textoOriginal || '').slice(0, 200));
  return enviadas.some(toca) ? enviadas.map(p => (toca(p) ? { ...p, descartada: true } : p)) : enviadas;
}
