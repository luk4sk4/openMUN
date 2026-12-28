// Los formatos de debate de competición, con sus tiempos en segundos. Quien los usa puede cambiarlo todo o
// escribir el suyo: por eso cada función recibe las reglas (`r`) y no el nombre del formato.
//   Académico: https://cultura.uc3m.es/wp-content/uploads/2026/03/REGLAMENTO-XVI-TORNEO-NACIONAL-UC3M.docx.pdf
//   British Parliamentary: https://en.wikipedia.org/wiki/British_Parliamentary_Style
//   World Schools: https://www.speechanddebate.org/wp-content/uploads/WS-Norms-2024.docx
//
// abre: segundos protegidos al empezar un discurso. final: segundos protegidos al acabar. punto: lo que dura uno.
// notas: [mínima, máxima]. puntos: lo que se lleva cada puesto, si el formato los reparte.
// orden: { equipo, segundos, papel o nombre, tarea, puntos: si se admiten, mitad: si su nota vale la mitad }.
// Los nombres que faltan salen de textos.js, por `papel` y por el id del equipo.
const discurso = (papel, equipo, segundos, puntos = true, mitad = false) => ({ papel, equipo, segundos, puntos, mitad });

export const FORMATOS = {
  ac: {
    preparacion: 0, abre: 0, final: 0, punto: 15, notas: [0, 100], equipos: [{ id: 'AF' }, { id: 'EC' }],
    orden: [
      discurso('ia', 'AF', 240, false), discurso('xa', 'EC', 120, false), discurso('ie', 'EC', 240, false), discurso('xe', 'AF', 120, false),
      discurso('r1', 'AF', 300), discurso('r1', 'EC', 300), discurso('r2', 'AF', 300), discurso('r2', 'EC', 300),
      discurso('rc', 'AF', 90, false), discurso('rc', 'EC', 90, false), discurso('co', 'EC', 180, false), discurso('co', 'AF', 180, false)
    ]
  },
  bp: {
    preparacion: 900, abre: 60, final: 60, punto: 15, notas: [50, 100], puntos: [3, 2, 1, 0],
    equipos: [{ id: 'CAG' }, { id: 'CAO' }, { id: 'CBG' }, { id: 'CBO' }],
    orden: [['pm', 'CAG'], ['lo', 'CAO'], ['dpm', 'CAG'], ['dlo', 'CAO'], ['mg', 'CBG'], ['mo', 'CBO'], ['gw', 'CBG'], ['ow', 'CBO']].map(([p, e]) => discurso(p, e, 420))
  },
  ws: {
    preparacion: 3600, abre: 60, final: 60, punto: 15, notas: [60, 80], equipos: [{ id: 'P' }, { id: 'O' }],
    orden: [...[['p1', 'P'], ['o1', 'O'], ['p2', 'P'], ['o2', 'O'], ['p3', 'P'], ['o3', 'O']].map(([p, e]) => discurso(p, e, 480)), discurso('ro', 'O', 240, false, true), discurso('rp', 'P', 240, false, true)]
  }
};

// Lo que cabe en un formato propio.
export const LIMITES = { equipos: [2, 8], discursos: [1, 40], segundos: [5, 7200], preparacion: [0, 14_400], protegido: [0, 3600], punto: [5, 600], nota: [0, 1000], puntos: [-100, 100] };
export const MAX_FORMATOS = 30;
const PAPELES = new Set(Object.values(FORMATOS).flatMap(r => r.orden.map(d => d.papel)));

const entero = (n, [min, max]) => { const v = Math.round(Number(n)); return n !== null && n !== '' && Number.isFinite(v) && v >= min && v <= max ? v : null; };
const frase = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '');

/** Las reglas que llegan de fuera (este navegador, un archivo), revisadas. null si con ellas no se puede debatir. */
export function normalizarFormato(crudo) {
  if (!crudo || typeof crudo !== 'object' || !Array.isArray(crudo.equipos) || !Array.isArray(crudo.orden)) return null;
  const equipos = crudo.equipos.slice(0, LIMITES.equipos[1]).filter(e => /^\w{1,40}$/.test(e?.id)).map(e => ({ id: e.id, ...(frase(e.nombre, 60) && { nombre: frase(e.nombre, 60) }) }));
  const ids = new Set(equipos.map(e => e.id));
  const orden = crudo.orden.slice(0, LIMITES.discursos[1]).map(d => {
    const segundos = entero(d?.segundos, LIMITES.segundos);
    const papel = PAPELES.has(d?.papel) ? d.papel : undefined;
    const nombre = frase(d?.nombre, 80);
    if (!segundos || !ids.has(d.equipo) || !(papel || nombre)) return null;
    // Una tarea vacía es que la han borrado; sin tarea, vale la de su papel.
    return { equipo: d.equipo, segundos, puntos: d.puntos === true, mitad: d.mitad === true, ...(papel && { papel }), ...(nombre && { nombre }), ...(typeof d.tarea === 'string' && { tarea: frase(d.tarea, 400) }) };
  });
  const numeros = { preparacion: entero(crudo.preparacion, LIMITES.preparacion), abre: entero(crudo.abre, LIMITES.protegido), final: entero(crudo.final, LIMITES.protegido), punto: entero(crudo.punto, LIMITES.punto) };
  const notas = [entero(crudo.notas?.[0], LIMITES.nota), entero(crudo.notas?.[1], LIMITES.nota)];
  if (equipos.length < 2 || ids.size !== equipos.length || !orden.length || orden.includes(null)) return null;
  if (Object.values(numeros).includes(null) || notas.includes(null) || notas[0] >= notas[1]) return null;
  const puntos = Array.isArray(crudo.puntos) && equipos.map((_, k) => entero(crudo.puntos[k], LIMITES.puntos) ?? 0);
  const nombrePunto = frase(crudo.nombrePunto, 60);
  return { ...numeros, notas, equipos, orden, ...(puntos && { puntos }), ...(nombrePunto && { nombrePunto }) };
}

