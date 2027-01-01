// Debate rules shared by the server (which holds each committee's state and applies every change)
// and the browser (which applies the same change at once while the server confirms it).
//
// reduceDebate(state, action) is pure: it never reads the clock or random numbers, never mutates
// its input and returns the same object when nothing changed. Everything that varies comes in the
// action: { type, payload, id, at } where id names the change (new list items take it as their id)
// and at is the time it happened (the server's clock once applied there).
//
// ESM so Vite can import it; the backend loads it with require() (Node >= 22.12).

import { aplicarEnmiendaAArticulos, reconstruirTextoResolucion } from './resolution.mjs';
import { CLAVES_DESHACER, aplicarInverso, inverso } from './deshacer.mjs';
import { ajustarMayorias, ajustesDeMayoria, cantidad, escanosDe, fueraDeJuego, habilidadesDe, mayoriaActiva, MAX_MINIMO, normalizarCamara, situacionesDe, tienePersonajes } from './camara.mjs';
import { compararMociones, sePuedeAmpliar, tiposDeMocion } from './mociones.mjs';
import { PUNTUACION_ACTIONS, abrirPrimeraSesion, conservarIds, esAccionPuntuacion, recordarBajas, reducePuntuacion } from './puntuacion.mjs';

export const DEFAULT_ROOM_SETTINGS = Object.freeze({
  privacyMode: 'normal',          // 'normal' | 'hidden'
  speakerRequestMode: 'approval', // 'direct' | 'approval' | 'disabled'
  caucusRequestMode: 'approval',  // 'direct' | 'approval' | 'disabled'
  allowDelegateNotes: true,
  requireStaffNoteApproval: false,
  allowChairNotes: true,
  allowMotions: true,
  allowLiveVoting: true
});

// State only the chairs and the organization receive: the logs (lists, newest first), the scoring
// of the delegations (shared/puntuacion.mjs) and the manual corrections of the history table.
export const CHAIR_ONLY_LOGS = Object.freeze(['registroIntervenciones', 'historicoMociones', 'historicoEnmiendas', 'historicoVotaciones']);
export const CHAIR_ONLY_KEYS = Object.freeze([...CHAIR_ONLY_LOGS, 'puntuacion', 'ajustesHistorico']);

// Manual corrections of the history table: { discursosExtra, preguntasExtra, tiempoExtra }, each one
// { '<day or TODOS>[_sesion_<start>]_<delegation id>': amount } (amounts in units, or in seconds).
export const TIPOS_AJUSTE = Object.freeze(['discursosExtra', 'preguntasExtra', 'tiempoExtra']);
const MAX_AJUSTES = 5000;
const esClaveAjuste = clave => typeof clave === 'string' && clave.length > 0 && clave.length <= 300 && clave !== '__proto__';
export function normalizarAjustes(valor) {
  const origen = object(valor);
  return Object.fromEntries(TIPOS_AJUSTE.filter(tipo => isObject(origen[tipo])).map(tipo => [tipo,
    Object.fromEntries(Object.entries(origen[tipo]).filter(([clave, n]) => esClaveAjuste(clave) && Number.isFinite(n)).slice(0, MAX_AJUSTES))]));
}
// A change, not a total: two chairs correcting the same cell at once both count.
function ajustarHistorico(ajustes, { tipo, clave, cambio }) {
  const previos = object(ajustes);
  if (!TIPOS_AJUSTE.includes(tipo) || !esClaveAjuste(clave) || !Number.isSafeInteger(cambio) || Math.abs(cambio) > 86400) return ajustes;
  const parte = object(previos[tipo]);
  const antes = Object.hasOwn(parte, clave) ? parte[clave] : 0;
  const ahora = tipo === 'preguntasExtra' ? Math.max(0, antes + cambio) : antes + cambio;
  if (ahora === antes || (!Object.hasOwn(parte, clave) && Object.keys(parte).length >= MAX_AJUSTES)) return ajustes;
  return { ...previos, [tipo]: { ...parte, [clave]: ahora } };
}

// Actions the chairs, «Mesa privada» (secretariat) and the organization send (SESSION_ACTION).
export const SESSION_ACTIONS = Object.freeze(['cambiarTipoSesion', 'registrarVotoPais', 'registrarVotos', 'configurarVotacion',
  'resetearVotacion', 'abrirVotacion', 'cerrarVotacion', 'contarManos', 'setPaises', 'cambiarEstatusPais', 'actualizarPais', 'eliminarPais', 'resetearAsistencia',
  'toggleVetoPais', 'asignarVotos', 'ordenarPaisesAlfabetico', 'reordenarPaises', 'agregarOrador', 'removerOrador', 'moverOrador',
  'vaciarOradoresGSL', 'ordenarOradoresGSLAlfabetico', 'reordenarOradoresGSL', 'cederTiempo', 'pasarSiguienteOrador',
  'agregarOradorCaucus', 'removerOradorCaucus', 'avanzarOradorCaucus', 'vaciarOradoresDebate',
  'ordenarOradoresDebateAlfabetico', 'reordenarOradoresDebate', 'moverOradorCaucus', 'setCaucusActivo',
  'actualizarSesionesDebate', 'establecerAgenda', 'cambiarTemaActual', 'irASiguienteTema', 'setNombreComite',
  'agregarMocion', 'activarMocion', 'votarMocion', 'eliminarMocion', 'reordenarMociones',
  'ordenarMocionesDisruptividad', 'configurarMociones', 'vaciarMociones', 'registrarIntervencion', 'actualizarRelojGSL', 'setEnmiendasSesion',
  'guardarResolucionEnmiendas', 'agregarEnmiendaResolucion', 'resolverEnmiendaResolucion',
  'eliminarEnmiendaResolucion', 'eliminar_propuesta_enmienda', 'controlarRelojDebate', 'aceptarPropuestaEnmienda',
  'editarArticulo', 'eliminarArticulo', 'agregarArticulo', 'agregarPais', 'ajustarHistorico',
  'cargarPlantilla', 'configurarCamara', 'ajustarPersonaje', 'iniciarFase', 'cargarTurnos', 'deshacer', ...PUNTUACION_ACTIONS]);

// The vote a committee starts with, in every browser and in the server: a text (abstentions and veto),
// by simple majority. The chair changes it.
export const VOTACION_INICIAL = Object.freeze({ tipoVotacion: 'substantive', tipoMayoria: 'simple', aplicarVeto: true });
const votacionDe = state => ({ ...VOTACION_INICIAL, ...object(state.votacionSesion) });
export const esSustantiva = sesion => (object(sesion).tipoVotacion || VOTACION_INICIAL.tipoVotacion) === 'substantive';

export const VOTES = Object.freeze(['favor', 'contra', 'abstencion', 'pasar', 'favor_derechos', 'contra_derechos']);
export const SPEECHES = Object.freeze(['GSL', 'CAUCUS', 'MOTION', 'POINT_MOTION', 'POINT']);

const MAX_LIST = 1000;
const MAX_LOG = 5000;
const MAX_REQUESTS = 300;
const UN_FLAG = '🇺🇳';

const list = value => Array.isArray(value) ? value : [];
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const object = value => isObject(value) ? value : {};
const text = value => typeof value === 'string' ? value : value == null ? '' : String(value);
const lower = value => text(value).toLowerCase();
const number = (value, fallback = 0) => Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback;
const iso = at => new Date(Number.isFinite(at) ? at : 0).toISOString();
const byName = (a, b) => text(a?.nombre).localeCompare(text(b?.nombre), 'es', { sensitivity: 'base' });
const isIndex = (value, length) => Number.isInteger(value) && value >= 0 && value < length;
const conteo = value => Number.isSafeInteger(value) && value > 0 ? Math.min(value, MAX_LIST) : 0;
const entero = value => Number.isSafeInteger(value) && value > 0 ? value : undefined;
const seconds = value => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 86400 ? Math.trunc(value) : undefined;

function set(state, changes) {
  for (const key of Object.keys(changes)) {
    if (state[key] !== changes[key]) return { ...state, ...changes };
  }
  return state;
}

