// Las plantillas que guarda cada cual en su navegador, desde el editor de la cámara. La clave lleva «__» para no
// viajar con el comité ni borrarse con él (ver SESSION_STORAGE_KEYS en utils/sessionValidator.js).
import { habilidadesDe, normalizarCamara } from '../../../backend/luax/src/shared/camara.mjs';
import { guardar } from '../../utils/almacen.js';

const CLAVE = 'openmun__plantillas_propias';
export const PROPIAS_CAMBIAN = 'openmun_plantillas_propias';
export const MAX_PROPIAS = 40;

const texto = (valor, max) => (typeof valor === 'string' ? valor.trim().slice(0, max) : '');
const COLOR = /^#[0-9a-f]{6}$/i;
// Una bandera es un código de país o una imagen; nada de direcciones de fuera, que avisarían a otro servidor.
const banderaValida = b => /^[a-z]{2}(-[a-z]{2,4})?$/.test(b) || /^data:image\/(svg\+xml|png|jpeg|webp|gif)[;,]/.test(b);

/** Una plantilla guardada o de un archivo, solo con lo que se entiende; null si no hay delegaciones. */
export function leerPlantilla(valor) {
  if (!valor || typeof valor !== 'object' || !Array.isArray(valor.paises)) return null;
  const vistos = new Set();
  const paises = valor.paises.slice(0, 1000).flatMap(p => {
    const nombre = texto(p?.nombre, 120);
    if (!nombre || vistos.has(nombre.toLowerCase())) return [];
    vistos.add(nombre.toLowerCase());
    const recursos = Object.fromEntries(Object.entries(p.recursos && typeof p.recursos === 'object' ? p.recursos : {}).filter(([id, n]) => /^[a-z0-9_-]{1,40}$/i.test(id) && Number.isSafeInteger(n)));
    // Una partida nueva empieza con los poderes sin gastar.
    const habilidades = habilidadesDe({ ...p, poderUsado: false }).map(h => ({ ...h, gastados: 0 }));
    return [{
      nombre, bandera: banderaValida(p.bandera) ? p.bandera : 'un', veto: p.veto === true,
      ...(p.observador === true && { sin_voto: true }), ...(p.sin_voto === true && { sin_voto: true }),
      ...(Number.isSafeInteger(p.escanos) && p.escanos > 0 && p.escanos <= 1000 && { escanos: p.escanos }),
      ...(COLOR.test(p.color) && { color: p.color }),
      ...Object.fromEntries([['siglas', 12], ['bloque', 120], ['cargo', 200]].map(([campo, max]) => [campo, texto(p[campo], max)]).filter(([, v]) => v)),
      ...(habilidades.length && { habilidades }), ...(Object.keys(recursos).length && { recursos })
    }];
  });
  const nombre = texto(valor.nombre, 120);
  if (!paises.length || !nombre) return null;
  const reglas = normalizarCamara(valor.reglas);
  return {
    id: /^propia_[a-z0-9]{1,40}$/.test(valor.id) ? valor.id : `propia_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    grupo: 'propias', propia: true, nombre, descripcion: texto(valor.descripcion, 300), categoria: '', paises,
    ...(reglas && { reglas: { ...reglas, fase: null } }),
    ...(Array.isArray(valor.temas) && { temas: valor.temas.map(tema => texto(tema, 300)).filter(Boolean).slice(0, 20) })
  };
}

export function leerPropias(almacen = globalThis.localStorage) {
  try {
    const lista = JSON.parse(almacen.getItem(CLAVE));
    return Array.isArray(lista) ? lista.map(leerPlantilla).filter(Boolean) : [];
  } catch { return []; }
}
function escribir(lista) {
  const cabe = guardar(CLAVE, lista, undefined, false);
  if (cabe) window.dispatchEvent(new Event(PROPIAS_CAMBIAN));
  return cabe;
}
/** Guarda una plantilla; con el nombre de otra propia, la sustituye. false si no cabe o no vale. */
export function guardarPropia(valor) {
  const nueva = leerPlantilla(valor);
  if (!nueva) return false;
  const otras = leerPropias().filter(p => p.nombre.toLowerCase() !== nueva.nombre.toLowerCase());
  return otras.length < MAX_PROPIAS && escribir([nueva, ...otras]);
}
/** Guarda la plantilla de un archivo sin tocar las que ya hay: con un nombre repetido entra como «Nombre (2)». El nombre, o ''. */
export function importarPropia(valor) {
  const nombre = texto(valor?.nombre, 120);
  let libre = nombre;
  for (let n = 2; nombre && existePropia(libre); n++) libre = `${nombre.slice(0, 114)} (${n})`;
  return guardarPropia({ ...valor, id: undefined, nombre: libre }) ? libre : '';
}
export const existePropia = nombre => leerPropias().some(p => p.nombre.toLowerCase() === nombre.trim().toLowerCase());
export const borrarPropia = id => escribir(leerPropias().filter(p => p.id !== id));

export function descargarPropia({ id: _id, grupo: _grupo, propia: _propia, categoria: _categoria, ...plantilla }) {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ formato: 'openmun-plantilla', version: 1, ...plantilla }, null, 2)], { type: 'application/json' }));
  const enlace = Object.assign(document.createElement('a'), { href: url, download: `${plantilla.nombre.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'plantilla'}.openmun.json` });
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
