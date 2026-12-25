// Scoring delegations: the rules shared by the server and the browser (contract: docs/PUNTUACION.md).
//
// The committee keeps one object, `puntuacion`, that only the chairs and the organization receive:
//   { v, ajustes, criterios, tipos, premios, evaluadores, marcas: { [hex16]: mark }, hojas: { [hex16]: sheet }, bajas? }
// A mark is one tick somebody gave; a sheet holds one evaluator's scores for one delegation. What the
// room already logs (speeches, motions, amendments) is never copied here: it is counted when shown
// (src/utils/puntuacion.js).
//
// Object keys are always our own hexadecimal ones. Ids and texts people write are values, never keys:
// committeeState.js drops any key that looks like a credential ("opinion" contains "pin").
//
// Like debate.mjs, nothing here reads the clock or random numbers, or mutates its input.

export const VERSION_PUNTUACION = 1;
// Bytes `puntuacion` may take of the chairs' 1 MB, so the speech log always has room of its own.
export const TOPE_PUNTUACION = 700 * 1024;
export const LIMITES_PUNTUACION = Object.freeze({ elementos: 40, evaluadores: 24, sesiones: 60, nombre: 60, descripcion: 200, comentario: 500, motivo: 200 });
export const BANDAS_PUNTUACION = Object.freeze([[1, 2], [3, 4], [5, 6], [7, 8], [9, 10]]);

// How long a browser keeps what it could not send (src/services/colaPuntuacion.js), and so how old a tick
// may say it is when it arrives.
export const VIDA_COLA = 7 * 24 * 3600 * 1000;
const MAX_BAJAS = 300;
const MAX_FECHA = 8640000000000000;
const CLAVE = /^[0-9a-f]{16}$/;
const ID = /^[a-z0-9]{2,16}$/;
const EVALUADOR = /^[pm][0-9a-f]{12}$/;
export const ASIENTO = /^m[0-9a-f]{12}$/;
export const esClavePuntuacion = valor => typeof valor === 'string' && CLAVE.test(valor);

// What the room logs by itself, and the prefix of the reference to one of those facts.
export const HECHOS = Object.freeze({ discurso: 'disc', mocion: 'moc', mocionAprobada: 'mocok', enmienda: 'enm', enmiendaAceptada: 'enmok' });
const REFERENCIA = /^(?:disc|moc|mocok|enm|enmok):.{1,120}$/;

// The built-in items have no name of their own: the interface translates them (scoring.* texts).
export const CRITERIOS_SERIE = Object.freeze(['ora', 'con', 'dip', 'lid', 'red', 'pro', 'pp']);
export const TIPOS_SERIE = Object.freeze([
  { id: 'disc', p: 2, tope: 3, auto: 'discurso' },
  { id: 'moc', p: 1, tope: 3, auto: 'mocion' },
  { id: 'mocok', p: 1, tope: 3, auto: 'mocionAprobada' },
  { id: 'enm', p: 2, tope: 3, auto: 'enmienda' },
  { id: 'enmok', p: 1, tope: 3, auto: 'enmiendaAceptada' },
  { id: 'poi', p: 1, tope: 3 },
  { id: 'poir', p: 1, tope: 3 },
  { id: 'roi', p: 1, tope: 3 },
  { id: 'rep', p: 1, tope: 3 },
  { id: 'patro', p: 3, tope: 2 },
  { id: 'firma', p: 1, tope: 2 },
  { id: 'repl', p: 0, tope: 0 },
  { id: 'orden', p: 0, tope: 0 },
  { id: 'amon', p: -2, tope: 0 }
].map(Object.freeze));
export const PREMIOS_SERIE = Object.freeze(['mejor', 'destac', 'mencion']);

const pesos = lista => Object.freeze(lista.map(([id, p]) => Object.freeze(id === 'pp' ? { id, p, u: true } : { id, p })));
export const PLANTILLAS_PUNTUACION = Object.freeze({
  general: pesos([['ora', 1], ['con', 1], ['dip', 1], ['lid', 1], ['red', 1], ['pro', 1], ['pp', 1]]),
  asamblea: pesos([['ora', 20], ['lid', 20], ['red', 20], ['dip', 15], ['pp', 15], ['pro', 10]]),
  seguridad: pesos([['ora', 15], ['lid', 15], ['red', 20], ['dip', 25], ['pp', 15], ['pro', 10]]),
  crisis: pesos([['ora', 15], ['lid', 10], ['red', 35], ['dip', 15], ['pp', 15], ['pro', 10]]),
  rapida: pesos([['ora', 1], ['con', 1], ['dip', 1]])
});

