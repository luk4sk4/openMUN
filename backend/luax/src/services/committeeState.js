const { httpError, withinDepth } = require('./auth');
const { SCORERS } = require('./policy');
const { normalizarPuntuacion, puntuacionDeOtraVersion, MOTIVOS_PUNTUACION } = require('../shared/puntuacion.mjs');
const { normalizarAjustes } = require('../shared/debate.mjs');
const { normalizarCamara } = require('../shared/camara.mjs');

// The debate state, which the server owns. Not all of it reaches everyone: see viewFor.
const publicKeys = new Set(['comision', 'nombreComite', 'tipoSesion', 'paises', 'oradoresCola',
  'oradoresCaucus', 'mociones', 'caucusActivo', 'agendaSesion', 'votacionSesion', 'enmiendasSesion',
  'roomSettings', 'speakingRequests', 'enmiendasPropuestas', 'relojGSLState', 'relojDebateState', 'camara']);
// What delegations write to the Mesa (turns, points, motions and amendments awaiting an answer).
const REQUEST_KEYS = ['speakingRequests', 'enmiendasPropuestas'];
const secretKey = /(?:pin|password|passwd|secret|token|credential|^__proto__$|^constructor$|^prototype$)/i;
const privateKey = /^(notes|openmun_notes|notas|speakerNotes|notasOradores|registroIntervenciones|historicoMociones|historicoEnmiendas|historicoVotaciones|puntuacion|ajustesHistorico|mediaNotas|config|email|correo|telefono)$/i;

// previous: what this same value was cleaned into last time (same publicOnly), or undefined. The
// debate rules change state without touching the parts they keep, so an object found again is the
// one already cleaned and is kept as it is: a vote costs what it changed, not the whole state.
function cleanJson(value, publicOnly = false, depth = 0, previous) {
  if (depth > 24) throw httpError(400, 'Estado demasiado profundo');
  if (value == null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && !value.includes('\0')) return value;
  if (value === previous && typeof value === 'object') return value;
  if (Array.isArray(value)) {
    const known = Array.isArray(previous) && previous.length ? new Set(previous) : null;
    return value.map(item => known?.has(item) ? item : cleanJson(item, publicOnly, depth + 1));
  }
  if (typeof value !== 'object') throw httpError(400, 'Estado inválido');
  const before = previous && typeof previous === 'object' && !Array.isArray(previous) ? previous : null;
  const entries = [];
  for (const [key, item] of Object.entries(value)) {
    // A key the previous clean copy holds already passed the filter.
    const known = before !== null && Object.hasOwn(before, key);
    if (!known && (secretKey.test(key) || (publicOnly && privateKey.test(key)))) continue;
    entries.push([key, cleanJson(item, publicOnly, depth + 1, known ? before[key] : undefined)]);
  }
  return Object.fromEntries(entries);
}

// A committee's public state and its chair-only part are each kept under this size, so pushes,
// joins and the chairs' autosave stay small.
const stateLimit = 1024 * 1024;
const tooLarge = () => httpError(413, 'Los datos del comité superarían el máximo de 1 MB y este cambio no se ha guardado. ' +
  'Exporta un respaldo y vacía listas antiguas (mociones, enmiendas o solicitudes) para seguir.');

// limit: false reads state the server stored itself, which was validated when it was written. A
// stored state is never refused for its size, so it can always be loaded back.
function checkState(value, limit) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw httpError(400, 'Estado inválido');
  if (!limit) return;
  // Before measuring it: JSON.stringify overflows on input nested thousands of levels deep. Without
  // a measure, cleanJson refuses anything deeper than 24 levels itself, without overflowing.
  if (!withinDepth(value)) throw httpError(400, 'Estado demasiado profundo');
  if (Buffer.byteLength(JSON.stringify(value)) > limit) throw tooLarge();
}

// previous (optional): the clean private state this value updates, see cleanJson.
function privateState(value, { limit = stateLimit } = {}, previous) {
  checkState(value, limit);
  return cleanJson(value, false, 0, previous);
}