function move(items, from, to) {
  if (from === to || !isIndex(from, items.length) || !isIndex(to, items.length)) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

// Where an item is now: by its id when the action names one (another chair may have changed the
// list meanwhile), otherwise by the position the sender saw.
const indexOf = (items, itemId, fallback) => itemId != null ? items.findIndex(item => item?.id === itemId) : fallback;

// Move an item to a position: { id, fromIndex, toIndex }.
function moveItem(items, p) {
  const from = indexOf(items, p.id, p.fromIndex);
  return move(items, from, p.toIndex);
}

// Move an item one step: { id, index, direccion }.
function moveStep(items, p) {
  const from = indexOf(items, p.id, p.index);
  return Number.isInteger(from) && from >= 0 && Number.isInteger(p.direccion) ? move(items, from, from + p.direccion) : items;
}

const sameList = (a, b) => a.length === b.length && a.every((item, index) => item === b[index]);
const sorted = (items, compare) => {
  const next = [...items].sort(compare);
  return sameList(items, next) ? items : next;
};
const mapItems = (items, change) => {
  let changed = false;
  const next = items.map(item => {
    const result = change(item);
    if (result !== item) changed = true;
    return result;
  });
  return changed ? next : items;
};
const without = (items, keep) => {
  const next = items.filter(keep);
  return next.length === items.length ? items : next;
};

// Vote labels in any language the app has used map to one key.
export function normalizarVoto(voto) {
  if (voto === null || voto === undefined) return voto;
  const s = String(voto).trim().toLowerCase();
  if (['favor_derechos', 'a favor con derechos', 'a favor c/ der.', 'favor con derechos', 'in favor with rights'].includes(s)) return 'favor_derechos';
  if (['contra_derechos', 'en contra con derechos', 'en contra c/ der.', 'contra con derechos', 'against with rights'].includes(s)) return 'contra_derechos';
  if (['favor', 'a favor', 'in favor', 'yes', 'si', 'sí'].includes(s)) return 'favor';
  if (['contra', 'en contra', 'against', 'no'].includes(s)) return 'contra';
  if (['abstencion', 'abstención', 'abstain', 'abstention'].includes(s)) return 'abstencion';
  if (['pasar', 'pase', 'pass'].includes(s)) return 'pasar';
  return voto;
}

export function registrarVotoConDerechos(sesion, paisId, voto) {
  const safeSesion = votacionDe({ votacionSesion: sesion || { asunto: 'Votación' } });
  const conDerechos = voto === 'favor_derechos' || voto === 'contra_derechos';

  const votoBase = conDerechos ? voto.replace('_derechos', '') : voto;
  const votos = { ...(safeSesion.votos || {}) };
  const derechos = { ...(safeSesion.derechos || {}) };
  if (votoBase == null) delete votos[paisId];
  else votos[paisId] = votoBase;
  if (conDerechos) derechos[paisId] = true;
  else delete derechos[paisId];
  return { ...safeSesion, votos, derechos };
}

// The only count of a vote: the widgets, the delegates' panel and the end-of-vote celebration read it.
// Abstaining exists only in a substantive vote, and only for a delegation present but not voting;
// a veto counts only there too. The result is decided when nobody is left to vote, or by a veto.
//
// A MUN is not the UN: each committee has its own rules and the chair has the last word. So a minimum
// of votes in favour (minimoFavor) and observers (observador, one delegation at a time) exist only if
// the chair sets them, and decision ('aprobada' | 'rechazada') is the result whatever the count says.
// In some chambers nobody abstains (sinAbstencion: the Commons vote Aye or No).
export const admiteAbstencion = sesion => esSustantiva(sesion) && object(sesion).sinAbstencion !== true;
export const puedeAbstenerse = (pais, sesion) => admiteAbstencion(sesion) && pais?.estatus !== 'Presente y Votando';
const DECISIONES = ['aprobada', 'rechazada'];
const minimo = value => Number.isSafeInteger(value) && value > 0 && value <= MAX_MINIMO ? value : null;
export const soloObserva = (pais, sesion) => pais?.observador === true && esSustantiva(sesion);
export const puedeVotar = (pais, sesion) => (pais?.estatus === 'Presente' || pais?.estatus === 'Presente y Votando') && !soloObserva(pais, sesion) && !fueraDeJuego(pais);

// A delegation casts one vote unless the chair gives it more: a parliamentary group votes with its seats
// (escanos). Everything that counts votes or works out a majority goes through here.
export const MAX_VOTOS = 1000;
const esNumeroDeVotos = value => Number.isSafeInteger(value) && value > 0 && value <= MAX_VOTOS;
export const votosDe = pais => esNumeroDeVotos(pais?.escanos) ? pais.escanos : 1;
export const sumaVotos = paises => list(paises).reduce((total, p) => total + votosDe(p), 0);
export const mayoriasDe = total => ({ simple: total > 0 ? Math.floor(total / 2) + 1 : 0, dosTercios: Math.ceil(total * 2 / 3) });

export function resultadoVotacion(paises, sesion) {
  const { votos: rawVotos, tipoMayoria = 'simple', aplicarVeto = true, decision, manos, cerrada } = object(sesion);
  const votos = object(rawVotos);
  const sustantiva = esSustantiva(sesion);
  const asistentes = list(paises).filter(p => puedeVotar(p, sesion));
  const vetos = [];
  let favor = 0, contra = 0, abstencion = 0, sinVotar = 0;
  for (const p of asistentes) {
    const voto = votos[p.id ?? p.nombre];
    const peso = votosDe(p);
    if (voto === 'favor' || voto === 'favor_derechos') favor += peso;
    else if (voto === 'contra' || voto === 'contra_derechos') {
      contra += peso;
      if (sustantiva && aplicarVeto && p.veto) vetos.push(p);
    } else if (voto === 'abstencion' && sustantiva) abstencion += peso;
    else sinVotar++;
  }
  // A show of hands is a count without names: nobody knows who raised theirs, so nobody vetoes.
  if (isObject(manos)) {
    favor = number(manos.favor);
    contra = number(manos.contra);
    abstencion = sustantiva ? number(manos.abstencion) : 0;
    vetos.length = 0;
  }
  const total = sumaVotos(asistentes);
  const emitidos = favor + contra + abstencion;
  const pendientes = Math.max(0, total - emitidos);
  if (isObject(manos)) sinVotar = pendientes;
  // Closed by the chair, it is counted with the votes there are.
  const finalizada = total > 0 && (pendientes === 0 || (Boolean(cerrada) && emitidos > 0));
  // Abstentions leave the base of a substantive majority; a procedural one is over the whole room.
  const base = (sustantiva && total - abstencion) || total;
  const mayoria = tipoMayoria === 'consensus' || total === 0 ? 0
    // More in favour than against, whoever is in the room: what is needed grows with each vote against.
    : tipoMayoria === 'relativa' ? contra + 1 : mayoriasDe(base)[tipoMayoria === '2/3' ? 'dosTercios' : 'simple'];
  const requeridos = Math.max(mayoria, minimo(object(sesion).minimoFavor) ?? 0);
  const superada = finalizada && favor > 0 && favor >= requeridos && (tipoMayoria === '2/3' || (tipoMayoria === 'consensus' ? contra === 0 : favor > contra));
  // A vote that would not have passed anyway is lost, not vetoed.
  const vetada = vetos.length > 0 && !(finalizada && !superada);
  // asistentes, pendientes and the rest are votes; sinVotar, the delegations still to vote.
  const recuento = { favor, contra, abstencion, emitidos, pendientes, sinVotar, asistentes: total, porEscanos: total > asistentes.length, base, requeridos, porMinimo: requeridos > mayoria, finalizada, superada, vetada, vetos,
    aprobada: superada && !vetada, decidida: false,
    estado: vetada ? 'vetada' : emitidos === 0 ? 'sin_votos' : !finalizada ? 'en_curso' : superada ? 'aprobada' : 'rechazada' };
  if (!DECISIONES.includes(decision)) return recuento;
  const aprobada = decision === 'aprobada';
  return { ...recuento, decidida: true, finalizada: true, superada: aprobada, aprobada, vetada: false, vetos: [], estado: decision };
}

// Every vote that ended stays in the log, once: closed by the chair, or replaced by the next one.
// Named votes keep who voted what; a show of hands, only the numbers.
const MAX_VOTACIONES = 500;
function anotarVotacion(state, r, id, at) {
  const sesion = object(state.votacionSesion);
  if (sesion.cerrada || (!r.finalizada && !r.vetada)) return state;
  const ronda = sesion.ronda ?? id;
  const votos = object(sesion.votos);
  const derechos = object(sesion.derechos);
  const nominal = list(state.paises).filter(p => puedeVotar(p, sesion) && votos[p.id ?? p.nombre]);
  const registro = { id: ronda, fecha: iso(at), asunto: text(sesion.asunto), tema: text(object(state.agendaSesion).temaActual),
    tipoVotacion: sesion.tipoVotacion || VOTACION_INICIAL.tipoVotacion, tipoMayoria: sesion.tipoMayoria || 'simple', estado: r.estado, decidida: r.decidida,
    favor: r.favor, contra: r.contra, abstencion: r.abstencion, asistentes: r.asistentes, requeridos: r.requeridos,
    ...(isObject(sesion.manos) ? { aMano: true }
      : { votos: nominal.map(p => ({ pais: p.nombre, voto: votos[p.id ?? p.nombre], ...(votosDe(p) > 1 && { votos: votosDe(p) }), ...(derechos[p.id ?? p.nombre] && { conDerechos: true }) })) }) };
  const anteriores = list(state.historicoVotaciones);
  const historicoVotaciones = anteriores.some(v => v?.id === ronda) ? anteriores.map(v => v?.id === ronda ? registro : v)
    : [registro, ...anteriores].slice(0, MAX_VOTACIONES);
  return { ...state, historicoVotaciones, votacionSesion: { ...sesion, ronda } };
}

// The votes start again. ronda changes, so a late vote never lands in the next one.
function votosNuevos(state, id, at) {
  const next = anotarVotacion(state, resultadoVotacion(state.paises, state.votacionSesion), id, at);
  return { ...next, votacionSesion: { ...votacionDe(next), votos: {}, derechos: {}, manos: null, decision: null, pase: null, cerrada: null, ronda: id } };
}

// Opening the vote is putting the committee in voting mode: the room screen shows it and the
// delegations can vote from their phones. asunto: the title it gets if it has none, or if the one it has is
// of an amendment already settled: the next vote is about something else.
function abrirVotacion(state, p, id, at) {
  const { cerrada, enmiendaId } = object(state.votacionSesion);
  const next = cerrada ? votosNuevos(state, id, at) : state;
  const resuelta = cerrada && enmiendaId && !list(object(state.enmiendasSesion).enmiendas).some(e => e?.id === enmiendaId && e.estado === 'pendiente');
  const sesion = { ...votacionDe(next), ...(resuelta && { asunto: '', enmiendaId: null }) };
  if (next.tipoSesion === 'votacion' && text(sesion.asunto).trim()) return next;
  return set(next, { tipoSesion: 'votacion', votacionSesion: { ...sesion, asunto: text(sesion.asunto).trim() ? sesion.asunto : text(p.asunto),
    ronda: sesion.ronda ?? id, modoPrevio: next.tipoSesion === 'votacion' ? 'formal' : next.tipoSesion || 'formal' } });
}

// Closing it writes the result down, shows it to the delegations and goes back to the debate. The vote
// of an amendment settles the amendment too: passed, it enters the text; otherwise it is rejected.
// modo: where the chair goes, when they left the vote by choosing another mode.
function cerrarVotacion(state, p, id, at, modo) {
  const sesion = object(state.votacionSesion);
  const tipoSesion = modo || (state.tipoSesion === 'votacion' ? sesion.modoPrevio || 'formal' : state.tipoSesion);
  const r = resultadoVotacion(state.paises, { ...sesion, cerrada: true });
  const next = set(anotarVotacion(state, r, id, at), { tipoSesion });
  if (next.historicoVotaciones === state.historicoVotaciones) return next; // nobody voted, or it was already closed
  const { favor, contra, abstencion, estado, decidida } = r;
  const cerrada = { ...next, votacionSesion: { ...object(next.votacionSesion), cerrada: { favor, contra, abstencion, estado, decidida, fecha: iso(at) } } };
  if (list(object(state.enmiendasSesion).enmiendas).find(e => e?.id === sesion.enmiendaId)?.estado !== 'pendiente') return cerrada;
  return resolverEnmienda(cerrada, { enmiendaId: sesion.enmiendaId, nuevoEstado: estado === 'aprobada' ? 'aceptada' : 'rechazada',
    etiquetas: p.etiquetas, articulosBase: p.articulosBase }, id);
}

// Where the roll call of a vote is, shared by the chairs: { ronda, indice, pasados, terminado }.
function paseLista(pase) {
  if (!isObject(pase) || ![1, 2].includes(pase.ronda) || !Number.isSafeInteger(pase.indice) || pase.indice < 0) return null;
  return { ronda: pase.ronda, indice: Math.min(pase.indice, MAX_LIST), pasados: list(pase.pasados).filter(v => typeof v === 'string' || Number.isSafeInteger(v)).slice(0, MAX_LIST), terminado: pase.terminado === true };
}

// The roll call itself: the delegations by name, and in the second round only those who passed. One that
// votes in the second round stays in `pasados`, so the list never moves under the chair.
export const PASE_INICIAL = Object.freeze({ ronda: 1, indice: 0, pasados: Object.freeze([]), terminado: false });
export function listaPaseLista(asistentes, { ronda, pasados }) {
  const ordenados = [...asistentes].sort((a, b) => (a?.nombre || '').localeCompare(b?.nombre || '', 'es', { sensitivity: 'base' }));
  return ronda === 1 ? ordenados : ordenados.filter(p => pasados.includes(p.id));
}
// After the one being called votes or passes (total: delegations in this round).
export function avanzarPaseLista(pase, paisId, voto, total) {
  const pasados = voto === 'pasar' && !pase.pasados.includes(paisId) ? [...pase.pasados, paisId] : pase.pasados;
  if (pase.indice < total - 1) return { ...pase, pasados, indice: pase.indice + 1 };
  if (pase.ronda === 1 && pasados.length > 0) return { ronda: 2, indice: 0, pasados, terminado: false };
  return { ...pase, pasados, terminado: true };
}

// The delegation being called answers from its phone: the call moves on, as when the chair writes its vote down.
function responderLlamada(state, pais, voto) {
  const sesion = object(state.votacionSesion);
  const pase = paseLista(sesion.pase);
  if (!pase || pase.terminado) return state;
  const ronda = listaPaseLista(list(state.paises).filter(p => puedeVotar(p, sesion)), pase);
  const llamada = ronda[pase.indice] || ronda.at(-1);
  if (!llamada || lower(llamada.nombre) !== lower(pais)) return state;
  return set(state, { votacionSesion: { ...sesion, pase: avanzarPaseLista({ ...pase, indice: ronda.indexOf(llamada) }, llamada.id, normalizarVoto(voto), ronda.length) } });
}

const VOTOS_A_MANO = ['favor', 'contra', 'abstencion'];
// One more or one fewer hand, or the whole room at once; never more than the votes in the room.
function contarManos(state, { voto, cambio, todos }) {
  const sesion = votacionDe(state);
  if (!VOTOS_A_MANO.includes(voto) || (voto === 'abstencion' && !admiteAbstencion(sesion))) return state;
  const { favor, contra, abstencion, asistentes } = resultadoVotacion(state.paises, sesion);
  const antes = { favor, contra, abstencion };
  const otros = todos ? 0 : favor + contra + abstencion - antes[voto];
  const valor = todos ? asistentes : Math.max(0, Math.min(asistentes - otros, antes[voto] + (cambio === -1 ? -1 : 1)));
  if (!todos && valor === antes[voto]) return state;
  const manos = { ...(todos ? { favor: 0, contra: 0, abstencion: 0 } : antes), [voto]: valor };
  return set(state, { votacionSesion: { ...sesion, manos, votos: {}, derechos: {}, cerrada: null } });
}

export function normalizarSesionesDebate(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(n => Number.isSafeInteger(n) && n > 0 && n <= 8640000000000000))].sort((a, b) => a - b);
}