const AJUSTES = Object.freeze({ pesoRubrica: 75, objetivo: 8, ciego: true, cerrada: null });
export const puntuacionInicial = () => ({
  v: VERSION_PUNTUACION,
  ajustes: { ...AJUSTES },
  criterios: PLANTILLAS_PUNTUACION.general.map(item => ({ ...item })),
  tipos: TIPOS_SERIE.map(item => ({ ...item })),
  premios: PREMIOS_SERIE.map(id => ({ id })),
  evaluadores: [],
  marcas: {},
  hojas: {}
});

// Why an action is refused. The server answers with these texts and the browser finds its own
// translation from them (src/utils/mensajesServidor.js, scoring.errors.*).
export const MOTIVOS_PUNTUACION = Object.freeze({
  cerrada: 'La evaluación está cerrada. Ábrela de nuevo para cambiar algo.',
  delegacion: 'Esa delegación ya no está en la lista del comité, así que no se puede puntuar.',
  tipo: 'Ese tipo de tick no existe en la puntuación de este comité.',
  criterio: 'Ese criterio no existe en la rúbrica de este comité.',
  nota: 'La nota debe estar entre 0 y 10, de medio en medio punto.',
  valor: 'Ese valor no es válido para la puntuación.',
  texto: 'Ese texto de la puntuación es demasiado largo.',
  evaluador: 'No se sabe quién puntúa. Vuelve a entrar en la sala como Mesa.',
  evaluadores: 'Este comité ya tiene el máximo de personas evaluando.',
  limite: 'La puntuación de este comité ya tiene el máximo de elementos de esa lista.',
  lleno: 'La puntuación ha llegado a su tamaño máximo. Exporta y acorta comentarios.',
  version: 'Esta puntuación se hizo con una versión más nueva de OpenMUN. Actualiza la página para usarla.'
});

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const object = value => isObject(value) ? value : {};
const list = value => Array.isArray(value) ? value : [];
const iguales = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const esNumero = value => typeof value === 'number' && Number.isFinite(value);
const enPasos = (value, min, max, paso) => esNumero(value) && value >= min && value <= max && Number.isInteger(value / paso);
const acotar = (value, min, max, paso, porDefecto) => esNumero(value)
  ? Math.min(max, Math.max(min, Math.round(value / paso) * paso)) + 0 : porDefecto;
const esSesion = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_FECHA;
const porId = (a, b) => a < b ? -1 : a > b ? 1 : 0;

// Text as it is stored: no control characters (PostgreSQL refuses \0) nor halves of an emoji
// (jsonb refuses them, and one would stop the whole committee from being stored).
// eslint-disable-next-line no-control-regex
const limpiar = value => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]|\p{Surrogate}/gu, '').trim() : '';
const recortar = (value, max) => limpiar(limpiar(value).slice(0, max));
const esReferencia = value => typeof value === 'string' && REFERENCIA.test(value) && limpiar(value) === value;

const idDelegacion = value => (typeof value === 'string' && value && value.length <= 128) || Number.isSafeInteger(value) ? String(value) : null;

// The id a delegation is scored under: its own, or its name in old committees without ids (as votes do).
export const delegacionDe = pais => idDelegacion(pais?.id ?? pais?.nombre);
const claveNombre = nombre => typeof nombre === 'string' ? nombre.trim().toLocaleLowerCase('es') : '';

// 53-bit hash (cyrb53, public domain) of a text, as 16 hexadecimal digits.
function hash16(texto) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
}
// The same delegation and evaluator always have the same sheet, on any device.
export const claveHoja = (delegacion, evaluador) => hash16(delegacion + '|' + evaluador);

const seRepite = () => {
  const vistos = new Set();
  return id => vistos.has(id) || !vistos.add(id);
};

// ── Lists of the configuration ───────────────────────────────────────────────────────────────
const SERIE = { criterios: new Set(CRITERIOS_SERIE), tipos: new Set(TIPOS_SERIE.map(t => t.id)), premios: new Set(PREMIOS_SERIE) };
const NUEVO = { criterios: { p: 1 }, tipos: { p: 1, tope: 3 }, premios: {} };
// Each field a person may set: what it becomes (undefined removes it), or `rechazo` with a reason.
const rechazo = motivo => ({ motivo });
const campoTexto = max => value => {
  const texto = value == null ? '' : typeof value === 'string' ? limpiar(value) : null;
  return texto === null ? rechazo('valor') : texto.length > max ? rechazo('texto') : { valor: texto || undefined };
};
const campoSi = value => value == null || typeof value === 'boolean' ? { valor: value || undefined } : rechazo('valor');
const campoNumero = (min, max, paso) => value => enPasos(value, min, max, paso) ? { valor: value + 0 } : rechazo('valor');
const CAMPOS = {
  criterios: { n: campoTexto(LIMITES_PUNTUACION.nombre), p: campoNumero(0, 100, 0.5), d: campoTexto(LIMITES_PUNTUACION.descripcion), u: campoSi, x: campoSi },
  tipos: { n: campoTexto(LIMITES_PUNTUACION.nombre), p: campoNumero(-10, 10, 0.5), tope: campoNumero(0, 100, 1), x: campoSi },
  premios: {
    n: campoTexto(LIMITES_PUNTUACION.nombre),
    c: (value, { criterios }) => value == null || value === '' ? { valor: undefined }
      : criterios.some(c => c.id === value) ? { valor: value } : rechazo('criterio'),
    // Absent: undecided. '': declared void. An id: awarded.
    d: (value, { existe }) => value == null ? { valor: undefined } : value === '' ? { valor: '' }
      : existe(value) ? { valor: String(value) } : rechazo('delegacion'),
    m: campoTexto(LIMITES_PUNTUACION.motivo), x: campoSi
  }
};
const esLista = lista => typeof lista === 'string' && Object.hasOwn(CAMPOS, lista);

