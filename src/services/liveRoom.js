import { connectLuax, sendLuax } from './luaxRealtime.js';
import { crisisStore } from './crisisStore.js';
import { DEFAULT_ROOM_SETTINGS, relojEn } from '../../backend/luax/src/shared/debate.mjs';

// La sala en vivo de un comité, vista desde este navegador.
//
// El servidor guarda el comité y aplica cada cambio; aquí solo hay una conexión con él (la de la
// sesión, en luaxRealtime.js) y una copia de lo que el servidor manda. Nadie reenvía nada a nadie:
// una Mesa entra en la sala igual que la Secretaría o una delegación, solo que con más permisos.
// Si una Mesa sale, la sala sigue abierta para todos los demás.

export { DEFAULT_ROOM_SETTINGS };

const noteRoles = Object.assign(Object.create(null), {
  CHAIR: 'chair',
  MESA: 'chair',
  'MESA DE PRESIDENCIA': 'chair',
  STAFF: 'staff',
  BACKROOM: 'backroom',
  SECRETARIA: 'secretariat'
});

// Rol de quien escribió una nota del servidor: fromRole, o su remitente si es un rol.
export function noteSenderRole(note) {
  return note?.fromRole || noteRoles[String(note?.from || '').trim().toUpperCase()] || 'delegate';
}

// La Mesa y «Mesa privada» son la misma mesa en dos pantallas (isDesk en el servidor, realtime/rooms.js).
const esMesa = role => role === 'chair' || role === 'secretariat';
const mismoRol = (a, b) => a === b || (esMesa(a) && esMesa(b));

// Una nota que escribió esta misma persona (su rol y, si es una delegación, su país). Entre las dos
// pantallas de la Mesa, lo que una contesta a los demás es de las dos; lo que se escriben entre ellas, no.
export function isOwnNote(note, role, country) {
  const autor = noteSenderRole(note);
  if (esMesa(role) && esMesa(autor) && autor !== role) return !esMesa(noteRoles[String(note?.to || '').trim().toUpperCase()]);
  return noteSenderRole(note) === role &&
    (role !== 'delegate' || String(note?.from || '').trim().toUpperCase() === String(country || '').trim().toUpperCase());
}

// Si una nota del servidor le corresponde a esta persona. El servidor ya solo envía a cada uno las
// suyas; esto filtra lo que queda guardado de antes y separa «enviadas» de «recibidas».
export function canReceiveNote(note, role, country) {
  if (!note?.text) return false;
  const senderRole = noteSenderRole(note);
  const countryName = country?.trim().toUpperCase();
  const isSender = mismoRol(senderRole, role) && (role !== 'delegate' || (countryName && note.from?.trim().toUpperCase() === countryName));
  if (isSender) return true;
  if (role === 'staff' && senderRole === 'delegate') return true;
  if (['pending', 'rejected'].includes(note.status)) return false;
  const target = note.to?.trim().toUpperCase();
  if (target === 'TODOS' || target === 'ALL') return true;
  const targetRole = noteRoles[target];
  if (targetRole) return mismoRol(role, targetRole);
  return role === 'delegate' && Boolean(countryName) && target === countryName;
}

// Mensajes que el servidor manda por la sala (luax-message) y órdenes que se le envían.
export const MSG_TYPES = {
  SELECT_COUNTRY: 'SELECT_COUNTRY',
  SELECT_COUNTRY_RESULT: 'SELECT_COUNTRY_RESULT',
  RELEASE_COUNTRY: 'RELEASE_COUNTRY',
  SYNC_STATE: 'SYNC_STATE',
  SESSION_ACTION: 'SESSION_ACTION',
  UPDATE_ROOM_SETTINGS: 'UPDATE_ROOM_SETTINGS',
  ROOM_SETTINGS_UPDATED: 'ROOM_SETTINGS_UPDATED',
  REQUEST_SPEAKING: 'REQUEST_SPEAKING',
  SPEAKING_PROCESSED: 'SPEAKING_PROCESSED',
  PROCESS_SPEAKING_REQUEST: 'PROCESS_SPEAKING_REQUEST',
  WITHDRAW_REQUEST: 'WITHDRAW_REQUEST',
  MY_REQUESTS: 'MY_REQUESTS',
  SEND_NOTE: 'SEND_NOTE',
  NOTE_RECEIVED: 'NOTE_RECEIVED',
  REVIEW_NOTE: 'REVIEW_NOTE',
  CAST_VOTE: 'CAST_VOTE',
  SUBMIT_AMENDMENT: 'SUBMIT_AMENDMENT',
  KICK_PEER: 'KICK_PEER'
};

