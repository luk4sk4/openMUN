// El editor de una cámara propia (components/camara/EditorCamara.jsx): lo que la Mesa escribe en sus casillas
// (el borrador) y lo que se envía al comité (configurarCamara, en backend/luax/src/shared/debate.mjs).
import { esParlamento, habilidadesDe, normalizarCamara, situacionesDe, tienePersonajes } from '../../backend/luax/src/shared/camara.mjs';
import { identificarPais } from './paises.js';
import { obtenerIniciales } from './flags.js';

// Doce colores que se distinguen entre sí sobre el tema claro y el oscuro. Son datos de cada grupo, como los de las plantillas.
export const COLORES = Object.freeze(['#d0312d', '#2f6fb5', '#3f8f4f', '#e08a1e', '#7a52a3', '#20a5b8', '#c2569a', '#8a6a3b', '#5a6b7d', '#b9a21f', '#1f7a6d', '#a34b2a']);
export const colorLibre = usados => COLORES.find(c => !usados.includes(c)) ?? COLORES[usados.length % COLORES.length];

let cuenta = 0;
// Solo letras y cifras, y con una letra delante: acaba siendo la clave de un objeto (los recursos de un personaje).
export const nuevaClave = (prefijo = 'g') => `${prefijo}${Date.now().toString(36)}${(cuenta++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const oscuro = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 < 140;
};
const escapar = texto => texto.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// La insignia de quien no tiene bandera: sus siglas sobre su color, como en las plantillas.
export function insignia(siglas, color) {
  const letras = String(siglas || '').slice(0, 5);
  const tamano = [15, 15, 15, 14, 11.5, 9.5][letras.length];
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 30'><rect width='40' height='30' fill='${color}'/><text x='20' y='20' text-anchor='middle' font-family='Inter,Arial,sans-serif' font-weight='700' font-size='${tamano}' fill='${oscuro(color) ? '#ffffff' : '#1a1a1a'}'>${escapar(letras)}</text></svg>`)
    .replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%3A/g, ':').replace(/%2F/g, '/').replace(/%2C/g, ',');
}
const esInsignia = bandera => typeof bandera === 'string' && bandera.startsWith('data:image/svg+xml') && bandera.includes('text-anchor');
const sinBandera = bandera => !bandera || bandera === 'un' || bandera === '🌐' || esInsignia(bandera);

// ── Mayorías ──
export const CLASES_MAYORIA = Object.freeze(['mas_si_que_no', 'mitad', 'tres_quintos', 'dos_tercios', 'tres_cuartos', 'dos_tercios_emitidos', 'unanimidad_bloques', 'fija']);
const PARTES = { mitad: total => Math.floor(total / 2) + 1, tres_quintos: total => Math.ceil(total * 3 / 5), dos_tercios: total => Math.ceil(total * 2 / 3), tres_cuartos: total => Math.ceil(total * 3 / 4) };
export const esParte = clase => clase in PARTES;
export const votosDeMayoria = (m, total) => (esParte(m.clase) ? PARTES[m.clase](total) : Number(m.votos) || null);
const claseDe = (m, total) => m.regla ?? (Object.keys(PARTES).find(clase => total > 1 && PARTES[clase](total) === m.votos) || 'fija');

// ── Del comité al borrador ──
const cifra = n => (n ? String(n) : '');
const minutos = segundos => (segundos ? String(Math.round(segundos / 6) / 10) : '');
export const grupoNuevo = (campos = {}) => ({ id: nuevaClave(), nuevo: true, nombre: '', siglas: '', color: COLORES[0], bandera: '', escanos: '', bloque: '', cargo: '', habilidades: [], recursos: {}, ...campos });