// One item with some fields changed: { item } or { motivo }.
function cambiarElemento(lista, previo, cambios, contexto) {
  const item = { ...previo };
  for (const campo of Object.keys(object(cambios))) {
    if (campo === 'id') continue;
    if (!Object.hasOwn(CAMPOS[lista], campo)) return rechazo('valor');
    const { valor, motivo } = CAMPOS[lista][campo](cambios[campo], contexto);
    if (motivo) return rechazo(motivo);
    if (valor === undefined) delete item[campo];
    else item[campo] = valor;
  }
  // Only the built-in items have a name to fall back to.
  return !item.n && !SERIE[lista].has(item.id) ? rechazo('valor') : { item };
}

// A list read from a file or from storage: what is not valid is dropped or brought within its limits.
function normalizarLista(lista, valor, porDefecto, contexto) {
  if (!Array.isArray(valor)) return porDefecto;
  const repetido = seRepite();
  const autoRepetido = seRepite();
  const items = [];
  for (const bruto of valor) {
    if (!isObject(bruto) || typeof bruto.id !== 'string' || !ID.test(bruto.id) || repetido(bruto.id) || items.length >= LIMITES_PUNTUACION.elementos) continue;
    const item = { id: bruto.id };
    const n = recortar(bruto.n, LIMITES_PUNTUACION.nombre);
    if (n) item.n = n;
    else if (!SERIE[lista].has(bruto.id)) item.n = bruto.id;
    if (lista === 'criterios') {
      item.p = acotar(bruto.p, 0, 100, 0.5, 1);
      const d = recortar(bruto.d, LIMITES_PUNTUACION.descripcion);
      if (d) item.d = d;
      if (bruto.u === true) item.u = true;
    } else if (lista === 'tipos') {
      item.p = acotar(bruto.p, -10, 10, 0.5, 1);
      item.tope = acotar(bruto.tope, 0, 100, 1, 3);
      // Two types counting the same fact would count it twice.
      if (typeof bruto.auto === 'string' && Object.hasOwn(HECHOS, bruto.auto) && !autoRepetido(bruto.auto)) item.auto = bruto.auto;
    } else {
      if (contexto.criterios.some(c => c.id === bruto.c)) item.c = bruto.c;
      if (bruto.d === '') item.d = '';
      else if (idDelegacion(bruto.d)) item.d = idDelegacion(bruto.d);
      const m = recortar(bruto.m, LIMITES_PUNTUACION.motivo);
      if (m) item.m = m;
    }
    if (bruto.x === true) item.x = true;
    items.push(item);
  }
  return items;
}

const versionNueva = valor => isObject(valor) && Number(valor.v) > VERSION_PUNTUACION;
export const puntuacionDeOtraVersion = versionNueva;

