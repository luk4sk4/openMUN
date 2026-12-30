// El editor de una cámara propia (components/camara/EditorCamara.jsx): lo que la Mesa escribe en sus casillas
// (el borrador) y lo que se envía al comité (configurarCamara, en backend/luax/src/shared/debate.mjs).
import { esParlamento, habilidadesDe, normalizarCamara, PARTES, situacionesDe, tienePersonajes } from '../../backend/luax/src/shared/camara.mjs';
import { identificarPais } from './paises.js';
import { obtenerIniciales } from './flags.js';
import { leerTiempo, reloj } from '../debates/formatos.js';
import { COLORES } from './hemiciclo.js';

export { COLORES };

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
export const CLASES_MAYORIA = Object.freeze(['mas_si_que_no', 'mitad_presentes', 'mitad', 'tres_quintos', 'dos_tercios', 'tres_cuartos', 'dos_tercios_emitidos', 'unanimidad_bloques', 'fija']);
export const esParte = clase => clase in PARTES;
export const votosDeMayoria = (m, total) => (esParte(m.clase) ? PARTES[m.clase](total) : Number(m.votos) || null);
// Una plantilla de las que vienen hechas solo trae la cifra: si es de una cámara con escaños, se ve qué parte es.
// Con un escaño vacante, la cifra sale de los escaños de los países miembros y no de los que votan.
const claseDe = (m, total, conEscanos, censo = total) => m.regla ?? m.parte ?? (!m.fija && conEscanos && Object.keys(PARTES).find(clase => total > 1 && [total, censo].some(n => PARTES[clase](n) === m.votos)) || 'fija');

// ── Del comité al borrador ──
const cifra = n => (n ? String(n) : '');
// «7» o «1:30»; vacío, sin límite.
const tiempo = segundos => (!segundos ? '' : segundos % 60 ? reloj(segundos) : String(segundos / 60));
const segundosDe = texto => (String(texto ?? '').trim() ? leerTiempo(texto) : 0);
export const grupoNuevo = (campos = {}) => ({ id: nuevaClave(), nuevo: true, nombre: '', siglas: '', color: COLORES[0], bandera: '', escanos: '', bloque: '', cargo: '', observador: false, veto: false, habilidades: [], recursos: {}, ...campos });

/** El borrador de lo que hay en el comité. tipo: qué se pide si todavía no tiene reglas ('parlamento' o 'personajes'). */
export function borradorDe(camara, paises, tipo = 'parlamento', nombre = '') {
  const usados = [];
  const grupos = paises.map(p => {
    const color = /^#[0-9a-f]{6}$/i.test(p.color) ? p.color.toLowerCase() : colorLibre(usados);
    usados.push(color);
    return {
      id: p.id, nombre: p.nombre, siglas: p.siglas || '', color, bandera: p.bandera || '', escanos: cifra(p.escanos), bloque: p.bloque || '', cargo: p.cargo || '', observador: p.observador === true, veto: p.veto === true, nombreAntes: p.nombre,
      habilidades: habilidadesDe(p).map((h, antes) => ({ clave: nuevaClave('h'), antes, texto: h.texto, usos: cifra(h.usos), gastados: h.gastados })),
      recursos: Object.fromEntries(Object.entries(p.recursos || {}).map(([id, n]) => [id, String(n)]))
    };
  });
  const total = totalDe(grupos);
  const c = normalizarCamara(camara);
  const miembros = (c?.miembros ?? []).map(m => ({ clave: nuevaClave('p'), nombre: m.nombre, bandera: m.bandera, escanos: String(m.escanos) }));
  return {
    comite: nombre || '',
    parlamento: c ? esParlamento(c) : tipo === 'parlamento',
    personajes: c ? tienePersonajes(c) : tipo === 'personajes',
    disposicion: c?.disposicion || (tipo === 'personajes' ? 'circulo' : 'hemiciclo'),
    abstencion: c?.sinAbstencion !== true, favor: c?.etiquetas?.favor || '', contra: c?.etiquetas?.contra || '', desempate: c?.desempate || '',
    inicio: c?.inicio || '', apertura: c?.apertura || '',
    grupos, miembros,
    // Sin plantilla se empieza con las dos de casi todas las cámaras; en una crisis, con la más sencilla.
    mayorias: c ? c.mayorias.map(m => ({ clave: nuevaClave('m'), nombre: m.nombre, clase: claseDe(m, total, Boolean(c.escanos), miembros.length ? totalMiembros(miembros) : total), votos: cifra(m.votos) }))
      : [{ clave: nuevaClave('m'), nombre: '', clase: 'mas_si_que_no', votos: '' }, ...(tipo === 'parlamento' ? [{ clave: nuevaClave('m'), nombre: '', clase: 'mitad', votos: '' }] : [])],
    turnos: (c?.turnos ?? []).map(turno => ({ clave: nuevaClave('t'), nombre: turno.nombre, minutos: tiempo(turno.segundos), nota: turno.nota || '' })),
    situaciones: situacionesDe(c).map(s => ({ ...s, nombre: s.nombre || '' })),
    recursos: (c?.recursos ?? []).map(r => ({ ...r }))
  };
}

