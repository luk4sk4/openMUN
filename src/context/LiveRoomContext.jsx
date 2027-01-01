import i18n from '../languages/index.js';
import { useTranslation } from 'react-i18next';
import React, { createContext, useContext, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import liveRoom, { MSG_TYPES, generateRoomCode, DEFAULT_ROOM_SETTINGS, isOwnNote } from '../services/liveRoom';
import { useConfirm } from './ConfirmContext';
import { dejarComite, guardar } from '../utils/almacen';
import { nombreEnNota } from '../utils/mensajeria';
import { mesaProyectada } from '../utils/mesaProyectada';
import { luaxAccess } from '../services/luaxAccess';
import { salaRapida, leaveLuax, entradaDeMesa } from '../services/luaxRealtime';
import { SESSION_ACTIONS } from '../../backend/luax/src/shared/debate.mjs';
import { esAccionPuntuacion } from '../../backend/luax/src/shared/puntuacion.mjs';
import { guardarSinSala } from '../services/colaPuntuacion';
import { canalLocal } from '../services/canalLocal';
import {
  resultadoEnvio, delegacionGuardada, guardarDelegacion, delegacionAlEntrar, delegacionTrasRespuesta, mensajeErrorSala,
  sesionGuardada, pantallaInicial, avisoDeConexion
} from '../utils/salaEnVivo';

// La sala en vivo, para toda la interfaz.
//
// El servidor guarda el comité y aplica cada cambio. Cada persona (Mesa, Secretaría, Staff,
// Backroom, delegación) tiene una conexión con él: envía acciones y recibe el resultado, también el
// de lo que ella misma envió. Ningún navegador guarda la sala de otros ni les reenvía nada.

const LiveRoomContext = createContext();

const accionesServidor = new Set(SESSION_ACTIONS);

// Contraseñas de Secretaría, Staff y Backroom: cada navegador de Mesa genera las suyas al azar. Las de
// serie de versiones antiguas ('secreto123'…) eran públicas y se descartan.
const PASSWORDS_PUBLICAS = { openmun_secret_pass: 'secreto123', openmun_backroom_pass: 'crisis123', openmun_staff_pass: 'staff123' };
export const generarPassword = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(8)), n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
const passwordInicial = clave => {
  const guardada = typeof window !== 'undefined' ? localStorage.getItem(clave) : null;
  return guardada && guardada !== PASSWORDS_PUBLICAS[clave] ? guardada : generarPassword();
};
const comiteActual = () => (typeof window !== 'undefined' ? localStorage.getItem('openmun_current_comite_id') || '' : '').toLowerCase();
const conferenciaActual = () => localStorage.getItem('openmun_current_conf_id');
// El comité en cuya sala está este navegador como Mesa (para volver a entrar al recargar).
const SALA_EN_VIVO = 'openmun_sala_en_vivo';

