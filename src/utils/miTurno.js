// El turno de una delegación en una lista de oradores. El primero de la lista es quien habla.
const nombreDe = orador => String((typeof orador === 'string' ? orador : orador?.nombre) || '').trim().toLowerCase();

// 0: tiene la palabra; 1: la siguiente; n: cuántas van antes. null: no está en la lista.
export function puestoEnLista(cola, pais) {
  const buscado = String(pais || '').trim().toLowerCase();
  const puesto = buscado && Array.isArray(cola) ? cola.findIndex(orador => nombreDe(orador) === buscado) : -1;
  return puesto === -1 ? null : puesto;
}
