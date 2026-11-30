import i18n from '../languages/index.js';
/**
 * Conferencias, comités, avisos y checklist en el servidor de OpenMUN.
 *
 * Todo pasa por el mismo camino que el resto de la aplicación (luaxAccess): las sesiones se abren por
 * HTTP y cada lectura o escritura va por la conexión en vivo de esa sesión. No hay otro backend.
 */

import { luaxAccess as luax } from './luaxAccess.js';
import {
  sanitizeId,
  sanitizeString,
  sanitizePin,
  sanitizeEmail,
  sanitizeTopic,
  sanitizeDatabaseId,
  sanitizeJsonObject
} from '../utils/sanitizeInput.js';

// Una versión construida sin VITE_LUAX_API_URL no tiene servidor: lo dice en vez de fallar a medias.
function servidor() {
  if (!luax) throw Object.assign(new Error(i18n.t('connection.errors.noServer')), { status: 503 });
  return luax;
}

export const conferenceService = {
  hasLuaxOrganization: id => Boolean(luax?.hasOrganization(id)),
  hasLuaxChair: id => Boolean(luax?.hasChair(id)),
  lockLuaxOrganization: id => luax?.lockOrganization(id),
  enterLuaxChairWithoutPin: (confId, comiteId) => servidor().enterChairWithoutPin(confId, comiteId),
  enterLuaxRoleWithoutPin: (confId, comiteId, role) => servidor().enterRoleWithoutPin(confId, comiteId, role),
  hasLuaxConferenceStaff: id => Boolean(luax?.hasConferenceStaff(id)),

  // ── 1. CONFERENCIAS ──
  async crearConferencia({ id, nombre, pin_admin, pin_acceso, email_admin }) {
    return servidor().registerConference({
      id: sanitizeId(id),
      nombre: sanitizeString(nombre, 255),
      pin_admin: sanitizePin(pin_admin),
      pin_acceso: pin_acceso ? sanitizePin(pin_acceso) : null,
      email_admin: sanitizeEmail(email_admin)
    });
  },

  async accederConferencia(id, pin = '') {
    return servidor().accessConference(sanitizeId(id), sanitizePin(pin));
  },

  async obtenerResumen(id) {
    return servidor().getSummary(sanitizeId(id));
  },

  async actualizarConferencia(id, { pin_admin_actual, nombre, nuevo_pin_admin, pin_acceso, email_admin }) {
    const cleanId = sanitizeId(id);
    const cleanNuevoPin = nuevo_pin_admin !== undefined && nuevo_pin_admin !== null && String(nuevo_pin_admin).trim() !== '' ? sanitizePin(nuevo_pin_admin) : undefined;
    const result = await servidor().updateConference(cleanId, {
      nombre: nombre !== undefined && nombre !== null ? sanitizeString(nombre, 255) : undefined,
      nuevo_pin_admin: cleanNuevoPin,
      pin_acceso: pin_acceso !== undefined ? (pin_acceso ? sanitizePin(pin_acceso) : null) : undefined,
      email_admin: email_admin !== undefined ? sanitizeEmail(email_admin) : undefined
    });
    if (result.reauthenticate) {
      luax.clear();
      await luax.verifyOrganization(cleanId, cleanNuevoPin || pin_admin_actual);
    }
    this.guardarSesionActiva({ id: cleanId, ...result });
    return result;
  },

  async actualizarEmailAdmin(id, email_admin, pin_admin = null) {
    return this.actualizarConferencia(id, { pin_admin_actual: pin_admin, email_admin });
  },

  // ── 2. COMITÉS ──
  async exportarHistorialComite(conferenciaId, comiteId) {
    const { mensajes } = await servidor().getCommitteeHistory(sanitizeId(comiteId), sanitizeId(conferenciaId));
    return mensajes;
  },

  async restaurarHistorialComite(conferenciaId, comiteId, mensajes) {
    if (!Array.isArray(mensajes)) throw new Error(i18n.t('ui.couldNotExtractValidCommitteeData'));
    for (let start = 0; start < mensajes.length; start += 10) {
      await servidor().restoreCommitteeHistory(sanitizeId(comiteId), sanitizeId(conferenciaId), mensajes.slice(start, start + 10));
    }
  },

  async crearOActualizarComite(conferenciaId, { id, nombre, pin_mesa, datos_json }) {
    const cleanConfId = sanitizeId(conferenciaId);
    return servidor().createCommittee(cleanConfId, {
      id: id ? sanitizeId(id) : `${cleanConfId}_${crypto.randomUUID().slice(0, 8)}`,
      nombre: nombre ? sanitizeString(nombre, 255) : undefined,
      pin_mesa: pin_mesa ? sanitizePin(pin_mesa) : null,
      datos_json: sanitizeJsonObject(datos_json || {})
    });
  },

  async actualizarComite(comiteId, { nombre, pin_mesa, tipo_sesion, topico_actual, datos_json, backupOnly } = {}, conferenciaId = this.obtenerSesionActiva()?.id) {
    if (!comiteId) throw new Error(i18n.t('ui.committeeIdRequired'));
    const payload = {};
    if (nombre !== undefined) payload.nombre = nombre !== null ? sanitizeString(nombre, 255) : null;
    if (pin_mesa !== undefined) payload.pin_mesa = pin_mesa !== null ? sanitizePin(pin_mesa) : null;
    if (tipo_sesion !== undefined) payload.tipo_sesion = sanitizeString(tipo_sesion, 32).toLowerCase();
    if (topico_actual !== undefined) payload.topico_actual = topico_actual !== null ? sanitizeTopic(topico_actual, 2000) : '';
    if (datos_json !== undefined) payload.datos_json = sanitizeJsonObject(datos_json);
    if (backupOnly === true) payload.backupOnly = true;
    return servidor().updateCommittee(sanitizeId(comiteId), conferenciaId ? sanitizeId(conferenciaId) : undefined, payload);
  },

  async actualizarEstadoComite(comiteIdOrConfId, comiteIdOrData, maybeData = null) {
    return maybeData !== null
      ? this.actualizarComite(comiteIdOrData, maybeData)
      : this.actualizarComite(comiteIdOrConfId, comiteIdOrData);
  },

  async obtenerComite(comiteId, conferenciaOrganizacionId) {
    if (!comiteId) throw new Error(i18n.t('ui.committeeIdRequired'));
    const cleanId = sanitizeId(comiteId);
    if (conferenciaOrganizacionId) return servidor().getCommittee(cleanId, sanitizeId(conferenciaOrganizacionId), { organization: true });
    return servidor().getCommittee(cleanId, this.obtenerSesionActiva()?.id);
  },

  async eliminarComite(comiteId, conferenciaId = null) {
    if (!comiteId) throw new Error(i18n.t('ui.committeeIdRequired'));
    const activa = this.obtenerSesionActiva()?.id;
    const cleanConfId = conferenciaId ? sanitizeId(conferenciaId) : (activa ? sanitizeId(activa) : null);
    return servidor().deleteCommittee(sanitizeId(comiteId), cleanConfId);
  },

  // ── 3. AVISOS ──
  // comiteSesion: el comité de la pantalla que envía; null para la organización. Sin darlo, el
  // comité actual de este navegador. rol: el de esa pantalla, cuya sesión firma el aviso (una
  // pestaña puede tener a la vez la sesión de Mesa y la de Staff).
  async crearAviso(conferenciaId, { comite_id, tipo, mensaje }, comiteSesion = localStorage.getItem('openmun_current_comite_id'), rol = null) {
    return servidor().createNotice(sanitizeId(conferenciaId), comiteSesion, {
      comite_id: comite_id ? sanitizeString(comite_id, 64) : null,
      tipo: tipo ? sanitizeString(tipo, 32) : 'info',
      mensaje: sanitizeString(mensaje, 8000)
    }, rol);
  },

  async obtenerAvisos(conferenciaId, comiteId = null, rol = null, _comiteNombre = null, todos = false) {
    return servidor().getNotices(sanitizeId(conferenciaId), comiteId, todos, rol);
  },

  async desactivarAviso(avisoId, conferenciaId = null, comiteSesion = localStorage.getItem('openmun_current_comite_id'), rol = null) {
    const cleanAvisoId = sanitizeDatabaseId(avisoId) || sanitizeString(avisoId, 64);
    const cleanConfId = conferenciaId ? sanitizeId(conferenciaId) : this.obtenerSesionActiva()?.id;
    return servidor().deactivateNotice(cleanConfId, comiteSesion, cleanAvisoId, rol);
  },

  // ── 4. CHECKLIST DE STAFF ──
  async obtenerChecklist(conferenciaId, comiteId = null) {
    return servidor().getChecklist(sanitizeId(conferenciaId), comiteId);
  },

  async crearTareaChecklist(conferenciaId, { comite_id, titulo, asignado_a }) {
    return servidor().createChecklistTask(sanitizeId(conferenciaId), {
      comite_id: comite_id ? sanitizeString(comite_id, 64) : null,
      titulo: sanitizeString(titulo, 255),
      asignado_a: asignado_a ? sanitizeString(asignado_a, 128) : null
    });
  },

  async toggleTareaChecklist(tareaId, completado, conferenciaId) {
    const cleanTareaId = sanitizeDatabaseId(tareaId) || sanitizeString(tareaId, 64);
    return servidor().setChecklistTaskDone(conferenciaId ? sanitizeId(conferenciaId) : null, cleanTareaId, completado);
  },

  async eliminarTareaChecklist(tareaId, conferenciaId) {
    const cleanTareaId = sanitizeDatabaseId(tareaId) || sanitizeString(tareaId, 64);
    return servidor().removeChecklistTask(conferenciaId ? sanitizeId(conferenciaId) : null, cleanTareaId);
  },

  async eliminarTareasCompletadas(conferenciaId, comiteId = null) {
    return servidor().removeCompletedChecklistTasks(sanitizeId(conferenciaId), comiteId ? sanitizeString(comiteId, 64) : null);
  },

  // ── 5. ACCESO ──
  async verificarAdmin(conferenciaId, pin) {
    const cleanPin = sanitizePin(pin);
    if (!cleanPin) throw Object.assign(new Error(i18n.t('ui.secretariatPinRequired')), { status: 400 });
    return servidor().verifyOrganization(sanitizeId(conferenciaId), cleanPin);
  },

  async verificarPinMesa(comiteId, pin) {
    if (!comiteId) throw new Error(i18n.t('ui.committeeIdRequired'));
    const cleanPin = sanitizePin(pin);
    if (!cleanPin) throw Object.assign(new Error(i18n.t('ui.chairPinRequired')), { status: 400 });
    return servidor().verifyChair(sanitizeId(comiteId), cleanPin);
  },

  // Las lecturas ya no se guardan en caché en el navegador: llegan por la conexión en vivo.
  invalidarCache() {},

  // ── 6. CONFERENCIA ACTIVA EN ESTE NAVEGADOR ──
  // Solo datos para mostrar (id, nombre…). Los PIN no se guardan: la sesión vive en luaxAccess.
  guardarSesionActiva(conferenciaData) {
    try {
      const merged = { ...(this.obtenerSesionActiva() || {}), ...conferenciaData };
      delete merged.pin_admin;
      delete merged.pin_acceso;
      localStorage.setItem('openmun_active_conference', JSON.stringify(merged));
      if (merged.id) localStorage.setItem('openmun_current_conf_id', String(merged.id).trim().toLowerCase());
    } catch (e) {
      console.warn('Error guardando conferencia activa en storage:', e);
    }
  },

  obtenerSesionActiva() {
    try {
      const saved = localStorage.getItem('openmun_active_conference');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.id) return parsed;
      }
      const fallbackConfId = localStorage.getItem('openmun_current_conf_id');
      return fallbackConfId?.trim() ? { id: fallbackConfId.trim().toLowerCase() } : null;
    } catch {
      return null;
    }
  },

  limpiarSesionActiva() {
    luax?.clear();
    try {
      for (const key of ['openmun_active_conference', 'openmun_current_conf_id', 'openmun_current_comite_id',
        'openmun_current_comite_nombre', 'openmun_user_role', 'openmun_mesa_activa', 'openmun_descartados_avisos', 'openmun_mis_avisos']) {
        localStorage.removeItem(key);
      }
      Object.keys(localStorage).forEach(k => {
        if (k.startsWith('openmun_conf_') || k.startsWith('openmun_comite_')) {
          try { localStorage.removeItem(k); } catch { /* nada que borrar */ }
        }
      });
    } catch (e) {
      console.warn('Error al limpiar sesión activa de conferencia:', e);
    }
  }
};

export default conferenceService;
