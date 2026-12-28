// Undoing one debate action without losing what others did after it.
//
// inverso(antes, despues) describes only what the action changed; aplicarInverso(actual, parche)
// takes that back from the state as it is now. A part somebody changed again afterwards stays as
// they left it: undoing «empty the list» returns its speakers and keeps the one added since; undoing
// «reset the vote» returns the votes and keeps those cast in between.
//
// A patch is plain JSON, so the server can write it in its action log and apply it again on a restart:
//   { v, n }                 a value: back to v, if it is still n (a missing v or n: there was none)
//   { o: { key: patch } }    an object, key by key
//   { l: { quitar, poner, cambiar, orden } }   a list whose items have an id

// The actions a chair can take back. The clock alone, the scoring (which has its own corrections) and
// what delegates send are not here.
export const DESHACIBLES = new Set(['cambiarTipoSesion', 'registrarVotoPais', 'registrarVotos', 'configurarVotacion', 'resetearVotacion',
  'abrirVotacion', 'cerrarVotacion', 'contarManos',
  'setPaises', 'agregarPais', 'cambiarEstatusPais', 'actualizarPais', 'eliminarPais', 'resetearAsistencia', 'toggleVetoPais', 'asignarVotos',
  'ordenarPaisesAlfabetico', 'reordenarPaises', 'agregarOrador', 'removerOrador', 'moverOrador', 'vaciarOradoresGSL',
  'ordenarOradoresGSLAlfabetico', 'reordenarOradoresGSL', 'cederTiempo', 'pasarSiguienteOrador', 'agregarOradorCaucus',
  'removerOradorCaucus', 'avanzarOradorCaucus', 'vaciarOradoresDebate', 'ordenarOradoresDebateAlfabetico', 'reordenarOradoresDebate',
  'moverOradorCaucus', 'setCaucusActivo', 'establecerAgenda', 'cambiarTemaActual', 'irASiguienteTema', 'agregarMocion', 'activarMocion',
  'votarMocion', 'eliminarMocion', 'reordenarMociones', 'ordenarMocionesDisruptividad', 'configurarMociones', 'vaciarMociones',
  'guardarResolucionEnmiendas',
  'agregarEnmiendaResolucion', 'resolverEnmiendaResolucion', 'eliminarEnmiendaResolucion', 'eliminar_propuesta_enmienda',
  'aceptarPropuestaEnmienda', 'editarArticulo', 'eliminarArticulo', 'agregarArticulo', 'ajustarHistorico',
  'cargarPlantilla', 'configurarCamara', 'ajustarPersonaje', 'iniciarFase', 'cargarTurnos']);

// The parts of the state an undo may touch. The clock goes apart (see debate.mjs).
export const CLAVES_DESHACER = Object.freeze(['tipoSesion', 'paises', 'oradoresCola', 'oradoresCaucus', 'registroIntervenciones',
  'mociones', 'historicoMociones', 'caucusActivo', 'votacionSesion', 'agendaSesion', 'enmiendasSesion', 'enmiendasPropuestas',
  'historicoEnmiendas', 'historicoVotaciones', 'ajustesHistorico', 'camara', 'nombreComite']);

const esObjeto = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const igual = (a, b) => a === b || (a !== null && b !== null && typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));
const segura = clave => clave !== '__proto__' && clave !== 'constructor' && clave !== 'prototype';
const conIds = lista => Array.isArray(lista) && lista.every(item => esObjeto(item) && item.id != null) && new Set(lista.map(item => item.id)).size === lista.length;

export function inverso(antes, despues) {
  if (igual(antes, despues)) return null;
  if (esObjeto(antes) && esObjeto(despues)) {
    const o = {};
    for (const clave of new Set([...Object.keys(antes), ...Object.keys(despues)])) {
      if (!segura(clave)) continue;
      const parte = inverso(antes[clave], despues[clave]);
      if (parte) o[clave] = parte;
    }
    return Object.keys(o).length ? { o } : null;
  }
  if (conIds(antes) && conIds(despues)) return inversoLista(antes, despues);
  return { ...(antes !== undefined && { v: antes }), ...(despues !== undefined && { n: despues }) };
}

function inversoLista(antes, despues) {
  const previos = new Map(antes.map(item => [item.id, item]));
  const nuevos = new Map(despues.map(item => [item.id, item]));
  const l = {};
  const quitar = despues.filter(item => !previos.has(item.id)).map(item => item.id);
  const poner = antes.map((item, i) => ({ item, tras: i ? antes[i - 1].id : null, en: i })).filter(({ item }) => !nuevos.has(item.id));
  const cambiar = antes.filter(item => nuevos.has(item.id)).map(item => [item.id, inverso(item, nuevos.get(item.id))]).filter(([, parte]) => parte);
  const eran = antes.filter(item => nuevos.has(item.id)).map(item => item.id);
  const son = despues.filter(item => previos.has(item.id)).map(item => item.id);
  if (quitar.length) l.quitar = quitar;
  if (poner.length) l.poner = poner;
  if (cambiar.length) l.cambiar = cambiar;
  if (!igual(eran, son)) l.orden = { eran, son };
  return { l };
}

export function aplicarInverso(actual, parche) {
  if (!esObjeto(parche)) return actual;
  if (parche.o) {
    if (!esObjeto(actual)) return actual;
    let siguiente = actual;
    for (const [clave, parte] of Object.entries(parche.o)) {
      if (!segura(clave)) continue;
      const valor = aplicarInverso(Object.hasOwn(actual, clave) ? actual[clave] : undefined, parte);
      if (valor === actual[clave]) continue;
      if (siguiente === actual) siguiente = { ...actual };
      if (valor === undefined) delete siguiente[clave];
      else siguiente[clave] = valor;
    }
    return siguiente;
  }
  if (parche.l) return Array.isArray(actual) ? aplicarLista(actual, parche.l) : actual;
  return igual(actual, parche.n) ? parche.v : actual;
}

function aplicarLista(actual, { quitar = [], poner = [], cambiar = [], orden }) {
  const fuera = new Set(quitar);
  const cambios = new Map(cambiar);
  let lista = actual.filter(item => !fuera.has(item?.id)).map(item => cambios.has(item?.id) ? aplicarInverso(item, cambios.get(item.id)) : item);
  if (orden) {
    const movidos = new Set(orden.son);
    if (igual(lista.filter(item => movidos.has(item?.id)).map(item => item.id), orden.son)) {
      const porId = new Map(lista.map(item => [item?.id, item]));
      let i = 0;
      lista = lista.map(item => movidos.has(item?.id) ? porId.get(orden.eran[i++]) : item);
    }
  }
  const mismoNombre = (a, b) => typeof a?.nombre === 'string' && typeof b?.nombre === 'string' && a.nombre.toLowerCase() === b.nombre.toLowerCase();
  for (const { item, tras, en } of poner) {
    // Somebody already put it back: a delegation is never twice in a list.
    if (lista.some(otro => otro?.id === item.id || mismoNombre(otro, item))) continue;
    const vecino = tras === null ? -1 : lista.findIndex(otro => otro?.id === tras);
    lista.splice(tras === null ? 0 : vecino === -1 ? Math.min(en, lista.length) : vecino + 1, 0, item);
  }
  return lista.length === actual.length && lista.every((item, i) => item === actual[i]) ? actual : lista;
}
