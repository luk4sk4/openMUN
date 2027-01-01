import i18n from '../languages/index.js';
import { LUAX_API_URL, luaxAccess } from './luaxAccess.js';
import { mensajeErrorServidor } from '../utils/mensajesServidor.js';
import { sanitizeId, sanitizeString, sanitizeJsonObject } from '../utils/sanitizeInput.js';

// «Guardar en la nube»: copias de la sesión de la Mesa en una cuenta de conferencia (nombre y
// contraseña, aparte de las conferencias en vivo) guardadas en el servidor de OpenMUN. Entrar y crear
// la cuenta van por HTTP; listar, cargar, guardar y borrar, por la conexión del servidor como todo lo
// demás (acciones cloud.* de backend/luax/src/services/policy.js).
//
// La cuenta y su sesión (30 días desde el último uso) se guardan en localStorage, así que siguen
// abiertas al recargar o abrir otra pestaña, como cuando estaban en Supabase.

const STORAGE_ACCOUNT_KEY = 'openmun_cloud_account';
// Lo que dejaba Supabase en el navegador: la clave pública manual y la sesión de su cliente.
const LEGACY_KEYS = [/^openmun_supabase_anon_key$/, /^sb-[a-z0-9]+-auth-token(-code-verifier)?$/];

// El mismo límite que el servidor (backend/luax/src/services/cloud.js).
export const CLOUD_MAX_BYTES = 1.5 * 1024 * 1024;
export const CLOUD_MIN_PASSWORD = 8;

// Aviso para la interfaz cuando la sesión de la nube termina sin que nadie la cierre aquí.
export const CLOUD_SIGNED_OUT_EVENT = 'openmun_nube_sesion_cerrada';

const storage = () => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
};

function forgetSupabase() {
  const store = storage();
  if (!store) return;
  try {
    for (const key of Object.keys(store)) if (LEGACY_KEYS.some(pattern => pattern.test(key))) store.removeItem(key);
  } catch { /* almacenamiento bloqueado: nada que limpiar */ }
}
forgetSupabase();

function readStored() {
  try {
    const saved = storage()?.getItem(STORAGE_ACCOUNT_KEY);
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
}

const hasSession = account => typeof account?.token === 'string' && account.token &&
  Number.isFinite(account.expiresAt) && account.expiresAt > Date.now();

/**
 * Guarda la cuenta activa localmente (o la olvida con null).
 */
export const guardarCuentaLocal = (account) => {
  const store = storage();
  if (!store) return;
  try {
    if (account) store.setItem(STORAGE_ACCOUNT_KEY, JSON.stringify(account));
    else store.removeItem(STORAGE_ACCOUNT_KEY);
  } catch { /* almacenamiento lleno o bloqueado: la sesión sirve hasta recargar */ }
};

/**
 * La cuenta con sesión abierta en este navegador, o null.
 */
export const obtenerCuentaActiva = () => {
  const account = readStored();
  return hasSession(account) ? account : null;
};

/**
 * La última cuenta usada aquí, también si su sesión ya terminó.
 */
export const idUltimaCuenta = () => readStored()?.id || '';

/**
 * Nombre de la cuenta cuya sesión terminó sin cerrarla aquí: una cuenta de Supabase de antes del
 * cambio de servidor, o una sesión caducada o cerrada en el servidor. Sirve para pedir que se vuelva
 * a entrar en lugar de dejar de guardar sin avisar.
 */
export const obtenerCuentaSinSesion = () => {
  const account = readStored();
  if (!account || hasSession(account)) return '';
  return typeof account.name === 'string' ? account.name : '';
};

// La sesión que se entrega a la conexión del servidor. Es siempre el mismo objeto mientras dure,
// para que la renovación que hace el servidor llegue al almacenamiento.
let session = null;
function gatewaySession(account) {
  if (!session || session.token !== account.token) {
    session = { token: account.token, expiresAt: account.expiresAt, role: 'cloud', conferenceId: null, committeeId: null };
  }
  return session;
}

function endedHere(account) {
  // Se conserva el nombre sin la sesión: la interfaz pide volver a entrar con él.
  guardarCuentaLocal({ id: account.id, name: account.name });
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(CLOUD_SIGNED_OUT_EVENT, { detail: { name: account.name } }));
}

luaxAccess?.gateway.onSession?.((type, changed) => {
  const account = readStored();
  if (!account?.token || changed.token !== account.token) return;
  if (type === 'renewed') guardarCuentaLocal({ ...account, expiresAt: changed.expiresAt });
  if (type === 'revoked') endedHere(account);
});

function requireServer() {
  if (!LUAX_API_URL || !luaxAccess) throw new Error(i18n.t('ui.cloudSaveNeedsServer'));
}

/**
 * Convierte un error del servidor en un mensaje claro en el idioma de la interfaz.
 */
export const formatCloudError = (err, { signingIn = false } = {}) => {
  const status = err?.status;
  const t = i18n.t.bind(i18n);
  if (signingIn && status === 401) return t('ui.incorrectConferenceNameOrPassword');
  if (signingIn && status === 409) return t('ui.aConferenceWithThisNameIsAlreadyRegistered');
  if (status === 400 && /al menos \d+ caracteres/.test(err?.message || '')) {
    return t('ui.passwordMustContainAtLeast8Characters', { v0: CLOUD_MIN_PASSWORD });
  }
  if (status === 401) return t('ui.cloudSessionEnded');
  if (status === 413) return t('ui.cloudSaveTooLarge');
  if (status === 409 && /comités guardados/.test(err?.message || '')) return t('ui.cloudSaveLimitReached');
  if (yaExiste(err)) return t('cloud.copyExists');
  if (status === 404) return t('ui.noDataFoundForThisCommittee');
  return mensajeErrorServidor(err, t);
};