// Any stored or imported value as a valid `puntuacion`, or null when there is none. One written by a
// newer version is returned untouched: nothing of it is lost, and no action changes it.
export function normalizarPuntuacion(valor) {
  if (!isObject(valor)) return null;
  if (versionNueva(valor)) return valor;
  if (!['ajustes', 'criterios', 'tipos', 'premios', 'marcas', 'hojas'].some(clave => valor[clave] !== undefined)) return null;
  const inicial = puntuacionInicial();
  const bruto = object(valor.ajustes);
  const cerrada = object(bruto.cerrada);
  const ajustes = {
    pesoRubrica: acotar(bruto.pesoRubrica, 0, 100, 1, AJUSTES.pesoRubrica),
    objetivo: acotar(bruto.objetivo, 1, 50, 0.5, AJUSTES.objetivo),
    ciego: typeof bruto.ciego === 'boolean' ? bruto.ciego : AJUSTES.ciego,
    cerrada: EVALUADOR.test(cerrada.a) && esSesion(cerrada.h) ? { a: cerrada.a, h: cerrada.h } : null
  };
  const criterios = normalizarLista('criterios', valor.criterios, inicial.criterios);
  const tipos = normalizarLista('tipos', valor.tipos, inicial.tipos);
  const premios = normalizarLista('premios', valor.premios, inicial.premios, { criterios });
  const repetido = seRepite();
  const evaluadores = list(valor.evaluadores)
    .filter(e => isObject(e) && typeof e.id === 'string' && EVALUADOR.test(e.id) && !repetido(e.id))
    .slice(0, LIMITES_PUNTUACION.evaluadores).map(e => ({ id: e.id, n: recortar(e.n, LIMITES_PUNTUACION.nombre) }))
    .sort((a, b) => porId(a.id, b.id));

  const idsTipos = new Set(tipos.map(t => t.id));
  const marcas = {};
  for (const [clave, m] of Object.entries(object(valor.marcas))) {
    const d = idDelegacion(m?.d);
    if (!CLAVE.test(clave) || !d || !idsTipos.has(m.t) || !EVALUADOR.test(m.a) || !esSesion(m.h)) continue;
    const marca = { d, t: m.t, a: m.a, h: m.h };
    const motivo = recortar(m.m, LIMITES_PUNTUACION.motivo);
    if (motivo) marca.m = motivo;
    // A discard that lost its reference would become a tick that scores.
    if (m.x !== undefined) {
      if (!esReferencia(m.x)) continue;
      marca.x = m.x;
    }
    marcas[clave] = marca;
  }

  const idsCriterios = new Set(criterios.map(c => c.id));
  const hojas = {};
  for (const h of Object.values(object(valor.hojas))) {
    const d = idDelegacion(h?.d);
    if (!d || !EVALUADOR.test(h.a)) continue;
    const clave = claveHoja(d, h.a);
    if (Object.hasOwn(hojas, clave)) continue;
    const sesionRepetida = seRepite();
    const s = list(h.s).filter(item => isObject(item) && esSesion(item.s) && !sesionRepetida(item.s)).map(item => {
      const notaRepetida = seRepite();
      return parteDeHoja(item.s, list(item.v)
        .filter(v => Array.isArray(v) && idsCriterios.has(v[0]) && esNumero(v[1]) && !notaRepetida(v[0]))
        .map(([c, nota]) => [c, acotar(nota, 0, 10, 0.5)]), recortar(item.c, LIMITES_PUNTUACION.comentario), item.f === 1 || item.f === true);
    }).filter(Boolean).sort((a, b) => a.s - b.s).slice(-LIMITES_PUNTUACION.sesiones);
    if (s.length) hojas[clave] = { d, a: h.a, s };
  }
  const bajaRepetida = seRepite();
  const bajas = list(valor.bajas).map(b => ({ d: idDelegacion(b?.d), n: recortar(b?.n, 200) }))
    .filter(b => b.d && b.n && !bajaRepetida(b.d)).slice(0, MAX_BAJAS);
  return { v: VERSION_PUNTUACION, ajustes, criterios, tipos, premios, evaluadores, marcas, hojas, ...(bajas.length && { bajas }) };
}

const esNuestra = p => isObject(p) && !versionNueva(p) && isObject(p.marcas) && isObject(p.hojas);
const conDatos = p => new Set([...Object.values(p.marcas), ...Object.values(p.hojas), ...list(p.premios)].map(x => x?.d).filter(Boolean));

// ── When the list of delegations changes ─────────────────────────────────────────────────────
// Scores hang from the id of a delegation, and importing a list or adding a country always makes new
// ids. One that comes in with the name of a delegation already here, or of one that was scored and then
// removed, is that delegation: it keeps its id, and with it its scores.
export function conservarIds(antes, despues, puntuacion) {
  if (!Array.isArray(despues)) return despues;
  const previas = list(antes).filter(c => delegacionDe(c) !== null);
  const conocidas = new Map((esNuestra(puntuacion) ? list(puntuacion.bajas) : []).map(b => [claveNombre(b.n), b.d]));
  const vistos = new Set();
  for (const c of previas) {
    const nombre = claveNombre(c.nombre);
    // Two delegations with one name: nobody can tell which one it is.
    conocidas.set(nombre, vistos.has(nombre) ? null : c.id ?? c.nombre);
    vistos.add(nombre);
  }
  const ids = new Set(previas.map(delegacionDe));
  const usados = new Set(despues.map(delegacionDe));
  let cambia = false;
  const siguiente = despues.map(c => {
    if (!isObject(c) || ids.has(delegacionDe(c))) return c;
    const id = conocidas.get(claveNombre(c.nombre));
    if (id == null || c.id === id || usados.has(String(id))) return c;
    usados.add(String(id));
    cambia = true;
    return { ...c, id };
  });
  return cambia ? siguiente : despues;
}

