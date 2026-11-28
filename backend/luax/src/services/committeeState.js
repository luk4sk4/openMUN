const { httpError, withinDepth } = require('./auth');

const publicKeys = new Set(['comision', 'nombreComite', 'tipoSesion', 'paises', 'oradoresCola',
  'oradoresCaucus', 'mociones', 'caucusActivo', 'agendaSesion', 'votacionSesion', 'enmiendasSesion',
  'roomSettings', 'speakingRequests', 'enmiendasPropuestas', 'relojGSLState', 'relojDebateState', 'ajustesHistorico']);
// Public keys that no debate action sets, so only the browser's backup saves them (see backupState).
const backupKeys = new Set(['ajustesHistorico']);
const secretKey = /(?:pin|password|passwd|secret|token|credential|^__proto__$|^constructor$|^prototype$)/i;
const privateKey = /^(notes|openmun_notes|notas|speakerNotes|notasOradores|registroIntervenciones|historicoMociones|config|email|correo|telefono)$/i;

function cleanJson(value, publicOnly = false, depth = 0) {
  if (depth > 24) throw httpError(400, 'Estado demasiado profundo');
  if (value == null || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && !value.includes('\0')) return value;
  if (Array.isArray(value)) return value.map(item => cleanJson(item, publicOnly, depth + 1));
  if (typeof value !== 'object') throw httpError(400, 'Estado inválido');
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !secretKey.test(key) && !(publicOnly && privateKey.test(key)))
    .map(([key, item]) => [key, cleanJson(item, publicOnly, depth + 1)]));
}

// A committee's public state and its chair-only part are each kept under this size, so pushes,
// joins and the chairs' autosave stay small.
const stateLimit = 1024 * 1024;
const tooLarge = () => httpError(413, 'Los datos del comité superarían el máximo de 1 MB y este cambio no se ha guardado. ' +
  'Exporta un respaldo y vacía listas antiguas (mociones, enmiendas o solicitudes) para seguir.');

// limit: false reads state the server stored itself, which was validated when it was written. A
// stored state is never refused for its size, so it can always be loaded back.
function privateState(value, { limit = stateLimit } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw httpError(400, 'Estado inválido');
  // Before measuring it: JSON.stringify overflows on input nested thousands of levels deep.
  if (!withinDepth(value)) throw httpError(400, 'Estado demasiado profundo');
  if (limit && Buffer.byteLength(JSON.stringify(value)) > limit) throw tooLarge();
  return cleanJson(value);
}

function publicState(value, options) {
  const state = cleanJson(Object.fromEntries(Object.entries(privateState(value, options)).filter(([key]) => publicKeys.has(key))), true);
  for (const name of ['paises', 'oradoresCola', 'oradoresCaucus']) {
    if (state[name] == null) continue;
    if (!Array.isArray(state[name]) || state[name].length > 1000) throw httpError(400, 'Lista inválida');
    state[name] = state[name].map(item => {
      if (typeof item === 'string') return { nombre: item };
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw httpError(400, 'Delegación inválida');
      return Object.fromEntries(Object.entries(item).filter(([key]) => ['id', 'nombre', 'bandera', 'flag', 'estatus', 'veto', 'tieneVeto', 'discursos', 'discursosDados', 'mediaNotas'].includes(key)));
    });
  }
  return state;
}

// What a browser keeps only as a backup: its private notes and settings. Public keys are the
// server's (the debate state) and so are the speech log and the motion history, which the server
// writes itself; a tab saving a few seconds late must never replace them.
// ajustesHistorico is public but no debate action sets it: the browser's backup is the only way it is
// saved (the chairs' speech and score adjustments), so the backup keeps it.
function backupState(value, serverKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return privateState(value);
  const owned = new Set(serverKeys);
  return privateState(Object.fromEntries(Object.entries(value)
    .filter(([key]) => (!publicKeys.has(key) || backupKeys.has(key)) && !owned.has(key))));
}

// The chairs' view: stored backup plus the current public state. A public key left in the backup
// by an older autosave never shows instead of the live state; only ajustesHistorico comes from the
// backup, when the live state has none. Reading never fails on size, and an unreadable backup only
// hides the backup, so chairs can always enter their committee.
function chairState(backup, snapshot) {
  let stored = {};
  try {
    stored = privateState(backup || {}, { limit: false });
  } catch (error) {
    console.error('Unreadable committee backup state:', error.message);
  }
  const current = publicState(snapshot || {}, { limit: false });
  const merged = { ...Object.fromEntries(Object.entries(stored).filter(([key]) => !publicKeys.has(key))), ...current };
  for (const key of backupKeys) if (current[key] === undefined && stored[key] !== undefined) merged[key] = stored[key];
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

module.exports = { privateState, publicState, chairState, backupState, publicKeys, stateLimit, tooLarge };