const tiposDelComite = state => tiposDeMocion(object(state.agendaSesion).tiposMocion);

// What happens to a delegate's request to speak under the room settings.
export function speakingOutcome(state, speechType) {
  const settings = { ...DEFAULT_ROOM_SETTINGS, ...object(state?.roomSettings) };
  if (speechType === 'GSL' || speechType === 'CAUCUS') {
    const mode = speechType === 'GSL' ? settings.speakerRequestMode : settings.caucusRequestMode;
    if (mode === 'disabled') return { success: false, mode: 'disabled', speechType };
    if (mode === 'direct') return { success: true, mode: 'direct', speechType };
    return { success: true, mode: 'approval', speechType };
  }
  if (speechType === 'MOTION' || speechType === 'POINT_MOTION') {
    return settings.allowMotions === false ? { success: false, mode: 'disabled', speechType } : { success: true, mode: 'approval', speechType };
  }
  if (speechType === 'POINT') return { success: true, mode: 'point', speechType };
  return { success: false, mode: 'invalid', speechType };
}

const findCountry = (state, name) => list(state.paises).find(p => lower(p?.nombre) === lower(name));

// Without a known flag it stays empty: the screens then find it by the delegation's name. Writing the
// UN flag here would hide the country's own.
function flagFor(state, paisObj, name) {
  const match = findCountry(state, name);
  const explicit = isObject(paisObj) && typeof paisObj.bandera === 'string' && paisObj.bandera && paisObj.bandera !== UN_FLAG ? paisObj.bandera : null;
  const suggested = isObject(paisObj) && typeof paisObj.banderaSugerida === 'string' && paisObj.banderaSugerida ? paisObj.banderaSugerida : null;
  return match?.bandera || explicit || suggested || '';
}

function registrarVotoPais(state, countryIdentifier, voto) {
  if (!countryIdentifier) return state;
  const paisObj = list(state.paises).find(p => p?.id === countryIdentifier || lower(p?.nombre) === lower(countryIdentifier));
  const targetId = paisObj ? (paisObj.id ?? paisObj.nombre) : countryIdentifier;
  const normalizado = normalizarVoto(voto);
  if ((normalizado === 'favor_derechos' || normalizado === 'contra_derechos') && (!paisObj || paisObj.estatus === 'Ausente')) return state;
  if (normalizado === 'abstencion' && !puedeAbstenerse(paisObj, state.votacionSesion)) return state;
  if (normalizado != null && soloObserva(paisObj, state.votacionSesion)) return state;
  const sesion = registrarVotoConDerechos(state.votacionSesion, targetId, normalizado);
  // A named vote ends the count by hands; one put right after closing changes that vote's result.
  if (sesion.manos) sesion.manos = null;
  if (sesion.cerrada) sesion.cerrada = null;
  return set(state, { votacionSesion: sesion });
}

function agregarOrador(state, paisObj, id) {
  const nombre = typeof paisObj === 'string' ? paisObj : paisObj?.nombre;
  if (!nombre || typeof nombre !== 'string') return state;
  const cola = list(state.oradoresCola);
  if (cola.length >= MAX_LIST || cola.some(o => lower(o?.nombre) === lower(nombre))) return state;
  return set(state, { oradoresCola: [...cola, { id, nombre, bandera: flagFor(state, paisObj, nombre) }] });
}

function agregarOradorCaucus(state, paisObj, id) {
  const nombre = typeof paisObj === 'string' ? paisObj : paisObj?.nombre;
  if (!nombre || typeof nombre !== 'string') return state;
  const cola = list(state.oradoresCaucus);
  if (cola.length >= MAX_LIST || cola.some(o => lower(o?.nombre) === lower(nombre))) return state;
  const nuevo = { id, nombre, bandera: flagFor(state, paisObj, nombre), esProponenteUltimo: Boolean(paisObj?.esProponenteUltimo) };
  if (cola.length > 0 && cola[cola.length - 1]?.esProponenteUltimo) {
    const next = [...cola];
    next.splice(next.length - 1, 0, nuevo);
    return set(state, { oradoresCaucus: next });
  }
  return set(state, { oradoresCaucus: [...cola, nuevo] });
}

// contexto: 'GSL' or 'CAUCUS', so the balance of the debate can tell them apart.
function intervencion(state, at, pais, tiempoAsignado, tiempoHablado, overtime, contexto = 'GSL') {
  const entry = { id: at, pais: pais || 'Delegado', tiempoAsignado, tiempoHablado, overtime, contexto, fecha: iso(at) };
  return set(state, { registroIntervenciones: [entry, ...list(state.registroIntervenciones)].slice(0, MAX_LOG) });
}

function agregarMocion(state, mocionData, id, at) {
  const data = object(mocionData);
  const mociones = list(state.mociones);
  if (mociones.length >= MAX_LIST) return state;
  const nueva = {
    id,
    posicionProponente: data.posicionProponente || 'Primero',
    varianteConsulta: data.varianteConsulta || '',
    ...data,
    estado: 'Pendiente',
    votosFavor: 0,
    votosContra: 0,
    fecha: data.fecha || iso(at)
  };
  // A new motion goes before the first one that is voted after it; the order the chairs set by
  // hand for the others stays as it is.
  const tipos = tiposDelComite(state);
  const index = mociones.findIndex(m => compararMociones(nueva, m, tipos) < 0);
  return set(state, {
    mociones: index === -1 ? [...mociones, nueva] : [...mociones.slice(0, index), nueva, ...mociones.slice(index)],
    historicoMociones: [nueva, ...list(state.historicoMociones)].slice(0, MAX_LOG)
  });
}

// ── Debate clock ─────────────────────────────────────────────────────────────────────────────
// One clock per committee, shared by every chair and the secretariat. It is stored as a starting
// point: the values it had at `timestamp` and whether it is running. Everyone works out the time
// left from that point with their own clock, so nobody needs a message every second.
// GSL counts down segundosRestantes; a caucus counts down tiempoOradorSeg and tiempoTotalSeg.
export const RELOJ_INICIAL = Object.freeze({ modo: 'GSL', corriendo: false, segundosRestantes: 60, tiempoInicial: 60,
  tiempoTotalSeg: 600, tiempoTotalInicial: 600, tiempoOradorSeg: 45, limiteOradorSeg: 45, ajusteGSL: 0, ajusteOrador: 0, timestamp: 0 });
// Each mode has its own times; a command changes only those of its mode. ajuste*: the seconds the
// chair added to (or took from) the current turn, so the log knows how long the speaker really had.
const CAMPOS_RELOJ = { GSL: ['segundosRestantes', 'tiempoInicial'], CAUCUS: ['tiempoOradorSeg', 'limiteOradorSeg', 'tiempoTotalSeg', 'tiempoTotalInicial'] };
const COMANDOS_RELOJ = new Set(['start', 'stop', 'pause', 'toggle', 'reset', 'adjust', 'set_time', 'set_preset', 'set_modo', 'next_speaker', 'sync']);

const transcurrido = (reloj, at) => reloj.corriendo && reloj.timestamp > 0 && Number.isFinite(at)
  ? Math.max(0, Math.floor((at - reloj.timestamp) / 1000)) : 0;

// The clock as it stands at time `at` (milliseconds).
export function relojEn(reloj, at) {
  const r = { ...RELOJ_INICIAL, ...object(reloj) };
  const t = transcurrido(r, at);
  if (!t) return r;
  return r.modo === 'CAUCUS'
    ? { ...r, tiempoOradorSeg: r.tiempoOradorSeg - t, tiempoTotalSeg: Math.max(0, r.tiempoTotalSeg - t) }
    : { ...r, segundosRestantes: r.segundosRestantes - t };
}

// The current turn as the speech log records it. A speaker given somebody's remaining time
// (tiempoCedido) had that time, not a full turn.
export function turnoDe(reloj, at, modo, orador) {
  const r = relojEn(reloj, at);
  const caucus = modo === 'CAUCUS';
  const asignado = Math.max(0, number(orador?.tiempoCedido, caucus ? r.limiteOradorSeg : r.tiempoInicial) + (caucus ? r.ajusteOrador : r.ajusteGSL));
  const restante = caucus ? r.tiempoOradorSeg : r.segundosRestantes;
  return { tiempoAsignado: asignado, tiempoRestante: restante, tiempoHablado: Math.max(0, asignado - restante), overtime: Math.max(0, -restante) };
}

function controlarReloj(state, comando, payload, at) {
  if (!COMANDOS_RELOJ.has(comando)) return state;
  const previo = { ...RELOJ_INICIAL, ...object(state.relojDebateState) };
  const next = relojEn(previo, at);
  // Without a mode, the command is for the clock that is running, or the one the committee is in.
  const modo = payload.modo === 'GSL' || payload.modo === 'CAUCUS' ? payload.modo
    : previo.corriendo ? previo.modo : object(state.caucusActivo).activo ? 'CAUCUS' : 'GSL';
  const caucus = modo === 'CAUCUS';
  const corria = previo.corriendo && previo.modo === modo;
  const poner = (restante, ajuste = 0) => {
    next[caucus ? 'tiempoOradorSeg' : 'segundosRestantes'] = restante;
    next[caucus ? 'ajusteOrador' : 'ajusteGSL'] = ajuste;
  };
  for (const campo of CAMPOS_RELOJ[modo]) if (seconds(payload[campo]) !== undefined) next[campo] = seconds(payload[campo]);
  // A speaker with a time of their own (yielded, or shared out by seats) gets that one back.
  const propio = caucus ? undefined : entero(list(state.oradoresCola)[0]?.tiempoCedido);
  const turno = () => (caucus ? next.limiteOradorSeg || number(object(state.caucusActivo).tiempoOrador) || 45 : propio ?? (next.tiempoInicial || 60));

  let corre = corria;
  switch (comando) {
    case 'start':
      corre = true;
      break;
    case 'stop':
    case 'pause':
      corre = false;
      break;
    case 'toggle':
      corre = !corria;
      break;
    case 'reset':
      corre = false;
      poner(turno());
      if (caucus && seconds(payload.tiempoTotalSeg) === undefined) next.tiempoTotalSeg = next.tiempoTotalInicial;
      break;
    case 'adjust': {
      const delta = seconds(payload.delta) || 0;
      poner((caucus ? next.tiempoOradorSeg : next.segundosRestantes) + delta, (caucus ? next.ajusteOrador : next.ajusteGSL) + delta);
      break;
    }
    case 'set_time':
    case 'set_preset': {
      const nuevos = Math.max(1, seconds(payload.segundos) ?? seconds(payload.tiempoInicial) ?? 60);
      corre = false;
      next[caucus ? 'limiteOradorSeg' : 'tiempoInicial'] = nuevos;
      poner(nuevos, propio ? nuevos - propio : 0); // so the log knows the turn was changed
      break;
    }
    case 'next_speaker':
      // The speaker list moves with pasarSiguienteOrador; here only the clock is reset.
      corre = false;
      poner(turno());
      break;
    case 'sync': {
      const restante = seconds(payload[caucus ? 'tiempoOradorSeg' : 'segundosRestantes']);
      if (restante !== undefined) poner(restante);
      if (typeof payload.corriendo === 'boolean') corre = payload.corriendo;
      break;
    }
  }
  // While a clock keeps running, its starting point moves by whole seconds so no fraction is lost;
  // one that starts or stops counts from now.
  const sigue = previo.timestamp > 0 ? previo.timestamp + transcurrido(previo, at) * 1000 : at;
  const otroCorre = previo.corriendo && previo.modo !== modo;
  if (otroCorre && !corre) Object.assign(next, { modo: previo.modo, corriendo: true, timestamp: sigue });
  else Object.assign(next, { modo, corriendo: corre, timestamp: corre && corria ? sigue : at });
  return set(state, { relojDebateState: next });
}