export const LiveRoomProvider = ({ children }) => {
  const { t } = useTranslation();
  const { confirm } = useConfirm();
  const [viewMode, setViewMode] = useState(() => {
    // Enlaces directos: ?room=… o ?mode=…
    if (typeof window === 'undefined') return 'chair';
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    return pantallaInicial({ mode: params.get('mode'), room, local: params.get('local') === 'true' },
      rol => Boolean(sesionGuardada(luaxAccess, room, rol, conferenciaActual())));
  });

  const [role, setRole] = useState('none'); // 'chair' | 'delegate' | 'secretariat' | 'backroom' | 'staff' | 'none'
  const [connectionStatus, setConnectionStatus] = useState('disconnected'); // 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'
  const [error, setError] = useState(null);
  // La sesión de la sala terminó (caducó, la Mesa u organización la cerró, cambió un PIN o
  // contraseña): { mesa: true } mientras la Mesa sigue en su panel sin llegar a la sala.
  const [sesionTerminada, setSesionTerminada] = useState(null);
  // La Mesa solo puede volver a su sala identificándose de nuevo (ver entrarConPinDeMesa).
  const [faltaPinMesa, setFaltaPinMesa] = useState(false);
  const connectionStatusRef = useRef(connectionStatus);
  useEffect(() => { connectionStatusRef.current = connectionStatus; }, [connectionStatus]);
  const [roomId, setRoomId] = useState(() => {
    if (typeof window === 'undefined') return generateRoomCode();
    const urlRoom = new URLSearchParams(window.location.search).get('room');
    const prevRoom = localStorage.getItem('openmun_last_room_id');
    return urlRoom || prevRoom || generateRoomCode();
  });

  // Mientras se entra, la última que confirmó el servidor; en la sala, solo la que él confirma.
  const [clientCountry, setClientCountry] = useState(() => (typeof window === 'undefined' ? '' : delegacionGuardada(null)));

  const [secretPassword, setSecretPassword] = useState(() => passwordInicial('openmun_secret_pass'));
  const [backroomPassword, setBackroomPassword] = useState(() => passwordInicial('openmun_backroom_pass'));
  const [staffPassword, setStaffPassword] = useState(() => passwordInicial('openmun_staff_pass'));
  // Roles cuya contraseña en la sala fijó otra Mesa: las de este navegador no están en uso.
  const [passwordsAjenas, setPasswordsAjenas] = useState([]);
  // Claves de la sala rápida que creó este navegador (comité sin conferencia), o null.
  const [salaRapidaInfo, setSalaRapidaInfo] = useState(() => salaRapida(comiteActual()));

  const [roomSettings, setRoomSettings] = useState(() => {
    try {
      const saved = localStorage.getItem('openmun_room_settings');
      return saved ? { ...DEFAULT_ROOM_SETTINGS, ...JSON.parse(saved) } : { ...DEFAULT_ROOM_SETTINGS };
    } catch {
      return { ...DEFAULT_ROOM_SETTINGS };
    }
  });

  const [connectedPeers, setConnectedPeers] = useState([]);
  // Notas de la sala: las que el servidor le manda a esta persona. La Mesa guarda una copia en este
  // navegador para exportarla con su sesión.
  const [notes, setNotes] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('openmun_notes') || '[]');
    } catch {
      return [];
    }
  });
  const [unreadNotesCount, setUnreadNotesCount] = useState(0);
  const [bandeja, setSpeakingRequests] = useState([]);
  // Las que llevan más tiempo esperando, primero: así las atiende la Mesa.
  const speakingRequests = useMemo(() => [...bandeja].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)), [bandeja]);
  // Las de esta delegación: las que esperan y lo que la Mesa decidió de las demás.
  const [misSolicitudes, setMisSolicitudes] = useState([]);
  const [solicitudesResueltas, setSolicitudesResueltas] = useState([]);
  const [enmiendasPropuestas, setEnmiendasPropuestas] = useState([]);
  const [remoteSessionState, setRemoteSessionState] = useState(null);
  const [isLiveModalOpen, setIsLiveModalOpen] = useState(false);
  const ventanaOnlineRef = useRef(false);
  useEffect(() => { ventanaOnlineRef.current = isLiveModalOpen; }, [isLiveModalOpen]);
  const [liveModalTab, setLiveModalTab] = useState('SALA');

  useEffect(() => {
    if (role === 'chair' || role === 'none') guardar('openmun_notes', notes);
  }, [notes, role]);

  // De vuelta al panel de Mesa desde otra pantalla: SessionContext recupera la puntuación guardada aquí.
  useEffect(() => {
    if (viewMode === 'chair' && role === 'none') window.dispatchEvent(new CustomEvent('openmun_vista_mesa'));
  }, [viewMode, role]);

  const roleRef = useRef(role);
  const countryRef = useRef(clientCountry);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const ajustesRef = useRef(roomSettings);
  ajustesRef.current = roomSettings;
  useEffect(() => { roleRef.current = role; countryRef.current = clientCountry; }, [role, clientCountry]);

  // Una sesión importada trae sus ajustes de sala, contraseñas y notas.
  useEffect(() => {
    const handleSessionImported = () => {
      try {
        const savedSettings = localStorage.getItem('openmun_room_settings');
        if (savedSettings) setRoomSettings({ ...DEFAULT_ROOM_SETTINGS, ...JSON.parse(savedSettings) });
        const savedSecret = localStorage.getItem('openmun_secret_pass');
        if (savedSecret) setSecretPassword(savedSecret);
        const savedBackroom = localStorage.getItem('openmun_backroom_pass');
        if (savedBackroom) setBackroomPassword(savedBackroom);
        const savedNotes = JSON.parse(localStorage.getItem('openmun_notes') || 'null');
        if (Array.isArray(savedNotes)) setNotes(savedNotes);
      } catch (e) {
        console.error('Error al aplicar la sesión importada a la sala en vivo:', e);
      }
    };
    // Una copia de la nube trajo las claves de una sala rápida: esa es ahora la sala de esta Mesa.
    const handleQuickRoomRestored = (e) => {
      const cid = String(e.detail?.comiteId || '').toLowerCase();
      // Si esta Mesa estaba en otra sala, sale de ella: lo que haga ya es de la sala de la copia.
      if (liveRoom.isChair && String(liveRoom.roomId || '').toLowerCase() !== cid) {
        liveRoom.destroy();
        localStorage.removeItem(SALA_EN_VIVO);
        setConnectionStatus('disconnected');
        setConnectedPeers([]);
        setRole('none');
      }
      setSalaRapidaInfo(salaRapida(cid));
      setRoomId(cid.toUpperCase());
    };
    window.addEventListener('openmun_session_imported', handleSessionImported);
    window.addEventListener('openmun_quick_room_restored', handleQuickRoomRestored);
    return () => {
      window.removeEventListener('openmun_session_imported', handleSessionImported);
      window.removeEventListener('openmun_quick_room_restored', handleQuickRoomRestored);
    };
  }, []);

  // Quien muestra el debate (SessionContext) recibe aquí cada estado del servidor.
  const stateReceiverRef = useRef(null);
  // El estado que llega antes de que la vista del rol esté montada (se carga al entrar) la espera aquí.
  const estadoEnEsperaRef = useRef(null);
  const setStateReceiver = useCallback(receiver => {
    stateReceiverRef.current = receiver;
    if (!receiver || !estadoEnEsperaRef.current) return;
    receiver(estadoEnEsperaRef.current, { servidor: true });
    estadoEnEsperaRef.current = null;
  }, []);
  const entregarEstado = useCallback((state, meta) => {
    setRemoteSessionState(state);
    if (Array.isArray(state?.enmiendasPropuestas)) setEnmiendasPropuestas(state.enmiendasPropuestas);
    if (state?.speakingRequests) setSpeakingRequests(state.speakingRequests);
    if (state?.roomSettings) setRoomSettings(prev => ({ ...prev, ...state.roomSettings }));
    if (stateReceiverRef.current) stateReceiverRef.current(state, meta);
    else if (meta?.servidor) estadoEnEsperaRef.current = state;
  }, []);

  // Solicitudes y propuestas ya vistas, para avisar a la Mesa y a la Secretaría solo de las nuevas.
  const vistosRef = useRef({ solicitudes: null, propuestas: null });

  const notesRef = useRef(notes);
  notesRef.current = notes;
  const lastNotificationRef = useRef({ text: '', timestamp: 0 });
  const addNotification = useCallback((text, type = 'info') => {
    if (!text) return;
    const now = Date.now();
    if (lastNotificationRef.current.text === text && (now - lastNotificationRef.current.timestamp) < 4000) return;
    lastNotificationRef.current = { text, timestamp: now };
    window.dispatchEvent(new CustomEvent('openmun_toast', {
      detail: { message: text, type: ['error', 'warning', 'success'].includes(type) ? type : 'info' }
    }));
  }, []);

  const tipoSolicitud = useCallback(speechType => speechType === 'POINT' ? t('liveRoom.requestTypes.point')
    : speechType === 'MOTION' || speechType === 'POINT_MOTION' ? t('liveRoom.requestTypes.motion')
      : speechType === 'CAUCUS' ? t('liveRoom.requestTypes.caucus') : t('liveRoom.requestTypes.gsl'), [t]);

  // ─────────────────────────────────────────────────────────────
  // LO QUE LLEGA DEL SERVIDOR
  // ─────────────────────────────────────────────────────────────
  useEffect(() => {
    const unsubscribe = liveRoom.subscribe((event, data) => {
      if (event === 'notes_replaced') setNotes(data);
      if (event === 'quick_room') setSalaRapidaInfo({ ...data });
      if (event === 'role_passwords') setPasswordsAjenas(data.kept || []);

      if (event === 'connected') {
        const volvio = connectionStatusRef.current === 'reconnecting';
        setConnectionStatus('connected');
        setRole(data.role);
        setError(null);
        setSesionTerminada(null);
        if (data.role === 'chair') {
          const sala = String(data.roomId || '');
          setRoomId(sala);
          setSalaRapidaInfo(salaRapida(sala.toLowerCase()));
          guardar('openmun_last_room_id', sala);
          // Si se recarga la página, este navegador vuelve a entrar en la sala solo (ver más abajo).
          guardar(SALA_EN_VIVO, sala.toLowerCase());
        }
        if (data.role === 'delegate') {
          // Solo la delegación que da el servidor. Si no da ninguna, se le pide la que esta persona
          // tenía en esta sala, y se muestra cuando la confirma.
          const sala = liveRoom.roomId;
          const { pais, pedir, olvidar } = delegacionAlEntrar(data, delegacionGuardada(sala));
          setClientCountry(pais);
          if (pais || olvidar) guardarDelegacion(sala, pais);
          if (pedir) liveRoom.selectCountry(pedir);
        }
        if (data.sessionState) entregarEstado(data.sessionState, { servidor: true });
        if (Array.isArray(data.connectedPeers)) setConnectedPeers(data.connectedPeers);
        if (data.roomSettings) setRoomSettings(prev => ({ ...prev, ...data.roomSettings }));
        if (data.speakingRequests) setSpeakingRequests(data.speakingRequests);
        // Quien aún tiene que elegir su delegación ya ve que ha entrado; al elegirla se le confirma.
        if (volvio || data.role !== 'delegate' || data.country) addNotification(volvio ? t('connection.restored')
          : data.role === 'chair' ? t('ui.liveRoomStartedSuccessfully', { v0: data.roomId })
            : data.country ? t('ui.connectedToTheRoomAs', { v0: data.country })
              : t('connection.connectedAs', { v0: t(`connection.roles.${data.role}`, { defaultValue: data.role }) }), 'success');
      }

      if (event === 'connection_lost') {
        connectionStatusRef.current = 'reconnecting';
        setConnectionStatus('reconnecting');
      }

      // Volvió la conexión, pero el servidor ya no deja entrar en esta sala.
      if (event === 'rejoin_refused') {
        const motivo = mensajeErrorSala(data, t, 'join');
        setError(motivo);
        setConnectionStatus('error');
        if (liveRoom.role === 'delegate') addNotification(motivo, 'error'); // a los demás se lo dice AvisoConexion
        return;
      }

      // El servidor cerró la sesión de esta sala. Quien participa vuelve a la pantalla de entrada con
      // la explicación; la Mesa sigue en su panel con un aviso fijo y el botón «Volver a entrar».
      if (event === 'session_ended') {
        const eraMesa = liveRoom.isChair;
        localStorage.removeItem(SALA_EN_VIVO);
        liveRoom.destroy();
        setConnectionStatus('disconnected');
        setConnectedPeers([]);
        setSesionTerminada({ mesa: eraMesa });
        if (!eraMesa) {
          setRole('none');
          setViewMode('join');
          setError(t('connection.sessionEndedParticipant'));
        }
        if (!eraMesa) addNotification(t('connection.sessionEndedParticipant'), 'warning'); // a la Mesa se lo dice AvisoConexion
        return;
      }

      if (event === 'error') {
        const errorMsg = typeof data === 'string' ? data : mensajeErrorSala(data, t);
        // Los errores de transporte mientras la conexión se reintenta no son un fallo nuevo.
        if (/websocket|xhr poll|connect_error/i.test(errorMsg)) {
          setConnectionStatus('reconnecting');
          return;
        }
        setError(errorMsg);
        // Con la conexión caída, Socket.IO sigue reintentando: la sala no se ha perdido.
        if (!liveRoom.socket?.connected && connectionStatusRef.current !== 'reconnecting') setConnectionStatus('error');
        addNotification(errorMsg, 'error');
      }

      if (event === 'peer_list_updated') setConnectedPeers(data);

      if (event !== 'message') return;
      const message = data;
      if (message.type === MSG_TYPES.SELECT_COUNTRY_RESULT) {
        if (message.payload?.success) setMisSolicitudes(message.payload.requests || []);
        const pais = delegacionTrasRespuesta(message.payload);
        if (pais !== null) {
          setClientCountry(pais);
          guardarDelegacion(liveRoom.roomId, pais);
        }
        if (!message.payload?.success) {
          addNotification(message.payload?.message ? mensajeErrorSala(message.payload, t) : t('ui.errorSelectingCountry'), 'error');
        } else if (pais && !message.payload.alEntrar) addNotification(t('ui.assignedDelegation', { v0: pais }), 'success');
      } else if (message.type === MSG_TYPES.SYNC_STATE) {
        entregarEstado(message.payload, message.servidor ? { servidor: true, applied: message.applied } : undefined);
        if (['chair', 'secretariat'].includes(liveRoom.role)) {
          // Avisar a quien modera de las solicitudes y propuestas nuevas.
          const vistos = vistosRef.current;
          const solicitudes = message.payload?.speakingRequests || [];
          const propuestas = message.payload?.enmiendasPropuestas || [];
          // «Mesa privada» ya las tiene a la vista: en su cola o en la cuenta de «Solicitudes».
          if (vistos.solicitudes && viewModeRef.current !== 'secretariat') {
            for (const req of solicitudes.filter(r => !vistos.solicitudes.has(r.id))) {
              const clave = { POINT: 'liveRoom.newPoint', MOTION: 'liveRoom.newMotion', POINT_MOTION: 'liveRoom.newMotion' }[req.speechType];
              const que = req.details?.tipo ? t(`sessionValues.${req.details.tipo}`, { defaultValue: req.details.tipo }) : tipoSolicitud(req.speechType);
              addNotification(clave ? t(clave, { country: req.country, what: que }) : t('ui.requestedASpeakingTurn', { v0: req.country, v1: que }), 'info');
            }
            for (const prop of propuestas.filter(a => !vistos.propuestas.has(a.id))) {
              addNotification(t('liveRoom.newAmendmentProposal', { v0: prop.paisProponente }), 'info');
            }
          }
          vistos.solicitudes = new Set(solicitudes.map(r => r.id));
          vistos.propuestas = new Set(propuestas.map(a => a.id));
        }
      } else if (message.type === MSG_TYPES.ROOM_SETTINGS_UPDATED) {
        // A quien los cambió ya se le dice que están guardados; aquí llega lo mismo que tiene puesto.
        const nuevos = Object.entries(message.payload || {}).some(([clave, valor]) => ajustesRef.current[clave] !== valor);
        setRoomSettings(prev => ({ ...prev, ...message.payload }));
        if (nuevos) addNotification(t('ui.roomSettingsAndPermissionsUpdated'), 'info');
      } else if (message.type === MSG_TYPES.MY_REQUESTS) {
        const { requests = [], resolved } = message.payload || {};
        setMisSolicitudes(requests);
        if (resolved) {
          const enLista = resolved.outcome === 'accept' && ['GSL', 'CAUCUS'].includes(resolved.speechType);
          // Un turno concedido ya se ve en su tarjeta, y una respuesta avisa al llegar su nota.
          if (!enLista) setSolicitudesResueltas(prev => [resolved, ...prev.filter(s => s.id !== resolved.id)].slice(0, 5));
          const que = resolved.tipo ? t(`sessionValues.${resolved.tipo}`, { defaultValue: resolved.tipo }) : tipoSolicitud(resolved.speechType);
          if (resolved.speechType === 'AMENDMENT') {
            addNotification(t(`myTurn.amendment.${resolved.outcome}`), ['accept', 'passed'].includes(resolved.outcome) ? 'success' : 'warning');
          } else if (['passed', 'failed', 'notVoted', 'withdrawn'].includes(resolved.outcome)) {
            addNotification(t(`myTurn.toast.${resolved.outcome}`, { what: resolved.tema && resolved.tema !== resolved.tipo ? resolved.tema : que }), resolved.outcome === 'passed' ? 'success' : 'info');
          } else if (resolved.outcome !== 'answer') {
            const enPizarra = resolved.outcome === 'accept' && ['MOTION', 'POINT_MOTION'].includes(resolved.speechType);
            addNotification(t(enLista ? 'myTurn.toast.listed' : enPizarra ? 'myTurn.toast.onBoard' : resolved.outcome === 'accept' ? 'myTurn.toast.accepted' : 'myTurn.toast.refused', { what: que }),
              resolved.outcome === 'accept' ? 'success' : 'warning');
          }
        }
      } else if (message.type === MSG_TYPES.SPEAKING_PROCESSED) {
        // El servidor responde con el resultado (modo); el texto se elige aquí, en el idioma de cada persona.
        const { success, mode, speechType, message: msgText } = message.payload || {};
        const textoPorModo = mode === 'disabled'
          ? (speechType === 'CAUCUS' ? t('ui.theChairHasClosedModeratedCaucusRequests')
            : speechType === 'GSL' ? t('ui.theChairHasClosedSpeakersListRequests') : t('ui.theChairHasDisabledMotionSubmissions'))
          : null;
        // Lo que llegó ya se ve donde se pidió: «Tus solicitudes», la tarjeta de la lista o el formulario de la enmienda.
        if (success) return;
        addNotification(msgText || textoPorModo || t('ui.couldNotProcess'), 'warning');
      } else if (message.type === MSG_TYPES.NOTE_RECEIVED) {
        const nota = message.payload;
        // Una nota que cambia (Staff la aprueba) no es otra nota nueva para quien ya la tenía.
        const yaEstaba = notesRef.current.some(n => n.id === nota.id);
        setNotes(prev => prev.some(n => n.id === nota.id)
          ? prev.map(n => n.id === nota.id ? { ...n, ...nota } : n)
          : [nota, ...prev]);
        if (!yaEstaba && nota?.type !== 'speaker_annotation' && !isOwnNote(nota, roleRef.current, countryRef.current)) {
          setUnreadNotesCount(prev => prev + 1);
          const urgente = nota.type === 'urgente';
          addNotification(t(urgente ? 'ui.urgentNoteFrom' : 'ui.newNoteFrom', { v0: nombreEnNota(nota.from, t) }), urgente ? 'warning' : 'info');
        }
      } else if (message.type === 'CRISIS') {
        // A new event the room did not have: one notice, in each person's language.
        const nuevo = (message.payload?.events || []).find(event => event.status === 'activo' && !event.imported && Date.now() - (event.issuedAt || 0) < 15000);
        if (nuevo && roleRef.current !== 'backroom' && nuevo.by !== roleRef.current) {
          const callar = nuevo.scope === 'implicadas' && mesaProyectada(roleRef.current);
          addNotification(callar ? t('liveRoom.privateCrisisAlert') : t('liveRoom.crisisAlert', { v0: nuevo.title }), callar || nuevo.severity === 'aviso' ? 'info' : 'error');
        }
      }
    });
    return unsubscribe;
  }, [addNotification, entregarEstado, tipoSolicitud, t]);

  useEffect(() => {
    const alGuardar = ({ detail }) => addNotification(t('session.previousKept', { name: detail.nombre || t('ui.committee') }), 'info');
    const sinEspacio = () => addNotification(t('session.browserFull'), 'error');
    window.addEventListener('openmun_comite_guardado', alGuardar);
    window.addEventListener('openmun_sin_espacio', sinEspacio);
    return () => {
      window.removeEventListener('openmun_comite_guardado', alGuardar);
      window.removeEventListener('openmun_sin_espacio', sinEspacio);
    };
  }, [addNotification, t]);

  // Contraseñas y ajustes de esta Mesa: se guardan para la próxima vez que abra la sala.
  useEffect(() => {
    guardar('openmun_secret_pass', secretPassword);
    guardar('openmun_backroom_pass', backroomPassword);
    guardar('openmun_staff_pass', staffPassword);
  }, [secretPassword, backroomPassword, staffPassword]);

  useEffect(() => {
    guardar('openmun_room_settings', roomSettings);
  }, [roomSettings]);

  const enSala = ['connected', 'reconnecting'].includes(connectionStatus);
  // Esta Mesa está en la sala en vivo de su comité.
  const chairInRoom = role === 'chair' && enSala;

  // «Mesa privada» abierta desde esta Mesa (?mode=secretariat&local=true) es ella misma en otra pestaña:
  // va a donde va la principal, con su sesión, y en Local comparten el debate por canalLocal.
  const [abiertaPorLaMesa] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('mode') === 'secretariat' && params.get('local') === 'true';
  });
  const esPestanaDeMesa = viewMode === 'chair' || (viewMode === 'secretariat' && abiertaPorLaMesa);

  // Lo enviado sin conexión no llega: se dice claramente.
  const avisarNoEnviado = useCallback(() => {
    if (!liveRoom.socket?.connected) addNotification(t('connection.errors.notSent'), 'error');
  }, [addNotification, t]);

  // ─────────────────────────────────────────────────────────────
  // ACCIONES
  // ─────────────────────────────────────────────────────────────
  // En la sala, los ajustes los guarda el servidor para todos; fuera, quedan aquí para cuando se abra.
  const updateRoomSettings = useCallback(async (newSettings) => {
    const merged = { ...roomSettings, ...newSettings };
    setRoomSettings(merged);
    if (enSala && (role === 'secretariat' || role === 'chair')) {
      const enviado = await liveRoom.updateRoomSettings(merged);
      addNotification(enviado ? t('ui.roomSettingsSaved') : t('connection.settingsNotSaved'), enviado ? 'success' : 'error');
      return Boolean(enviado);
    }
    addNotification(t('liveRoom.settingsSavedForLater'), 'success');
    return true;
  }, [roomSettings, enSala, role, addNotification, t]);

  // Aplica en la sala las contraseñas que se ven en «Ajustes y permisos». Quien entró con una
  // contraseña que cambia tiene que volver a entrar con la nueva.
  const aplicarPasswordsRoles = useCallback(async () => {
    const cid = comiteActual();
    if (!luaxAccess || !cid) return false;
    try {
      const result = await luaxAccess.configureParticipants(cid, localStorage.getItem('openmun_current_conf_id'), {
        secretariat: secretPassword, staff: staffPassword, backroom: backroomPassword
      });
      setPasswordsAjenas([]);
      addNotification(result?.updated?.length ? t('liveSession.passwordsApplied') : t('liveSession.passwordsAlreadyInUse'), 'success');
      return true;
    } catch (err) {
      addNotification(mensajeErrorSala(err, t), 'error');
      return false;
    }
  }, [secretPassword, staffPassword, backroomPassword, addNotification, t]);

  // La Mesa entra en la sala en vivo de su comité. Si es un comité sin conferencia, pregunta antes de
  // crearle una. alEmpezar: se llama cuando la entrada empieza (no, si la Mesa prefiere seguir en Local).
  // enSilencio: un intento automático; mientras siga sin haber red, no avisa otra vez.
  const enterRoomAsChair = useCallback(async ({ alEmpezar, enSilencio = false } = {}) => {
    let sala = roomId || generateRoomCode();
    if (luaxAccess && entradaDeMesa(sala) === 'crear') {
      const crear = await confirm({
        title: t('liveRoom.createTitle'),
        message: t('liveRoom.createMessage'),
        confirmText: t('liveRoom.createConfirm'),
        cancelText: t('liveRoom.createCancel')
      });
      if (!crear) return false;
      // Un código nuevo: el que recuerda este navegador puede ser de la sala de otras personas.
      localStorage.removeItem('openmun_current_comite_id');
      sala = generateRoomCode();
      setRoomId(sala);
    }
    alEmpezar?.();
    setConnectionStatus('connecting');
    setError(null);
    setFaltaPinMesa(false);
    try {
      await liveRoom.enterAsChair({
        roomId: sala,
        roomSettings,
        passwords: { secretariat: secretPassword, staff: staffPassword, backroom: backroomPassword }
      });
      setSesionTerminada(null);
      return true;
    } catch (err) {
      // Un código de sala que ya existe (otra sala rápida): se propone uno nuevo para el siguiente intento.
      const codigoOcupado = err?.status === 409 && /código de sala ya está en uso/i.test(err?.message || '');
      if (codigoOcupado) {
        const nuevo = generateRoomCode();
        setRoomId(nuevo);
        guardar('openmun_last_room_id', nuevo);
      }
      const mensaje = codigoOcupado ? t('connection.roomCodeTaken') : mensajeErrorSala(err, t, 'chair');
      setError(mensaje);
      setFaltaPinMesa(err?.status === 401);
      setConnectionStatus('error');
      const red = !err?.status || err.status === 503;
      setSinRed(red);
      // Se dice una vez: en la ventana «Online» si está abierta, o en AvisoConexion si esta Mesa estaba en la sala.
      const yaSeDice = ventanaOnlineRef.current || localStorage.getItem(SALA_EN_VIVO) === comiteActual();
      if (!yaSeDice && (!enSilencio || !red)) addNotification(`${t('connection.startFailed')}: ${mensaje}`, 'error');
      return false;
    }
  }, [roomId, secretPassword, backroomPassword, staffPassword, roomSettings, addNotification, confirm, t]);

  // La Mesa de una conferencia cuya sesión terminó: la pantalla de entrada, con su sala ya escrita.
  const entrarConPinDeMesa = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', comiteActual() || roomId);
    url.searchParams.set('role', 'chair');
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    setError(null);
    setFaltaPinMesa(false);
    setSesionTerminada(null);
    setConnectionStatus('disconnected');
    setIsLiveModalOpen(false);
    setViewMode('join');
  }, [roomId]);

  // Sale solo esta Mesa: la sala sigue abierta para las delegaciones y las demás Mesas.
  const leaveRoomAsChair = useCallback(() => {
    canalLocal.salirDeSala();
    liveRoom.destroy();
    localStorage.removeItem(SALA_EN_VIVO);
    setConnectionStatus('disconnected');
    setConnectedPeers([]);
    setRole('none');
    addNotification(t('liveSession.leftRoom'), 'info');
  }, [addNotification, t]);

  // Una Mesa que recarga la página con la sala en vivo vuelve a entrar sola (también en una sala
  // rápida): así lo que haga después llega a la sala. SALA_EN_VIVO solo existe mientras este
  // navegador está en la sala como Mesa.
  const [sinRed, setSinRed] = useState(false);
  useEffect(() => {
    if (!sinRed || connectionStatus !== 'error' || !esPestanaDeMesa || localStorage.getItem(SALA_EN_VIVO) !== comiteActual()) return;
    // Recargó sin conexión: se vuelve a entrar en cuanto la hay, sin que la Mesa tenga que hacer nada.
    const reintentar = () => enterRoomAsChair({ enSilencio: true });
    const espera = setTimeout(reintentar, 10_000);
    window.addEventListener('online', reintentar);
    return () => { clearTimeout(espera); window.removeEventListener('online', reintentar); };
  }, [sinRed, connectionStatus, esPestanaDeMesa, enterRoomAsChair]);
  const reentradaRef = useRef(false);
  useEffect(() => {
    if (!luaxAccess || reentradaRef.current) return;
    reentradaRef.current = true;
    const cid = comiteActual();
    if (!cid || localStorage.getItem(SALA_EN_VIVO) !== cid || !esPestanaDeMesa) return;
    if (!luaxAccess.hasChair(cid) && !salaRapida(cid)) return;
    enterRoomAsChair();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const puedeSerDeLaMesa = esPestanaDeMesa && (role === 'none' || role === 'chair');
  useEffect(() => {
    if (!puedeSerDeLaMesa) canalLocal.ponerModo('fuera');
    else if (!chairInRoom) canalLocal.ponerModo('local');
    else {
      const cid = String(liveRoom.roomId || '').toLowerCase();
      canalLocal.ponerModo('sala', { cid, sesion: luaxAccess?.socketSession(cid, conferenciaActual(), 'chair') || null });
    }
  }, [puedeSerDeLaMesa, chairInRoom]);
  useEffect(() => {
    canalLocal.escuchar({
      sala: ({ cid, sesion }) => {
        if (viewMode !== 'secretariat' || !abiertaPorLaMesa || !sesion || cid !== comiteActual() || connectionStatus === 'connecting') return;
        if (luaxAccess.adoptSession(sesion)) enterRoomAsChair();
      },
      local: () => { if (viewMode === 'secretariat' && abiertaPorLaMesa) leaveRoomAsChair(); }
    });
  }, [viewMode, abiertaPorLaMesa, connectionStatus, enterRoomAsChair, leaveRoomAsChair]);

  // Cada entrada tiene su número: si esta persona sale mientras aún se conecta, esa entrada ya no cuenta.
  const entradaRef = useRef(0);
  const ultimaEntradaRef = useRef(null); // solo en memoria, para «Reintentar»
  const joinRoom = useCallback(async ({ targetRoomId, targetRole, password, country, sameBrowser = false }) => {
    const entrada = ++entradaRef.current;
    ultimaEntradaRef.current = { targetRoomId, targetRole, password, country, sameBrowser };
    setConnectionStatus('connecting');
    setError(null);
    try {
      const sala = (targetRoomId || roomId || '').trim();
      // Otra sala: lo de la anterior se aparta cuando el servidor deja entrar, y antes de que llegue lo suyo.
      // Un código mal escrito no toca el comité que hay en este navegador.
      const alAutorizar = () => {
        if (sameBrowser || entrada !== entradaRef.current || !dejarComite(sala)) return;
        setNotes([]);
        setSpeakingRequests([]);
        setEnmiendasPropuestas([]);
        setRemoteSessionState(null);
        estadoEnEsperaRef.current = null;
      };

      // La delegación de esta persona en esta sala, si ya tenía una.
      let pais = '';
      if (targetRole === 'delegate') {
        pais = country?.trim() || delegacionGuardada(sala);
      }

      // Al recargar una pestaña que abrió la Mesa, su sesión sigue abierta: no hace falta la contraseña.
      const comite = comiteActual();
      const sigueDentro = sameBrowser && Boolean(sesionGuardada(luaxAccess, comite, targetRole, conferenciaActual()));
      await liveRoom.join({ roomId: sigueDentro ? comite : sala, role: targetRole, password: sigueDentro ? '' : password,
        country: pais || null, sameBrowser: sameBrowser && !sigueDentro, alAutorizar });
      if (entrada !== entradaRef.current) return false;
      // Esta pestaña ya no es la Mesa de una sala: al recargar no vuelve a entrar como Mesa.
      if (!sameBrowser) localStorage.removeItem(SALA_EN_VIVO);

      if (sala) {
        guardar('openmun_last_room_id', sala);
        if (!sameBrowser) {
          guardar('openmun_current_comite_id', liveRoom.luaxSession?.committeeId || sala);
          guardar('openmun_user_role', targetRole);
        }
        setRoomId(sala);
      }
      setRole(targetRole);
      setViewMode(targetRole);
      if (!sameBrowser && sala) {
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('mode', targetRole);
          url.searchParams.set('room', sala);
          window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
        } catch { /* URL sin cambiar */ }
      }
      // La de una delegación la pone el servidor (evento 'connected').
      if (targetRole !== 'delegate') setClientCountry('');
      setSesionTerminada(null);
      return true;
    } catch (err) {
      if (entrada !== entradaRef.current) return false;
      setError(mensajeErrorSala(err, t, 'join'));
      setConnectionStatus('error');
      // La pantalla de este rol ya no se puede usar (al recargar, la sesión había terminado): se entra de nuevo.
      if (targetRole !== 'delegate' && [400, 401, 403, 404].includes(err?.status)) setViewMode(vista => (vista === targetRole ? 'join' : vista));
      return false;
    }
  }, [roomId, t]);

  // «Reintentar»: la misma entrada otra vez, con la sesión de esta pestaña si la hay.
  const volverAEntrar = useCallback(() => {
    if (esPestanaDeMesa || sesionTerminada?.mesa) return enterRoomAsChair();
    const entrada = ultimaEntradaRef.current || { targetRoomId: roomId, targetRole: viewMode };
    const sesion = sesionGuardada(luaxAccess, entrada.targetRoomId || roomId, entrada.targetRole, conferenciaActual());
    return joinRoom({ ...entrada, password: sesion ? '' : entrada.password });
  }, [esPestanaDeMesa, viewMode, sesionTerminada, roomId, enterRoomAsChair, joinRoom]);

  const selectCountry = useCallback((countryName) => {
    if (!countryName?.trim()) return Promise.resolve({ success: false, message: t('ui.invalidCountry') });
    const cleanName = countryName.trim();
    return new Promise((resolve) => {
      let resolved = false;
      const terminar = resultado => {
        if (resolved) return;
        resolved = true;
        unsubscribe();
        resolve(resultado);
      };
      const unsubscribe = liveRoom.subscribe((event, data) => {
        if (event !== 'message' || data?.type !== MSG_TYPES.SELECT_COUNTRY_RESULT) return;
        if (!data.payload?.success) {
          return terminar({ success: false, message: data.payload?.message ? mensajeErrorSala(data.payload, t) : t('ui.errorSelectingCountry') });
        }
        // Sin país es la respuesta a haber soltado el anterior, no a esta petición.
        if (data.payload.country) terminar({ success: true, country: data.payload.country });
      });
      Promise.resolve(liveRoom.selectCountry(cleanName)).then(enviado => {
        if (!enviado) terminar({ success: false, message: t('connection.errors.notSent') });
      });
      setTimeout(() => terminar({ success: false, message: t('ui.countrySelectionTimedOut') }), 8000);
    });
  }, [t]);

  const resetCountrySelection = useCallback(() => {
    setClientCountry('');
    setMisSolicitudes([]);
    setSolicitudesResueltas([]);
    guardarDelegacion(liveRoom.roomId || localStorage.getItem('openmun_last_room_id'), '');
    liveRoom.releaseCountry();
  }, []);

  // «Salir»: libera la delegación y cierra en esta pestaña la sesión de este rol, para que quien use
  // después el ordenador tenga que identificarse. keepConference: el Staff de toda la conferencia
  // vuelve a ella con su sesión.
  const leaveRoom = useCallback((opciones) => {
    entradaRef.current++;
    ultimaEntradaRef.current = null;
    const sala = liveRoom.roomId || localStorage.getItem('openmun_last_room_id');
    leaveLuax(liveRoom, { keepConference: opciones?.keepConference === true });
    setConnectionStatus('disconnected');
    setRole('none');
    setClientCountry('');
    setViewMode('join');
    setNotes([]);
    setSpeakingRequests([]);
    setMisSolicitudes([]);
    setSolicitudesResueltas([]);
    setEnmiendasPropuestas([]);
    setRemoteSessionState(null);
    estadoEnEsperaRef.current = null;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('mode');
      url.searchParams.delete('room');
      window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    } catch { /* URL sin cambiar */ }
    localStorage.removeItem('openmun_user_role');
    guardarDelegacion(sala, '');
  }, []);

  // La nota aparece en la bandeja cuando el servidor la guarda (llega como NOTE_RECEIVED).
  const sendNote = useCallback(async (to, text, type = 'general') => {
    const enviada = await liveRoom.sendNote(to, text, type);
    if (!enviada) avisarNoEnviado();
    return Boolean(enviada);
  }, [avisarNoEnviado]);

  const reviewNote = useCallback((id, status) => liveRoom.reviewNote(id, status), []);

  // true solo si el servidor recibió la solicitud.
  const requestSpeaking = useCallback(async (speechType, details = {}) => {
    const enviado = await liveRoom.requestSpeaking(speechType, details);
    if (!enviado) avisarNoEnviado();
    return Boolean(enviado);
  }, [avisarNoEnviado]);

  // Aprobar o rechazar lo aplica el servidor; sale de la bandeja cuando lo confirma.
  const approveSpeakingRequest = useCallback(async (req) => {
    const enviado = await liveRoom.processSpeakingRequest(req.id, 'accept', req);
    if (!enviado) return avisarNoEnviado();
    setSpeakingRequests(prev => prev.filter(r => r.id !== req.id));
    addNotification(t(/MOTION/.test(req.speechType) ? 'liveRoom.motionToBoard' : /POINT/.test(req.speechType) ? 'liveRoom.pointAttended' : 'liveRoom.addedToList', { country: req.country }), 'success');
  }, [addNotification, avisarNoEnviado, t]);

  // La delegación retira lo que pidió; la lista se pone al día cuando el servidor lo confirma.
  const retirarSolicitud = useCallback(async (id) => {
    if (!await liveRoom.withdrawRequest(id)) avisarNoEnviado();
  }, [avisarNoEnviado]);
  const olvidarSolicitud = useCallback(id => setSolicitudesResueltas(prev => prev.filter(s => s.id !== id)), []);

  const rejectSpeakingRequest = useCallback(async (reqId) => {
    const enviado = await liveRoom.processSpeakingRequest(reqId, 'reject');
    if (!enviado) return avisarNoEnviado();
    setSpeakingRequests(prev => prev.filter(r => r.id !== reqId));
    addNotification(t('ui.requestRejected'), 'info');
  }, [addNotification, avisarNoEnviado, t]);

  // El punto sale de la bandeja solo cuando la nota de respuesta llegó al servidor.
  const respondToPointWithNote = useCallback(async (pointReq, noteText) => {
    if (!pointReq || !noteText) return false;
    if (!await sendNote(pointReq.country, noteText, 'urgente')) return false;
    await liveRoom.processSpeakingRequest(pointReq.id, 'answer');
    setSpeakingRequests(prev => prev.filter(r => r.id !== pointReq.id));
    addNotification(t('ui.replySentToByNote', { v0: pointReq.country }), 'success');
    return true;
  }, [sendNote, addNotification, t]);

  // Vuelve a pedir al servidor el estado completo del comité.
  const requestFullSync = useCallback(async () => {
    const hecho = await liveRoom.resync();
    addNotification(hecho ? t('liveRoom.synced') : t('connection.errors.notSent'), hecho ? 'success' : 'error');
  }, [addNotification, t]);

  // Devuelve true solo si el servidor registró el voto. Sin conexión lo dice claramente: el voto
  // NO cuenta y hay que votar de nuevo.
  const castVote = useCallback(async (voteOption) => {
    if (role !== 'delegate') return false;
    if (!liveRoom.connected) {
      addNotification(t('connection.voteNotSent'), 'error');
      return false;
    }
    const ronda = liveRoom.latestSessionState?.votacionSesion?.ronda;
    const enviado = await liveRoom.castVote(clientCountry, voteOption, typeof ronda === 'string' ? ronda : undefined);
    if (enviado) addNotification(t('connection.voteRegistered', { v0: t({ favor: 'voting.inFavor', contra: 'voting.against', abstencion: 'voting.abstention', pasar: 'voting.pass', favor_derechos: 'voting.inFavorWithRights', contra_derechos: 'voting.againstWithRights' }[voteOption] || 'voting.vote') }), 'success');
    else if (!liveRoom.socket?.connected) addNotification(t('connection.voteNotSent'), 'error');
    return Boolean(enviado);
  }, [role, clientCountry, addNotification, t]);

  // Desconecta a alguien de la sala (Mesa, Secretaría u organización).
  const kick = useCallback(async (peerId) => {
    if (!await liveRoom.kick(peerId)) avisarNoEnviado();
  }, [avisarNoEnviado]);

  const markNotesAsRead = useCallback(() => setUnreadNotesCount(0), []);

  // Las acciones del debate que se hacen en esta pestaña (SessionContext) van al servidor, que las
  // aplica para toda la sala. El cronómetro y lo que no es de la sala se quedan aquí.
  useEffect(() => {
    const handleAction = (e) => {
      const action = e.detail?.action;
      if (!action || !accionesServidor.has(action)) return;
      if (liveRoom.socket) liveRoom.sendSessionAction(action, e.detail.payload, e.detail.id);
      // Fuera de la sala, lo que se puntúa espera a que esta Mesa vuelva a ella. Y todo lo demás, si se
      // recargó sin conexión y aún no ha podido volver a entrar.
      else if (esAccionPuntuacion(action) || localStorage.getItem(SALA_EN_VIVO) === comiteActual()) {
        guardarSinSala(comiteActual(), { type: MSG_TYPES.SESSION_ACTION, payload: { action, payload: e.detail.payload, id: e.detail.id, timestamp: Date.now() } });
      }
    };
    window.addEventListener('openmun_session_action', handleAction);
    return () => window.removeEventListener('openmun_session_action', handleAction);
  }, []);

  // Una delegación solo ve «enviada» cuando el servidor la recibió.
  const submitAmendment = useCallback(async (amendmentData) => {
    const formatted = {
      ...amendmentData,
      paisProponente: amendmentData.paisProponente || clientCountry || 'Delegación',
      timestamp: Date.now()
    };
    if (role === 'delegate') {
      const enviado = connectionStatus === 'connected' && await liveRoom.submitAmendment(formatted);
      // Si el servidor la rechazó, su motivo ya salió como aviso (evento 'error').
      const resultado = resultadoEnvio(enviado, liveRoom.connected);
      // Que llegó ya lo dice el formulario, donde se está mirando.
      if (resultado === 'sin-conexion') addNotification(t('connection.errors.notSent'), 'error');
      return Boolean(enviado);
    }
    // Una Mesa sin sala en vivo apunta la propuesta en su bandeja.
    setEnmiendasPropuestas(prev => [formatted, ...prev]);
    addNotification(t('ui.amendmentRegisteredInTheProposalInbox'), 'info');
    return true;
  }, [connectionStatus, role, clientCountry, addNotification, t]);

  const eliminarEnmiendaPropuesta = useCallback((propId) => {
    setEnmiendasPropuestas(prev => prev.filter(p => p.id !== propId));
    if (enSala) liveRoom.sendSessionAction('eliminar_propuesta_enmienda', { id: propId });
  }, [enSala]);

  const openLiveModal = useCallback((tab = 'SALA') => {
    if (tab && typeof tab === 'string') setLiveModalTab(tab);
    setIsLiveModalOpen(true);
  }, []);
  const closeLiveModal = useCallback(() => setIsLiveModalOpen(false), []);

  const avisoConexion = avisoDeConexion({
    status: connectionStatus, viewMode, sesionTerminada,
    mesaEnSala: Boolean(comiteActual()) && localStorage.getItem(SALA_EN_VIVO) === comiteActual()
  });

  const contextValue = useMemo(() => ({
    viewMode, setViewMode, role, connectionStatus, chairInRoom, error, roomId, setRoomId,
    clientCountry, setClientCountry,
    secretPassword, setSecretPassword, backroomPassword, setBackroomPassword, staffPassword, setStaffPassword,
    passwordsAjenas, aplicarPasswordsRoles, salaRapidaInfo, sesionTerminada, avisoConexion, volverAEntrar, faltaPinMesa, entrarConPinDeMesa,
    roomSettings, updateRoomSettings,
    connectedPeers, kick,
    notes, unreadNotesCount, markNotesAsRead, sendNote, reviewNote,
    speakingRequests, approveSpeakingRequest, rejectSpeakingRequest, respondToPointWithNote, requestSpeaking,
    misSolicitudes, solicitudesResueltas, retirarSolicitud, olvidarSolicitud,
    enmiendasPropuestas, submitAmendment, eliminarEnmiendaPropuesta,
    castVote, remoteSessionState, requestFullSync, setStateReceiver,
    isLiveModalOpen, liveModalTab, setLiveModalTab, openLiveModal, closeLiveModal,
    enterRoomAsChair, leaveRoomAsChair, joinRoom, leaveRoom, selectCountry, resetCountrySelection, esPestanaDeMesa,
  }), [
    viewMode, role, connectionStatus, chairInRoom, error, roomId,
    clientCountry,
    secretPassword, backroomPassword, staffPassword,
    passwordsAjenas, aplicarPasswordsRoles, salaRapidaInfo, sesionTerminada, avisoConexion, volverAEntrar, faltaPinMesa, entrarConPinDeMesa,
    roomSettings, updateRoomSettings,
    connectedPeers, kick,
    notes, unreadNotesCount, markNotesAsRead, sendNote, reviewNote,
    speakingRequests, approveSpeakingRequest, rejectSpeakingRequest, respondToPointWithNote, requestSpeaking,
    misSolicitudes, solicitudesResueltas, retirarSolicitud, olvidarSolicitud,
    enmiendasPropuestas, submitAmendment, eliminarEnmiendaPropuesta,
    castVote, remoteSessionState, requestFullSync, setStateReceiver,
    isLiveModalOpen, liveModalTab, openLiveModal, closeLiveModal,
    enterRoomAsChair, leaveRoomAsChair, joinRoom, leaveRoom, selectCountry, resetCountrySelection, esPestanaDeMesa,
  ]);

  return <LiveRoomContext.Provider value={contextValue}>{children}</LiveRoomContext.Provider>;
};

// Para piezas que también se muestran fuera de la sala (sin LiveRoomProvider): undefined en vez de error.
export const useLiveRoomOptional = () => useContext(LiveRoomContext);

export const useLiveRoom = () => {
  const context = useContext(LiveRoomContext);
  if (!context) throw new Error(i18n.t('liveRoom.providerMissing'));
  return context;
};

export default LiveRoomContext;