/** El borrador de lo que hay en el comité. tipo: qué se pide si todavía no tiene reglas ('parlamento' o 'personajes'). */
export function borradorDe(camara, paises, tipo = 'parlamento') {
  const usados = [];
  const grupos = paises.map(p => {
    const color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color.toLowerCase() : colorLibre(usados);
    usados.push(color);
    return {
      id: p.id, nombre: p.nombre, siglas: p.siglas || '', color, bandera: p.bandera || '', escanos: cifra(p.escanos), bloque: p.bloque || '', cargo: p.cargo || '', observador: p.observador === true,
      habilidades: habilidadesDe(p).map(h => ({ clave: nuevaClave('h'), texto: h.texto, usos: cifra(h.usos), gastados: h.gastados })),
      recursos: Object.fromEntries(Object.entries(p.recursos || {}).map(([id, n]) => [id, String(n)]))
    };
  });
  const total = totalDe(grupos);
  const c = normalizarCamara(camara);
  return {
    parlamento: c ? esParlamento(c) : tipo === 'parlamento',
    personajes: c ? tienePersonajes(c) : tipo === 'personajes',
    disposicion: c?.disposicion || (tipo === 'personajes' ? 'circulo' : 'hemiciclo'),
    abstencion: c?.sinAbstencion !== true, favor: c?.etiquetas?.favor || '', contra: c?.etiquetas?.contra || '', desempate: c?.desempate || '',
    inicio: c?.inicio || '', apertura: c?.apertura || '',
    grupos,
    // Sin plantilla se empieza con las dos de casi todas las cámaras; en una crisis, con la más sencilla.
    mayorias: c ? c.mayorias.map(m => ({ clave: nuevaClave('m'), nombre: m.nombre, clase: claseDe(m, total), votos: cifra(m.votos) }))
      : [{ clave: nuevaClave('m'), nombre: '', clase: 'mas_si_que_no', votos: '' }, ...(tipo === 'parlamento' ? [{ clave: nuevaClave('m'), nombre: '', clase: 'mitad', votos: '' }] : [])],
    turnos: (c?.turnos ?? []).map(turno => ({ clave: nuevaClave('t'), nombre: turno.nombre, minutos: minutos(turno.segundos), nota: turno.nota || '' })),
    situaciones: situacionesDe(c).map(s => ({ ...s, nombre: s.nombre || '' })),
    recursos: (c?.recursos ?? []).map(r => ({ ...r }))
  };
}

const conNombre = lista => lista.filter(x => x.nombre.trim());
/** Los votos de todos: los escaños, o uno por cabeza. Quien observa no cuenta. */
export function totalDe(grupos) {
  return conNombre(grupos).reduce((suma, g) => suma + (g.observador ? 0 : Number(g.escanos) || 1), 0);
}

// ── Del borrador al comité ──
const numero = texto => Number(String(texto).trim().replace(',', '.'));
const enteroEntre = (texto, min, max) => Number.isSafeInteger(numero(texto)) && numero(texto) >= min && numero(texto) <= max;

/** Lo que falta o está mal: [{ seccion, clave, error }], en el orden en que se ve. error es una clave de textosEditor. */
export function erroresDe(b) {
  const errores = [];
  const mal = (seccion, clave, error) => errores.push({ seccion, clave, error });
  if (!b.parlamento && !b.personajes) mal('general', 'tipo', 'errorTipo');
  const vistos = new Set();
  for (const g of b.grupos) {
    const nombre = g.nombre.trim().toLowerCase();
    if (!nombre) { if (g.escanos || g.cargo || g.habilidades.some(h => h.texto.trim())) mal('grupos', g.id, 'errorNombre'); continue; }
    if (vistos.has(nombre)) mal('grupos', g.id, 'errorRepetido');
    vistos.add(nombre);
    if (g.escanos !== '' && !enteroEntre(g.escanos, 1, 1000)) mal('grupos', g.id, 'errorEscanos');
    if (g.habilidades.some(h => h.usos !== '' && !enteroEntre(h.usos, 0, 99))) mal('grupos', g.id, 'errorUsos');
    if (b.recursos.some(r => (g.recursos[r.id] ?? '') !== '' && !enteroEntre(g.recursos[r.id], -99_999, 99_999))) mal('grupos', g.id, 'errorRecurso');
  }
  if (!vistos.size) mal('grupos', '', b.parlamento ? 'errorSinGrupos' : 'errorSinPersonajes');
  for (const m of b.mayorias) if (m.clase === 'fija' ? !enteroEntre(m.votos, 1, 100_000) : !esParte(m.clase) && m.votos !== '' && !enteroEntre(m.votos, 1, 100_000)) mal('mayorias', m.clave, 'errorVotos');
  for (const turno of b.turnos) {
    if (!turno.nombre.trim()) { if (turno.minutos || turno.nota.trim()) mal('fases', turno.clave, 'errorNombre'); }
    else if (turno.minutos !== '' && !(numero(turno.minutos) >= 0 && numero(turno.minutos) <= 120)) mal('fases', turno.clave, 'errorMinutos');
  }
  return errores;
}