// The names of the delegations that had scores and are no longer in the list.
export function recordarBajas(p, antes, despues) {
  if (!esNuestra(p)) return p;
  const presentes = new Set(list(despues).map(delegacionDe));
  const puntuadas = conDatos(p);
  const previas = list(p.bajas);
  const nuevas = list(antes).filter(c => puntuadas.has(delegacionDe(c)) && !presentes.has(delegacionDe(c)) && recortar(c.nombre, 200))
    .map(c => ({ d: delegacionDe(c), n: recortar(c.nombre, 200) }));
  const quedan = previas.filter(b => !presentes.has(b.d) && !nuevas.some(n => n.d === b.d));
  if (!nuevas.length && quedan.length === previas.length) return p;
  const { bajas: _bajas, ...resto } = p;
  const bajas = [...nuevas, ...quedan].slice(0, MAX_BAJAS);
  return bajas.length ? { ...resto, bajas } : resto;
}

// The first clock of the committee opens its first session. What was scored while there was none belongs
// to it: left in «no session» it would seem to have been erased. What belongs to no session stays where it
// is: the single-score criteria and the general comment about the delegation.
export function abrirPrimeraSesion(p, inicio) {
  if (!esNuestra(p) || !esSesion(inicio) || !inicio) return p;
  const unicos = new Set(list(p.criterios).filter(c => c.u).map(c => c.id));
  let cambia = false;
  const hojas = Object.fromEntries(Object.entries(p.hojas).map(([clave, hoja]) => {
    const cero = hoja.s.find(parte => parte.s === 0);
    const mueve = cero?.v.filter(([c]) => !unicos.has(c)) ?? [];
    if (!mueve.length) return [clave, hoja];
    cambia = true;
    const suya = hoja.s.find(parte => parte.s === inicio) || { s: inicio, v: [] };
    const partes = [parteDeHoja(0, cero.v.filter(([c]) => unicos.has(c)), cero.c),
      parteDeHoja(inicio, [...suya.v, ...mueve.filter(([c]) => !suya.v.some(([x]) => x === c))], suya.c, suya.f),
      ...hoja.s.filter(parte => parte.s !== 0 && parte.s !== inicio)];
    return [clave, { ...hoja, s: partes.filter(Boolean).sort((a, b) => a.s - b.s) }];
  }));
  return cambia ? { ...p, hojas } : p;
}

// How long before the first clock of the committee something may have happened and still be part of its
// first session: motions and ticks usually come before anybody speaks.
export const ANTES_DE_EMPEZAR = 12 * 3600 * 1000;

// A backup loaded by somebody who is not the organization. What a personal profile signed is only ever
// changed by that profile: what the committee already has from it stays, and what the file says it wrote
// and nobody here can confirm comes in under a seat of its own, never under that profile.
// importada null: a backup without scoring, which empties the rest.
export function importarPuntuacion(actual, importada, { propio = null } = {}) {
  if (importada && !esNuestra(importada)) return importada;
  const aqui = esNuestra(actual) ? actual : { marcas: {}, hojas: {}, evaluadores: [], ajustes: {} };
  const ajena = a => typeof a === 'string' && a.startsWith('p') && a !== propio;
  const asiento = a => 'm' + a.slice(1);
  const firmadas = mapa => Object.entries(mapa).filter(([, x]) => ajena(x.a));
  if (!importada) {
    const suyas = [firmadas(aqui.marcas), firmadas(aqui.hojas)];
    if (!suyas.some(entradas => entradas.length)) return importada;
    importada = { ...actual, marcas: {}, hojas: {} };
  }
  const marcas = Object.fromEntries(Object.entries(importada.marcas).map(([clave, m]) => [clave, ajena(m.a) ? { ...m, a: asiento(m.a) } : m]));
  for (const [clave, m] of firmadas(aqui.marcas)) marcas[clave] = m;
  const hojas = {};
  for (const h of Object.values(importada.hojas)) {
    if (ajena(h.a) && Object.hasOwn(aqui.hojas, claveHoja(h.d, h.a))) continue;
    const a = ajena(h.a) ? asiento(h.a) : h.a;
    hojas[claveHoja(h.d, a)] ??= { ...h, a };
  }
  for (const [clave, h] of firmadas(aqui.hojas)) hojas[clave] = h;
  const cerrada = importada.ajustes?.cerrada;
  const firmaCierre = cerrada && ajena(cerrada.a) && !iguales(cerrada, aqui.ajustes?.cerrada) ? { ...cerrada, a: asiento(cerrada.a) } : cerrada;
  const usados = new Set([...Object.values(marcas), ...Object.values(hojas), ...(firmaCierre ? [firmaCierre] : [])].map(x => x.a));
  const evaluadores = new Map();
  // The names of the profiles are the ones the committee has, not the file's.
  for (const e of aqui.evaluadores) if (e.id.startsWith('p') && usados.has(e.id)) evaluadores.set(e.id, e);
  for (const e of list(importada.evaluadores)) {
    if (!isObject(e) || typeof e.id !== 'string' || evaluadores.has(e.id)) continue;
    if (!ajena(e.id)) evaluadores.set(e.id, e);
    else if (usados.has(asiento(e.id))) evaluadores.set(asiento(e.id), { id: asiento(e.id), n: recortar(e.n, 50) + ' (copia)' });
  }
  return normalizarPuntuacion({ ...importada, ajustes: { ...importada.ajustes, cerrada: firmaCierre }, marcas, hojas, evaluadores: [...evaluadores.values()] });
}