const yaExiste = err => err?.status === 409 && String(err.message).startsWith('Ya hay una copia');
const fail = (err, options) => Object.assign(new Error(formatCloudError(err, options)), { status: err?.status, yaExiste: yaExiste(err) });

async function signIn(path, nombre, password) {
  let response;
  try {
    response = await fetch(LUAX_API_URL + '/api/nube/' + path, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, password })
    });
  } catch (error) {
    throw fail(Object.assign(new Error(error?.message || 'Failed to fetch'), { status: 503 }));
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw fail(Object.assign(new Error(data?.error || response.statusText), { status: response.status }), { signingIn: true });
  if (typeof data?.token !== 'string' || !Number.isFinite(data.expiresAt) || data.role !== 'cloud') {
    throw new Error(i18n.t('connection.errors.generic'));
  }
  const account = { id: data.accountId, name: data.name, token: data.token, expiresAt: data.expiresAt };
  guardarCuentaLocal(account);
  return account;
}

async function call(action, payload = {}) {
  requireServer();
  const account = obtenerCuentaActiva();
  if (!account) {
    const stored = readStored();
    if (stored?.token) endedHere(stored);
    throw new Error(stored ? i18n.t('ui.cloudSessionEnded') : i18n.t('ui.noConferenceIsSignedIn'));
  }
  try {
    return await luaxAccess.gateway.rpc(gatewaySession(account), action, payload);
  } catch (err) {
    if (err?.status === 401 && readStored()?.token === account.token) {
      luaxAccess.gateway.close(account.token);
      endedHere(account);
    }
    throw fail(err);
  }
}

function checkName(nombre) {
  const cleanName = sanitizeString(nombre, 255);
  if (!cleanName) throw new Error(i18n.t('ui.conferenceNameIsRequired'));
  return cleanName;
}

/**
 * 1. Crear una cuenta de conferencia nueva y entrar en ella.
 */
export async function registrarConferencia(nombre, password) {
  requireServer();
  const cleanName = checkName(nombre);
  if (typeof password !== 'string' || password.length < CLOUD_MIN_PASSWORD || !password.trim()) {
    throw new Error(i18n.t('ui.passwordMustContainAtLeast8Characters', { v0: CLOUD_MIN_PASSWORD }));
  }
  return signIn('registro', cleanName, password);
}

/**
 * 2. Entrar en una cuenta de conferencia existente (también las que venían de Supabase).
 */
export async function loginConferencia(nombre, password) {
  requireServer();
  const cleanName = checkName(nombre);
  if (!password) throw new Error(i18n.t('ui.enterTheConferencePassword'));
  return signIn('acceso', cleanName, password);
}

/**
 * Cerrar sesión: el servidor la da por terminada y este navegador olvida la cuenta.
 */
export async function cerrarSesionConferencia() {
  const account = readStored();
  guardarCuentaLocal(null);
  if (!account?.token || !luaxAccess || !hasSession(account)) return;
  const ended = luaxAccess.gateway.rpc(gatewaySession(account), 'cloud.signOut').catch(() => {});
  // Sin conexión no se espera: la sesión caduca sola en el servidor.
  await Promise.race([ended, new Promise(resolve => setTimeout(resolve, 3000))]);
  luaxAccess.gateway.close(account.token);
  session = null;
}

/**
 * 3. Guardar o actualizar un comité con su JSON. Un nombre ya usado se sustituye; con soloNuevo, falla con
 * error.yaExiste y deja esa copia como estaba. Quién puede sustituir qué lo decide copiasNube.js.
 */
export async function guardarComite(nombreComite, payloadJSON, { soloNuevo = false } = {}) {
  const cleanName = sanitizeString(nombreComite || 'Comité', 255);
  const cleanPayload = sanitizeJsonObject(payloadJSON || {});
  // Por encima del límite el servidor lo rechazaría; se avisa sin enviarlo.
  if (new Blob([JSON.stringify(cleanPayload)]).size > CLOUD_MAX_BYTES) throw new Error(i18n.t('ui.cloudSaveTooLarge'));
  return call('cloud.save', { nombre: cleanName, datos: cleanPayload, ...(soloNuevo && { soloNuevo: true }) });
}

/**
 * 4. Lista de comités guardados en la cuenta, el último guardado primero.
 */
export async function listarComites() {
  const { comites } = await call('cloud.list');
  return (comites || []).map(row => ({ id: row.id, name: row.nombre, updated_at: row.actualizadoEn, size: row.tamano }));
}

/**
 * 5. Cargar el JSON de un comité guardado.
 */
export async function cargarComite(comiteId) {
  const cleanId = sanitizeId(comiteId);
  if (!cleanId) throw new Error(i18n.t('ui.noDataFoundForThisCommittee'));
  const { datos } = await call('cloud.load', { id: cleanId });
  return datos;
}

/**
 * 6. Eliminar un comité de la nube.
 */
export async function eliminarComite(comiteId) {
  const cleanId = sanitizeId(comiteId);
  if (!cleanId) throw new Error(i18n.t('ui.noDataFoundForThisCommittee'));
  await call('cloud.delete', { id: cleanId });
  return true;
}