// previous (optional): the clean public state this value updates (a committee's state in memory,
// realtime/debate.js), so only what changed is cleaned again. Only public keys are kept, and one
// public-only pass over them cleans them as the two passes without previous do.
function publicState(value, { limit = stateLimit } = {}, previous) {
  const pick = source => Object.fromEntries(Object.entries(source).filter(([key]) => publicKeys.has(key)));
  let state;
  if (previous === undefined) state = cleanJson(pick(privateState(value, { limit })), true);
  else {
    checkState(value, limit);
    state = cleanJson(pick(value), true, 0, previous);
  }
  if (state.camara != null && state.camara !== previous?.camara) state.camara = normalizarCamara(state.camara);
  for (const name of ['paises', 'oradoresCola', 'oradoresCaucus']) {
    if (state[name] == null) continue;
    if (!Array.isArray(state[name]) || state[name].length > 1000) throw httpError(400, 'Lista inválida');
    // Items kept from the previous state were already reduced to these fields.
    const known = previous && Array.isArray(previous[name]) ? new Set(previous[name]) : null;
    if (known && state[name] === previous[name]) continue;
    state[name] = state[name].map(item => {
      if (known?.has(item)) return item;
      if (typeof item === 'string') return { nombre: item };
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw httpError(400, 'Delegación inválida');
      return Object.fromEntries(Object.entries(item).filter(([key]) => ['id', 'nombre', 'bandera', 'flag', 'estatus', 'veto', 'tieneVeto', 'observador', 'escanos', 'discursos', 'discursosDados',
        'esProponenteUltimo', 'tiempoCedido', 'preguntas',
        // A party or a character: everybody in the room sees them.
        'siglas', 'color', 'bloque', 'cargo', 'poderes', 'poderUsado', 'habilidades', 'recursos', 'situacion', 'sinVotar'].includes(key)));
    });
  }
  return state;
}

// A whole committee that somebody imports or creates. Its public state and its private part have
// their own limit each, as they do once in the room: a full scoring and full logs come back in.
function importedState(value) {
  checkState(value, 2 * stateLimit);
  if (puntuacionDeOtraVersion(value.puntuacion)) throw httpError(400, MOTIVOS_PUNTUACION.version);
  const state = cleanJson(value);
  if (state.puntuacion !== undefined) state.puntuacion = normalizarPuntuacion(state.puntuacion);
  if (state.ajustesHistorico !== undefined) state.ajustesHistorico = normalizarAjustes(state.ajustesHistorico);
  for (const isPublic of [true, false]) {
    const part = Object.fromEntries(Object.entries(state).filter(([key]) => publicKeys.has(key) === isPublic));
    if (Buffer.byteLength(JSON.stringify(part)) > stateLimit) throw tooLarge();
  }
  return state;
}

// What a browser keeps only as a backup: its private notes and settings. Public keys are the
// server's (the debate state) and so are the speech log and the motion history, which the server
// writes itself; a tab saving a few seconds late must never replace them.
function backupState(value, serverKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return privateState(value);
  const owned = new Set(serverKeys);
  return privateState(Object.fromEntries(Object.entries(value)
    .filter(([key]) => !publicKeys.has(key) && !owned.has(key))));
}

// The chairs' view: stored backup plus the current public state. A public key left in the backup
// by an older autosave never shows instead of the live state. Each delegation keeps the private
// fields of the backup (its delegate, its average mark). Reading never fails on size, and an unreadable
// backup only hides the backup, so chairs can always enter their committee.
function chairState(backup, snapshot) {
  let stored = {};
  try {
    stored = privateState(backup || {}, { limit: false });
  } catch (error) {
    console.error('Unreadable committee backup state:', error.message);
  }
  const current = publicState(snapshot || {}, { limit: false });
  const merged = { ...Object.fromEntries(Object.entries(stored).filter(([key]) => !publicKeys.has(key))), ...current };
  for (const name of ['paises', 'oradoresCola', 'oradoresCaucus']) {
    if (!Array.isArray(current[name])) continue;
    const previous = Array.isArray(stored[name]) ? stored[name] : [];
    merged[name] = current[name].map(item => ({
      ...previous.find(old => old && (item.id != null ? old.id === item.id : old.nombre === item.nombre)),
      ...item
    }));
  }
  return merged;
}

// What one role receives of a committee's state: the only place that decides it, for every way out
// (committee.join, REQUEST_FULL_SYNC, committee.get and imports; realtime/debate.js filters the pushes
// the same way). chairPart: what only the chairs («Mesa privada» included) and the organization receive.
function viewFor(role, state, chairPart) {
  if (SCORERS.includes(role)) return { ...state, ...chairPart };
  return Object.fromEntries(Object.entries(state).filter(([key]) => !REQUEST_KEYS.includes(key)));
}

module.exports = { privateState, publicState, importedState, chairState, backupState, viewFor, publicKeys, REQUEST_KEYS, stateLimit, tooLarge };
