// Reconoce un país escrito de casi cualquier forma: en español o en inglés, con siglas (UK, EE. UU.),
// con su nombre oficial completo o con faltas de ortografía. Los nombres están en paisesDatos.js.
import { DATOS_PAISES } from './paisesDatos.js';

const VACIAS = new Set(['the', 'of', 'de', 'del', 'la', 'las', 'los', 'el', 'and', 'y', 'e', 'd', 'l', 'du', 'des']);

// Palabras que valen lo mismo en los dos idiomas o abreviadas: «Rep. of Korea» es «República de Corea».
const IGUALES = Object.fromEntries([
  ['rep', 'republic republica'], ['dem', 'democratic democratica'], ['reino', 'kingdom'],
  ['unid', 'united unido unidos unidas utd'], ['estados', 'states'], ['estado', 'state'],
  ['norte', 'north nord'], ['sur', 'south sud'], ['nueva', 'new nuevo'], ['popular', 'peoples people'],
  ['san', 'saint st santa santo sta sto sao'], ['isl', 'island islands isla islas is'],
  ['corea', 'korea'], ['arab', 'arabe arabes arabia'], ['federacion', 'federation federated federados']
].flatMap(([clave, palabras]) => palabras.split(' ').map(palabra => [palabra, clave])));

// Lo que rodea al nombre y no dice qué país es: «Delegación de Francia», «Reino de España», «Francia 2».
const GENERICAS = new Set(('delegacion delegation delegado delegada delegate embajada embassy gobierno government ' +
  'representante representative observador observadora observer pais country republic republica rep kingdom reino ' +
  'state estado principality principado grand gran duchy ducado sultanate sultanato commonwealth mancomunidad ' +
  'federal islamic islamica sovereign').split(' '));

export const normalizarTexto = texto => String(texto ?? '').normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().trim();

const palabrasDe = texto => normalizarTexto(texto)
  .replace(/['’´`]s\b/g, 's')
  .replace(/(?<=\b\p{L})\.(?=\s?\p{L}\b)/gu, '') // U.S.A. → usa
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ')
  .filter(palabra => palabra && !VACIAS.has(palabra));

const junta = palabras => palabras.join('');
// Doblar una letra que no toca es la falta más común: «Phillipines», «Morroco».
const sinDobles = texto => texto.replace(/(.)\1+/gu, '$1');
// Sin orden, para que «Korea, Republic of» valga igual que «Republic of Korea».
const clave = palabras => palabras.map(palabra => IGUALES[palabra] || palabra).sort().join(' ');

const porIso = new Map();
const porCodigo = new Map();
const porClave = new Map();
const porJunta = new Map();
const porLetras = new Map();

for (const linea of DATOS_PAISES.trim().split('\n')) {
  const [iso, codigos, es, en, otros] = linea.split('|');
  const nombres = [es, en, ...(otros ? otros.split(';') : [])];
  porIso.set(iso, { iso, es, en, buscables: nombres.map(normalizarTexto) });
  for (const codigo of [iso, ...codigos.split(',')]) if (codigo) porCodigo.set(codigo, iso);
  for (const nombre of nombres) {
    const palabras = palabrasDe(nombre);
    porClave.set(clave(palabras), iso);
    porJunta.set(junta(palabras), iso);
    // Sin iniciales sueltas: «S. Sudan» se confundiría con «Sudan» mal escrito.
    if (junta(palabras).length > 3 && palabras.every(palabra => palabra.length > 1)) porLetras.set(sinDobles(junta(palabras)), iso);
  }
}

// Cambios de una letra a otra (poner, quitar, cambiar o intercambiar dos seguidas); deja de contar al pasar de max.
function distancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let anterior = [];
  let fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) {
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) nueva[j] = Math.min(nueva[j], anterior[j - 2] + 1);
    }
    if (Math.min(...nueva) > max) return max + 1;
    anterior = fila;
    fila = nueva;
  }
  return fila[b.length];
}

const faltasAdmitidas = largo => (largo < 5 ? 0 : largo < 9 ? 1 : largo < 14 ? 2 : largo < 22 ? 3 : Math.min(6, Math.floor(largo / 6)));
// Una falta rara vez cambia el sonido con el que empieza la palabra; así «Prusia» no acaba en «Rusia».
const sonidoInicial = texto => texto.replace(/^h/, '')[0]?.replace(/[kq]/, 'c').replace('v', 'b').replace('y', 'i').replace('g', 'j');