/**
 * Las reglas que se guardan. nombreMayoria(clase) y nombreSituacion(id): cómo se llaman una mayoría o una de las
 * situaciones de siempre a las que la Mesa no ha puesto nombre.
 */
export function camaraDe(b, { previa, nombreMayoria, nombreSituacion = () => '' }) {
  const total = totalDe(b.grupos);
  const situaciones = b.situaciones.map(s => ({ ...s, nombre: s.nombre.trim() || nombreSituacion(s.id) || '' })).filter(s => s.nombre);
  // Las de siempre no se guardan: así cada persona las lee en su idioma.
  const deSiempre = b.situaciones.length === situacionesDe(null).length && situacionesDe(null).every((s, i) => b.situaciones[i].id === s.id && b.situaciones[i].vota === s.vota
    && ['', nombreSituacion(s.id)].includes(b.situaciones[i].nombre.trim()));
  return normalizarCamara({
    tipo: b.parlamento ? 'parlamento' : 'personajes', ambas: b.parlamento && b.personajes, disposicion: b.disposicion,
    // Lo que trae una plantilla y este editor no enseña se queda como estaba.
    plantilla: previa?.plantilla, unidad: previa?.unidad, decide: previa?.decide, terminos: previa?.terminos, partidos: previa?.partidos,
    desempate: b.desempate, inicio: b.inicio, apertura: b.apertura, sinAbstencion: !b.abstencion, etiquetas: { favor: b.favor, contra: b.contra },
    mayorias: b.mayorias.map(m => ({ nombre: m.nombre.trim() || nombreMayoria(m.clase), ...(!esParte(m.clase) && m.clase !== 'fija' && { regla: m.clase }), votos: votosDeMayoria(m, total) })),
    turnos: conNombre(b.turnos).map(turno => ({ nombre: turno.nombre, segundos: Math.round(numero(turno.minutos || 0) * 60), nota: turno.nota })),
    ...(!deSiempre && { situaciones: situaciones.map(s => ({ id: s.id, nombre: s.nombre, vota: s.vota })) }),
    recursos: b.recursos
  });
}

function banderaDe(g, siglas) {
  if (!sinBandera(g.bandera)) return g.bandera;
  // «Brasil» lleva su bandera; «PT» es un partido, aunque también sea el código de Portugal.
  const pais = !g.siglas.trim() && identificarPais(g.nombre);
  return pais && pais.tipo === 'nombre' && pais.iso !== 'un' ? pais.iso : insignia(siglas, g.color);
}

/** Todos los campos de un grupo, como los guarda el comité; null es «sin eso». */
function camposDe(g, b, conEscanos) {
  const siglas = g.siglas.trim() || (sinBandera(g.bandera) ? obtenerIniciales(g.nombre) : '');
  const habilidades = g.habilidades.filter(h => h.texto.trim()).map(h => {
    const usos = numero(h.usos || 0);
    return { texto: h.texto.trim().slice(0, 400), usos, gastados: Math.min(h.gastados || 0, usos) };
  });
  const recursos = Object.fromEntries(b.recursos.filter(r => r.nombre.trim()).map(r => [r.id, numero(g.recursos[r.id] || 0)]));
  return {
    nombre: g.nombre.trim().slice(0, 120), bandera: banderaDe(g, siglas), siglas: siglas || null, color: g.color, bloque: g.bloque.trim() || null, cargo: g.cargo.trim() || null,
    escanos: conEscanos && !g.observador ? numero(g.escanos || 1) : g.escanos && numero(g.escanos) > 1 ? numero(g.escanos) : null,
    habilidades: habilidades.length ? habilidades : null, poderes: null, poderUsado: null,
    recursos: Object.keys(recursos).length ? recursos : null
  };
}
// Los escaños se escriben en todos en cuanto cuentan para algo: así las mayorías los siguen si cambian.
const cuentanEscanos = b => b.parlamento || b.mayorias.some(m => esParte(m.clase) || m.votos) || b.grupos.some(g => Number(g.escanos) > 1);

