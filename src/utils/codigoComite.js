// El código de sala de un comité nuevo. Se dicta en voz alta y se escribe a mano: «mimun-consejo-seguridad»
// en vez de «mimun_mbx3f0q2_8fk2ma». No es un secreto (el resumen de la conferencia ya lo enseña): a la
// Mesa se entra con su PIN.
import { sanitizeId } from './sanitizeInput.js';

const VACIAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'para', 'por', 'en', 'sobre', 'of', 'the', 'on', 'for', 'and', 'in', 'to']);
const LARGO_NOMBRE = 24;
const LARGO_CONFERENCIA = 32;

export function codigoComite(conferenciaId, nombre, usados = []) {
  const palabras = String(nombre ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const claves = palabras.filter(palabra => !VACIAS.has(palabra));
  const elegidas = claves.length ? claves : palabras;
  let corto = elegidas.join('-');
  // Un nombre largo se queda en sus siglas: «Organización Mundial de la Salud» → «oms».
  if (corto.length > LARGO_NOMBRE) corto = elegidas.length >= 3 ? elegidas.map(palabra => palabra[0]).join('') : corto;
  const base = `${sanitizeId(conferenciaId).slice(0, LARGO_CONFERENCIA)}-${corto.slice(0, LARGO_NOMBRE).replace(/-$/, '') || 'comite'}`;
  const ocupados = new Set(usados);
  if (!ocupados.has(base)) return base;
  let n = 2;
  while (ocupados.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}