// One session of a sheet, always written the same way; null when nothing is left in it.
function parteDeHoja(s, v, c, f) {
  if (!v.length && !c && !f) return null;
  const parte = { s, v: [...v].sort((a, b) => porId(a[0], b[0])) };
  if (c) parte.c = c;
  if (f) parte.f = 1;
  return parte;
}

// ── Actions ──────────────────────────────────────────────────────────────────────────────────
export const PUNTUACION_ACTIONS = Object.freeze(['puntuarMarca', 'quitarMarca', 'puntuarNota', 'anotarHoja',
  'guardarElementoPuntuacion', 'ajustarPuntuacion', 'aplicarPlantillaPuntuacion', 'nombrarEvaluador']);
const ACCIONES = new Set(PUNTUACION_ACTIONS);
export const esAccionPuntuacion = type => ACCIONES.has(type);

// Whoever scores is on the list of evaluators, with the name they gave ('' until then). The list is
// kept in the order of its ids, so two people starting at once end up with the same list.
function conEvaluador(p, id, nombre) {
  const previo = p.evaluadores.find(e => e.id === id);
  const n = nombre === undefined ? previo?.n ?? '' : nombre;
  if (previo) return previo.n === n ? p : { ...p, evaluadores: p.evaluadores.map(e => e === previo ? { id, n } : e) };
  if (p.evaluadores.length >= LIMITES_PUNTUACION.evaluadores) return null;
  return { ...p, evaluadores: [...p.evaluadores, { id, n }].sort((a, b) => porId(a.id, b.id)) };
}

function cambiarHoja(p, d, a, s, cambiar) {
  const clave = claveHoja(d, a);
  const hoja = p.hojas[clave] || { d, a, s: [] };
  if (hoja.d !== d || hoja.a !== a) return rechazo('valor'); // another pair has this key
  const previa = hoja.s.find(parte => parte.s === s);
  const parte = cambiar(previa || { s, v: [] });
  if (iguales(previa ?? null, parte)) return { puntuacion: p };
  const partes = [...hoja.s.filter(item => item !== previa), ...(parte ? [parte] : [])].sort((x, y) => x.s - y.s);
  if (partes.length > LIMITES_PUNTUACION.sesiones) return rechazo('limite');
  const hojas = { ...p.hojas };
  if (partes.length) hojas[clave] = { d, a, s: partes };
  else delete hojas[clave];
  return { puntuacion: { ...p, hojas } };
}

// A criterion scored once: the scores this person gave it by session, before it was one, are replaced by
// the new one. Left behind they would keep counting out of sight.
function soloEnCero(p, d, a, criterio) {
  const clave = claveHoja(d, a);
  const hoja = p.hojas[clave];
  if (hoja?.d !== d || hoja.a !== a || !hoja.s.some(parte => parte.s && parte.v.some(([c]) => c === criterio))) return p;
  const s = hoja.s.map(parte => parte.s ? parteDeHoja(parte.s, parte.v.filter(([c]) => c !== criterio), parte.c, parte.f) : parte).filter(Boolean);
  return { ...p, hojas: { ...p.hojas, [clave]: { ...hoja, s } } };
}

function colocar(items, item, antesDe) {
  const donde = items.findIndex(i => i.id === item.id);
  if (antesDe === undefined || antesDe === item.id) return donde === -1 ? [...items, item] : items.map((i, n) => n === donde ? item : i);
  const resto = items.filter(i => i.id !== item.id);
  const destino = antesDe === null ? -1 : resto.findIndex(i => i.id === antesDe);
  return destino === -1 ? [...resto, item] : [...resto.slice(0, destino), item, ...resto.slice(destino)];
}

function ajustar(p, cambios, a, at) {
  const ajustes = { ...p.ajustes };
  for (const campo of Object.keys(object(cambios))) {
    const valor = cambios[campo];
    if (campo === 'pesoRubrica' && enPasos(valor, 0, 100, 1)) ajustes.pesoRubrica = valor + 0;
    else if (campo === 'objetivo' && enPasos(valor, 1, 50, 0.5)) ajustes.objetivo = valor;
    else if (campo === 'ciego' && typeof valor === 'boolean') ajustes.ciego = valor;
    else if (campo === 'cerrada' && (valor === null || typeof valor === 'boolean')) {
      if (valor && !a) return rechazo('evaluador');
      ajustes.cerrada = valor ? ajustes.cerrada || { a, h: at } : null;
    } else return rechazo('valor');
  }
  return { puntuacion: iguales(ajustes, p.ajustes) ? p : { ...p, ajustes } };
}