// ── Undo ─────────────────────────────────────────────────────────────────────────────────────
// What takes back one action, from the state before and after it (shared/deshacer.mjs). `at` is when it
// happened. Null when it changed nothing an undo touches.
export function parcheInverso(antes, despues, at) {
  const parche = { at };
  for (const clave of CLAVES_DESHACER) {
    const parte = antes[clave] === despues[clave] ? null : inverso(antes[clave], despues[clave]);
    if (parte) (parche.partes ??= {})[clave] = parte;
  }
  if (!mismaHora(antes.relojDebateState, despues.relojDebateState)) {
    parche.reloj = { antes: { ...RELOJ_INICIAL, ...object(antes.relojDebateState) }, despues: { ...RELOJ_INICIAL, ...object(despues.relojDebateState) } };
  }
  return parche.partes || parche.reloj ? parche : null;
}
const mismaHora = (a, b) => Object.keys(RELOJ_INICIAL).every(campo => (object(a)[campo] ?? RELOJ_INICIAL[campo]) === (object(b)[campo] ?? RELOJ_INICIAL[campo]));

// The patches of one gesture (passing to the next speaker moves the list and the clock), newest first.
function deshacer(state, parches, at) {
  let next = state;
  for (const parche of list(parches).slice(0, 10)) {
    if (!isObject(parche)) continue;
    for (const [clave, parte] of Object.entries(object(parche.partes))) {
      if (!CLAVES_DESHACER.includes(clave)) continue;
      // A part the committee did not have yet goes back to empty: without it, the screens would keep it.
      const valor = aplicarInverso(next[clave], parte) ?? (Array.isArray(next[clave]) ? [] : isObject(next[clave]) ? {} : next[clave]);
      if (valor !== next[clave]) next = { ...next, [clave]: valor };
    }
    if (!isObject(parche.reloj)) continue;
    // The clock nobody touched goes on as if the action had never happened: the speaker who was cut
    // off kept speaking. One that somebody moved since comes back stopped, with the time it had left.
    const antes = { ...RELOJ_INICIAL, ...object(parche.reloj.antes) };
    next = set(next, { relojDebateState: mismaHora(next.relojDebateState, parche.reloj.despues) ? antes
      : { ...relojEn(antes, parche.at), corriendo: false, timestamp: at } });
  }
  return next;
}

// More time for the caucus under way: whoever is speaking, the list and the clock go on as they were. One
// that was already closed opens again with the time that was voted. Without either, nothing opens.
// A caucus is informal debate: the committee's mode follows it in and out, unless the chairs are in
// another one (a break, a vote). A vote opened during the caucus goes back to formal once it is over.
const enCaucus = state => (state.tipoSesion || 'formal') === 'formal' ? { ...state, tipoSesion: 'informal' } : state;
function trasCaucus(state) {
  if (state.tipoSesion === 'informal') return { ...state, tipoSesion: 'formal' };
  return state.tipoSesion === 'votacion' && object(state.votacionSesion).modoPrevio === 'informal'
    ? { ...state, votacionSesion: { ...state.votacionSesion, modoPrevio: 'formal' } } : state;
}

function ampliarCaucus(state, extra, at) {
  const caucus = object(state.caucusActivo);
  if (!sePuedeAmpliar(caucus) || extra <= 0) return state;
  const previo = { ...RELOJ_INICIAL, ...object(state.relojDebateState) };
  const reloj = relojEn(previo, at);
  if (caucus.activo) {
    return { ...state, caucusActivo: { ...caucus, tiempoTotal: number(caucus.tiempoTotal) + extra },
      relojDebateState: { ...reloj, timestamp: previo.timestamp + transcurrido(previo, at) * 1000,
        tiempoTotalSeg: reloj.tiempoTotalSeg + extra, tiempoTotalInicial: reloj.tiempoTotalInicial + extra } };
  }
  const turno = number(caucus.tiempoOrador) || 60;
  const { colaAlCerrar, ...reabierto } = caucus;
  const oradoresCaucus = list(state.oradoresCaucus).length ? state.oradoresCaucus : list(colaAlCerrar);
  return { ...enCaucus(state), oradoresCaucus, caucusActivo: { ...reabierto, activo: true, tiempoTotal: extra, timestampActivacion: at },
    relojDebateState: { ...reloj, modo: 'CAUCUS', corriendo: false, timestamp: at, ajusteOrador: 0,
      limiteOradorSeg: turno, tiempoOradorSeg: turno, tiempoTotalSeg: extra, tiempoTotalInicial: extra } };
}

function activarMocion(state, mocion, at) {
  if (!isObject(mocion)) return state;
  const tipo = mocion.tipo;
  const posicion = mocion.posicionProponente || 'Primero';
  const historicoMociones = mapItems(list(state.historicoMociones),
    m => (mocion.id != null ? m?.id === mocion.id : m?.tema === mocion.tema) && m.estado !== 'Aprobada' ? { ...m, estado: 'Aprobada' } : m);
  const mociones = without(list(state.mociones), m => m?.id !== mocion.id);
  if (mocion.ampliacion === true) return ampliarCaucus({ ...state, historicoMociones, mociones }, number(mocion.tiempoTotal), at);
  // A custom motion with no time (to suspend the session, to vote on a draft…) is only approved.
  if (mocion.personalizada && !number(mocion.tiempoTotal) && !number(mocion.tiempoOrador)) {
    return { ...state, historicoMociones, mociones };
  }
  const paises = list(state.paises);
  let oradoresCaucus = [];
  if (tipo === 'Tour de Table') {
    oradoresCaucus = paises.filter(p => p?.estatus !== 'Ausente').sort(byName)
      .map((p, idx) => ({ id: `tt-${idx}-${at}`, nombre: p.nombre, bandera: p.bandera }));
  } else if (tipo === 'Caucus Moderado' || (mocion.personalizada && number(mocion.tiempoOrador))) {
    const proponente = paises.find(p => p?.nombre === mocion.proponente);
    if (proponente) {
      oradoresCaucus = [{ id: `cauc-prop-${at}`, nombre: proponente.nombre, bandera: proponente.bandera, esProponenteUltimo: posicion === 'Ultimo' }];
    }
  }
  return {
    ...enCaucus(state),
    oradoresCaucus,
    historicoMociones,
    mociones,
    caucusActivo: {
      activo: true,
      personalizada: mocion.personalizada === true,
      proponente: mocion.proponente,
      posicionProponente: posicion,
      tipo,
      varianteConsulta: mocion.varianteConsulta || '',
      tema: mocion.tema,
      tiempoTotal: number(mocion.tiempoTotal),
      tiempoOrador: number(mocion.tiempoOrador),
      timestampActivacion: at
    },
    // Every chair's caucus clock is set for the new motion, stopped.
    relojDebateState: { ...relojEn(state.relojDebateState, at), modo: 'CAUCUS', corriendo: false, timestamp: at, ajusteOrador: 0,
      limiteOradorSeg: number(mocion.tiempoOrador) || 60, tiempoOradorSeg: number(mocion.tiempoOrador) || 60,
      tiempoTotalSeg: number(mocion.tiempoTotal) || 600, tiempoTotalInicial: number(mocion.tiempoTotal) || 600 }
  };
}

function agenda(state) {
  const value = object(state.agendaSesion);
  return { establecida: false, temaActual: '', temasPropuestos: [], ...value };
}

function siguienteTema(state) {
  const actual = agenda(state);
  const temas = list(actual.temasPropuestos);
  const temaActual = actual.temaActual || '';
  let activeIdx = temas.findIndex(item => item?.titulo === temaActual);
  if (activeIdx === -1) activeIdx = temas.findIndex(item => item?.estado === 'En Discusión');
  let nextIdx = -1;
  if (activeIdx === -1) nextIdx = temas.findIndex(item => item?.estado !== 'Concluido');
  else {
    for (let i = activeIdx + 1; i < temas.length && nextIdx === -1; i++) if (temas[i]?.estado !== 'Concluido') nextIdx = i;
    for (let i = 0; i < activeIdx && nextIdx === -1; i++) if (temas[i]?.estado !== 'Concluido') nextIdx = i;
  }
  const nextItem = nextIdx !== -1 ? temas[nextIdx] : null;
  const temasPropuestos = temas.map((item, idx) => idx === activeIdx ? { ...item, estado: 'Concluido' }
    : idx === nextIdx ? { ...item, estado: 'En Discusión' } : item);
  return {
    ...state,
    agendaSesion: { ...actual, establecida: actual.establecida || temasPropuestos.length > 0, temaActual: nextItem ? nextItem.titulo : '', temasPropuestos }
  };
}

// The clause an amendment changed (or added): what it was before and what it became. Undoing the
// amendment puts back only that clause, so the other amendments stay in the text.
function cambioDeArticulo(antes, despues) {
  if (despues.length > antes.length) return { articuloId: despues[despues.length - 1]?.id, previo: null, resultado: despues[despues.length - 1] };
  const index = despues.findIndex((a, i) => a !== antes[i]);
  return index === -1 ? null : { articuloId: despues[index]?.id, previo: antes[index], resultado: despues[index] };
}

const ESTADOS_ENMIENDA = ['pendiente', 'aceptada', 'rechazada'];

// Accepting applies the amendment to the committee's current text here, in the order changes
// arrive, so two chairs accepting two amendments at once both end up in the text. An amendment
// whose text is no longer in its clause stays pending, marked conflicto: 'texto'. Undoing one
// that a later amendment changed again waits for that one to be undone (conflicto: 'posterior').
function resolverEnmienda(state, payload, id) {
  const sesion = object(state.enmiendasSesion);
  const enmiendas = list(sesion.enmiendas);
  const target = enmiendas.find(e => e?.id === payload.enmiendaId);
  const nuevoEstado = payload.nuevoEstado;
  if (!target || !ESTADOS_ENMIENDA.includes(nuevoEstado) || target.estado === nuevoEstado) return state;
  const marcar = conflicto => set(state, { enmiendasSesion: { ...sesion,
    enmiendas: enmiendas.map(e => e === target ? { ...target, conflicto } : e) } });
  let articulos = list(sesion.articulos);
  let textoResolucion = sesion.textoResolucion || '';
  const actualizado = { ...target, estado: nuevoEstado };
  for (const key of ['conflicto', 'articulosPrevios', 'textoResolucionPrevio', 'cambio']) delete actualizado[key];
  if (nuevoEstado === 'aceptada') {
    const base = articulos.length > 0 ? articulos : list(payload.articulosBase).filter(isObject).slice(0, MAX_LIST);
    const resultado = aplicarEnmiendaAArticulos(base, target, { etiquetas: payload.etiquetas, nuevoId: id });
    const cambio = resultado === base ? null : cambioDeArticulo(base, resultado);
    if (!cambio) return target.conflicto === 'texto' ? state : marcar('texto');
    actualizado.cambio = cambio;
    articulos = resultado;
    textoResolucion = reconstruirTextoResolucion(articulos, payload.etiquetas);
  } else if (target.estado === 'aceptada') {
    const cambio = object(target.cambio);
    if (cambio.articuloId) {
      const index = articulos.findIndex(a => a?.id === cambio.articuloId);
      if (index === -1 || JSON.stringify(articulos[index]) !== JSON.stringify(cambio.resultado)) {
        return target.conflicto === 'posterior' ? state : marcar('posterior');
      }
      articulos = cambio.previo ? articulos.map((a, i) => i === index ? cambio.previo : a) : articulos.filter((_, i) => i !== index);
      textoResolucion = reconstruirTextoResolucion(articulos, payload.etiquetas);
    } else if (list(target.articulosPrevios).length > 0) {
      // Accepted before the server worked out the text: it kept a copy of the whole text.
      articulos = target.articulosPrevios;
      textoResolucion = target.textoResolucionPrevio || textoResolucion;
    }
  }
  return set(state, { enmiendasSesion: { ...sesion, articulos, textoResolucion, enmiendas: enmiendas.map(e => e === target ? actualizado : e) } });
}