const conNombre = lista => lista.filter(x => x.nombre.trim());
/** Los votos de todos: los escaños, o uno por cabeza. Quien observa no cuenta. */
export function totalDe(grupos) {
  return conNombre(grupos).reduce((suma, g) => suma + (g.observador ? 0 : Number(g.escanos) || 1), 0);
}

export const totalMiembros = miembros => miembros.reduce((suma, m) => suma + (Number(m.escanos) || 0), 0);
const votan = grupos => grupos.filter(g => g.nombre.trim() && !g.observador);
/** Un senado de estados: sus grupos son países, no partidos. */
export const sonPaises = grupos => { const lista = conNombre(grupos); return lista.length > 0 && lista.filter(g => /^[a-z]{2}$/.test(g.bandera) && g.bandera !== 'un').length * 2 > lista.length; };
/** Los escaños que tienen todos por igual, como texto; '' si no son los mismos. */
export const mismosEscanos = grupos => { const cifras = new Set(votan(grupos).map(g => Number(g.escanos) || 1)); return cifras.size === 1 ? String([...cifras][0]) : ''; };
export const MAX_TOTAL = 100_000;

/**
 * Otro total de escaños, repartido como el que había: a cada grupo su parte, uno como poco, y los que sobran al
 * redondear a quien más cerca se quedó. null si no hay para todos. peso: lo que tenía antes de repartir, para que
 * pasar por un total pequeño y volver no deshaga las proporciones.
 */
export function conTotal(b, total) {
  const dentro = votan(b.grupos);
  if (!dentro.length || !Number.isSafeInteger(total) || total < dentro.length || total > Math.min(MAX_TOTAL, dentro.length * 1000)) return null;
  const peso = g => g.peso ?? (Number(g.escanos) || 1);
  const suma = dentro.reduce((s, g) => s + peso(g), 0);
  const partes = dentro.map(g => { const justo = peso(g) * total / suma; return { g, justo, n: Math.min(1000, Math.max(1, Math.floor(justo))) }; });
  let faltan = total - partes.reduce((s, p) => s + p.n, 0);
  while (faltan) {
    const paso = Math.sign(faltan);
    const [mejor] = partes.filter(p => p.n + paso >= 1 && p.n + paso <= 1000).sort((x, y) => paso * ((y.justo - y.n) - (x.justo - x.n)));
    mejor.n += paso;
    faltan -= paso;
  }
  const nuevos = new Map(partes.map(({ g, n }) => [g.id, { ...g, escanos: String(n), peso: peso(g) }]));
  const antes = totalDe(b.grupos);
  return {
    grupos: b.grupos.map(g => nuevos.get(g.id) ?? g),
    // El mínimo de una regla («dos tercios de los votos, y 361 como poco») guarda su proporción; un número fijo, no.
    mayorias: b.mayorias.map(m => (m.votos && !esParte(m.clase) && m.clase !== 'fija' && total !== antes ? { ...m, votos: String(Math.max(1, Math.ceil(Number(m.votos) * total / antes))) } : m))
  };
}
/** Los mismos escaños para todos los que votan. */
export const conIguales = (grupos, n) => { const dentro = new Set(votan(grupos).map(g => g.id)); return grupos.map(g => (dentro.has(g.id) ? { ...g, escanos: String(n), peso: undefined } : g)); };

// ── Del borrador al comité ──
const numero = texto => Number(String(texto).trim().replace(',', '.'));
const enteroEntre = (texto, min, max) => Number.isSafeInteger(numero(texto)) && numero(texto) >= min && numero(texto) <= max;