// A template (or a rubric loaded from another committee): its criteria first and in its order; the
// others are archived with their scores. Types are only added or updated.
function aplicarPlantilla(p, datos, contexto) {
  if (!Array.isArray(datos.criterios) || !datos.criterios.length || (datos.tipos !== undefined && !Array.isArray(datos.tipos))) return rechazo('valor');
  let next = p;
  for (const lista of ['criterios', 'tipos']) {
    if (datos[lista] === undefined) continue;
    const repetido = seRepite();
    const puestos = [];
    for (const nuevo of datos[lista]) {
      if (!isObject(nuevo) || typeof nuevo.id !== 'string' || !ID.test(nuevo.id) || repetido(nuevo.id)) return rechazo('valor');
      const { auto: _auto, ...cambios } = nuevo; // only the built-in types count what the room logs
      const { item, motivo } = cambiarElemento(lista, p[lista].find(i => i.id === nuevo.id) || { id: nuevo.id, ...NUEVO[lista] },
        { x: false, ...cambios }, contexto);
      if (motivo) return rechazo(motivo);
      puestos.push(item);
    }
    const nuevos = new Map(puestos.map(item => [item.id, item]));
    const items = lista === 'criterios'
      ? [...puestos, ...p.criterios.filter(i => !nuevos.has(i.id)).map(i => i.x ? i : { ...i, x: true })]
      : [...p.tipos.map(i => nuevos.get(i.id) || i), ...puestos.filter(i => !p.tipos.some(t => t.id === i.id))];
    if (items.length > LIMITES_PUNTUACION.elementos) return rechazo('limite');
    if (!iguales(items, p[lista])) next = { ...next, [lista]: items };
  }
  if (datos.ajustes === undefined) return { puntuacion: next };
  return isObject(datos.ajustes) && !Object.hasOwn(datos.ajustes, 'cerrada') ? ajustar(next, datos.ajustes) : rechazo('valor');
}