// One clause edited, removed or added, against the current text: two chairs editing different
// clauses at once both keep their change.
function cambiarArticulos(state, payload, cambiar) {
  const sesion = object(state.enmiendasSesion);
  const articulos = list(sesion.articulos);
  const next = cambiar(articulos);
  if (next === articulos) return state;
  return set(state, { enmiendasSesion: { ...sesion, articulos: next, textoResolucion: reconstruirTextoResolucion(next, payload.etiquetas) } });
}

// What one delegation may send to the chairs' tray, so none can fill the committee's state (1 MB for
// the whole room) or bury the others' requests.
export const LIMITES_DELEGACION = Object.freeze({ enmiendasPendientes: 10, textoLargo: 10000, texto: 1000 });
const TEXTOS_LARGOS = new Set(['textoOriginal', 'textoPropuesto', 'justificacion', 'texto', 'question', 'pregunta', 'mensaje']);

// Is everything in a delegate's request a short, flat value? One level of nesting (the text range).
export function solicitudCorta(datos, nivel = 0) {
  const claves = Object.keys(object(datos));
  return claves.length <= 30 && claves.every(clave => {
    const valor = datos[clave];
    if (typeof valor === 'string') return valor.length <= (TEXTOS_LARGOS.has(clave) ? LIMITES_DELEGACION.textoLargo : LIMITES_DELEGACION.texto);
    if (valor === null || typeof valor !== 'object') return true;
    return nivel === 0 && !Array.isArray(valor) && solicitudCorta(valor, 1);
  });
}
export const enmiendasPendientes = (state, pais) => list(state?.enmiendasPropuestas).filter(e => e?.paisProponente === pais).length;

const amendmentFields = ['tipo', 'articuloId', 'articuloNumero', 'textoOriginal', 'textoPropuesto', 'justificacion'];

function nuevaEnmienda(data, id, at) {
  const enmienda = {
    id: typeof data.id === 'string' && data.id ? data.id : id,
    tipo: data.tipo || 'modificacion',
    articuloId: data.articuloId || null,
    articuloNumero: data.articuloNumero || '',
    paisProponente: data.paisProponente || '',
    textoOriginal: data.textoOriginal || '',
    textoPropuesto: data.textoPropuesto || '',
    justificacion: data.justificacion || '',
    estado: 'pendiente',
    fecha: iso(at)
  };
  if (data.rangoTexto != null) enmienda.rangoTexto = data.rangoTexto;
  return enmienda;
}

function procesarSolicitud(state, payload, id, at) {
  const solicitudes = list(state.speakingRequests);
  const req = solicitudes.find(r => r?.id === payload.requestId);
  if (!req) return state;
  let next = set(state, { speakingRequests: solicitudes.filter(r => r !== req) });
  if (payload.decision !== 'accept') return next;
  const speechType = req.speechType || req.type;
  const pais = findCountry(next, req.country);
  if (speechType === 'GSL') return agregarOrador(next, pais || { nombre: req.country }, id);
  if (speechType === 'CAUCUS') return agregarOradorCaucus(next, pais || { nombre: req.country }, id);
  if (speechType === 'MOTION' || speechType === 'POINT_MOTION') {
    const details = object(req.details);
    return agregarMocion(next, {
      tipo: details.tipo || 'Caucus Moderado',
      proponente: req.country,
      posicionProponente: details.posicionProponente || 'Primero',
      varianteConsulta: details.varianteConsulta || '',
      tema: text(details.tema),
      tiempoTotal: details.tiempoTotal || 0,
      tiempoOrador: details.tiempoOrador || 0,
      solicitudId: req.id, // so the delegation can follow what becomes of what it asked
      bandera: pais?.bandera || req.bandera || '',
      ...(details.personalizada === true && { personalizada: true }),
      ...(details.ampliacion === true && { ampliacion: true })
    }, id, at);
  }
  return next;
}

function solicitarPalabra(state, payload, id, at) {
  const outcome = speakingOutcome(state, payload.speechType);
  if (!outcome.success || !payload.country) return state;
  const pais = findCountry(state, payload.country);
  if (outcome.mode === 'direct') {
    return payload.speechType === 'GSL'
      ? agregarOrador(state, pais || { nombre: payload.country }, id)
      : agregarOradorCaucus(state, pais || { nombre: payload.country }, id);
  }
  const esLaMisma = r => r?.country === payload.country && (r?.speechType || r?.type) === payload.speechType;
  // Asking again changes the request but keeps its place: the chairs attend them in the order they came.
  const previa = list(state.speakingRequests).find(esLaMisma);
  const req = { id, country: payload.country, bandera: pais?.bandera || null, speechType: payload.speechType,
    type: payload.speechType, details: object(payload.details), timestamp: number(previa?.timestamp, at) };
  const rest = list(state.speakingRequests).filter(r => !esLaMisma(r));
  // Full: the oldest requests are never dropped without anyone seeing them; the new one waits.
  if (rest.length >= MAX_REQUESTS) return state;
  return set(state, { speakingRequests: [req, ...rest] });
}

// A delegation takes back what it asked for, while the chairs have not answered it.
function retirarSolicitud(state, payload) {
  const solicitudes = list(state.speakingRequests);
  const rest = without(solicitudes, r => !(r?.id === payload.requestId && lower(r?.country) === lower(payload.country)));
  return rest === solicitudes ? state : set(state, { speakingRequests: rest });
}

// What a delegation sees of its own requests, in the order the chairs received them.
export const solicitudesDe = (state, pais) => (pais ? list(state?.speakingRequests) : [])
  .filter(r => lower(r?.country) === lower(pais))
  .sort((a, b) => number(a.timestamp) - number(b.timestamp))
  .map(r => ({ id: r.id, speechType: r.speechType || r.type, tipo: object(r.details).tipo || '', tema: object(r.details).tema || '', timestamp: number(r.timestamp) }));

function proponerEnmienda(state, payload, id, at) {
  if (!payload.country) return state;
  const propuesta = { id, paisProponente: payload.country, timestamp: at };
  for (const key of amendmentFields) propuesta[key] = payload[key] ?? (key === 'tipo' ? 'modificacion' : key === 'articuloId' ? null : '');
  if (payload.rangoTexto != null) propuesta.rangoTexto = payload.rangoTexto;
  const propuestas = list(state.enmiendasPropuestas);
  if (propuestas.length >= MAX_REQUESTS || enmiendasPendientes(state, payload.country) >= LIMITES_DELEGACION.enmiendasPendientes) return state;
  return set(state, { enmiendasPropuestas: [propuesta, ...propuestas] });
}

function ajustesSala(state, settings) {
  const current = { ...DEFAULT_ROOM_SETTINGS, ...object(state.roomSettings) };
  const next = { ...current };
  for (const [key, value] of Object.entries(object(settings))) {
    if (Object.hasOwn(DEFAULT_ROOM_SETTINGS, key) && typeof value === typeof DEFAULT_ROOM_SETTINGS[key]) next[key] = value;
  }
  return Object.keys(next).every(key => next[key] === object(state.roomSettings)[key]) ? state : set(state, { roomSettings: next });
}

function pasarSiguienteOrador(state, payload, at) {
  const caucus = payload.modo === 'CAUCUS';
  const cola = list(caucus ? state.oradoresCaucus : state.oradoresCola);
  const orador = cola[0];
  // Two chairs pressing "next" at once advance the list once.
  if (!orador || (payload.oradorId != null && orador.id !== payload.oradorId)) return state;
  const nombre = orador.nombre || (typeof orador === 'string' ? orador : '');
  // Passed over without speaking (absent, or the turn was declined): that is not a speech.
  const hablado = number(payload.tiempoHablado);
  const next = hablado > 0 ? intervencion(state, at, nombre, number(payload.tiempoAsignado), hablado, number(payload.overtime), caucus ? 'CAUCUS' : 'GSL') : state;
  return set(next, caucus ? { oradoresCaucus: cola.slice(1) } : { oradoresCola: cola.filter(o => o !== orador) });
}

function cederTiempo(state, payload, id, at) {
  const cola = list(state.oradoresCola);
  if (cola.length === 0) return state;
  const actual = cola[0];
  // Two chairs pressing "yield" at once yield once.
  if (payload.oradorId != null && actual?.id !== payload.oradorId) return state;
  const reloj = object(state.relojGSLState);
  const segundosRestantes = number(payload.segundosRestantes, number(reloj.segundosRestantes, 60));
  const tiempoInicial = number(payload.tiempoInicial, number(reloj.tiempoInicial, 60));
  const tiempoHablado = Math.max(1, tiempoInicial - segundosRestantes);
  if (payload.tipo === 'mesa') {
    const next = intervencion(state, at, actual.nombre, tiempoInicial, tiempoHablado, segundosRestantes < 0 ? Math.abs(segundosRestantes) : 0);
    return set(next, { oradoresCola: cola.slice(1) });
  }
  // To questions from the floor: it keeps the floor and its time, and everybody sees why.
  if (payload.tipo === 'preguntas') return set(state, { oradoresCola: [{ ...actual, preguntas: true }, ...cola.slice(1)] });
  if (payload.tipo === 'delegado' && payload.destinoPaisName) {
    const next = intervencion(state, at, actual.nombre, tiempoInicial, tiempoHablado, 0);
    const pais = list(state.paises).find(p => p?.nombre === payload.destinoPaisName) || { nombre: text(payload.destinoPaisName) };
    // tiempoCedido: what the new speaker has, so the log does not count the first speaker's time again.
    return set(next, { oradoresCola: [{ id, nombre: pais.nombre, bandera: pais.bandera || '', tiempoCedido: Math.max(0, segundosRestantes) }, ...cola.slice(1).filter(o => o?.nombre !== pais.nombre)] });
  }
  return state;
}

// The delegations that changed name from one committee list to the next, as [[old, new]]. The same id
// with a name that is new in the list, while the old one is gone from it: a name that another
// delegation has, before or after, stays with whoever has it (two names exchanged move nothing).
const nameKey = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('es') : null;
// A delegation is in the list once: its votes, turns and documents go by its name.
function sinRepetir(paises) {
  const vistos = new Set();
  const unicos = paises.filter(pais => {
    const key = nameKey(pais?.nombre);
    return !key || (!vistos.has(key) && Boolean(vistos.add(key)));
  });
  return unicos.length === paises.length ? paises : unicos;
}
export function renamedDelegations(before, after) {
  if (before === after || !Array.isArray(before) || !Array.isArray(after)) return [];
  const names = items => new Set(items.map(pais => nameKey(pais?.nombre)).filter(Boolean));
  const taken = names(before);
  const present = names(after);
  const old = new Map(before.filter(pais => pais?.id != null && nameKey(pais.nombre)).map(pais => [pais.id, pais.nombre]));
  const renamed = [];
  for (const pais of after) {
    const from = pais?.id != null && old.get(pais.id);
    const to = nameKey(pais?.nombre);
    if (!from || !to || present.has(nameKey(from)) || taken.has(to)) continue;
    taken.add(to);
    renamed.push([from, pais.nombre]);
  }
  return renamed;
}