// Código de sala de un comité nuevo sin conferencia: 6 caracteres legibles al azar (31^6, unos 900
// millones), para que no se pueda dar con una sala probando.
const LEGIBLES_SALA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function generateRoomCode() {
  const valores = globalThis.crypto.getRandomValues(new Uint32Array(6));
  return 'MUN-' + Array.from(valores, n => LEGIBLES_SALA[n % LEGIBLES_SALA.length]).join('');
}

const leer = (clave, vacio) => {
  try { return JSON.parse(localStorage.getItem(clave) || 'null') ?? vacio; } catch { return vacio; }
};

// El comité que esta Mesa prepara en su navegador: con él se crea la sala si aún no existe en el
// servidor (un comité sin conferencia).
function comiteDeEsteNavegador(roomSettings) {
  const nombreComite = localStorage.getItem('openmun_comite') || '';
  return {
    comision: nombreComite || 'Comité',
    nombreComite,
    tipoSesion: localStorage.getItem('openmun_tipo_sesion') || 'formal',
    // El reloj, como está ahora: el servidor sigue contando desde que lo recibe.
    relojDebateState: relojEn(leer('openmun_reloj_debate', null), Date.now()),
    paises: leer('openmun_paises', []),
    oradoresCola: leer('openmun_oradores', []),
    oradoresCaucus: leer('openmun_oradores_caucus', []),
    mociones: leer('openmun_mociones', []),
    historicoMociones: leer('openmun_historico_mociones', []),
    registroIntervenciones: leer('openmun_intervenciones', []),
    historicoEnmiendas: leer('openmun_historico_enmiendas', []),
    historicoVotaciones: leer('openmun_historico_votaciones', []),
    puntuacion: leer('openmun_puntuacion', null),
    ajustesHistorico: {
      discursosExtra: leer('openmun_historico_discursos_extra', {}),
      preguntasExtra: leer('openmun_historico_preguntas_extra', {}),
      tiempoExtra: leer('openmun_historico_tiempo_extra', {})
    },
    caucusActivo: leer('openmun_caucus', null),
    agendaSesion: leer('openmun_agenda', null),
    votacionSesion: leer('openmun_votacion', null),
    camara: leer('openmun_camara', null),
    enmiendasSesion: leer('openmun_enmiendas', null),
    roomSettings
  };
}

class LiveRoom {
  constructor() {
    this.socket = null;
    this.socketId = null;
    this.peerMetadata = new Map(); // peerId -> { role, country, connectedAt }
    this.isChair = false;
    this.role = 'none';
    this.clientCountry = null;
    this.listeners = new Set();
    this.roomId = null;
    this.roomSettings = { ...DEFAULT_ROOM_SETTINGS };
    this.latestSpeakingRequests = [];
    this.latestSessionState = null;
    this.latestNotes = [];
    this.evaluador = null; // quién puntúa desde aquí, si entró con perfil: { id, n }
  }