// Apply one action: { puntuacion } (the same object when nothing changed) or, refused, { motivo }.
// paises: the committee's current delegations. The payload names the evaluator (a) and may name them
// (an); on the server both are its own (realtime/handlers/committee.js), whatever the browser sent.
export function aplicarPuntuacion(previa, action, { paises } = {}) {
  const datos = object(action.payload);
  const at = esSesion(action.at) ? action.at : 0;
  if (versionNueva(previa)) return rechazo('version');
  const p = isObject(previa) && isObject(previa.marcas) && isObject(previa.hojas) && isObject(previa.ajustes) &&
    [previa.criterios, previa.tipos, previa.premios, previa.evaluadores].every(Array.isArray)
    ? previa : normalizarPuntuacion(previa) || puntuacionInicial();
  const { type } = action;
  if (p.ajustes.cerrada) {
    // Closed: it only opens again (and closing it twice is not a mistake).
    const cambios = type === 'ajustarPuntuacion' ? object(datos.cambios) : {};
    if (cambios.cerrada === true && Object.keys(cambios).length === 1) return { puntuacion: previa };
    if (!Object.hasOwn(cambios, 'cerrada') || cambios.cerrada) return rechazo('cerrada');
  }

  const existe = id => idDelegacion(id) !== null && list(paises).some(c => delegacionDe(c) === String(id));
  const a = typeof datos.a === 'string' && EVALUADOR.test(datos.a) ? datos.a : null;
  const nombre = datos.an === undefined ? undefined : recortar(datos.an, LIMITES_PUNTUACION.nombre);
  const contexto = { criterios: p.criterios, existe };
  // Nothing changed: the committee keeps no copy of the defaults it never touched.
  const listo = resultado => resultado.motivo ? resultado : { puntuacion: resultado.puntuacion === p ? previa : resultado.puntuacion };
  const firmado = resultado => {
    if (resultado.motivo || resultado.puntuacion === p) return listo(resultado);
    const puntuacion = conEvaluador(resultado.puntuacion, a, nombre);
    return puntuacion ? { puntuacion } : rechazo('evaluadores');
  };

  switch (type) {
    case 'puntuarMarca': {
      if (!a) return rechazo('evaluador');
      if (!esClavePuntuacion(datos.id)) return rechazo('valor');
      if (Object.hasOwn(p.marcas, datos.id)) return { puntuacion: previa };
      if (!existe(datos.d)) return rechazo('delegacion');
      const tipo = p.tipos.find(t => t.id === datos.t);
      if (!tipo) return rechazo('tipo');
      const motivo = datos.m == null ? '' : typeof datos.m === 'string' ? limpiar(datos.m) : null;
      if (motivo === null) return rechazo('valor');
      if (motivo.length > LIMITES_PUNTUACION.motivo) return rechazo('texto');
      const marca = { d: String(datos.d), t: tipo.id, a,
        // A tick made offline keeps its own time, so it falls in the session it belongs to.
        h: esSesion(datos.h) && datos.h >= at - VIDA_COLA && datos.h <= at + 60_000 ? datos.h : at };
      if (motivo) marca.m = motivo;
      if (datos.x != null) {
        if (!esReferencia(datos.x) || !tipo.auto || HECHOS[tipo.auto] !== datos.x.split(':')[0]) return rechazo('valor');
        marca.x = datos.x;
      }
      return firmado({ puntuacion: { ...p, marcas: { ...p.marcas, [datos.id]: marca } } });
    }
    case 'quitarMarca': {
      if (!esClavePuntuacion(datos.id)) return rechazo('valor');
      if (!Object.hasOwn(p.marcas, datos.id)) return { puntuacion: previa };
      const marcas = { ...p.marcas };
      delete marcas[datos.id];
      return { puntuacion: { ...p, marcas } };
    }
    case 'puntuarNota': {
      if (!a) return rechazo('evaluador');
      if (!existe(datos.d)) return rechazo('delegacion');
      const criterio = p.criterios.find(c => c.id === datos.c);
      if (!criterio) return rechazo('criterio');
      if (!esSesion(datos.s)) return rechazo('valor');
      if (datos.v !== null && !enPasos(datos.v, 0, 10, 0.5)) return rechazo('nota');
      const sinOtras = criterio.u ? soloEnCero(p, String(datos.d), a, criterio.id) : p;
      return firmado(cambiarHoja(sinOtras, String(datos.d), a, criterio.u ? 0 : datos.s, parte => parteDeHoja(parte.s,
        [...parte.v.filter(([c]) => c !== criterio.id), ...(datos.v === null ? [] : [[criterio.id, datos.v + 0]])], parte.c, parte.f)));
    }
    case 'anotarHoja': {
      if (!a) return rechazo('evaluador');
      if (!existe(datos.d)) return rechazo('delegacion');
      if (!esSesion(datos.s) || (datos.c === undefined && datos.f === undefined)) return rechazo('valor');
      if (datos.c != null && typeof datos.c !== 'string') return rechazo('valor');
      const comentario = limpiar(datos.c);
      if (comentario.length > LIMITES_PUNTUACION.comentario) return rechazo('texto');
      if (datos.f != null && ![0, 1, true, false].includes(datos.f)) return rechazo('valor');
      return firmado(cambiarHoja(p, String(datos.d), a, datos.s, parte => parteDeHoja(parte.s, parte.v,
        datos.c === undefined ? parte.c : comentario, datos.f === undefined ? parte.f : Boolean(datos.f))));
    }
    case 'guardarElementoPuntuacion': {
      const { lista, id } = datos;
      if (!esLista(lista) || typeof id !== 'string' || !ID.test(id) || !isObject(datos.cambios)) return rechazo('valor');
      if (datos.antesDe != null && typeof datos.antesDe !== 'string') return rechazo('valor');
      const previo = p[lista].find(i => i.id === id);
      if (!previo && p[lista].length >= LIMITES_PUNTUACION.elementos) return rechazo('limite');
      const { item, motivo } = cambiarElemento(lista, previo || { id, ...NUEVO[lista] }, datos.cambios, contexto);
      if (motivo) return rechazo(motivo);
      const items = colocar(p[lista], item, datos.antesDe);
      return listo({ puntuacion: iguales(items, p[lista]) ? p : { ...p, [lista]: items } });
    }
    case 'ajustarPuntuacion': {
      if (!isObject(datos.cambios)) return rechazo('valor');
      const resultado = ajustar(p, datos.cambios, a, at);
      return resultado.puntuacion?.ajustes.cerrada && !p.ajustes.cerrada ? firmado(resultado) : listo(resultado);
    }
    case 'aplicarPlantillaPuntuacion':
      return listo(aplicarPlantilla(p, datos, contexto));
    case 'nombrarEvaluador': {
      if (!a) return rechazo('evaluador');
      const n = typeof datos.n === 'string' ? limpiar(datos.n) : '';
      if (!n) return rechazo('valor');
      if (n.length > LIMITES_PUNTUACION.nombre) return rechazo('texto');
      const puntuacion = conEvaluador(p, a, nombre || n);
      return puntuacion ? listo({ puntuacion }) : rechazo('evaluadores');
    }
    default:
      return { puntuacion: previa };
  }
}

// The same as a reducer: a refused action changes nothing.
export function reducePuntuacion(puntuacion, action, contexto) {
  const resultado = aplicarPuntuacion(puntuacion, action, contexto);
  return resultado.motivo ? puntuacion : resultado.puntuacion;
}