// Speeches, motions, amendments and requests name their delegation: when it is renamed they follow,
// so what it did stays its own.
const NAMED_LISTS = [['registroIntervenciones', 'pais'], ['historicoMociones', 'proponente'], ['mociones', 'proponente'],
  ['historicoEnmiendas', 'paisProponente'], ['enmiendasPropuestas', 'paisProponente'], ['speakingRequests', 'country'],
  ['oradoresCola', 'nombre'], ['oradoresCaucus', 'nombre']];
export function followRenames(state, before) {
  const renamed = renamedDelegations(before, state.paises);
  if (!renamed.length) return state;
  const names = new Map(renamed.map(([from, to]) => [nameKey(from), to]));
  const rename = (items, field) => mapItems(items, item => {
    const to = isObject(item) ? names.get(nameKey(item[field])) : undefined;
    return to === undefined ? item : { ...item, [field]: to };
  });
  const changes = {};
  for (const [key, field] of NAMED_LISTS) if (Array.isArray(state[key])) changes[key] = rename(state[key], field);
  const enmiendas = object(state.enmiendasSesion).enmiendas;
  if (Array.isArray(enmiendas)) {
    const next = rename(enmiendas, 'paisProponente');
    if (next !== enmiendas) changes.enmiendasSesion = { ...state.enmiendasSesion, enmiendas: next };
  }
  if (isObject(state.caucusActivo)) {
    const [caucus] = rename([state.caucusActivo], 'proponente');
    if (caucus !== state.caucusActivo) changes.caucusActivo = caucus;
  }
  return set(state, changes);
}

// Opening another draft empties the amendments of the previous one. Who proposed each, and what became
// of it, is kept here, as historicoMociones does with the motions. Newest first.
function recordAmendments(state, before) {
  const antes = list(object(before).enmiendas);
  const ahora = list(object(state.enmiendasSesion).enmiendas);
  if (antes === ahora) return state;
  const historico = list(state.historicoEnmiendas);
  const conocidas = new Map(historico.map(item => [item?.id, item]));
  const vistas = new Map();
  // The current copy of an amendment wins over the one before this change.
  for (const e of [...ahora, ...antes]) {
    if (!isObject(e) || e.id == null || vistas.has(e.id)) continue;
    const item = { id: e.id, paisProponente: text(e.paisProponente || e.proponente), estado: text(e.estado) || 'pendiente',
      ...(e.fecha != null && { fecha: e.fecha }) };
    const previa = conocidas.get(e.id);
    vistas.set(e.id, previa && previa.paisProponente === item.paisProponente && previa.estado === item.estado ? previa : item);
  }
  const next = [...[...vistas.values()].filter(item => !conocidas.has(item.id)),
    ...historico.map(item => vistas.get(item?.id) ?? item)].slice(0, MAX_LIST);
  return sameList(historico, next) ? state : { ...state, historicoEnmiendas: next };
}

// The majorities of the chamber follow the seats in the list, and so does the vote that uses one of them.
function seguirEscanos(state) {
  const camara = ajustarMayorias(state.camara, state.paises);
  if (camara === state.camara) return state;
  const elegida = camara.mayorias[mayoriaActiva(state.camara, state.votacionSesion)];
  return { ...state, camara, ...(elegida && { votacionSesion: { ...state.votacionSesion, ...ajustesDeMayoria(elegida) } }) };
}

// Apply one change. Unknown actions and malformed payloads leave the state as it was.
export function reduceDebate(state, action) {
  const current = isObject(state) ? state : {};
  if (!isObject(action) || typeof action.type !== 'string') return current;
  if (esAccionPuntuacion(action.type)) {
    return set(current, { puntuacion: reducePuntuacion(current.puntuacion, action, { paises: current.paises }) });
  }
  let next = reduceAction(current, action);
  if (next.paises !== current.paises) {
    const { puntuacion } = current;
    if (['setPaises', 'agregarPais', 'cargarPlantilla', 'configurarCamara'].includes(action.type)) next = set(next, { paises: conservarIds(current.paises, next.paises, puntuacion) });
    next = followRenames(next, current.paises);
    next = seguirEscanos(next);
    if (puntuacion) next = set(next, { puntuacion: recordarBajas(puntuacion, current.paises, next.paises) });
  }
  if (current.puntuacion && next.agendaSesion !== current.agendaSesion && !list(current.agendaSesion?.sesionesDebate).length) {
    next = set(next, { puntuacion: abrirPrimeraSesion(next.puntuacion, list(next.agendaSesion?.sesionesDebate)[0]) });
  }
  if (next.enmiendasSesion !== current.enmiendasSesion) next = recordAmendments(next, current.enmiendasSesion);
  return next;
}

// A template takes the committee whole: delegations, rules, the vote's majority and, if nobody has written
// them, its name and topics. One action, so one Ctrl+Z. A template without rules (the UN ones) only
// changes the delegations, and takes away the rules of the previous one.
function cargarPlantilla(state, p, id, at) {
  if (!Array.isArray(p.paises) || !p.paises.length) return state;
  const camara = normalizarCamara(p.camara);
  const habia = Boolean(object(state.camara).tipo);
  let next = set(state, { paises: sinRepetir(p.paises.slice(0, MAX_LIST)) });
  if (!text(state.nombreComite).trim() && text(p.nombre).trim()) next = set(next, { nombreComite: text(p.nombre).trim().slice(0, 200) });
  if (!camara && !habia) return next;
  next = votosNuevos(next, id, at);
  next = { ...next, camara, votacionSesion: { ...next.votacionSesion, ...ajustesDeMayoria(camara ? camara.mayorias[0] : undefined), sinAbstencion: camara?.sinAbstencion === true } };
  const actual = agenda(next);
  const temas = list(p.temas).filter(tema => typeof tema === 'string' && tema.trim()).slice(0, 20);
  if (!temas.length || actual.temaActual || list(actual.temasPropuestos).length) return next;
  // The first topic is also what is put to the vote until the chairs write something else.
  return { ...next, votacionSesion: { ...next.votacionSesion, asunto: temas[0].trim().slice(0, 300) }, agendaSesion: { ...actual, temasPropuestos: temas.map((titulo, i) => ({ id: id + '_t' + i, titulo: titulo.trim().slice(0, 300), estado: 'Pendiente' })) } };
}

// What the chairs may write of a group or a character from the editor of the chamber; null removes it.
const CAMPOS_GRUPO = ['nombre', 'bandera', 'escanos', 'veto', 'observador', 'siglas', 'color', 'bloque', 'cargo', 'poderes', 'poderUsado', 'habilidades', 'recursos'];

// The chair writes the rules of their own chamber, or changes the ones of a template, without losing who has
// already arrived. grupos: the list in its order, each with its id and only the fields that change; `nuevo` adds
// one. quitar: the ids that leave. Whoever another chair added meanwhile stays, at the end. nombre: what the
// committee is called, if the chair wrote it there.
// What the session moves is not in the list, so that it is not put back: recursos has only the counters that
// were typed, and each power says which one it was (antes) and keeps what it had spent.
function configurarCamara(anterior, p) {
  const nombre = text(p.nombre).trim().slice(0, 200);
  const state = nombre ? set(anterior, { nombreComite: nombre }) : anterior;
  const previa = normalizarCamara(state.camara);
  let paises = list(state.paises);
  if (Array.isArray(p.grupos) || Array.isArray(p.quitar)) {
    const fuera = new Set(list(p.quitar));
    const antes = new Map(paises.filter(c => c?.id != null).map(c => [c.id, c]));
    const vistos = new Set();
    const escritos = list(p.grupos).slice(0, MAX_LIST).flatMap(grupo => {
      const { id } = object(grupo);
      if (id == null || vistos.has(id) || fuera.has(id) || (!antes.has(id) && !(grupo.nuevo === true && text(grupo.nombre).trim()))) return [];
      vistos.add(id);
      const previo = antes.get(id);
      const siguiente = { ...(previo ?? { id, estatus: 'Ausente', veto: false }) };
      for (const campo of CAMPOS_GRUPO) {
        if (!Object.hasOwn(grupo, campo)) continue;
        if (grupo[campo] == null) delete siguiente[campo];
        else if (campo === 'recursos') siguiente.recursos = { ...object(previo?.recursos), ...object(grupo.recursos) };
        else if (campo === 'habilidades') siguiente.habilidades = habilidadesDe({ habilidades: list(grupo.habilidades).map(h => ({ ...object(h), gastados: habilidadesDe(previo)[object(h).antes]?.gastados ?? 0 })) });
        else siguiente[campo] = grupo[campo];
      }
      if (!text(siguiente.nombre).trim()) return previo ? [previo] : [];
      return [siguiente];
    });
    paises = sinRepetir([...escritos, ...paises.filter(c => !vistos.has(c?.id) && !fuera.has(c?.id))].slice(0, MAX_LIST));
  }
  let camara = normalizarCamara(p.camara);
  const sesion = votacionDe(state);
  // Without characters there is nowhere to bring anyone back from: they all are in play.
  if (!tienePersonajes(camara)) paises = mapItems(paises, c => c?.situacion == null && c?.sinVotar == null ? c : { ...c, situacion: null, sinVotar: null });
  if (!camara) {
    if (!previa) return set(state, { paises });
    return set(state, { camara: null, paises, votacionSesion: { ...sesion, ...ajustesDeMayoria(), sinAbstencion: false } });
  }
  // The numbers just written are for the seats just written: they follow the changes from here on.
  const { escanos: _, ...reglas } = camara;
  const total = escanosDe(paises);
  const enFase = turno => turno?.nombre === previa.turnos[previa.fase].nombre;
  const fase = previa?.fase == null ? -1 : enFase(reglas.turnos[previa.fase]) ? previa.fase : reglas.turnos.findIndex(enFase);
  camara = { ...reglas, ...(total > 0 && { escanos: total }), mayorias: reglas.mayorias.map(({ base: _base, ...m }) => m), fase: fase < 0 ? null : fase };
  camara = ajustarMayorias(camara, paises);
  // A character whose status is no longer in the list is back in play; the others follow what the list says now.
  const situaciones = new Map(situacionesDe(camara).map(s => [s.id, s]));
  paises = mapItems(paises, c => {
    if (c?.situacion == null) return c;
    const situacion = situaciones.get(c.situacion);
    const sinVotar = situacion ? !situacion.vota : null;
    if (situacion && fueraDeJuego(c) === sinVotar) return c;
    return { ...c, situacion: situacion ? c.situacion : null, sinVotar };
  });
  // The vote keeps its majority, by name, even if its number changed; one the chair wrote by hand is theirs.
  const activa = previa ? mayoriaActiva(previa, sesion) : -1;
  const elegida = camara.mayorias.find(m => m.nombre === previa?.mayorias[activa]?.nombre) ?? camara.mayorias[0];
  const sinAbstencion = camara.sinAbstencion === true;
  const votos = sinAbstencion && Object.values(object(sesion.votos)).includes('abstencion')
    ? Object.fromEntries(Object.entries(sesion.votos).filter(([, voto]) => voto !== 'abstencion')) : sesion.votos;
  return set(state, { camara, paises, votacionSesion: { ...sesion, ...(!previa || activa >= 0 ? ajustesDeMayoria(elegida) : {}), sinAbstencion, ...(votos && { votos }) } });
}

// One more or one less, as a change and not as a total: two chairs pressing at once both count.
function ajustarPersonaje(state, { id, recurso, habilidad, cambio }) {
  if (!Number.isSafeInteger(cambio) || !cambio) return state;
  return set(state, { paises: mapItems(list(state.paises), c => {
    if (c?.id == null || c.id !== id) return c;
    if (list(object(state.camara).recursos).some(r => r?.id === recurso)) {
      const antes = cantidad(object(c.recursos)[recurso]);
      const ahora = cantidad(antes + cambio);
      return ahora === antes ? c : { ...c, recursos: { ...object(c.recursos), [recurso]: ahora } };
    }
    const habilidades = habilidadesDe(c);
    const elegida = habilidades[habilidad];
    const gastados = elegida && Math.max(0, Math.min(elegida.usos, elegida.gastados + cambio));
    if (!elegida?.usos || gastados === elegida.gastados) return c;
    // The power of a template is a text and a mark.
    return Array.isArray(c.habilidades) ? { ...c, habilidades: habilidades.map((h, i) => i === habilidad ? { ...h, gastados } : h) } : { ...c, poderUsado: gastados > 0 };
  }) });
}