// El comité entero cabe en 1 MB (stateLimit, en el servidor) y lo que más ocupa son las imágenes. Se avisa aquí, con
// el editor abierto, y no cuando el servidor lo rechace.
export const PESO_MAXIMO = 700_000;
const pesoDe = b => b.grupos.reduce((suma, g) => suma + (g.bandera?.length || 0), 0);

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
  for (const m of b.miembros ?? []) if (!enteroEntre(m.escanos, 1, 1000)) mal('paises', m.clave, 'errorEscanos');
  if (pesoDe(b) > PESO_MAXIMO) mal('grupos', '', 'errorPeso');
  if (!vistos.size) mal('grupos', '', b.parlamento ? 'errorSinGrupos' : 'errorSinPersonajes');
  for (const m of b.mayorias) if (m.clase === 'fija' ? !enteroEntre(m.votos, 1, 100_000) : !esParte(m.clase) && m.votos !== '' && !enteroEntre(m.votos, 1, 100_000)) mal('mayorias', m.clave, 'errorVotos');
  for (const turno of b.turnos) {
    if (!turno.nombre.trim()) { if (turno.minutos || turno.nota.trim()) mal('fases', turno.clave, 'errorNombre'); }
    else if (segundosDe(turno.minutos) === null || segundosDe(turno.minutos) > 7200) mal('fases', turno.clave, 'errorMinutos');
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
    mayorias: b.mayorias.map(m => ({ nombre: m.nombre.trim() || nombreMayoria(m.clase), ...(esParte(m.clase) ? { parte: m.clase } : { fija: true, ...(m.clase !== 'fija' && { regla: m.clase }) }), votos: votosDeMayoria(m, total) })),
    turnos: conNombre(b.turnos).map(turno => ({ nombre: turno.nombre, segundos: segundosDe(turno.minutos), nota: turno.nota })),
    ...(!deSiempre && { situaciones: situaciones.map(s => ({ id: s.id, nombre: s.nombre, vota: s.vota })) }),
    recursos: b.recursos,
    ...(b.parlamento && { miembros: (b.miembros ?? []).map(m => ({ nombre: m.nombre, bandera: m.bandera, escanos: numero(m.escanos) })) })
  });
}

// «Brasil» lleva su bandera; «PT» es un partido, aunque también sea el código de Portugal.
const banderaDePais = nombre => { const pais = identificarPais(nombre); return pais?.tipo === 'nombre' && pais.iso !== 'un' ? pais.iso : ''; };
/** Las siglas y la bandera o insignia: las que se han elegido o, si no, las que salen del nombre de ahora. */
function aspecto(g) {
  const cambiaNombre = g.nombreAntes !== undefined && g.nombreAntes !== g.nombre.trim();
  const delNombre = cambiaNombre && g.siglas.trim() === obtenerIniciales(g.nombreAntes);
  const escritas = delNombre ? '' : g.siglas.trim();
  const bandera = cambiaNombre && g.bandera && g.bandera === banderaDePais(g.nombreAntes) ? '' : g.bandera;
  if (!sinBandera(bandera)) return { siglas: escritas, bandera };
  const pais = !escritas && banderaDePais(g.nombre);
  if (pais) return { siglas: '', bandera: pais };
  const siglas = escritas || obtenerIniciales(g.nombre);
  return { siglas, bandera: insignia(siglas, g.color) };
}

/** Todos los campos de un grupo, como los guarda el comité; null es «sin eso». */
function camposDe(g, b, conEscanos) {
  const { siglas, bandera } = aspecto(g);
  const habilidades = g.habilidades.filter(h => h.texto.trim()).map(h => {
    const usos = numero(h.usos || 0);
    return { texto: h.texto.trim().slice(0, 400), usos, gastados: Math.min(h.gastados || 0, usos), ...(h.antes !== undefined && { antes: h.antes }) };
  });
  const recursos = Object.fromEntries(b.recursos.filter(r => r.nombre.trim()).map(r => [r.id, numero(g.recursos[r.id] || 0)]));
  return {
    nombre: g.nombre.trim().slice(0, 120), bandera, siglas: siglas || null, color: g.color, bloque: g.bloque.trim() || null, cargo: g.cargo.trim() || null, observador: g.observador === true || null, veto: g.veto === true || null,
    escanos: conEscanos && !g.observador ? numero(g.escanos || 1) : g.escanos && numero(g.escanos) > 1 ? numero(g.escanos) : null,
    habilidades: habilidades.length ? habilidades : null, poderes: null, poderUsado: null,
    recursos: Object.keys(recursos).length ? recursos : null
  };
}
// Los escaños se escriben en todos en cuanto cuentan para algo: así las mayorías los siguen si cambian.
const cuentanEscanos = b => b.parlamento || b.mayorias.some(m => esParte(m.clase) || m.votos) || b.grupos.some(g => Number(g.escanos) > 1);