/** Las reglas de un formato: las ajustadas por la persona, las de siempre o las de uno suyo. */
export const reglasDe = (estado, id) => estado.ajustes?.[id] || FORMATOS[id] || estado.propios?.find(f => f.id === id);
/** Si dos formatos reparten los mismos turnos: entonces lo que ya se ha hablado sigue valiendo. */
export const mismosTurnos = (a, b) => JSON.stringify([a.equipos.map(e => e.id), a.orden.map(d => d.equipo)]) === JSON.stringify([b.equipos.map(e => e.id), b.orden.map(d => d.equipo)]);

export const duracion = (r, i) => r.orden[i].segundos;
// Un discurso que vale la mitad se puntúa sobre la mitad.
export const rango = (r, i) => r.notas.map(n => r.orden[i].mitad ? n / 2 : n);

/** Entre qué segundos se admiten puntos: [abre, cierra], o null si en ese discurso no los hay. */
export function tramo(r, i) {
  const cierra = duracion(r, i) - r.final;
  return r.orden[i].puntos && cierra > r.abre ? [r.abre, cierra] : null;
}

// En qué momento del discurso se está, que decide si se admiten puntos.
export function momento(r, i, segundos) {
  if (segundos >= duracion(r, i)) return 'fin';
  const abierto = tramo(r, i);
  if (!abierto) return 'sin';
  return segundos < abierto[0] ? 'inicio' : segundos < abierto[1] ? 'abierto' : 'final';
}

// Los golpes de campana al pasar de un segundo a otro: uno al abrir y al cerrar los puntos, dos al acabar.
export function golpes(r, i, antes, ahora) {
  const cruza = s => antes < s && ahora >= s;
  if (cruza(duracion(r, i))) return 2;
  return tramo(r, i)?.some(cruza) ? 1 : 0;
}

export const reloj = segundos => `${Math.floor(segundos / 60)}:${String(Math.floor(segundos % 60)).padStart(2, '0')}`;
/** «7», «1:30», «1.5» o «1,5» en segundos; null si no es un tiempo. */
export function leerTiempo(texto) {
  const limpio = String(texto ?? '').trim();
  const [, minutos, segundos] = limpio.match(/^(\d{1,3}):([0-5]\d)$/) || [];
  if (minutos) return minutos * 60 + Number(segundos);
  return /^\d{1,3}([.,]\d+)?$/.test(limpio) ? Math.round(parseFloat(limpio.replace(',', '.')) * 60) : null;
}

// Un equipo pasa a un puesto; quien lo tuviera se queda con el que deja libre.
export function colocar(r, puestos, equipo, puesto) {
  const equipos = r.equipos.map(e => e.id);
  const otro = equipos.find(e => e !== equipo && puestos[e] === puesto);
  const nuevos = { ...puestos, [equipo]: puesto };
  if (otro) nuevos[otro] = puestos[equipo];
  const libres = equipos.filter(e => !nuevos[e]);
  if (libres.length === 1) nuevos[libres[0]] = equipos.map((_, k) => k + 1).find(k => !Object.values(nuevos).includes(k));
  return nuevos;
}

const vacia = nota => nota === undefined || nota === '';

// El fallo: estado 'ordenar' (cuántos equipos faltan), 'notas' (cuántas faltan o no valen), 'cruzado'
// (quien queda por delante no suma más) o 'listo'. Las notas son opcionales: o todas, o ninguna.
export function fallo(r, puestos = {}, notas = {}) {
  const { orden, puntos } = r;
  const equipos = r.equipos.map(e => e.id);
  const suma = Object.fromEntries(equipos.map(e => [e, orden.reduce((s, d, i) => s + (d.equipo === e ? Number(notas[i]) || 0 : 0), 0)]));
  const base = { suma };
  const sinPuesto = equipos.filter(e => !puestos[e]).length;
  if (sinPuesto) return { ...base, estado: 'ordenar', faltan: sinPuesto };
  const clasificacion = [...equipos].sort((a, b) => puestos[a] - puestos[b])
    .map((equipo, k) => ({ equipo, puesto: k + 1, puntos: puntos?.[k] }));
  if (orden.some((_, i) => !vacia(notas[i]))) {
    const malas = orden.filter((_, i) => { const [min, max] = rango(r, i); return vacia(notas[i]) || !(notas[i] >= min && notas[i] <= max); }).length;
    if (malas) return { ...base, clasificacion, estado: 'notas', faltan: malas };
    if (clasificacion.some(({ equipo }, k) => k && suma[equipo] >= suma[clasificacion[k - 1].equipo])) return { ...base, clasificacion, estado: 'cruzado' };
  }
  return { ...base, clasificacion, estado: 'listo' };
}