function reduceAction(current, action) {
  const p = object(action.payload);
  const at = Number.isFinite(action.at) ? action.at : 0;
  const id = text(action.id ?? at);
  const paises = list(current.paises);

  switch (action.type) {
    case 'cambiarTipoSesion': {
      const tipoSesion = text(p.tipo || 'formal').toLowerCase();
      // Leaving the voting mode closes a vote that has its result, as the button does; a half-done one waits.
      const { finalizada, vetada } = resultadoVotacion(current.paises, current.votacionSesion);
      return current.tipoSesion === 'votacion' && tipoSesion !== 'votacion' && (finalizada || vetada)
        ? cerrarVotacion(current, p, id, at, tipoSesion)
        // A break stops the clock: nobody is speaking.
        : tipoSesion === 'receso' && object(current.relojDebateState).corriendo
          ? controlarReloj(set(current, { tipoSesion }), 'stop', {}, at) : set(current, { tipoSesion });
    }
    case 'abrirVotacion':
      return abrirVotacion(current, p, id, at);
    case 'cerrarVotacion':
      return cerrarVotacion(current, p, id, at);
    case 'contarManos':
      return contarManos(current, p);
    case 'registrarVotoPais': {
      const next = registrarVotoPais(current, p.countryIdentifier, p.voto);
      // In a roll call the vote and the call of the next delegation are one step, and one Ctrl+Z.
      const pase = next === current ? null : paseLista(p.pase);
      return pase ? set(next, { votacionSesion: { ...next.votacionSesion, pase } }) : next;
    }
    case 'registrarVotos':
      // Several votes at once ("all in favour"): one change for the room instead of one per delegation.
      return Object.entries(object(p.votos)).slice(0, MAX_LIST).reduce((state, [pais, voto]) => registrarVotoPais(state, pais, voto), current);
    case 'configurarVotacion': {
      const ajustes = object(p.ajustes);
      // Preparing the next vote: the old one is written down under its own title and rules, and its votes go.
      const estado = ajustes.votos || (object(current.votacionSesion).cerrada && !('pase' in ajustes)) ? votosNuevos(current, id, at) : current;
      const prev = votacionDe(estado);
      const siguiente = { ...prev, ...ajustes };
      if ('pase' in ajustes) siguiente.pase = paseLista(ajustes.pase);
      if ('minimoFavor' in ajustes) siguiente.minimoFavor = minimo(ajustes.minimoFavor);
      // The chair's decision is for this vote only: it goes when the votes start again.
      if ('decision' in ajustes || ajustes.votos) siguiente.decision = DECISIONES.includes(ajustes.decision) ? ajustes.decision : null;
      // A vote that becomes procedural has no abstentions: those delegations vote again.
      if (siguiente.tipoVotacion === 'procedural' && Object.values(object(siguiente.votos)).includes('abstencion')) {
        siguiente.votos = Object.fromEntries(Object.entries(siguiente.votos).filter(([, voto]) => voto !== 'abstencion'));
      }
      // The amendment being voted: with another title it is another vote, and its result changes no clause.
      if ('asunto' in ajustes && ajustes.asunto !== prev.asunto && !('enmiendaId' in ajustes)) siguiente.enmiendaId = null;
      // ronda: changes whenever the votes start again, so a late vote never lands in the next vote.
      return set(estado, { votacionSesion: { ...siguiente,
        derechos: ajustes.tipoVotacion === 'procedural' || ajustes.votos ? {} : (ajustes.derechos ?? prev.derechos),
        ronda: ajustes.votos ? id : (prev.ronda ?? null) } });
    }
    case 'resetearVotacion':
      return votosNuevos(current, id, at);

    case 'setPaises':
      // An emptied list is another committee: the chamber's rules go with its parties.
      return Array.isArray(p.paises) ? set(current, { paises: sinRepetir(p.paises.slice(0, MAX_LIST)), ...(!p.paises.length && object(current.camara).tipo && {
        camara: null, votacionSesion: { ...object(current.votacionSesion), ...ajustesDeMayoria(), sinAbstencion: false } }) }) : current;
    case 'cargarPlantilla':
      return cargarPlantilla(current, p, id, at);
    case 'configurarCamara':
      return configurarCamara(current, p);
    case 'ajustarPersonaje':
      return ajustarPersonaje(current, p);
    case 'iniciarFase': {
      // A phase of the debate and its time on the clock, stopped. One without a limit leaves the clock alone.
      const { camara } = current;
      const fase = list(object(camara).turnos)[p.indice];
      if (!fase) return current;
      const next = set(current, camara.fase === p.indice ? {} : { camara: { ...camara, fase: p.indice } });
      return fase.segundos ? controlarReloj(next, 'set_preset', { modo: 'GSL', segundos: fase.segundos }, at) : next;
    }
    case 'cargarTurnos': {
      // The speakers' list, each with its own time, and the clock ready for the first one.
      const vistos = new Set();
      const oradoresCola = list(p.turnos).slice(0, MAX_LIST).flatMap((turno, i) => {
        const pais = findCountry(current, object(turno).nombre);
        if (!pais || vistos.has(pais)) return [];
        vistos.add(pais);
        const tiempo = entero(seconds(turno.segundos));
        return [{ id: id + '_' + i, nombre: pais.nombre, bandera: pais.bandera || '', ...(tiempo && { tiempoCedido: tiempo }) }];
      });
      return oradoresCola.length ? controlarReloj({ ...current, oradoresCola }, 'next_speaker', { modo: 'GSL' }, at) : current;
    }
    case 'cambiarEstatusPais':
      return set(current, { paises: mapItems(paises, c => c?.id === p.id && c.estatus !== p.nuevoEstatus ? { ...c, estatus: p.nuevoEstatus } : c) });
    case 'actualizarPais':
      return isObject(p.nuevosCampos) ? set(current, { paises: mapItems(paises, c => c?.id === p.id ? { ...c, ...p.nuevosCampos } : c) }) : current;
    case 'eliminarPais':
      return set(current, { paises: without(paises, c => c?.id !== p.id) });
    case 'resetearAsistencia':
      return set(current, { paises: mapItems(paises, c => c && c.estatus !== 'Ausente' ? { ...c, estatus: 'Ausente' } : c) });
    case 'toggleVetoPais':
      return set(current, { paises: mapItems(paises, c => c?.id === p.id ? { ...c, veto: !c.veto } : c) });
    case 'asignarVotos': {
      const votos = object(p.votos);
      return set(current, { paises: mapItems(paises, c => c && Object.hasOwn(votos, c.id) && esNumeroDeVotos(votos[c.id]) && votos[c.id] !== c.escanos
        ? { ...c, escanos: votos[c.id] } : c) });
    }
    case 'ordenarPaisesAlfabetico':
      return set(current, { paises: sorted(paises, byName) });
    case 'reordenarPaises':
      return set(current, { paises: moveItem(paises, p) });
    case 'agregarPais': {
      // One delegation added to the current list (not a whole list that could undo a roll call).
      const nuevo = object(p.pais);
      const paisId = nuevo.id ?? id;
      // The same name twice would be two votes and two turns for one delegation.
      if (!text(nuevo.nombre).trim() || paises.length >= MAX_LIST || paises.some(c => c?.id === paisId || nameKey(c?.nombre) === nameKey(nuevo.nombre))) return current;
      return set(current, { paises: [...paises, { estatus: 'Ausente', ...nuevo, id: paisId }] });
    }

    case 'agregarOrador':
      return agregarOrador(current, p.paisObj, id);
    case 'removerOrador':
      return set(current, { oradoresCola: without(list(current.oradoresCola), o => o?.id !== p.id && o?.nombre !== p.id) });
    case 'moverOrador':
      return set(current, { oradoresCola: moveStep(list(current.oradoresCola), p) });
    case 'vaciarOradoresGSL':
      return list(current.oradoresCola).length ? set(current, { oradoresCola: [] }) : current;
    case 'ordenarOradoresGSLAlfabetico':
      return set(current, { oradoresCola: sorted(list(current.oradoresCola), byName) });
    case 'reordenarOradoresGSL':
      return set(current, { oradoresCola: moveItem(list(current.oradoresCola), p) });
    case 'cederTiempo':
      return cederTiempo(current, p, id, at);
    case 'pasarSiguienteOrador':
      return pasarSiguienteOrador(current, p, at);

    case 'agregarOradorCaucus':
      return agregarOradorCaucus(current, p.paisObj, id);
    case 'removerOradorCaucus':
      return set(current, { oradoresCaucus: without(list(current.oradoresCaucus), o => o?.id !== p.id && o?.nombre !== p.id) });
    case 'avanzarOradorCaucus': {
      const cola = list(current.oradoresCaucus);
      if (!cola.length || (p.oradorId != null && cola[0]?.id !== p.oradorId)) return current;
      return set(current, { oradoresCaucus: cola.slice(1) });
    }
    case 'vaciarOradoresDebate':
      return list(current.oradoresCaucus).length ? set(current, { oradoresCaucus: [] }) : current;
    case 'ordenarOradoresDebateAlfabetico':
      return set(current, { oradoresCaucus: sorted(list(current.oradoresCaucus), byName) });
    case 'reordenarOradoresDebate':
      return set(current, { oradoresCaucus: moveItem(list(current.oradoresCaucus), p) });
    case 'moverOradorCaucus':
      return set(current, { oradoresCaucus: moveStep(list(current.oradoresCaucus), p) });
    case 'setCaucusActivo': {
      if (!isObject(p.caucus)) return current;
      const seCierra = p.caucus.activo === false && object(current.caucusActivo).activo !== false;
      let cola = list(current.oradoresCaucus), antes = current;
      // Whoever had the floor when the chair ended it spoke too: their turn is logged like any other.
      if (seCierra && cola[0] && object(current.relojDebateState).modo === 'CAUCUS') {
        const { tiempoAsignado, tiempoHablado, overtime } = turnoDe(current.relojDebateState, at, 'CAUCUS', cola[0]);
        if (tiempoHablado > 0) { antes = intervencion(current, at, cola[0].nombre, tiempoAsignado, tiempoHablado, overtime, 'CAUCUS'); cola = cola.slice(1); }
      }
      // Its speakers go with it: nobody is still waiting for a turn in a caucus that is over. They are
      // kept aside in case the committee votes to extend it (ampliarCaucus).
      const next = set(antes, seCierra ? { caucusActivo: cola.length ? { ...p.caucus, colaAlCerrar: cola } : p.caucus, oradoresCaucus: [] } : { caucusActivo: p.caucus });
      // Ending the caucus stops its clock, sets it back to its full time and gives the general list's back.
      const reloj = relojEn({ ...RELOJ_INICIAL, ...object(current.relojDebateState) }, at);
      const cerrado = seCierra && next !== current ? trasCaucus(next) : next;
      return p.caucus.activo === false && object(current.relojDebateState).modo === 'CAUCUS'
        ? { ...cerrado, relojDebateState: { ...reloj, modo: 'GSL', corriendo: false, timestamp: at, tiempoTotalSeg: reloj.tiempoTotalInicial } } : cerrado;
    }

    case 'actualizarSesionesDebate':
      return set(current, { agendaSesion: { ...object(current.agendaSesion), sesionesDebate: normalizarSesionesDebate(p.sesiones),
        ultimaActividadDebate: Number.isSafeInteger(p.ultimaActividad) && p.ultimaActividad > 0 ? p.ultimaActividad : null } });
    case 'establecerAgenda': {
      const temaActual = text(p.temaActual);
      const temas = list(p.temasPropuestos);
      return set(current, { agendaSesion: { ...object(current.agendaSesion), establecida: true, temaActual,
        temasPropuestos: temas.length > 0 ? temas : temaActual ? [{ id: 't1', titulo: temaActual, estado: 'En Discusión' }] : [] } });
    }
    case 'cambiarTemaActual': {
      if (typeof p.nuevoTema !== 'string') return current;
      const actual = object(current.agendaSesion);
      return set(current, { agendaSesion: { ...actual, temaActual: p.nuevoTema,
        temasPropuestos: list(actual.temasPropuestos).map(t => t?.titulo === p.nuevoTema ? { ...t, estado: 'En Discusión' }
          : t?.estado === 'En Discusión' ? { ...t, estado: 'Pendiente' } : t) } }); // concluded topics stay concluded
    }
    case 'irASiguienteTema':
      // Pressed twice (or by two chairs) it moves on once: the topic it was pressed on must still be current.
      if (typeof p.temaActual === 'string' && p.temaActual !== agenda(current).temaActual) return current;
      return siguienteTema(votosNuevos(current, id, at));
    case 'setNombreComite':
      return typeof p.nombreComite === 'string' ? set(current, { nombreComite: p.nombreComite }) : current;

    case 'agregarMocion':
      return agregarMocion(current, p.mocionData, id, at);
    case 'activarMocion':
      return activarMocion(current, p.mocion, at);
    case 'votarMocion': {
      const mociones = list(current.mociones);
      const historico = list(current.historicoMociones);
      // The hands, when the chairs count them: the result is always the one they announce.
      const votos = isObject(p.votos) ? { votosFavor: conteo(p.votos.favor), votosContra: conteo(p.votos.contra) } : null;
      if (p.nuevoEstado === 'Fallida') {
        return set(current, { mociones: without(mociones, m => m?.id !== p.id),
          historicoMociones: mapItems(historico, m => m?.id === p.id ? { ...m, ...votos, estado: 'Fallida' } : m) });
      }
      if (p.nuevoEstado === 'Aprobada') {
        const target = mociones.find(m => m?.id === p.id);
        const next = set(current, { mociones: without(mociones, m => m?.id !== p.id),
          historicoMociones: mapItems(historico, m => m?.id === p.id ? { ...m, ...votos, estado: 'Aprobada' } : m) });
        return target ? activarMocion(next, target, at) : next;
      }
      return current;
    }
    case 'eliminarMocion':
      // Taken off the board before any vote: it was never really presented, and it stops counting for
      // whoever proposed it (src/utils/puntuacion.js). The log keeps it, marked as withdrawn.
      return set(current, { mociones: without(list(current.mociones), m => m?.id !== p.id),
        historicoMociones: mapItems(list(current.historicoMociones), m => m?.id === p.id && m.estado === 'Pendiente' ? { ...m, estado: 'Retirada' } : m) });
    case 'reordenarMociones':
      return set(current, { mociones: moveItem(list(current.mociones), p) });
    case 'ordenarMocionesDisruptividad':
      return set(current, { mociones: sorted(list(current.mociones), (a, b) => compararMociones(a, b, tiposDelComite(current))) });
    case 'configurarMociones':
      return set(current, { agendaSesion: { ...agenda(current), tiposMocion: tiposDeMocion(p.tipos) } });
    case 'vaciarMociones': {
      // Another motion passed, so these are not voted. They were presented all the same: the log keeps
      // them as such, and they still count for whoever proposed them (unlike one that was withdrawn).
      const ids = new Set(list(p.ids));
      return set(current, { mociones: without(list(current.mociones), m => !ids.has(m?.id)),
        historicoMociones: mapItems(list(current.historicoMociones), m => ids.has(m?.id) && m.estado === 'Pendiente' ? { ...m, estado: 'No votada' } : m) });
    }

    case 'ajustarHistorico':
      return set(current, { ajustesHistorico: ajustarHistorico(current.ajustesHistorico, p) });
    case 'registrarIntervencion':
      return intervencion(current, at, p.oradorNombre, p.tiempoAsignado, p.tiempoHablado, p.overtime);
    case 'controlarRelojDebate':
      return controlarReloj(current, text(p.comando), object(p.payload), at);
    case 'actualizarRelojGSL':
      return set(current, { relojGSLState: { segundosRestantes: number(p.segundosRestantes, 60),
        tiempoInicial: number(p.tiempoInicial, 60), corriendo: Boolean(p.corriendo) } });

    case 'setEnmiendasSesion':
      return isObject(p.enmiendasSesion) ? set(current, { enmiendasSesion: p.enmiendasSesion }) : current;
    case 'guardarResolucionEnmiendas': {
      // The browser parses a new text into articles (resolutionUtils) before sending it.
      const prev = object(current.enmiendasSesion);
      return set(current, { enmiendasSesion: { ...prev,
        tituloProyecto: p.titulo !== undefined ? p.titulo : prev.tituloProyecto,
        textoResolucion: p.texto !== undefined ? p.texto : prev.textoResolucion,
        articulos: Array.isArray(p.articulos) ? p.articulos : prev.articulos } });
    }
    case 'agregarEnmiendaResolucion': {
      const prev = object(current.enmiendasSesion);
      const nueva = nuevaEnmienda(object(p.enmiendaData), id, at);
      if (list(prev.enmiendas).some(e => e?.id === nueva.id)) return current;
      return set(current, { enmiendasSesion: { ...prev, enmiendas: [nueva, ...list(prev.enmiendas)].slice(0, MAX_LIST) } });
    }
    case 'resolverEnmiendaResolucion':
      return resolverEnmienda(current, p, id);
    case 'editarArticulo':
      return cambiarArticulos(current, p, articulos => {
        const index = articulos.findIndex(a => a?.id === p.articuloId);
        if (index === -1 || typeof p.texto !== 'string') return articulos;
        const prefijo = typeof p.prefijo === 'string' && p.prefijo.trim() ? p.prefijo.trim() : articulos[index].prefijo;
        return articulos.map((a, i) => i === index ? { ...a, prefijo, texto: p.texto.trim(), modificado: true } : a);
      });
    case 'eliminarArticulo':
      return cambiarArticulos(current, p, articulos => without(articulos, a => a?.id !== p.articuloId));
    case 'agregarArticulo':
      return cambiarArticulos(current, p, articulos => {
        const nuevo = object(p.articulo);
        if (typeof nuevo.texto !== 'string' || !nuevo.texto.trim() || articulos.length >= MAX_LIST) return articulos;
        const numero = articulos.filter(a => !a?.esPreambulo).length + 1;
        return [...articulos, { ...nuevo, id: 'art_' + id, numero, texto: nuevo.texto.trim(), modificado: true }];
      });
    case 'eliminarEnmiendaResolucion': {
      const prev = object(current.enmiendasSesion);
      const enmiendas = list(prev.enmiendas);
      const next = without(enmiendas, e => e?.id !== p.enmiendaId);
      return next === enmiendas ? current : set(current, { enmiendasSesion: { ...prev, enmiendas: next } });
    }
    case 'eliminar_propuesta_enmienda':
      return set(current, { enmiendasPropuestas: without(list(current.enmiendasPropuestas), a => a?.id !== p.id) });
    case 'aceptarPropuestaEnmienda': {
      // Approving a delegation's proposal moves it to the amendments once, even if two chairs
      // approve it at the same moment.
      const propuestas = list(current.enmiendasPropuestas);
      const propuesta = propuestas.find(a => a?.id === p.id);
      if (!propuesta) return current;
      const prev = object(current.enmiendasSesion);
      const enmiendas = list(prev.enmiendas);
      const nueva = nuevaEnmienda({ ...propuesta, ...object(p.enmiendaData), id: propuesta.id }, id, at);
      return set(current, {
        enmiendasPropuestas: propuestas.filter(a => a !== propuesta),
        enmiendasSesion: { ...prev, enmiendas: enmiendas.some(e => e?.id === nueva.id) ? enmiendas : [nueva, ...enmiendas].slice(0, MAX_LIST) }
      });
    }

    // parches: worked out by whoever orders the changes (the server, realtime/debate.js; a browser in Local).
    case 'deshacer':
      return deshacer(current, p.parches, at);

    // Sent by delegates and the room's moderators through their own commands, never as SESSION_ACTION.
    case 'votoDelegacion':
      if (object(current.roomSettings).allowLiveVoting === false || !VOTES.includes(p.vote)) return current;
      // A vote cast for a vote the chairs already reset is not carried into the new one.
      if (typeof p.ronda === 'string' && object(current.votacionSesion).ronda && p.ronda !== object(current.votacionSesion).ronda) return current;
      // Nor into one that is closed, or that the chairs are counting by hands.
      if (object(current.votacionSesion).cerrada || object(current.votacionSesion).manos) return current;
      return responderLlamada(registrarVotoPais(current, p.country, p.vote), p.country, p.vote);
    case 'solicitarPalabra':
      return solicitarPalabra(current, p, id, at);
    case 'retirarSolicitud':
      return retirarSolicitud(current, p);
    case 'proponerEnmienda':
      return proponerEnmienda(current, p, id, at);
    case 'procesarSolicitud':
      return procesarSolicitud(current, p, id, at);
    case 'actualizarAjustesSala':
      return ajustesSala(current, p.settings);

    default:
      return current;
  }
}

