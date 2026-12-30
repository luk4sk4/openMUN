import { parcheInverso } from '../../backend/luax/src/shared/debate.mjs';
import { DESHACIBLES } from '../../backend/luax/src/shared/deshacer.mjs';

// What this tab's chair did, to undo and redo it (Ctrl+Z). A gesture is everything done at once: passing
// to the next speaker moves the list and the clock, and comes back whole.
//
// In a room the server works out the undo from its own copy; the patches made here only show it at once
// (and are the undo itself in Local). See shared/deshacer.mjs for how it keeps what others did since.
const MAXIMO = 30;

export function crearHistorial() {
  let hechos = [];
  let deshechos = [];
  let tanda = null; // the gesture under way
  let vista = { deshacer: null, rehacer: null };
  const oyentes = new Set();
  const publicar = () => {
    vista = { deshacer: hechos.at(-1) ?? null, rehacer: deshechos.at(-1) ?? null };
    for (const oyente of oyentes) oyente();
  };
  const carga = ({ acciones }) => ({
    acciones: acciones.map(({ accion }) => accion.id),
    parches: [...acciones].reverse().map(({ accion, previo, siguiente }) => parcheInverso(previo, siguiente, accion.at)).filter(Boolean)
  });
  // Moves the newest gesture of one pile to the other. aplicar(payload) → { accion, previo, siguiente },
  // with siguiente === previo when somebody changed it all since.
  const mover = (desde, hasta, aplicar) => {
    const gesto = desde.pop();
    if (!gesto) return null;
    const resultado = aplicar(carga(gesto));
    const hecho = resultado.siguiente !== resultado.previo;
    if (hecho) hasta.push({ tipo: gesto.tipo, nombre: gesto.nombre, acciones: [resultado] });
    publicar();
    return { tipo: gesto.tipo, nombre: gesto.nombre, hecho };
  };

  return {
    suscribir: oyente => { oyentes.add(oyente); return () => oyentes.delete(oyente); },
    leer: () => vista,
    apuntar(accion, previo, siguiente) {
      const reloj = accion.type === 'controlarRelojDebate';
      if (siguiente === previo || (!reloj && !DESHACIBLES.has(accion.type))) return;
      if (!tanda) {
        tanda = { tipo: null, acciones: [] };
        setTimeout(() => { tanda = null; }, 0);
      }
      tanda.acciones.push({ accion, previo, siguiente });
      // The clock alone is not undone: it is only part of a gesture that did something else.
      if (reloj || tanda.tipo) return;
      tanda.tipo = accion.type;
      tanda.nombre = nombreDe(accion, previo);
      hechos = [...hechos, tanda].slice(-MAXIMO);
      deshechos = [];
      publicar();
    },
    deshacer: aplicar => mover(hechos, deshechos, aplicar),
    rehacer: aplicar => mover(deshechos, hechos, aplicar),
    // Another session on screen: nothing of the previous one can be undone in it.
    vaciar() {
      hechos = [];
      deshechos = [];
      tanda = null;
      publicar();
    }
  };
}

// Who or what the gesture was about, to name it: «Undo: next speaker (France)».
function nombreDe({ payload = {} }, previo) {
  const de = lista => (Array.isArray(lista) ? lista : []);
  const cola = payload.modo === 'CAUCUS' ? previo.oradoresCaucus : previo.oradoresCola;
  if (payload.modo || payload.tipo === 'mesa' || payload.tipo === 'delegado') return de(cola)[0]?.nombre || '';
  if (payload.paisObj || payload.pais) return (payload.paisObj || payload.pais).nombre || '';
  if (payload.mocion || payload.mocionData) return (payload.mocion || payload.mocionData).proponente || '';
  const id = payload.id ?? payload.countryIdentifier;
  if (id == null) return '';
  for (const lista of [previo.paises, previo.oradoresCola, previo.oradoresCaucus, previo.mociones]) {
    const item = de(lista).find(otro => otro?.id === id);
    if (item) return item.nombre || item.proponente || '';
  }
  return '';
}

export const historial = crearHistorial();