/** Lo que se envía a configurarCamara: de cada grupo que ya estaba, solo lo que ha cambiado. */
export function cambiosDe(b, { camara, paises, nombreMayoria, nombreSituacion }) {
  const antes = new Map(paises.map(p => [p.id, p]));
  const conEscanos = cuentanEscanos(b);
  const grupos = conNombre(b.grupos).map(g => {
    const campos = camposDe(g, b, conEscanos);
    const previo = antes.get(g.id);
    if (!previo) return { id: g.id, nuevo: true, ...Object.fromEntries(Object.entries(campos).filter(([, valor]) => valor !== null)) };
    // El poder que trajo la plantilla sigue siendo el mismo si nadie lo ha tocado.
    if (!Array.isArray(previo.habilidades) && JSON.stringify(habilidadesDe(previo)) === JSON.stringify(campos.habilidades ?? [])) {
      delete campos.habilidades; delete campos.poderes; delete campos.poderUsado;
    }
    return { id: g.id, ...Object.fromEntries(Object.entries(campos).filter(([campo, valor]) => JSON.stringify(previo[campo] ?? null) !== JSON.stringify(valor))) };
  });
  const quedan = new Set(grupos.map(g => g.id));
  return { camara: camaraDe(b, { previa: normalizarCamara(camara), nombreMayoria, nombreSituacion }), grupos, quitar: b.quitar?.filter(id => antes.has(id) && !quedan.has(id)) ?? [] };
}

/** Las delegaciones del borrador tal y como quedarían: para el dibujo de muestra y para guardar una plantilla. */
export function paisesDeBorrador(b) {
  const conEscanos = cuentanEscanos(b);
  return conNombre(b.grupos).map(g => ({ id: g.id, ...(g.observador && { observador: true }), ...Object.fromEntries(Object.entries(camposDe(g, b, conEscanos)).filter(([, valor]) => valor !== null)) }));
}

/**
 * Una lista pegada de una hoja de cálculo o escrita a mano, un grupo por línea: «Partido Liberal; PL; 99; Oposición».
 * El orden de las columnas da igual salvo el nombre: el número son los escaños, unas letras sueltas las siglas
 * y lo demás el bloque (o, en una crisis, el cargo y el bando).
 */
export function leerLista(texto, { personajes = false } = {}) {
  return String(texto ?? '').split(/\r?\n/).slice(0, 500).flatMap(linea => {
    const celdas = linea.split(/\t|;/).map(c => c.trim());
    if (celdas.length === 1) {
      const [, nombre, escanos] = /^(.*?\S)[\s,:]+(\d{1,4})$/.exec(celdas[0]) || [];
      if (nombre) celdas.splice(0, 1, nombre, escanos);
    }
    const nombre = celdas[0];
    if (!nombre || /^\d+$/.test(nombre)) return [];
    const campos = { nombre };
    const textos = [];
    for (const celda of celdas.slice(1)) {
      if (!celda) continue;
      if (/^\d{1,4}$/.test(celda) && !campos.escanos) campos.escanos = celda;
      else if (/^#[0-9a-f]{6}$/i.test(celda) && !campos.color) campos.color = celda.toLowerCase();
      else if (!campos.siglas && celda.length <= 5 && celda === celda.toUpperCase() && /\p{L}/u.test(celda)) campos.siglas = celda;
      else textos.push(celda);
    }
    if (personajes) { if (textos[0]) campos.cargo = textos[0]; if (textos[1]) campos.bloque = textos[1]; }
    else if (textos[0]) campos.bloque = textos[0];
    return [campos];
  });
}

/** La lista con el elemento `i` un sitio más arriba (-1) o más abajo (1). */
export function mover(lista, i, paso) {
  const otra = [...lista];
  const [x] = otra.splice(i, 1);
  otra.splice(i + paso, 0, x);
  return otra;
}