// ── Changes on the wire ──────────────────────────────────────────────────────────────────────
// A change travels as operations: [path, value] sets a value, [path] removes it. Objects are
// compared key by key a few levels deep (one vote is one small operation); lists and deeper values
// travel whole.

const OPS_DEPTH = 3;
const OPS_PER_KEY = 32;
const same = (a, b) => a === b || (a !== null && b !== null && typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));

function diffInto(ops, path, prev, next) {
  if (prev === next) return;
  if (isObject(prev) && isObject(next) && path.length < OPS_DEPTH) {
    for (const key of Object.keys(prev)) if (!Object.hasOwn(next, key) || next[key] === undefined) ops.push([[...path, key]]);
    for (const key of Object.keys(next)) {
      const value = next[key];
      // Untouched branches keep their identity: skipped without building their path.
      if (value === undefined || (value === prev[key] && Object.hasOwn(prev, key))) continue;
      if (!Object.hasOwn(prev, key) || prev[key] === undefined) ops.push([[...path, key], value]);
      else diffInto(ops, [...path, key], prev[key], value);
    }
    return;
  }
  if (!same(prev, next)) ops.push(next === undefined ? [path] : [path, next]);
}

// Operations that turn prev into next, for the given top-level keys (default: all of them).
export function diffOps(prev, next, keys) {
  const before = object(prev);
  const after = object(next);
  const names = keys || [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const ops = [];
  for (const key of names) {
    const own = [];
    if (after[key] === undefined) {
      if (before[key] !== undefined) own.push([[key]]);
    } else diffInto(own, [key], before[key], after[key]);
    ops.push(...(own.length > OPS_PER_KEY ? [[[key], after[key]]] : own));
  }
  return ops;
}

const unsafeKey = key => key === '__proto__' || key === 'constructor' || key === 'prototype';

function setIn(target, path, index, value, remove) {
  const key = path[index];
  if (typeof key !== 'string' || unsafeKey(key)) return target;
  const base = isObject(target) ? target : {};
  if (index === path.length - 1) {
    if (remove) {
      if (!Object.hasOwn(base, key)) return base;
      const copy = { ...base };
      delete copy[key];
      return copy;
    }
    return { ...base, [key]: value };
  }
  return { ...base, [key]: setIn(base[key], path, index + 1, value, remove) };
}

// Apply operations without touching the original; untouched branches keep their identity.
export function applyOps(state, ops) {
  let next = object(state);
  for (const op of list(ops)) {
    if (!Array.isArray(op) || !Array.isArray(op[0]) || op[0].length === 0) continue;
    next = setIn(next, op[0], 0, op[1], op.length === 1);
  }
  return next;
}
