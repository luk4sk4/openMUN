// The motions a committee uses. No rulebook is imposed: these are the usual types, and each committee
// hides the ones it does not use, adds its own and puts them in its order of precedence, which it keeps
// in agendaSesion.tiposMocion (nothing there: the usual types in the usual order).
//
// formato: 'ampliacion' more time for the caucus under way · 'tiempo' only a total time · 'ronda' every
// delegation speaks once · 'turnos' a speakers list with a total time · 'votacion' nothing opens.

export const AMPLIAR = 'Ampliar caucus';
export const TIPOS_BASE = Object.freeze([
  { id: AMPLIAR, formato: 'ampliacion', tiempoTotal: 300, tiempoOrador: 0 },
  { id: 'Caucus No Moderado', formato: 'tiempo', tiempoTotal: 900, tiempoOrador: 0 },
  { id: 'Consulta General', formato: 'tiempo', tiempoTotal: 600, tiempoOrador: 0 },
  { id: 'Tour de Table', formato: 'ronda', tiempoTotal: 0, tiempoOrador: 45 },
  { id: 'Caucus Moderado', formato: 'turnos', tiempoTotal: 600, tiempoOrador: 60 }
].map(Object.freeze));
export const FORMATOS_PROPIOS = Object.freeze(['votacion', 'tiempo', 'turnos']);
export const MAX_TIPOS = 30;
export const MAX_NOMBRE = 80;

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clave = value => String(value ?? '').trim().toLowerCase();
const tiempo = (value, otro) => Number.isSafeInteger(value) && value >= 0 && value <= 86400 ? value : otro;

// The committee's list, whole and in order of precedence, whatever comes in. A usual type that is
// missing (a version that adds one) goes last, never lost.
export function tiposDeMocion(value) {
  const vistos = new Set();
  const tipos = [];
  for (const item of Array.isArray(value) ? value : []) {
    const id = isObject(item) && typeof item.id === 'string' ? item.id.trim().slice(0, MAX_NOMBRE) : '';
    if (!id || vistos.has(clave(id)) || tipos.length >= MAX_TIPOS) continue;
    const base = TIPOS_BASE.find(tipo => clave(tipo.id) === clave(id));
    const formato = base?.formato ?? (FORMATOS_PROPIOS.includes(item.formato) ? item.formato : 'votacion');
    vistos.add(clave(id));
    tipos.push({
      id: base?.id ?? id,
      formato,
      tiempoTotal: ['votacion', 'ronda'].includes(formato) ? 0 : tiempo(item.tiempoTotal, 0) || base?.tiempoTotal || 600,
      tiempoOrador: ['turnos', 'ronda'].includes(formato) ? tiempo(item.tiempoOrador, 0) || base?.tiempoOrador || 60 : 0,
      ...(!base && { personalizada: true }),
      ...(item.oculto === true && { oculto: true })
    });
  }
  return [...tipos, ...TIPOS_BASE.filter(tipo => !vistos.has(clave(tipo.id))).map(tipo => ({ ...tipo }))];
}

// Which type of the list a motion is, or undefined: one with a name of its own that the list does not have.
// A general consultation carries its variant in the name: «Consulta General (…)».
export function tipoDe(mocion, tipos = TIPOS_BASE) {
  const nombre = clave(mocion?.tipo);
  if (mocion?.personalizada) return tipos.find(tipo => tipo.personalizada && clave(tipo.id) === nombre);
  return tipos.find(tipo => !tipo.personalizada && nombre.includes(clave(tipo.id)));
}

// From the first to the last to be voted: the committee's order, then the longest, then the oldest.
// One that is not in the list goes after the ones that are, whatever it is called.
export function compararMociones(a, b, tipos = TIPOS_BASE) {
  const lugar = mocion => { const i = tipos.indexOf(tipoDe(mocion, tipos)); return i === -1 ? tipos.length : i; };
  const duracion = mocion => Number(mocion?.tiempoTotal) || 0;
  const creado = mocion => Date.parse(mocion?.fecha) || Number(mocion?.id) || 0;
  return lugar(a) - lugar(b) || duracion(b) - duracion(a) || creado(a) - creado(b);
}

// A caucus that can be given more time: the one under way or, when it has just been closed, the last one.
export const sePuedeAmpliar = caucus => isObject(caucus) && Number(caucus.tiempoTotal) > 0
  && (caucus.activo === true || Number(caucus.timestampActivacion) > 0);