function porParecido(escrito) {
  const texto = sinDobles(escrito);
  const max = faltasAdmitidas(texto.length);
  if (!max) return null;
  const inicio = sonidoInicial(texto);
  let mejor = max + 1;
  let isos = new Set();
  for (const [nombre, iso] of porLetras) {
    if (sonidoInicial(nombre) !== inicio) continue;
    const d = distancia(texto, nombre, Math.min(max, mejor));
    if (d < mejor) { mejor = d; isos = new Set([iso]); }
    else if (d === mejor) isos.add(iso);
  }
  // Si se parece igual a dos países («Nigera»), es mejor no adivinar.
  return mejor <= max && isos.size === 1 ? [...isos][0] : null;
}

function identificar(texto) {
  const crudo = String(texto ?? '').trim();
  if (!crudo) return null;
  const palabras = palabrasDe(crudo);
  const exacto = lista => (lista.length ? porClave.get(clave(lista)) || porJunta.get(junta(lista)) : null) || null;

  let iso = exacto(palabras);
  if (iso) return { iso, tipo: 'nombre' };
  const codigo = normalizarTexto(crudo).replace(/[.\s]/g, '');
  if (porCodigo.has(codigo)) return { iso: porCodigo.get(codigo), tipo: 'codigo' };

  const sinParentesis = palabrasDe(crudo.replace(/\([^)]*\)?/g, ' '));
  const sinAdornos = sinParentesis.filter(palabra => !GENERICAS.has(palabra) && !/^\d+$/.test(palabra));
  iso = exacto(sinParentesis) || exacto(sinAdornos);
  if (iso) return { iso, tipo: 'nombre' };

  for (const lista of [palabras, sinParentesis, sinAdornos]) {
    iso = porParecido(junta(lista));
    if (iso) return { iso, tipo: 'parecido' };
  }
  return null;
}

const vistos = new Map();

/**
 * País al que se refiere un texto: { iso, tipo } o null.
 * tipo: 'nombre' (escrito bien), 'codigo' (ISO u olímpico: ESP, GER) o 'parecido' (con faltas).
 */
export function identificarPais(texto) {
  const entrada = String(texto ?? '');
  if (entrada.length > 200) return null;
  if (!vistos.has(entrada)) {
    if (vistos.size > 3000) vistos.clear();
    vistos.set(entrada, identificar(entrada));
  }
  return vistos.get(entrada);
}

const MIEMBROS_PERMANENTES = new Set(['us', 'gb', 'fr', 'ru', 'cn']);
export const tieneVeto = texto => MIEMBROS_PERMANENTES.has(identificarPais(texto)?.iso);

const CONSEJO_DE_SEGURIDAD = /consejo de seguridad|security council|conseil de securite|\b(csnu|unsc)\b|^h?(cs|sc)\b/;

/**
 * ¿Es un Consejo de Seguridad? Es el único comité de la ONU con veto: Francia no lo tiene en ACNUR.
 * Lo dice su nombre; si todavía no tiene, su lista (los cinco permanentes en una mesa de quince o menos).
 */
export function esConsejoDeSeguridad(nombre, paises = []) {
  const limpio = normalizarTexto(nombre);
  if (limpio) return CONSEJO_DE_SEGURIDAD.test(limpio);
  return paises.length <= 15 && new Set(paises.map(p => identificarPais(p.nombre)?.iso).filter(iso => MIEMBROS_PERMANENTES.has(iso))).size === MIEMBROS_PERMANENTES.size;
}

/** La lista leída de un archivo o pegada, con el veto de quien no lo traía puesto (veto: null). */
export function conVeto(paises, nombreComite) {
  const consejo = esConsejoDeSeguridad(nombreComite, paises);
  return paises.map(pais => ({ ...pais, veto: Boolean(pais.veto ?? (consejo && tieneVeto(pais.nombre))) }));
}

/** ¿Los dos textos nombran el mismo país? «UK» y «Reino Unido», sí. */
export function mismoPais(a, b) {
  const iso = identificarPais(a)?.iso;
  return Boolean(iso) && iso === identificarPais(b)?.iso;
}