const SI_O_NO = new Set(['observador', 'veto']);
/** Lo que se envía a configurarCamara: de cada grupo que ya estaba, solo lo que ha cambiado. */
export function cambiosDe(b, { camara, paises, nombre = '', nombreMayoria, nombreSituacion }) {
  const antes = new Map(paises.map(p => [p.id, p]));
  const conEscanos = cuentanEscanos(b);
  const grupos = conNombre(b.grupos).map(g => {
    const campos = camposDe(g, b, conEscanos);
    const previo = antes.get(g.id);
    if (!previo) return { id: g.id, nuevo: true, ...Object.fromEntries(Object.entries(campos).filter(([, valor]) => valor !== null)) };
    // Los contadores y lo gastado se mueven durante la sesión: se manda solo lo que se ha escrito aquí.
    const { recursos, habilidades, poderes: _poderes, poderUsado: _poderUsado, ...fijos } = campos;
    const cambios = Object.fromEntries(Object.entries(fijos).filter(([campo, valor]) => JSON.stringify((SI_O_NO.has(campo) ? previo[campo] || null : previo[campo]) ?? null) !== JSON.stringify(valor)));
    const contadores = Object.entries(recursos ?? {}).filter(([id, n]) => n !== (previo.recursos?.[id] ?? 0));
    if (contadores.length) cambios.recursos = Object.fromEntries(contadores);
    const escrito = lista => JSON.stringify((lista ?? []).map(h => [h.texto, h.usos]));
    if (escrito(habilidades) !== escrito(habilidadesDe(previo)) || (habilidades ?? []).some((h, i) => h.antes !== i)) {
      Object.assign(cambios, { habilidades: habilidades && habilidades.map(({ gastados: _gastados, ...h }) => h), poderes: null, poderUsado: null });
    }
    return { id: g.id, ...cambios };
  });
  const quedan = new Set(grupos.map(g => g.id));
  const comite = (b.comite || '').trim();
  return { ...(comite && comite !== nombre && { nombre: comite }), camara: camaraDe(b, { previa: normalizarCamara(camara), nombreMayoria, nombreSituacion }), grupos, quitar: b.quitar?.filter(id => antes.has(id) && !quedan.has(id)) ?? [] };
}

/** Las delegaciones del borrador tal y como quedarían: para el dibujo de muestra y para guardar una plantilla. */
export function paisesDeBorrador(b) {
  const conEscanos = cuentanEscanos(b);
  return conNombre(b.grupos).map(g => ({ id: g.id, ...Object.fromEntries(Object.entries(camposDe(g, b, conEscanos)).filter(([, valor]) => valor !== null)) }));
}

/**
 * Una lista pegada de una hoja de cálculo o escrita a mano, un grupo por línea: «Partido Liberal; PL; 99; Oposición».
 * El orden de las columnas da igual salvo el nombre: el número son los escaños, unas letras sueltas las siglas
 * y lo demás el bloque. En una crisis el orden es fijo (nombre, cargo, bando y votos): «CIA» es un bando, y el 47
 * de «Agente 47», parte del nombre.
 */
export function leerLista(texto, { personajes = false } = {}) {
  return String(texto ?? '').split(/\r?\n/).slice(0, 500).flatMap(linea => {
    const celdas = linea.split(/\t|;/).map(c => c.trim());
    if (personajes) {
      const color = celdas.findIndex((c, i) => i && /^#[0-9a-f]{6}$/i.test(c));
      const [tono] = color > 0 ? celdas.splice(color, 1) : [];
      const [nombre, cargo, bloque, votos] = celdas;
      if (!nombre || /^\d+$/.test(nombre)) return [];
      return [{ nombre, ...(cargo && { cargo }), ...(bloque && { bloque }), ...(/^\d{1,4}$/.test(votos) && { escanos: votos }), ...(tono && { color: tono.toLowerCase() }) }];
    }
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
    if (textos[0]) campos.bloque = textos[0];
    return [campos];
  });
}

/** Una copia de un grupo, con otro nombre y los poderes sin gastar, justo detrás. */
export function duplicar(grupos, i) {
  const base = grupos[i].nombre.trim().replace(/ \d+$/, '').slice(0, 115);
  const usados = new Set(grupos.map(g => g.nombre.trim().toLowerCase()));
  let n = 2;
  while (usados.has(`${base} ${n}`.toLowerCase())) n++;
  const copia = { ...grupos[i], id: nuevaClave(), nuevo: true, nombreAntes: grupos[i].nombre.trim(), nombre: base && `${base} ${n}`, recursos: { ...grupos[i].recursos }, habilidades: grupos[i].habilidades.map(({ antes: _antes, ...h }) => ({ ...h, clave: nuevaClave('h'), gastados: 0 })) };
  return [...grupos.slice(0, i + 1), copia, ...grupos.slice(i + 1)];
}

/** La lista con el elemento `i` un sitio más arriba (-1) o más abajo (1). */
export function mover(lista, i, paso) {
  const otra = [...lista];
  const [x] = otra.splice(i, 1);
  otra.splice(i + paso, 0, x);
  return otra;
}