  subscribe(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  emit(event, data) {
    for (const callback of this.listeners) {
      try {
        callback(event, data);
      } catch (err) {
        console.error('Error en un oyente de la sala en vivo:', err);
      }
    }
  }

  get connected() {
    return Boolean(this.socket?.connected && this.luaxJoined);
  }

  // La Mesa, en su pestaña principal o en la privada («Mesa privada» entra con el rol secretariat):
  // recibe la puntuación y puntúa.
  get esDeMesa() {
    return this.role === 'chair' || this.role === 'secretariat';
  }

  // La Mesa entra en la sala de su comité. Si el comité aún no está en el servidor (un comité sin
  // conferencia), se crea con lo que esta Mesa tiene preparado: es una «sala rápida».
  // passwords: las de Secretaría, Staff y Backroom que la sala aún no tenga.
  async enterAsChair({ roomId, roomSettings, passwords = {} } = {}) {
    const committeeId = localStorage.getItem('openmun_current_comite_id') || roomId;
    if (!committeeId) throw new Error('Sin comité');
    this.destroy();
    this.isChair = true;
    this.role = 'chair';
    this.roomId = committeeId.trim().toUpperCase();
    if (roomSettings) this.roomSettings = { ...DEFAULT_ROOM_SETTINGS, ...roomSettings };
    this.latestSessionState = comiteDeEsteNavegador(this.roomSettings);
    return connectLuax(this, {
      secretPassword: passwords.secretariat,
      staffPassword: passwords.staff,
      backroomPassword: passwords.backroom
    });
  }

  // Cualquier otro rol entra con el código de sala y, según el rol, su contraseña.
  // sameBrowser: una pestaña de Secretaría o Staff que abrió la Mesa desde este navegador entra en el
  // comité de la Mesa con la contraseña que esta guardó.
  // alAutorizar: se llama cuando el servidor ya dejó entrar y aún no ha llegado nada del comité.
  async join({ roomId, role, password, country, sameBrowser = false, alAutorizar }) {
    const committee = sameBrowser ? localStorage.getItem('openmun_current_comite_id') : null;
    this.destroy();
    this.isChair = false;
    this.role = role;
    this.clientCountry = role === 'delegate' ? (country || null) : null;
    this.roomId = (committee || roomId || '').trim().toUpperCase();
    if (sameBrowser) {
      const stored = { secretariat: 'openmun_secret_pass', staff: 'openmun_staff_pass', backroom: 'openmun_backroom_pass' }[role];
      password = stored ? localStorage.getItem(stored) : password;
    }
    return connectLuax(this, { password, alAutorizar });
  }

  // Envía una orden a la sala. true solo si el servidor la aceptó (o, si es una acción del debate
  // hecha sin conexión, si quedó en cola para enviarse al volver).
  send(type, payload) {
    return sendLuax(this, { type, payload });
  }

  // Pide al servidor el estado completo del comité y lo aplica.
  async resync() {
    if (!this.connected || !this.luaxResync) return false;
    try {
      await this.luaxResync();
      return true;
    } catch {
      return false;
    }
  }

  sendNote(to, text, type = 'general', id = `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`) {
    return this.send(MSG_TYPES.SEND_NOTE, { id, to, text, type });
  }

  reviewNote(id, status) {
    if (this.role !== 'staff' || !['approved', 'rejected'].includes(status)) return false;
    return this.send(MSG_TYPES.REVIEW_NOTE, { id, status });
  }

  requestSpeaking(speechType, details = {}) {
    return this.send(MSG_TYPES.REQUEST_SPEAKING, { speechType, details, timestamp: Date.now() });
  }

  withdrawRequest(requestId) {
    return this.send(MSG_TYPES.WITHDRAW_REQUEST, { requestId });
  }

  processSpeakingRequest(requestId, action, requestData = {}) {
    return this.send(MSG_TYPES.PROCESS_SPEAKING_REQUEST, { requestId, action, requestData });
  }

  updateRoomSettings(settings) {
    return this.send(MSG_TYPES.UPDATE_ROOM_SETTINGS, settings);
  }

  selectCountry(country) {
    this.clientCountry = country;
    return this.send(MSG_TYPES.SELECT_COUNTRY, { country, timestamp: Date.now() });
  }

  releaseCountry() {
    this.clientCountry = null;
    if (!this.connected) return false;
    return this.send(MSG_TYPES.RELEASE_COUNTRY, { timestamp: Date.now() });
  }

  castVote(country, vote, ronda) {
    return this.send(MSG_TYPES.CAST_VOTE, { country, vote, ...(ronda ? { ronda } : {}), timestamp: Date.now() });
  }

  submitAmendment(amendment) {
    return this.send(MSG_TYPES.SUBMIT_AMENDMENT, amendment);
  }

  // id: el servidor la reconoce por él si le llega dos veces.
  sendSessionAction(action, payload, id = `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`) {
    return this.send(MSG_TYPES.SESSION_ACTION, { action, payload, id, timestamp: Date.now() });
  }

  // Desconecta a alguien de la sala: el servidor cierra su sesión.
  kick(peerId) {
    return this.send(MSG_TYPES.KICK_PEER, { peerId });
  }

  // Sale de la sala en este navegador. La sala sigue abierta para los demás.
  destroy() {
    if (this.roomId) crisisStore.left();
    this.luaxJoined = false;
    this.luaxQueue = [];
    this.luaxAcked = [];
    this.luaxResync = null;
    this.peerMetadata.clear();
    if (this.socket) {
      try {
        this.socket.removeAllListeners();
        this.socket.disconnect();
      } catch { /* ya cerrada */ }
      this.socket = null;
    }
    this.socketId = null;
    this.isChair = false;
    this.role = 'none';
    this.clientCountry = null;
    this.roomId = null;
    if (this.evaluador) {
      this.evaluador = null;
      this.emit('evaluador', null);
    }
  }
}

export const liveRoom = new LiveRoom();
export default liveRoom;