/**
 * El nombre bien escrito de una delegación que trae faltas («Alemaña», «brasil», «FRANCIA 2»), en el idioma
 * en el que venía; si vale para los dos («Iran»), en el de la página (idioma). Los códigos («UK»), los adornos («Reino de España») y lo que no es un país se quedan igual.
 */
export function nombreCorrecto(texto, idioma = 'es') {
  const escrito = String(texto ?? '').trim();
  const { iso, tipo } = identificarPais(escrito) || {};
  if (!iso || tipo === 'codigo') return escrito;
  const { es, en } = porIso.get(iso);
  const [, base, numero] = /^(.*?)(\s+\d+)?$/s.exec(escrito);
  const lejos = nombre => distancia(normalizarTexto(base), normalizarTexto(nombre), 99);
  const enIngles = String(idioma).startsWith('en') ? lejos(en) <= lejos(es) : lejos(en) < lejos(es);
  const nombre = enIngles ? en : es;
  return tipo === 'parecido' || !lejos(nombre) ? nombre + (numero || '') : escrito;
}

/** Un país bien escrito, en otro idioma: «Estados Unidos» → «United States». Lo que no es un país se queda igual. */
export function nombreEnIdioma(nombre, idioma) {
  const { iso, tipo } = identificarPais(nombre) || {};
  return tipo === 'nombre' ? porIso.get(iso)[String(idioma).startsWith('en') ? 'en' : 'es'] : nombre;
}

const cifras = texto => normalizarTexto(texto).replace(/\D+/g, ' ').trim();
// La misma delegación escrita dos veces: «kenia» y «Kenia», o «UK» y «Reino Unido». «Francia 1» y «Francia 2» son dos.
const mismaDelegacion = (a, b) => normalizarTexto(a) === normalizarTexto(b) || (mismoPais(a, b) && cifras(a) === cifras(b));

/** Las delegaciones de una lista sin las repetidas ni las que ya están en el comité (yaEstan). */
export function sinRepetidas(lista, yaEstan = []) {
  const unicas = [];
  for (const pais of lista) {
    if (![...yaEstan, ...unicas].some(otro => mismaDelegacion(otro.nombre, pais.nombre))) unicas.push(pais);
  }
  return unicas;
}

const empieza = (iso, consulta) => porIso.get(iso)?.buscables.some(nombre => nombre.startsWith(consulta));

/**
 * Busca delegaciones por cualquiera de los nombres de su país. Primero va la que se ha escrito entera
 * («UK» → Reino Unido antes que Ukraine); las faltas solo cuentan si no sale nada más.
 * otros: más textos de cada elemento en los que buscar (el equipo, por ejemplo).
 */
export function filtrarDelegaciones(lista, consulta, otros = () => []) {
  const q = normalizarTexto(consulta);
  if (!q) return lista;
  const pedido = identificarPais(consulta);
  const isoDe = item => identificarPais(item.nombre)?.iso;
  const exactas = pedido && pedido.tipo !== 'parecido' ? lista.filter(item => isoDe(item) === pedido.iso) : [];
  const resto = lista.filter(item => !exactas.includes(item) &&
    ([item.nombre, ...otros(item)].some(texto => normalizarTexto(texto).includes(q)) ||
      (q.length > 2 && empieza(isoDe(item), q))));
  if (exactas.length || resto.length) return [...exactas, ...resto];
  return pedido ? lista.filter(item => isoDe(item) === pedido.iso) : [];
}

/** Países que proponer mientras se escribe, con su nombre en el idioma de la interfaz. */
export function sugerirPaises(consulta, idioma = 'es', max = 6) {
  const lengua = String(idioma).startsWith('en') ? 'en' : 'es';
  const todos = [...porIso.values()].map(pais => ({ nombre: pais[lengua], iso: pais.iso }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, lengua));
  return filtrarDelegaciones(todos, consulta).slice(0, max);
}

// Si el pase de lista dejó a una delegación como ausente. Antes de pasar lista lo están todas: no dice nada.
export function figuraAusente(paises, nombre) {
  const presente = p => p?.estatus === 'Presente' || p?.estatus === 'Presente y Votando';
  const pais = (paises || []).find(p => p?.nombre === nombre);
  return Boolean(pais) && !presente(pais) && paises.some(presente);
}
