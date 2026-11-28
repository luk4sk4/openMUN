import i18n from '../languages/index.js';
import { useTranslation } from 'react-i18next';
import { normalizarSesionesDebate, necesitaConfirmarSesion, fechaRegistro } from '../utils/debateSessions';
import NewDebateSessionModal from '../components/modals/NewDebateSessionModal';
import GavelAnimation from '../components/common/GavelAnimation';
import ConfettiAnimation from '../components/common/ConfettiAnimation';
import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { conferenceService } from '../services/conferenceService';
import {
  registrarConferencia,
  loginConferencia,
  cerrarSesionConferencia,
  guardarComite,
  listarComites,
  cargarComite,
  eliminarComite,
  obtenerCuentaActiva,
  obtenerCuentaSinSesion,
  CLOUD_SIGNED_OUT_EVENT
} from '../services/cloudService';
import { validateSessionJSON, normalizarDatosComite, SESSION_STORAGE_KEYS } from '../utils/sessionValidator';
import { getFlagEmoji } from '../utils/flags';
import { parsearResolucion, etiquetasResolucion } from '../utils/resolutionUtils';
import { reduceDebate, relojEn, SESSION_ACTIONS } from '../../backend/luax/src/shared/debate.mjs';
import { LUAX_API_URL, luaxAccess } from '../services/luaxAccess';
import { olvidarSalasRapidas } from '../services/luaxRealtime';

const SessionContext = createContext();

const PAISES_INICIALES = [];
const SESSION_SYNC_CHANNEL_NAME = 'openmun_session_sync';

// Con el servidor LUAX, el servidor es el único canal: cada pestaña habla con él y nada se
// sincroniza entre pestañas por su cuenta (BroadcastChannel, eventos de localStorage).
const servidorLuax = Boolean(LUAX_API_URL);

// Claves del estado de debate que aplican las reglas compartidas con el servidor (reduceDebate).
const CLAVES_DEBATE = ['tipoSesion', 'paises', 'oradoresCola', 'oradoresCaucus', 'registroIntervenciones', 'mociones',
  'historicoMociones', 'caucusActivo', 'votacionSesion', 'agendaSesion', 'nombreComite', 'enmiendasSesion', 'relojGSLState',
  'relojDebateState'];
const CAMPOS_RELOJ = ['modo', 'corriendo', 'segundosRestantes', 'tiempoInicial', 'tiempoTotalSeg', 'tiempoTotalInicial',
  'tiempoOradorSeg', 'limiteOradorSeg'];
// El mismo reloj, con el punto de partida a menos de 1,5 s (la confirmación del servidor de un cambio propio).
const mismoReloj = (a, b) => Boolean(a && b) && CAMPOS_RELOJ.every(campo => a[campo] === b[campo]) &&
  (!b.corriendo || Math.abs((a.timestamp || 0) - (b.timestamp || 0)) < 1500);
// Avisa a los cronómetros de la página de un reloj que cambió desde otro sitio, con el tiempo que le queda ahora.
const avisarRelojRemoto = (reloj, caucusActivo) => {
  if (typeof window === 'undefined') return;
  const ahora = relojEn(reloj, Date.now());
  const modo = reloj.modo || (caucusActivo?.activo ? 'CAUCUS' : 'GSL');
  const detalle = {
    signal: ahora.corriendo ? 'start' : 'stop',
    source: 'remote_sync',
    segundosRestantes: ahora.segundosRestantes,
    tiempoInicial: ahora.tiempoInicial,
    tiempoOradorSeg: ahora.tiempoOradorSeg,
    limiteOradorSeg: ahora.limiteOradorSeg,
    tiempoTotalSeg: ahora.tiempoTotalSeg,
    modo,
    timestamp: Date.now()
  };
  window.dispatchEvent(new CustomEvent('openmun_timer_signal', { detail: detalle }));
  window.dispatchEvent(new CustomEvent('openmun_timer_sync', { detail: { ...ahora, modo, source: 'remote_sync', timestamp: Date.now() } }));
};
const debateDe = estado => Object.fromEntries(CLAVES_DEBATE.map(clave => [clave, estado[clave]]));
const nuevoIdAccion = () => globalThis.crypto?.randomUUID?.() || `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
// Una delegación que entra en una lista viaja con su bandera conocida o sugerida.
const datosOrador = paisObj => {
  const nombre = typeof paisObj === 'string' ? paisObj : paisObj?.nombre;
  if (!nombre) return null;
  const datos = { nombre, banderaSugerida: getFlagEmoji(null, nombre) };
  if (typeof paisObj === 'object' && paisObj.bandera) datos.bandera = paisObj.bandera;
  if (paisObj?.esProponenteUltimo) datos.esProponenteUltimo = true;
  return datos;
};

export const SessionProvider = ({ children }) => {
  const { t } = useTranslation();
  const [confirmarSesion, setConfirmarSesion] = useState(false);
  const confirmarSesionRef = useRef(null);
  const tabInstanceId = useRef(`tab_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`).current;
  const broadcastChannelRef = useRef(null);

  const [tipoSesion, setTipoSesionState] = useState(() => {
    return localStorage.getItem('openmun_tipo_sesion') || 'formal';
  });

  const [paises, setPaisesState] = useState(() => {
    const saved = localStorage.getItem('openmun_paises');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return PAISES_INICIALES;
  });

  const [oradoresCola, setOradoresColaState] = useState(() => {
    const saved = localStorage.getItem('openmun_oradores');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return [];
  });

  const [oradoresCaucus, setOradoresCaucusState] = useState(() => {
    const saved = localStorage.getItem('openmun_oradores_caucus');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return [];
  });

  const [registroIntervenciones, setRegistroIntervencionesState] = useState(() => {
    const saved = localStorage.getItem('openmun_intervenciones');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return [];
  });

  const [mociones, setMocionesState] = useState(() => {
    const saved = localStorage.getItem('openmun_mociones');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return [];
  });

  const [historicoMociones, setHistoricoMocionesState] = useState(() => {
    const saved = localStorage.getItem('openmun_historico_mociones');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return [];
  });

  const [notasOradores, setNotasOradoresState] = useState(() => {
    const saved = localStorage.getItem('openmun_notas_oradores');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return [];
  });

  const [caucusActivo, setCaucusActivoState] = useState(() => {
    const defaultCaucus = {
      activo: false,
      proponente: '',
      posicionProponente: 'Primero',
      tipo: 'Caucus Moderado',
      varianteConsulta: '',
      tema: '',
      tiempoTotal: 600,
      tiempoOrador: 45
    };
    const saved = localStorage.getItem('openmun_caucus');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return defaultCaucus;
  });

  const [votacionSesion, setVotacionSesionState] = useState(() => {
    const defaultVotacion = {
      asunto: i18n.t('ui.draftResolutionMotion'),
      tipoVotacion: 'procedural',
      tipoMayoria: 'simple',
      aplicarVeto: true,
      votos: {}
    };
    const saved = localStorage.getItem('openmun_votacion');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return defaultVotacion;
  });

  const [agendaSesion, setAgendaSesionState] = useState(() => {
    const defaultAgenda = {
      establecida: false,
      temaActual: '',
      temasPropuestos: []
    };
    const saved = localStorage.getItem('openmun_agenda');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return defaultAgenda;
  });

  const [nombreComite, setNombreComiteState] = useState(() => {
    return localStorage.getItem('openmun_comite') || '';
  });

  const [enmiendasSesion, setEnmiendasSesionState] = useState(() => {
    const defaultEnmiendas = {
      tituloProyecto: i18n.t('ui.draftResolutionARes791'),
      textoResolucion: '',
      articulos: [],
      enmiendas: []
    };
    const saved = localStorage.getItem('openmun_enmiendas');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return defaultEnmiendas;
  });

  const [relojGSLState, setRelojGSLState] = useState({ segundosRestantes: 60, tiempoInicial: 60, corriendo: false });
  const [relojDebateState, setRelojDebateState] = useState(() => {
    const defaultReloj = {
      modo: 'GSL',
      corriendo: false,
      segundosRestantes: 60,
      tiempoInicial: 60,
      timestamp: Date.now(),
      tiempoTotalSeg: 600,
      tiempoTotalInicial: 600,
      tiempoOradorSeg: 45,
      limiteOradorSeg: 45
    };
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('openmun_reloj_debate');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && typeof parsed === 'object') {
            if (parsed.corriendo && parsed.timestamp) {
              const transcurrido = Math.floor((Date.now() - parsed.timestamp) / 1000);
              parsed.segundosRestantes = (parsed.segundosRestantes ?? 60) - transcurrido;
              if (parsed.tiempoOradorSeg !== undefined) {
                parsed.tiempoOradorSeg = parsed.tiempoOradorSeg - transcurrido;
              }
              if (parsed.tiempoTotalSeg !== undefined) {
                parsed.tiempoTotalSeg = Math.max(0, parsed.tiempoTotalSeg - transcurrido);
              }
              parsed.timestamp = Date.now();
            }
            return { ...defaultReloj, ...parsed };
          }
        }
      } catch { /* ignore */ }
    }
    return defaultReloj;
  });
  const [yieldEvento, setYieldEvento] = useState(null);

  // Guardado en la nube (servidor de OpenMUN)
  const [cloudAccount, setCloudAccount] = useState(() => obtenerCuentaActiva());
  const [isCloudLinked, setIsCloudLinked] = useState(() => Boolean(obtenerCuentaActiva()));
  // Cuenta cuya sesión terminó sin cerrarla aquí (caducó, o venía de Supabase): ya no se guarda y hay
  // que volver a entrar. Se muestra como error para que nadie crea que sigue guardando.
  const [cloudSignedOutName, setCloudSignedOutName] = useState(() => obtenerCuentaActiva() ? '' : obtenerCuentaSinSesion());
  const [cloudSyncStatus, setCloudSyncStatus] = useState(() => !obtenerCuentaActiva() && obtenerCuentaSinSesion() ? 'error' : 'idle'); // 'idle' | 'syncing' | 'synced' | 'error'
  const [cloudComitesList, setCloudComitesList] = useState([]);
  const [cloudLastSync, setCloudLastSync] = useState(null);
  const [cloudActiveComiteName, setCloudActiveComiteName] = useState(() => {
    return (typeof window !== 'undefined' ? localStorage.getItem('openmun_cloud_active_comite') : '') || '';
  });
  const isInitialCloudSyncRef = useRef(false);

  // Mantener referencias actualizadas para lectura en callbacks
  const stateRef = useRef({
    tipoSesion,
    paises,
    oradoresCola,
    oradoresCaucus,
    registroIntervenciones,
    mociones,
    historicoMociones,
    caucusActivo,
    votacionSesion,
    agendaSesion,
    nombreComite,
    enmiendasSesion,
    notasOradores,
    relojGSLState,
    relojDebateState
  });

  useEffect(() => {
    stateRef.current = {
      tipoSesion,
      paises,
      oradoresCola,
      oradoresCaucus,
      registroIntervenciones,
      mociones,
      historicoMociones,
      caucusActivo,
      votacionSesion,
      agendaSesion,
      nombreComite,
      enmiendasSesion,
      notasOradores,
      relojGSLState,
      relojDebateState
    };
  }, [tipoSesion, paises, oradoresCola, oradoresCaucus, registroIntervenciones, mociones, historicoMociones, caucusActivo, votacionSesion, agendaSesion, nombreComite, enmiendasSesion, notasOradores, relojGSLState, relojDebateState]);

  // PERSISTENCIA EN LOCALSTORAGE
  useEffect(() => {
    localStorage.setItem('openmun_tipo_sesion', tipoSesion);
    localStorage.setItem('openmun_paises', JSON.stringify(paises));
    localStorage.setItem('openmun_oradores', JSON.stringify(oradoresCola));
    localStorage.setItem('openmun_oradores_caucus', JSON.stringify(oradoresCaucus));
    localStorage.setItem('openmun_intervenciones', JSON.stringify(registroIntervenciones));
    localStorage.setItem('openmun_mociones', JSON.stringify(mociones));
    localStorage.setItem('openmun_historico_mociones', JSON.stringify(historicoMociones));
    localStorage.setItem('openmun_caucus', JSON.stringify(caucusActivo));
    localStorage.setItem('openmun_votacion', JSON.stringify(votacionSesion));
    localStorage.setItem('openmun_agenda', JSON.stringify(agendaSesion));
    localStorage.setItem('openmun_comite', nombreComite);
    localStorage.setItem('openmun_enmiendas', JSON.stringify(enmiendasSesion));
    localStorage.setItem('openmun_reloj_debate', JSON.stringify(relojDebateState));

    const sesionDataCompleta = {
      version: '2.0',
      ultimaActualizacion: new Date().toISOString(),
      comision: nombreComite || 'Asamblea General - openMUN',
      tipoSesion,
      paises,
      oradoresCola,
      oradoresCaucus,
      registroIntervenciones,
      mociones,
      historicoMociones,
      caucusActivo,
      votacionSesion,
      agendaSesion,
      proyectoResolucion: {
        titulo: enmiendasSesion?.tituloProyecto || i18n.t('ui.draftResolutionARes791'),
        texto: enmiendasSesion?.textoResolucion || '',
        articulos: enmiendasSesion?.articulos || [],
        enmiendas: enmiendasSesion?.enmiendas || []
      },
      enmiendasSesion
    };

    localStorage.setItem('sesion_activa.json', JSON.stringify(sesionDataCompleta));
  }, [tipoSesion, paises, oradoresCola, oradoresCaucus, registroIntervenciones, mociones, historicoMociones, caucusActivo, votacionSesion, agendaSesion, nombreComite, enmiendasSesion]);

  // EMITIR ACCIONES A CANALES LOCALES Y EVENTOS DOM PARA P2P
  const emitirAccion = useCallback((accion, payload, id) => {
    // 1. Canal local BroadcastChannel (sincroniza entre pestañas del mismo navegador)
    if (broadcastChannelRef.current) {
      try {
        broadcastChannelRef.current.postMessage({
          type: 'SESSION_ACTION',
          accion,
          payload,
          senderTab: tabInstanceId,
          timestamp: Date.now()
        });
      } catch (err) {
        console.warn('Error publicando en BroadcastChannel:', err);
      }
    }

    // 2. Evento DOM: P2PContext lo envía al servidor, que aplica la acción para toda la sala
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('openmun_session_action', {
        detail: { action: accion, payload, id, timestamp: Date.now() }
      }));
    }
  }, [tabInstanceId]);

  // ESTADO DEL DEBATE: el servidor aplica cada cambio con las mismas reglas (reduceDebate). Esta
  // copia lo muestra al instante y se corrige con lo que el servidor confirma.
  const servidorActivoRef = useRef(false);
  const ultimoServidorRef = useRef(null);
  const pendientesRef = useRef([]);

  const aplicarDebate = useCallback((siguiente) => {
    const actual = stateRef.current;
    const setters = {
      tipoSesion: setTipoSesionState,
      paises: setPaisesState,
      oradoresCola: setOradoresColaState,
      oradoresCaucus: setOradoresCaucusState,
      registroIntervenciones: setRegistroIntervencionesState,
      mociones: setMocionesState,
      historicoMociones: setHistoricoMocionesState,
      caucusActivo: setCaucusActivoState,
      votacionSesion: setVotacionSesionState,
      agendaSesion: setAgendaSesionState,
      nombreComite: setNombreComiteState,
      enmiendasSesion: setEnmiendasSesionState,
      relojGSLState: setRelojGSLState,
      relojDebateState: setRelojDebateState
    };
    for (const [clave, setter] of Object.entries(setters)) {
      if (siguiente[clave] !== undefined && siguiente[clave] !== actual[clave]) {
        actual[clave] = siguiente[clave];
        setter(siguiente[clave]);
      }
    }
  }, []);

  // Aplica una acción aquí y, si emitir, la envía (al servidor, a otras pestañas o al Host).
  const despachar = useCallback((type, payload = {}, emitir = true) => {
    const accion = { type, payload, id: nuevoIdAccion(), at: Date.now() };
    const previo = debateDe(stateRef.current);
    const siguiente = reduceDebate(previo, accion);
    if (siguiente !== previo) aplicarDebate(siguiente);
    if (emitir) {
      if (servidorActivoRef.current) pendientesRef.current = [...pendientesRef.current.slice(-99), accion];
      emitirAccion(type, payload, accion.id);
    }
    return siguiente;
  }, [aplicarDebate, emitirAccion]);

  const actualizarSesionesDebate = useCallback((sesiones, ultimaActividad, emitir = true) => {
    despachar('actualizarSesionesDebate', {
      sesiones: normalizarSesionesDebate(sesiones),
      ultimaActividad: Number.isSafeInteger(ultimaActividad) && ultimaActividad > 0 ? ultimaActividad : null
    }, emitir);
  }, [despachar]);

  const registrarActividadDebate = useCallback(() => {
    const agenda = stateRef.current.agendaSesion;
    if (agenda.sesionesDebate?.length) actualizarSesionesDebate(agenda.sesionesDebate, Date.now());
  }, [actualizarSesionesDebate]);

  const iniciarActividadDebate = useCallback(async () => {
    if (confirmarSesionRef.current) return confirmarSesionRef.current.promise;
    const agenda = stateRef.current.agendaSesion;
    const sesiones = normalizarSesionesDebate(agenda.sesionesDebate);
    const ultimaActividad = agenda.ultimaActividadDebate ?? stateRef.current.registroIntervenciones.reduce(
      (ultima, i) => Math.max(ultima, fechaRegistro(i) || 0), 0);
    let nueva = sesiones.length === 0;
    if (ultimaActividad > 0 && necesitaConfirmarSesion(ultimaActividad)) {
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      confirmarSesionRef.current = { promise, resolve };
      setConfirmarSesion(true);
      nueva = await promise;
      confirmarSesionRef.current = null;
      setConfirmarSesion(false);
    }
    const ahora = Date.now();
    if (nueva || sesiones.length === 0) {
      // Legacy records stay unassigned unless the chair explicitly continues them.
      const inicio = !nueva && ultimaActividad > 0
        ? stateRef.current.registroIntervenciones.reduce((inicio, i) => Math.min(inicio, fechaRegistro(i) || inicio), ahora)
        : ahora;
      sesiones.push(inicio);
    }
    actualizarSesionesDebate(sesiones, ahora);
  }, [actualizarSesionesDebate]);

  // CARGAR / REEMPLAZAR ESTADO COMPLETO Y AISLADO DE UN COMITÉ ESPECÍFICO
  // Una importación reemplaza el estado del comité en el servidor, para toda la sala.
  // Envía al servidor una sesión importada. Devuelve null si no hace falta (sin servidor o fuera de
  // una Mesa), true si la sala la tiene y el error si la rechazó.
  const publicarEstadoComite = useCallback(async (datos) => {
    if (!conferenceService.usesLuaxSessions || localStorage.getItem('openmun_mesa_activa') !== 'true') return null;
    const comiteId = localStorage.getItem('openmun_current_comite_id');
    if (!comiteId || !datos) return null;
    try {
      await conferenceService.actualizarComite(comiteId, { datos_json: datos });
      return true;
    } catch (err) {
      console.warn('[openMUN] No se pudo publicar la importación en el servidor:', err?.message || err);
      return err || new Error('Sin conexión');
    }
  }, []);

  const establecerEstadoComiteCompleto = useCallback((datosComite, defaultNombre = '', opciones = {}) => {
    const normalizado = normalizarDatosComite(datosComite, defaultNombre);
    if (!normalizado) return null;
    const publicada = opciones.publicar ? publicarEstadoComite(normalizado) : null;

    const {
      comision,
      paises: nuevosPaises,
      agendaSesion: nuevaAgenda,
      oradoresCola: nuevosOradores,
      oradoresCaucus: nuevosCaucus,
      registroIntervenciones: nuevasIntervenciones,
      mociones: nuevasMociones,
      historicoMociones: nuevoHistorico,
      caucusActivo: nuevoCaucus,
      votacionSesion: nuevaVotacion,
      enmiendasSesion: nuevasEnmiendas,
      tipoSesion: nuevoTipo,
      eventosCrisis,
      relojCrisis,
      notes,
      notasOradores: nuevasNotasOradores,
      ajustesHistorico,
      roomSettings,
      config
    } = normalizado;

    setNombreComiteState(comision);
    setPaisesState(nuevosPaises);
    setAgendaSesionState(nuevaAgenda);
    setOradoresColaState(nuevosOradores);
    setOradoresCaucusState(nuevosCaucus);
    setRegistroIntervencionesState(nuevasIntervenciones);
    setNotasOradoresState(nuevasNotasOradores || []);
    setMocionesState(nuevasMociones);
    setHistoricoMocionesState(nuevoHistorico);
    setCaucusActivoState(nuevoCaucus);
    setTipoSesionState(nuevoTipo);
    setVotacionSesionState(nuevaVotacion || {
      asunto: i18n.t('ui.draftResolutionMotion'),
      tipoVotacion: 'procedural',
      tipoMayoria: 'simple',
      aplicarVeto: true,
      votos: {}
    });
    setEnmiendasSesionState(nuevasEnmiendas || {
      tituloProyecto: i18n.t('ui.draftResolutionARes791'),
      textoResolucion: '',
      articulos: [],
      enmiendas: []
    });

    // Persistir claves en localStorage para mantener sincronía inmediata
    try {
      localStorage.setItem('openmun_comite', comision);
      localStorage.setItem('openmun_paises', JSON.stringify(nuevosPaises));
      localStorage.setItem('openmun_agenda', JSON.stringify(nuevaAgenda));
      localStorage.setItem('openmun_oradores', JSON.stringify(nuevosOradores));
      localStorage.setItem('openmun_oradores_caucus', JSON.stringify(nuevosCaucus));
      localStorage.setItem('openmun_intervenciones', JSON.stringify(nuevasIntervenciones));
      localStorage.setItem('openmun_mociones', JSON.stringify(nuevasMociones));
      localStorage.setItem('openmun_historico_mociones', JSON.stringify(nuevoHistorico));
      localStorage.setItem('openmun_tipo_sesion', nuevoTipo);
      if (nuevoCaucus) {
        localStorage.setItem('openmun_caucus', JSON.stringify(nuevoCaucus));
      }
      if (nuevaVotacion) {
        localStorage.setItem('openmun_votacion', JSON.stringify(nuevaVotacion));
      }
      if (nuevasEnmiendas) {
        localStorage.setItem('openmun_enmiendas', JSON.stringify(nuevasEnmiendas));
      }
      if (eventosCrisis && eventosCrisis.length > 0) {
        localStorage.setItem('openmun_crisis_eventos', JSON.stringify(eventosCrisis));
      }
      if (relojCrisis) {
        localStorage.setItem('openmun_crisis_reloj', JSON.stringify(relojCrisis));
      }
      if (notes && notes.length > 0) {
        localStorage.setItem('openmun_notes', JSON.stringify(notes));
      }
      if (nuevasNotasOradores && nuevasNotasOradores.length > 0) {
        localStorage.setItem('openmun_notas_oradores', JSON.stringify(nuevasNotasOradores));
      }
      if (ajustesHistorico) {
        if (ajustesHistorico.discursosExtra) {
          localStorage.setItem('openmun_historico_discursos_extra', JSON.stringify(ajustesHistorico.discursosExtra));
        }
        if (ajustesHistorico.preguntasExtra) {
          localStorage.setItem('openmun_historico_preguntas_extra', JSON.stringify(ajustesHistorico.preguntasExtra));
        }
        if (ajustesHistorico.tiempoExtra) {
          localStorage.setItem('openmun_historico_tiempo_extra', JSON.stringify(ajustesHistorico.tiempoExtra));
        }
      }
      if (roomSettings) {
        localStorage.setItem('openmun_room_settings', JSON.stringify(roomSettings));
      }
      if (config) {
        localStorage.setItem('openmun_config', JSON.stringify(config));
      }
    } catch (e) {
      console.warn('Error persistiendo estado de comité en localStorage:', e);
    }

    // Notificar a todos los widgets y subsistemas de la aplicación
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('openmun_crisis_update', {
        detail: { eventos: eventosCrisis, reloj: relojCrisis }
      }));
      window.dispatchEvent(new CustomEvent('openmun_session_imported', { detail: normalizado }));
    }
    return publicada;
  }, [publicarEstadoComite]);

  // AUTO-GUARDADO / SINCRONIZACIÓN CADA 1 MINUTO A LA BASE DE DATOS PARA MESA DIRECTIVA
  useEffect(() => {
    const sincronizarMesaBD = async () => {
      try {
        const isMesaActiva = localStorage.getItem('openmun_mesa_activa') === 'true';
        if (!isMesaActiva) return;

        const comiteId = localStorage.getItem('openmun_current_comite_id');
        const confId = localStorage.getItem('openmun_current_conf_id');
        if (!comiteId || !confId) return;

        const currentPaises = stateRef.current.paises || [];
        const currentNombre = stateRef.current.nombreComite || '';
        const currentTipo = stateRef.current.tipoSesion || 'formal';
        const currentAgenda = stateRef.current.agendaSesion || {};

        const discursosExtra = (() => {
          try { return JSON.parse(localStorage.getItem('openmun_historico_discursos_extra') || '{}'); } catch { return {}; }
        })();
        const preguntasExtra = (() => {
          try { return JSON.parse(localStorage.getItem('openmun_historico_preguntas_extra') || '{}'); } catch { return {}; }
        })();
        const tiempoExtra = (() => {
          try { return JSON.parse(localStorage.getItem('openmun_historico_tiempo_extra') || '{}'); } catch { return {}; }
        })();

        // Computar discursos de cada país para reflejarlo en la BD
        const intervencionesContadas = new Map();
        (stateRef.current.registroIntervenciones || []).forEach(i => {
          const pNorm = (i.pais || i.orador || '').toLowerCase().trim();
          if (pNorm) intervencionesContadas.set(pNorm, (intervencionesContadas.get(pNorm) || 0) + 1);
        });

        const paisesConEstadisticas = currentPaises.map(p => {
          const pNorm = (p.nombre || '').toLowerCase().trim();
          const base = intervencionesContadas.get(pNorm) || 0;
          const extra = discursosExtra[`TODOS_${p.id}`] || 0;
          return {
            ...p,
            discursos: Math.max(0, base + extra)
          };
        });

        const sesionData = {
          version: '2.0',
          ultimaActualizacion: new Date().toISOString(),
          comision: currentNombre,
          nombreComite: currentNombre,
          tipoSesion: currentTipo,
          paises: paisesConEstadisticas,
          oradoresCola: stateRef.current.oradoresCola || [],
          oradoresCaucus: stateRef.current.oradoresCaucus || [],
          registroIntervenciones: stateRef.current.registroIntervenciones || [],
          mociones: stateRef.current.mociones || [],
          historicoMociones: stateRef.current.historicoMociones || [],
          caucusActivo: stateRef.current.caucusActivo || null,
          votacionSesion: stateRef.current.votacionSesion || null,
          agendaSesion: currentAgenda,
          enmiendasSesion: stateRef.current.enmiendasSesion || null,
          notasOradores: stateRef.current.notasOradores || [],
          ajustesHistorico: {
            discursosExtra,
            preguntasExtra,
            tiempoExtra
          }
        };

        // Guardar snapshot local indexado por id de comité
        localStorage.setItem(`openmun_comite_data_${comiteId}`, JSON.stringify(sesionData));

        // Actualizar datos y estado del comité en la Base de Datos (PATCH /api/comites/:id)
        // NOTA: No enviamos 'nombre' en el autoguardado periódico para evitar sobreescritura accidental de nombres de comités
        try {
          // Con el servidor, el debate (listas, votos, mociones, registro de intervenciones) ya lo
          // guarda él al aplicar cada cambio: la copia periódica lleva solo lo que el servidor no
          // conoce. Una pestaña desfasada no puede así pisar la sala.
          const copia = conferenceService.usesLuaxSessions
            ? { notasOradores: sesionData.notasOradores, ajustesHistorico: sesionData.ajustesHistorico }
            : sesionData;
          await conferenceService.actualizarComite(comiteId, {
            tipo_sesion: currentTipo,
            topico_actual: currentAgenda?.topico || currentAgenda?.tema || undefined,
            datos_json: copia,
            backupOnly: true
          });
        } catch (errPatch) {
          if (conferenceService.usesLuaxSessions) throw errPatch;
          // Si el comité no existiera aún en BD, crearlo vía POST
          await conferenceService.crearOActualizarComite(confId, {
            id: comiteId,
            nombre: currentNombre || undefined,
            datos_json: sesionData
          });
        }

        console.log(`[openMUN] Sincronización periódica de comité ${comiteId} a BD completada.`);
      } catch (err) {
        console.warn('[openMUN] Error en sincronización periódica a BD:', err?.message || err);
      }
    };

    // Ejecutar cada 60 segundos (1 minuto)
    const interval = setInterval(sincronizarMesaBD, 60000);
    return () => clearInterval(interval);
  }, []);

  // APLICAR ESTADO REMOTO COMPLETO
  // meta.servidor: estado del servidor; meta.applied: acciones que confirma (sin él, una copia completa).
  const aplicarEstadoExterno = useCallback((estadoRecibido, meta) => {
    if (!estadoRecibido || typeof estadoRecibido !== 'object') return;
    let nuevoEstado = estadoRecibido;
    if (meta?.servidor) {
      servidorActivoRef.current = true;
      ultimoServidorRef.current = estadoRecibido;
      const confirmadas = new Set(meta.applied || []);
      const ahora = Date.now();
      pendientesRef.current = meta.applied
        ? pendientesRef.current.filter(accion => !confirmadas.has(accion.id) && ahora - accion.at < 15000)
        : [];
    }
    if (servidorActivoRef.current && pendientesRef.current.length) {
      // Lo enviado desde aquí que el servidor aún no confirma sigue visible sobre su estado.
      const rebasado = pendientesRef.current.reduce(reduceDebate, { ...debateDe(stateRef.current), ...estadoRecibido });
      nuevoEstado = Object.fromEntries(Object.keys(estadoRecibido).map(clave => [clave, rebasado[clave]]));
    }

    if (nuevoEstado.tipoSesion && typeof nuevoEstado.tipoSesion === 'string') {
      setTipoSesionState(nuevoEstado.tipoSesion);
      stateRef.current.tipoSesion = nuevoEstado.tipoSesion;
      localStorage.setItem('openmun_tipo_sesion', nuevoEstado.tipoSesion);
    }
    if (Array.isArray(nuevoEstado.paises)) {
      setPaisesState(nuevoEstado.paises);
      stateRef.current.paises = nuevoEstado.paises;
    }
    if (Array.isArray(nuevoEstado.oradoresCola)) {
      setOradoresColaState(nuevoEstado.oradoresCola);
      stateRef.current.oradoresCola = nuevoEstado.oradoresCola;
    }
    if (Array.isArray(nuevoEstado.oradoresCaucus)) {
      setOradoresCaucusState(nuevoEstado.oradoresCaucus);
      stateRef.current.oradoresCaucus = nuevoEstado.oradoresCaucus;
    }
    if (Array.isArray(nuevoEstado.registroIntervenciones)) {
      setRegistroIntervencionesState(nuevoEstado.registroIntervenciones);
      stateRef.current.registroIntervenciones = nuevoEstado.registroIntervenciones;
    }
    if (Array.isArray(nuevoEstado.mociones)) {
      setMocionesState(nuevoEstado.mociones);
      stateRef.current.mociones = nuevoEstado.mociones;
    }
    if (Array.isArray(nuevoEstado.historicoMociones)) {
      setHistoricoMocionesState(nuevoEstado.historicoMociones);
      stateRef.current.historicoMociones = nuevoEstado.historicoMociones;
    }
    if (nuevoEstado.caucusActivo && typeof nuevoEstado.caucusActivo === 'object') {
      setCaucusActivoState(nuevoEstado.caucusActivo);
      stateRef.current.caucusActivo = nuevoEstado.caucusActivo;
    }
    if (nuevoEstado.votacionSesion && typeof nuevoEstado.votacionSesion === 'object') {
      setVotacionSesionState(nuevoEstado.votacionSesion);
      stateRef.current.votacionSesion = nuevoEstado.votacionSesion;
    }
    if (nuevoEstado.agendaSesion && typeof nuevoEstado.agendaSesion === 'object') {
      setAgendaSesionState(nuevoEstado.agendaSesion);
      stateRef.current.agendaSesion = nuevoEstado.agendaSesion;
    }
    if (typeof nuevoEstado.nombreComite === 'string' && nuevoEstado.nombreComite) {
      setNombreComiteState(nuevoEstado.nombreComite);
      stateRef.current.nombreComite = nuevoEstado.nombreComite;
    } else if (typeof nuevoEstado.comision === 'string' && nuevoEstado.comision) {
      setNombreComiteState(nuevoEstado.comision);
      stateRef.current.nombreComite = nuevoEstado.comision;
    }
    if (nuevoEstado.enmiendasSesion && typeof nuevoEstado.enmiendasSesion === 'object') {
      setEnmiendasSesionState(nuevoEstado.enmiendasSesion);
      stateRef.current.enmiendasSesion = nuevoEstado.enmiendasSesion;
    }
    if (nuevoEstado.relojGSLState && typeof nuevoEstado.relojGSLState === 'object') {
      setRelojGSLState(nuevoEstado.relojGSLState);
      stateRef.current.relojGSLState = nuevoEstado.relojGSLState;
    }
    // El reloj del debate: solo cuando otra Mesa o la Secretaría lo cambió (la confirmación de un
    // cambio propio trae el mismo reloj), los cronómetros de la página se ponen al día.
    if (nuevoEstado.relojDebateState && typeof nuevoEstado.relojDebateState === 'object' &&
        !mismoReloj(stateRef.current.relojDebateState, nuevoEstado.relojDebateState)) {
      const r = nuevoEstado.relojDebateState;
      setRelojDebateState(r);
      stateRef.current.relojDebateState = r;
      avisarRelojRemoto(r, nuevoEstado.caucusActivo || stateRef.current.caucusActivo);
    }
  }, []);

  // ─────────────────────────────────────────────────────────────
  // FUNCIONES DE MUTACIÓN DE ESTADO
  // ─────────────────────────────────────────────────────────────

  // Votación
  const registrarVotoPais = useCallback((countryIdentifier, voto, emitir = true) => {
    if (!countryIdentifier) return;
    despachar('registrarVotoPais', { countryIdentifier, voto }, emitir);
  }, [despachar]);

  const configurarVotacion = useCallback((ajustes, emitir = true) => {
    despachar('configurarVotacion', { ajustes }, emitir);
  }, [despachar]);

  const resetearVotacion = useCallback((emitir = true) => {
    despachar('resetearVotacion', {}, emitir);
  }, [despachar]);

  // Celebración al finalizar votación (mazo siempre + confeti si se aprueba)
  const [gavelRunId, setGavelRunId] = useState(0);
  const [confettiRunId, setConfettiRunId] = useState(0);

  const dispararCelebracionVoto = useCallback((esAprobada = false) => {
    setGavelRunId(Date.now());
    if (esAprobada) {
      setConfettiRunId(Date.now());
    } else {
      setConfettiRunId(0);
    }
  }, []);

  const estadoFinVotacion = useMemo(() => {
    const listaPaises = Array.isArray(paises) ? paises : [];
    const asistentes = listaPaises.filter(p => p.estatus === 'Presente' || p.estatus === 'Presente y Votando');
    const totalAsistentes = asistentes.length;
    const votosMap = votacionSesion?.votos || {};
    const tipoVotacion = votacionSesion?.tipoVotacion || 'procedural';
    const tipoMayoria = votacionSesion?.tipoMayoria || 'simple';
    const aplicarVeto = votacionSesion?.aplicarVeto ?? true;

    let aFavor = 0;
    let enContra = 0;
    let abstenciones = 0;
    let votosPendientes = 0;
    let vetoActivado = false;

    asistentes.forEach(p => {
      const v = votosMap[p.id];
      if (v === 'favor' || v === 'favor_derechos') {
        aFavor++;
      } else if (v === 'contra' || v === 'contra_derechos') {
        enContra++;
        if (tipoVotacion === 'substantive' && aplicarVeto && p.veto) {
          vetoActivado = true;
        }
      } else if (v === 'abstencion' && tipoVotacion !== 'procedural') {
        abstenciones++;
      } else {
        votosPendientes++;
      }
    });

    const finalizada = totalAsistentes > 0 && votosPendientes === 0;
    const votantesActivos = aFavor + enContra;

    let umbralRequerido = 0;
    if (tipoMayoria === 'simple') {
      umbralRequerido = votantesActivos > 0 ? Math.floor(votantesActivos / 2) + 1 : 1;
    } else if (tipoMayoria === '2/3') {
      umbralRequerido = votantesActivos > 0 ? Math.ceil((votantesActivos * 2) / 3) : 1;
    } else if (tipoMayoria === 'consensus') {
      umbralRequerido = totalAsistentes;
    }

    let estadoVotacion = 'EN CURSO';
    if (vetoActivado && tipoVotacion === 'substantive' && aplicarVeto) {
      estadoVotacion = 'RECHAZADA POR VETO';
    } else if (finalizada) {
      if (tipoMayoria === 'consensus') {
        estadoVotacion = enContra === 0 && aFavor > 0 ? 'APROBADA POR CONSENSO' : 'FALLIDA (DISSENSO)';
      } else if (votantesActivos === 0) {
        estadoVotacion = 'FALLIDA (SIN VOTOS)';
      } else if (aFavor >= umbralRequerido && aFavor > enContra) {
        estadoVotacion = 'APROBADA';
      } else {
        estadoVotacion = 'RECHAZADA';
      }
    }

    const aprobada = estadoVotacion.includes('APROBADA');
    return { finalizada, aprobada, estadoVotacion, aFavor, enContra, abstenciones };
  }, [paises, votacionSesion]);

  const prevVoteFinalizadaRef = useRef(estadoFinVotacion.finalizada);
  useEffect(() => {
    const wasFinalizada = prevVoteFinalizadaRef.current;
    prevVoteFinalizadaRef.current = estadoFinVotacion.finalizada;
    if (!wasFinalizada && estadoFinVotacion.finalizada) {
      dispararCelebracionVoto(estadoFinVotacion.aprobada);
    }
  }, [estadoFinVotacion.finalizada, estadoFinVotacion.aprobada, dispararCelebracionVoto]);

  // Países / Matriz
  const setPaises = useCallback((nuevosPaises, emitir = true) => {
    despachar('setPaises', { paises: nuevosPaises }, emitir);
  }, [despachar]);

  const cambiarEstatusPais = useCallback((id, nuevoEstatus, emitir = true) => {
    despachar('cambiarEstatusPais', { id, nuevoEstatus }, emitir);
  }, [despachar]);

  const actualizarPais = useCallback((id, nuevosCampos, emitir = true) => {
    despachar('actualizarPais', { id, nuevosCampos }, emitir);
  }, [despachar]);

  const eliminarPais = useCallback((id, emitir = true) => {
    despachar('eliminarPais', { id }, emitir);
  }, [despachar]);

  const resetearAsistencia = useCallback((emitir = true) => {
    despachar('resetearAsistencia', {}, emitir);
  }, [despachar]);

  const toggleVetoPais = useCallback((id, emitir = true) => {
    despachar('toggleVetoPais', { id }, emitir);
  }, [despachar]);

  const ordenarPaisesAlfabetico = useCallback((emitir = true) => {
    despachar('ordenarPaisesAlfabetico', {}, emitir);
  }, [despachar]);

  // Los movimientos llevan el id del elemento que se ve en esa posición: si otra Mesa cambió la
  // lista mientras tanto, el servidor mueve el elemento correcto.
  const idEn = (lista, index) => (Array.isArray(lista) ? lista[index]?.id : undefined) ?? undefined;

  const reordenarPaises = useCallback((fromIndex, toIndex, emitir = true) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    despachar('reordenarPaises', { id: idEn(stateRef.current.paises, fromIndex), fromIndex, toIndex }, emitir);
  }, [despachar]);

  // Una delegación nueva se añade a la lista actual, sin reemplazar la lista entera (que podría
  // deshacer el pase de lista que otra Mesa hace a la vez).
  const agregarPais = useCallback((pais, emitir = true) => {
    if (pais?.nombre) despachar('agregarPais', { pais }, emitir);
  }, [despachar]);

  // Oradores GSL
  const agregarOrador = useCallback((paisObj, emitir = true) => {
    const datos = datosOrador(paisObj);
    if (datos) despachar('agregarOrador', { paisObj: datos }, emitir);
  }, [despachar]);

  const removerOrador = useCallback((id, emitir = true) => {
    despachar('removerOrador', { id }, emitir);
  }, [despachar]);

  const moverOrador = useCallback((index, direccion, emitir = true) => {
    despachar('moverOrador', { id: idEn(stateRef.current.oradoresCola, index), index, direccion }, emitir);
  }, [despachar]);

  const vaciarOradoresGSL = useCallback((emitir = true) => {
    despachar('vaciarOradoresGSL', {}, emitir);
  }, [despachar]);

  const ordenarOradoresGSLAlfabetico = useCallback((emitir = true) => {
    despachar('ordenarOradoresGSLAlfabetico', {}, emitir);
  }, [despachar]);

  const reordenarOradoresGSL = useCallback((fromIndex, toIndex, emitir = true) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    despachar('reordenarOradoresGSL', { id: idEn(stateRef.current.oradoresCola, fromIndex), fromIndex, toIndex }, emitir);
  }, [despachar]);

  // Registro de Intervención
  const registrarIntervencion = useCallback((oradorNombre, tiempoAsignado, tiempoHablado, overtime, emitir = true) => {
    despachar('registrarIntervencion', { oradorNombre, tiempoAsignado, tiempoHablado, overtime }, emitir);
  }, [despachar]);

  // Reloj y Yield
  const actualizarRelojGSL = useCallback((segundosRestantes, tiempoInicial, corriendo, emitir = false) => {
    stateRef.current.relojGSLState = { segundosRestantes, tiempoInicial, corriendo };
    if (emitir) {
      despachar('actualizarRelojGSL', { segundosRestantes, tiempoInicial, corriendo });
    }
  }, [despachar]);

  const cederTiempo = useCallback((tipo, destinoPaisName = '', emitir = true) => {
    const cola = stateRef.current.oradoresCola || [];
    if (cola.length === 0) return;
    const { segundosRestantes, tiempoInicial } = stateRef.current.relojGSLState;

    // El reloj de este navegador viaja con la acción: el servidor no lo sigue segundo a segundo.
    // oradorId: si dos Mesas ceden a la vez, se cede una sola vez.
    despachar('cederTiempo', { tipo, destinoPaisName, segundosRestantes, tiempoInicial, oradorId: cola[0]?.id }, emitir);
    // El reloj compartido sigue la cesión en toda la sala: a la Mesa, se reinicia para el siguiente
    // orador; a otra delegación, sigue corriendo con el tiempo que quedaba.
    if (emitir && tipo === 'mesa') controlarRelojRef.current?.('reset', { modo: 'GSL', tiempoInicial });
    else if (emitir && tipo === 'delegado' && destinoPaisName) controlarRelojRef.current?.('start', { modo: 'GSL' });
    if (tipo === 'mesa' || tipo === 'preguntas') {
      setYieldEvento({ tipo, timestamp: Date.now() });
    } else if (tipo === 'delegado' && destinoPaisName) {
      setYieldEvento({
        tipo: 'delegado',
        destino: destinoPaisName,
        segundosRestantes,
        timestamp: Date.now()
      });
    }
  }, [despachar]);

  // Oradores Caucus / Debate
  const agregarOradorCaucus = useCallback((paisObj, emitir = true) => {
    const datos = datosOrador(paisObj);
    if (datos) despachar('agregarOradorCaucus', { paisObj: datos }, emitir);
  }, [despachar]);

  const removerOradorCaucus = useCallback((id, emitir = true) => {
    despachar('removerOradorCaucus', { id }, emitir);
  }, [despachar]);

  const avanzarOradorCaucus = useCallback((emitir = true) => {
    despachar('avanzarOradorCaucus', { oradorId: stateRef.current.oradoresCaucus?.[0]?.id }, emitir);
  }, [despachar]);

  const vaciarOradoresDebate = useCallback((emitir = true) => {
    despachar('vaciarOradoresDebate', {}, emitir);
  }, [despachar]);

  const ordenarOradoresDebateAlfabetico = useCallback((emitir = true) => {
    despachar('ordenarOradoresDebateAlfabetico', {}, emitir);
  }, [despachar]);

  const reordenarOradoresDebate = useCallback((fromIndex, toIndex, emitir = true) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    despachar('reordenarOradoresDebate', { id: idEn(stateRef.current.oradoresCaucus, fromIndex), fromIndex, toIndex }, emitir);
  }, [despachar]);

  const moverOradorCaucus = useCallback((index, direccion, emitir = true) => {
    despachar('moverOradorCaucus', { id: idEn(stateRef.current.oradoresCaucus, index), index, direccion }, emitir);
  }, [despachar]);

  const setCaucusActivo = useCallback((nuevoCaucus, emitir = true) => {
    despachar('setCaucusActivo', { caucus: nuevoCaucus }, emitir);
  }, [despachar]);

  // Cronómetro del debate: un solo reloj por comité, guardado en el servidor como punto de partida
  // (valores y hora) para que todas las Mesas y la Secretaría vean el mismo tiempo.
  const controlarRelojRef = useRef(null);
  const controlarRelojDebate = useCallback((comando, payload = {}, emitir = true) => {
    const previo = stateRef.current.relojDebateState || {};
    if (emitir) {
      // Lo que cambia listas o sesiones de debate se despacha por su cuenta. Aplicado desde otra
      // pestaña (emitir false), esos cambios llegan por separado.
      const modo = payload.modo || (stateRef.current.caucusActivo?.activo ? 'CAUCUS' : 'GSL');
      const base = { ...relojEn({ ...previo, modo }, Date.now()) };
      for (const campo of ['segundosRestantes', 'tiempoInicial', 'tiempoOradorSeg', 'limiteOradorSeg']) {
        if (payload[campo] !== undefined) base[campo] = payload[campo];
      }
      if (comando === 'next_speaker') {
        if (modo === 'CAUCUS') {
          const oradorActual = stateRef.current.oradoresCaucus?.[0];
          const limite = base.limiteOradorSeg || stateRef.current.caucusActivo?.tiempoOrador || 45;
          const restante = base.tiempoOradorSeg !== undefined ? base.tiempoOradorSeg : limite;
          if (oradorActual) {
            // Con el id del orador: si dos Mesas pulsan a la vez, la lista avanza una sola vez.
            despachar('pasarSiguienteOrador', { modo: 'CAUCUS', oradorId: oradorActual.id, tiempoAsignado: limite,
              tiempoHablado: Math.max(1, limite - restante), overtime: restante < 0 ? Math.abs(restante) : 0 });
          }
        } else {
          const oradorActual = stateRef.current.oradoresCola?.[0];
          if (oradorActual) {
            const tInit = base.tiempoInicial || 60;
            const restante = base.segundosRestantes;
            const hablado = restante < 0 ? tInit + Math.abs(restante) : Math.max(1, tInit - restante);
            despachar('pasarSiguienteOrador', { modo: 'GSL', oradorId: oradorActual.id, tiempoAsignado: tInit,
              tiempoHablado: hablado, overtime: restante < 0 ? Math.abs(restante) : 0 });
          }
        }
      }
      const arranca = comando === 'start' || (comando === 'toggle' && !previo.corriendo);
      const detiene = comando === 'stop' || comando === 'pause' || (comando === 'toggle' && previo.corriendo);
      if (arranca) iniciarActividadDebate();
      else if (detiene) registrarActividadDebate();
    }

    // La regla compartida mueve el reloj aquí y en el servidor, que lo reparte a toda la sala.
    const next = despachar('controlarRelojDebate', { comando, payload }, emitir).relojDebateState || previo;
    stateRef.current.relojGSLState = {
      segundosRestantes: next.segundosRestantes,
      tiempoInicial: next.tiempoInicial,
      corriendo: next.corriendo
    };

    if (typeof window !== 'undefined') {
      // Los demás cronómetros de esta página siguen el cambio.
      if (comando === 'start') {
        window.dispatchEvent(new CustomEvent('openmun_hotkey_toggle_timer', { detail: { action: 'start' } }));
      } else if (comando === 'stop' || comando === 'pause') {
        window.dispatchEvent(new CustomEvent('openmun_hotkey_toggle_timer', { detail: { action: 'pause' } }));
      } else if (comando === 'toggle') {
        window.dispatchEvent(new CustomEvent('openmun_hotkey_toggle_timer', { detail: { running: next.corriendo } }));
      } else if (comando === 'reset') {
        window.dispatchEvent(new CustomEvent('openmun_hotkey_reset_timer'));
      } else if (comando === 'adjust') {
        window.dispatchEvent(new CustomEvent('openmun_hotkey_adjust_time', { detail: { delta: payload.delta || 0 } }));
      } else if (comando === 'next_speaker') {
        window.dispatchEvent(new CustomEvent('openmun_hotkey_next_speaker'));
      }

      const ahora = Date.now();
      const signalName = payload.signal || (comando === 'next_speaker' ? 'next_speaker' : (next.corriendo ? 'start' : 'stop'));
      const signalDetail = {
        signal: signalName,
        comando,
        source: payload.source,
        segundosRestantes: next.segundosRestantes,
        tiempoInicial: next.tiempoInicial,
        tiempoOradorSeg: next.tiempoOradorSeg,
        limiteOradorSeg: next.limiteOradorSeg,
        tiempoTotalSeg: next.tiempoTotalSeg,
        modo: next.modo,
        timestamp: ahora
      };

      try {
        localStorage.setItem('openmun_reloj_debate', JSON.stringify(next));
        localStorage.setItem('openmun_cronometros', JSON.stringify(next));
        localStorage.setItem('openmun_timer_signal', JSON.stringify(signalDetail));
      } catch { /* ignore */ }

      window.dispatchEvent(new CustomEvent('openmun_timer_signal', { detail: signalDetail }));
      window.dispatchEvent(new CustomEvent('openmun_timer_sync', { detail: { ...next, source: payload.source } }));
    }
  }, [iniciarActividadDebate, registrarActividadDebate, despachar]);
  controlarRelojRef.current = controlarRelojDebate;

  // Siguiente orador desde un cronómetro: registra la intervención y saca al orador una sola vez,
  // aunque dos Mesas pulsen a la vez (datos: { modo, oradorId, tiempoAsignado, tiempoHablado, overtime }).
  const pasarSiguienteOrador = useCallback((datos, emitir = true) => {
    despachar('pasarSiguienteOrador', datos, emitir);
  }, [despachar]);

  // Agenda & Comité
  const establecerAgenda = useCallback((temaActual, temasPropuestos = [], emitir = true) => {
    despachar('establecerAgenda', { temaActual, temasPropuestos }, emitir);
  }, [despachar]);

  const cambiarTemaActual = useCallback((nuevoTema, emitir = true) => {
    despachar('cambiarTemaActual', { nuevoTema }, emitir);
  }, [despachar]);

  const siguienteTemaAgenda = useMemo(() => {
    const temas = Array.isArray(agendaSesion?.temasPropuestos) ? agendaSesion.temasPropuestos : [];
    if (temas.length === 0) return null;
    const temaActualStr = agendaSesion?.temaActual || '';
    let activeIdx = temas.findIndex(item => item.titulo === temaActualStr);
    if (activeIdx === -1) {
      activeIdx = temas.findIndex(item => item.estado === 'En Discusión');
    }
    if (activeIdx === -1) {
      return temas.find(item => item.estado !== 'Concluido') || null;
    }
    for (let i = activeIdx + 1; i < temas.length; i++) {
      if (temas[i].estado !== 'Concluido') return temas[i];
    }
    for (let i = 0; i < activeIdx; i++) {
      if (temas[i].estado !== 'Concluido') return temas[i];
    }
    return null;
  }, [agendaSesion]);

  const irASiguienteTema = useCallback((emitir = true) => {
    const currentAgenda = stateRef.current.agendaSesion || { establecida: false, temaActual: '', temasPropuestos: [] };
    const temas = Array.isArray(currentAgenda.temasPropuestos) ? currentAgenda.temasPropuestos : [];
    const temaActualStr = currentAgenda.temaActual || '';

    let activeIdx = temas.findIndex(item => item.titulo === temaActualStr);
    if (activeIdx === -1) {
      activeIdx = temas.findIndex(item => item.estado === 'En Discusión');
    }

    // Concluye el tema actual, abre el siguiente pendiente y reinicia la votación. temaActual: si se
    // pulsa dos veces (o dos Mesas a la vez), se avanza una sola vez.
    const siguiente = despachar('irASiguienteTema', { temaActual: temaActualStr }, emitir);
    const siguienteTema = siguiente.agendaSesion?.temaActual || '';

    return {
      temaAnterior: activeIdx !== -1 ? temas[activeIdx]?.titulo : temaActualStr,
      siguienteTema,
      concluida: !siguienteTema
    };
  }, [despachar]);

  const setNombreComite = useCallback((nuevoNombre, emitir = true) => {
    despachar('setNombreComite', { nombreComite: nuevoNombre }, emitir);
  }, [despachar]);

  // Mociones
  const ordenarMocionesDisruptividad = useCallback((emitir = true) => {
    despachar('ordenarMocionesDisruptividad', {}, emitir);
  }, [despachar]);

  const reordenarMociones = useCallback((fromIndex, toIndex, emitir = true) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    despachar('reordenarMociones', { id: idEn(stateRef.current.mociones, fromIndex), fromIndex, toIndex }, emitir);
  }, [despachar]);

  const agregarMocion = useCallback((mocionData, emitir = true) => {
    despachar('agregarMocion', { mocionData }, emitir);
  }, [despachar]);

  const activarMocion = useCallback((mocion, emitir = true) => {
    despachar('activarMocion', { mocion }, emitir);
  }, [despachar]);

  const votarMocion = useCallback((id, nuevoEstado, emitir = true) => {
    despachar('votarMocion', { id, nuevoEstado }, emitir);
  }, [despachar]);

  const eliminarMocion = useCallback((id, emitir = true) => {
    despachar('eliminarMocion', { id }, emitir);
  }, [despachar]);

  // ─────────────────────────────────────────────────────────────
  // CONTROLADOR DE ENMIENDAS Y RESOLUCIÓN
  // ─────────────────────────────────────────────────────────────
  const setEnmiendasSesion = useCallback((nuevaData, emitir = true) => {
    despachar('setEnmiendasSesion', { enmiendasSesion: nuevaData }, emitir);
  }, [despachar]);

  const guardarResolucionEnmiendas = useCallback(({ titulo, texto, articulos }, emitir = true) => {
    // El texto se divide en artículos aquí; la acción lleva el resultado.
    const prev = stateRef.current.enmiendasSesion || {};
    const finalTexto = texto !== undefined ? texto : prev.textoResolucion;
    let finalArticulos = articulos !== undefined ? articulos : prev.articulos;
    if ((!finalArticulos || finalArticulos.length === 0) && finalTexto) {
      finalArticulos = parsearResolucion(finalTexto);
    }
    despachar('guardarResolucionEnmiendas', { titulo, texto, articulos: finalArticulos }, emitir);
  }, [despachar]);

  const agregarEnmiendaResolucion = useCallback((enmiendaData, emitir = true) => {
    const nueva = {
      id: enmiendaData.id || `enm_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      tipo: enmiendaData.tipo || 'modificacion', // 'adicion' | 'supresion' | 'modificacion'
      articuloId: enmiendaData.articuloId || null,
      articuloNumero: enmiendaData.articuloNumero || '',
      paisProponente: enmiendaData.paisProponente || '',
      rangoTexto: enmiendaData.rangoTexto,
      textoOriginal: enmiendaData.textoOriginal || '',
      textoPropuesto: enmiendaData.textoPropuesto || '',
      justificacion: enmiendaData.justificacion || '',
      estado: 'pendiente', // 'pendiente' | 'aceptada' | 'rechazada'
      fecha: new Date().toISOString()
    };
    despachar('agregarEnmiendaResolucion', { enmiendaData: nueva }, emitir);
  }, [despachar]);

  // Devuelve false si la enmienda no existe o no se puede aplicar al texto.
  // El servidor aplica la enmienda al texto que tiene en ese momento (regla compartida): dos Mesas
  // que aceptan dos enmiendas a la vez las ven ambas en el texto. Devuelve la enmienda como queda;
  // si su texto ya no está en la cláusula, sigue pendiente y marcada (conflicto).
  const resolverEnmiendaResolucion = useCallback((enmiendaId, nuevoEstado, emitir = true) => {
    const prev = stateRef.current.enmiendasSesion || {};
    const target = (prev.enmiendas || []).find(e => e.id === enmiendaId);
    if (!target) return false;
    const payload = { enmiendaId, nuevoEstado, etiquetas: etiquetasResolucion() };
    if (nuevoEstado === 'aceptada' && !(Array.isArray(prev.articulos) && prev.articulos.length > 0) && prev.textoResolucion) {
      payload.articulosBase = parsearResolucion(prev.textoResolucion);
    }
    const siguiente = despachar('resolverEnmiendaResolucion', payload, emitir);
    const resultado = (siguiente.enmiendasSesion?.enmiendas || []).find(e => e.id === enmiendaId);
    return resultado?.estado === nuevoEstado ? true : (resultado?.conflicto || false);
  }, [despachar]);

  // Una sola cláusula, sobre el texto actual: dos Mesas que editan cláusulas distintas a la vez
  // conservan las dos ediciones.
  const editarArticulo = useCallback((articuloId, prefijo, texto, emitir = true) => {
    despachar('editarArticulo', { articuloId, prefijo, texto, etiquetas: etiquetasResolucion() }, emitir);
  }, [despachar]);

  const eliminarArticulo = useCallback((articuloId, emitir = true) => {
    despachar('eliminarArticulo', { articuloId, etiquetas: etiquetasResolucion() }, emitir);
  }, [despachar]);

  const agregarArticulo = useCallback((articulo, emitir = true) => {
    despachar('agregarArticulo', { articulo, etiquetas: etiquetasResolucion() }, emitir);
  }, [despachar]);

  // Aprobar la propuesta de una delegación la pasa a las enmiendas una sola vez, aunque dos Mesas
  // la aprueben a la vez.
  const aceptarPropuestaEnmienda = useCallback((id, enmiendaData = {}, emitir = true) => {
    // Sin servidor las propuestas viven solo en la Mesa: se añade la enmienda con el id de la propuesta.
    if (!servidorLuax) {
      despachar('agregarEnmiendaResolucion', { enmiendaData: { ...enmiendaData, id } }, emitir);
      return;
    }
    despachar('aceptarPropuestaEnmienda', { id, enmiendaData }, emitir);
  }, [despachar]);

  const cambiarTipoSesion = useCallback((nuevoTipo, emitir = true) => {
    const cleanTipo = String(nuevoTipo || 'formal').toLowerCase();
    despachar('cambiarTipoSesion', { tipo: cleanTipo }, emitir);
    localStorage.setItem('openmun_tipo_sesion', cleanTipo);

    const isMesaActiva = localStorage.getItem('openmun_mesa_activa') === 'true';
    const activeComiteId = localStorage.getItem('openmun_current_comite_id');
    if (isMesaActiva && activeComiteId) {
      conferenceService.actualizarEstadoComite(activeComiteId, { tipo_sesion: cleanTipo }).catch(err => {
        console.warn('Error al sincronizar tipo_sesion con servidor:', err);
      });
    }
  }, [despachar]);

  const eliminarEnmiendaResolucion = useCallback((enmiendaId, emitir = true) => {
    despachar('eliminarEnmiendaResolucion', { enmiendaId }, emitir);
  }, [despachar]);

  // ─────────────────────────────────────────────────────────────
  // DESPACHADOR CENTRAL DE ACCIONES RECIBIDAS (DESDE OTRO NODO / CANAL)
  // ─────────────────────────────────────────────────────────────
  const ejecutarAccion = useCallback((accion, payload) => {
    if (!accion) return;

    switch (accion) {
      case 'cambiarTipoSesion':
        if (payload?.tipo) cambiarTipoSesion(payload.tipo, false);
        break;
      case 'registrarVotoPais':
        registrarVotoPais(payload.countryIdentifier, payload.voto, false);
        break;
      case 'configurarVotacion':
        configurarVotacion(payload.ajustes, false);
        break;
      case 'resetearVotacion':
        resetearVotacion(false);
        break;
      case 'setPaises':
        setPaises(payload.paises, false);
        break;
      case 'cambiarEstatusPais':
        cambiarEstatusPais(payload.id, payload.nuevoEstatus, false);
        break;
      case 'actualizarPais':
        actualizarPais(payload.id, payload.nuevosCampos, false);
        break;
      case 'eliminarPais':
        eliminarPais(payload.id, false);
        break;
      case 'resetearAsistencia':
        resetearAsistencia(false);
        break;
      case 'toggleVetoPais':
        toggleVetoPais(payload.id, false);
        break;
      case 'ordenarPaisesAlfabetico':
        ordenarPaisesAlfabetico(false);
        break;
      case 'reordenarPaises':
        reordenarPaises(payload.fromIndex, payload.toIndex, false);
        break;
      case 'agregarOrador':
        agregarOrador(payload.paisObj, false);
        break;
      case 'removerOrador':
        removerOrador(payload.id, false);
        break;
      case 'moverOrador':
        moverOrador(payload.index, payload.direccion, false);
        break;
      case 'vaciarOradoresGSL':
        vaciarOradoresGSL(false);
        break;
      case 'ordenarOradoresGSLAlfabetico':
        ordenarOradoresGSLAlfabetico(false);
        break;
      case 'reordenarOradoresGSL':
        reordenarOradoresGSL(payload.fromIndex, payload.toIndex, false);
        break;
      case 'cederTiempo':
        cederTiempo(payload.tipo, payload.destinoPaisName, false);
        break;
      case 'agregarOradorCaucus':
        agregarOradorCaucus(payload.paisObj, false);
        break;
      case 'removerOradorCaucus':
        removerOradorCaucus(payload.id, false);
        break;
      case 'avanzarOradorCaucus':
        avanzarOradorCaucus(false);
        break;
      case 'vaciarOradoresDebate':
        vaciarOradoresDebate(false);
        break;
      case 'ordenarOradoresDebateAlfabetico':
        ordenarOradoresDebateAlfabetico(false);
        break;
      case 'reordenarOradoresDebate':
        reordenarOradoresDebate(payload.fromIndex, payload.toIndex, false);
        break;
      case 'moverOradorCaucus':
        moverOradorCaucus(payload.index, payload.direccion, false);
        break;
      case 'setCaucusActivo':
        setCaucusActivo(payload.caucus, false);
        break;
      case 'actualizarSesionesDebate':
        actualizarSesionesDebate(payload.sesiones, payload.ultimaActividad, false);
        break;
      case 'establecerAgenda':
        establecerAgenda(payload.temaActual, payload.temasPropuestos, false);
        break;
      case 'cambiarTemaActual':
        cambiarTemaActual(payload.nuevoTema, false);
        break;
      case 'irASiguienteTema':
        irASiguienteTema(false);
        break;
      case 'setNombreComite':
        setNombreComite(payload.nombreComite, false);
        break;
      case 'agregarMocion':
        agregarMocion(payload.mocionData, false);
        break;
      case 'activarMocion':
        activarMocion(payload.mocion, false);
        break;
      case 'votarMocion':
        votarMocion(payload.id, payload.nuevoEstado, false);
        break;
      case 'eliminarMocion':
        eliminarMocion(payload.id, false);
        break;
      case 'reordenarMociones':
        reordenarMociones(payload.fromIndex, payload.toIndex, false);
        break;
      case 'ordenarMocionesDisruptividad':
        ordenarMocionesDisruptividad(false);
        break;
      case 'registrarIntervencion':
        registrarIntervencion(payload.oradorNombre, payload.tiempoAsignado, payload.tiempoHablado, payload.overtime, false);
        break;
      case 'actualizarRelojGSL':
        actualizarRelojGSL(payload.segundosRestantes, payload.tiempoInicial, payload.corriendo, false);
        break;
      case 'controlarRelojDebate':
        controlarRelojDebate(payload.comando, payload.payload, false);
        break;
      case 'pasarSiguienteOrador':
        despachar('pasarSiguienteOrador', payload, false);
        break;
      case 'setEnmiendasSesion':
        setEnmiendasSesion(payload.enmiendasSesion, false);
        break;
      case 'guardarResolucionEnmiendas':
        guardarResolucionEnmiendas(payload, false);
        break;
      case 'agregarEnmiendaResolucion':
        agregarEnmiendaResolucion(payload.enmiendaData, false);
        break;
      case 'resolverEnmiendaResolucion':
        resolverEnmiendaResolucion(payload.enmiendaId, payload.nuevoEstado, false);
        break;
      case 'eliminarEnmiendaResolucion':
        eliminarEnmiendaResolucion(payload.enmiendaId, false);
        break;
      default:
        if (SESSION_ACTIONS.includes(accion)) despachar(accion, payload, false);
        else console.warn(`Acción desconocida en SessionContext: ${accion}`);
    }
  }, [
    registrarVotoPais, configurarVotacion, resetearVotacion, setPaises, cambiarEstatusPais, actualizarPais,
    eliminarPais, resetearAsistencia, toggleVetoPais, ordenarPaisesAlfabetico, reordenarPaises,
    agregarOrador, removerOrador, moverOrador, vaciarOradoresGSL, ordenarOradoresGSLAlfabetico,
    reordenarOradoresGSL, cederTiempo, agregarOradorCaucus, removerOradorCaucus, avanzarOradorCaucus,
    vaciarOradoresDebate, ordenarOradoresDebateAlfabetico, reordenarOradoresDebate, moverOradorCaucus,
    setCaucusActivo, establecerAgenda, actualizarSesionesDebate, cambiarTemaActual, irASiguienteTema, setNombreComite, agregarMocion, activarMocion,
    votarMocion, eliminarMocion, reordenarMociones, ordenarMocionesDisruptividad, registrarIntervencion,
    actualizarRelojGSL, setEnmiendasSesion, guardarResolucionEnmiendas, agregarEnmiendaResolucion,
    resolverEnmiendaResolucion, eliminarEnmiendaResolucion, controlarRelojDebate, despachar
  ]);

  // Una acción que el servidor rechaza deja de mostrarse: vuelve su último estado confirmado.
  useEffect(() => {
    const alRechazar = (e) => {
      const id = e.detail?.id;
      if (!id || !pendientesRef.current.some(accion => accion.id === id)) return;
      pendientesRef.current = pendientesRef.current.filter(accion => accion.id !== id);
      if (ultimoServidorRef.current) aplicarEstadoExterno(ultimoServidorRef.current, { servidor: true, applied: [] });
    };
    window.addEventListener('openmun_session_action_failed', alRechazar);
    return () => window.removeEventListener('openmun_session_action_failed', alRechazar);
  }, [aplicarEstadoExterno]);

  // ─────────────────────────────────────────────────────────────
  // INICIALIZACIÓN DE BROADCASTCHANNEL Y LISTENERS MULTIVENTANA
  // ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!servidorLuax && typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        const bc = new BroadcastChannel(SESSION_SYNC_CHANNEL_NAME);
        broadcastChannelRef.current = bc;

        bc.onmessage = (event) => {
          const data = event.data;
          if (!data || data.senderTab === tabInstanceId) return;

          if (data.type === 'SESSION_ACTION') {
            ejecutarAccion(data.accion, data.payload);
          } else if (data.type === 'SESSION_SYNC') {
            aplicarEstadoExterno(data.state);
          } else if (data.type === 'RELOJ_DEBATE_ACTION') {
            controlarRelojDebate(data.comando, data.payload, false);
          }
        };
      } catch (err) {
        console.warn('BroadcastChannel local no disponible:', err);
      }
    }

    // Escuchar eventos storage de otras pestañas. Con el servidor LUAX, el estado del debate y el
    // reloj solo llegan del servidor; aquí queda lo que es solo de este navegador (notas de oradores).
    const handleStorage = (e) => {
      if (!e.key || !e.newValue) return;
      try {
        if (e.key === 'openmun_notas_oradores') setNotasOradoresState(JSON.parse(e.newValue));
        if (servidorLuax) return;
        if (e.key === 'openmun_paises') setPaisesState(JSON.parse(e.newValue));
        if (e.key === 'openmun_oradores') setOradoresColaState(JSON.parse(e.newValue));
        if (e.key === 'openmun_oradores_caucus') setOradoresCaucusState(JSON.parse(e.newValue));
        if (e.key === 'openmun_intervenciones') setRegistroIntervencionesState(JSON.parse(e.newValue));
        if (e.key === 'openmun_mociones') setMocionesState(JSON.parse(e.newValue));
        if (e.key === 'openmun_historico_mociones') setHistoricoMocionesState(JSON.parse(e.newValue));
        if (e.key === 'openmun_caucus') setCaucusActivoState(JSON.parse(e.newValue));
        if (e.key === 'openmun_votacion') setVotacionSesionState(JSON.parse(e.newValue));
        if (e.key === 'openmun_agenda') setAgendaSesionState(JSON.parse(e.newValue));
        if (e.key === 'openmun_comite') setNombreComiteState(e.newValue);
        if (e.key === 'openmun_reloj_debate') {
          const parsed = JSON.parse(e.newValue);
          if (parsed) setRelojDebateState(parsed);
        }
        if (e.key === 'openmun_timer_signal') {
          const parsed = JSON.parse(e.newValue);
          if (parsed && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('openmun_timer_signal', { detail: parsed }));
          }
        }
      } catch (err) {
        console.error('Error rehidratando desde storage event:', err);
      }
    };

    // Escuchar eventos DOM de sincronización externa
    const handleExternalSync = (e) => {
      if (e.detail) {
        aplicarEstadoExterno(e.detail);
      }
    };

    const handleExternalAction = (e) => {
      if (e.detail?.action) {
        ejecutarAccion(e.detail.action, e.detail.payload);
      }
    };

    const handleSessionCleared = () => {
      setPaisesState(PAISES_INICIALES);
      setOradoresColaState([]);
      setOradoresCaucusState([]);
      setRegistroIntervencionesState([]);
      setMocionesState([]);
      setHistoricoMocionesState([]);
      setCaucusActivoState({
        activo: false,
        proponente: '',
        posicionProponente: 'Primero',
        tipo: 'Caucus Moderado',
        varianteConsulta: '',
        tema: '',
        tiempoTotal: 600,
        tiempoOrador: 45
      });
      setVotacionSesionState({
        asunto: i18n.t('ui.draftResolutionMotion'),
        tipoVotacion: 'procedural',
        tipoMayoria: 'simple',
        aplicarVeto: true,
        votos: {}
      });
      setAgendaSesionState({
        establecida: false,
        temaActual: '',
        temasPropuestos: []
      });
      setNombreComiteState('');
      setEnmiendasSesionState({
        tituloProyecto: i18n.t('ui.draftResolutionARes791'),
        textoResolucion: '',
        articulos: [],
        enmiendas: []
      });
      setTipoSesionState('formal');
      setRelojGSLState({ segundosRestantes: 60, tiempoInicial: 60, corriendo: false });
      setYieldEvento(null);
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('openmun_session_sync_external', handleExternalSync);
    window.addEventListener('openmun_execute_action_external', handleExternalAction);
    window.addEventListener('openmun_session_cleared', handleSessionCleared);

    return () => {
      if (broadcastChannelRef.current) {
        try { broadcastChannelRef.current.close(); } catch (e) { }
        broadcastChannelRef.current = null;
      }
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('openmun_session_sync_external', handleExternalSync);
      window.removeEventListener('openmun_execute_action_external', handleExternalAction);
      window.removeEventListener('openmun_session_cleared', handleSessionCleared);
    };
  }, [ejecutarAccion, aplicarEstadoExterno, tabInstanceId]);

  // 1. GENERAR SNAPSHOT sesion_activa.json OPTIMIZADO
  const generarSnapshotSesion = useCallback(() => {
    // Recuperar alertas y eventos de crisis
    let crisisEventosExport = [];
    let crisisRelojExport = null;
    try {
      const savedEventos = localStorage.getItem('openmun_crisis_eventos');
      if (savedEventos) crisisEventosExport = JSON.parse(savedEventos);
    } catch (e) {}
    try {
      const savedReloj = localStorage.getItem('openmun_crisis_reloj');
      if (savedReloj) crisisRelojExport = JSON.parse(savedReloj);
    } catch (e) {}

    // Recuperar mensajes y notas
    let notesExport = [];
    try {
      const savedNotes = localStorage.getItem('openmun_notes');
      if (savedNotes) notesExport = JSON.parse(savedNotes);
    } catch (e) {}

    // Recuperar notas de oradores estructuradas
    let notasOradoresExport = [];
    try {
      const savedOradores = localStorage.getItem('openmun_notas_oradores');
      if (savedOradores) notasOradoresExport = JSON.parse(savedOradores);
    } catch (e) {}
    if (!notasOradoresExport.length && Array.isArray(notasOradores) && notasOradores.length > 0) {
      notasOradoresExport = notasOradores;
    }

    // Recuperar ajustes de histórico (discursos, preguntas, tiempo)
    let ajustesHistoricoExport = {};
    try {
      ajustesHistoricoExport = {
        discursosExtra: JSON.parse(localStorage.getItem('openmun_historico_discursos_extra') || '{}'),
        preguntasExtra: JSON.parse(localStorage.getItem('openmun_historico_preguntas_extra') || '{}'),
        tiempoExtra: JSON.parse(localStorage.getItem('openmun_historico_tiempo_extra') || '{}')
      };
    } catch (e) {}

    // Computar discursos por país en el snapshot para que queden reflejados en el JSON
    const intervencionesContadas = new Map();
    (registroIntervenciones || []).forEach(i => {
      const pNorm = (i.pais || i.orador || '').toLowerCase().trim();
      if (pNorm) intervencionesContadas.set(pNorm, (intervencionesContadas.get(pNorm) || 0) + 1);
    });
    const discursosExtra = ajustesHistoricoExport.discursosExtra || {};
    const paisesExport = (paises || []).map(p => {
      const pNorm = (p.nombre || '').toLowerCase().trim();
      const base = intervencionesContadas.get(pNorm) || 0;
      const extra = discursosExtra[`TODOS_${p.id}`] || 0;
      return {
        ...p,
        discursos: Math.max(0, base + extra)
      };
    });

    // Recuperar configuración de UI
    let configExport = undefined;
    try {
      const savedConfig = localStorage.getItem('openmun_config');
      if (savedConfig) configExport = JSON.parse(savedConfig);
    } catch (e) {}

    // Recuperar ajustes de sala
    let roomSettingsExport = undefined;
    try {
      const savedRoomSettings = localStorage.getItem('openmun_room_settings');
      if (savedRoomSettings) roomSettingsExport = JSON.parse(savedRoomSettings);
    } catch (e) {}

    const resolucionData = {
      titulo: enmiendasSesion?.tituloProyecto || enmiendasSesion?.titulo || i18n.t('ui.draftResolutionARes791'),
      texto: enmiendasSesion?.textoResolucion || enmiendasSesion?.texto || '',
      articulos: Array.isArray(enmiendasSesion?.articulos) ? enmiendasSesion.articulos : [],
      enmiendas: Array.isArray(enmiendasSesion?.enmiendas) ? enmiendasSesion.enmiendas : []
    };

    return {
      version: '2.0',
      tipo: 'openmun_full_backup',
      fechaExportacion: new Date().toISOString(),
      comision: nombreComite || 'Asamblea General - openMUN',
      tipoSesion,
      paises: paisesExport,
      oradoresCola,
      oradoresCaucus,
      registroIntervenciones,
      mociones,
      historicoMociones,
      caucusActivo,
      votacionSesion,
      agendaSesion,
      proyectoResolucion: resolucionData,
      enmiendasSesion: resolucionData,
      eventosCrisis: crisisEventosExport,
      relojCrisis: crisisRelojExport,
      notes: notesExport,
      notasOradores: notasOradoresExport,
      ajustesHistorico: ajustesHistoricoExport,
      roomSettings: roomSettingsExport,
      config: configExport
    };
  }, [tipoSesion, paises, oradoresCola, oradoresCaucus, registroIntervenciones, mociones, historicoMociones, caucusActivo, votacionSesion, agendaSesion, nombreComite, enmiendasSesion, notasOradores]);

  // 2. EXPORTAR sesion_activa.json A ARCHIVO LOCAL
  const descargarSesionJSON = (customFileName) => {
    try {
      const sesionData = generarSnapshotSesion();
      const blob = new Blob([JSON.stringify(sesionData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      let finalName = customFileName && customFileName.trim().length > 0 ? customFileName.trim() : 'sesion_activa.json';
      if (!finalName.toLowerCase().endsWith('.json')) {
        finalName += '.json';
      }
      a.download = finalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error al exportar sesión completa:', err);
      alert(t('ui.couldNotExportTheSessionCheckYourBrowserPermissionsOr'));
    }
  };

  // ─────────────────────────────────────────────────────────────
  // GUARDADO EN LA NUBE (CUENTAS DE CONFERENCIA EN EL SERVIDOR DE OPENMUN)
  // ─────────────────────────────────────────────────────────────
  const conectarCloud = async (nombre, password, isRegister = false) => {
    try {
      setCloudSyncStatus('syncing');
      const account = isRegister
        ? await registrarConferencia(nombre, password)
        : await loginConferencia(nombre, password);
      setCloudAccount(account);
      setIsCloudLinked(true);
      setCloudSignedOutName('');
      setCloudSyncStatus('synced');
      setCloudLastSync(new Date());

      // Cargar comités de esta conferencia
      try {
        const list = await listarComites();
        setCloudComitesList(list || []);
      } catch {}

      return { success: true, account };
    } catch (err) {
      setCloudSyncStatus('error');
      throw err;
    }
  };

  const desconectarCloud = async () => {
    await cerrarSesionConferencia();
    setCloudAccount(null);
    setIsCloudLinked(false);
    setCloudSignedOutName('');
    setCloudSyncStatus('idle');
    setCloudComitesList([]);
    setCloudActiveComiteName('');
    localStorage.removeItem('openmun_cloud_active_comite');
  };

  const listarComitesCloud = async () => {
    try {
      if (!isCloudLinked && !obtenerCuentaActiva()) return [];
      const list = await listarComites();
      setCloudComitesList(list || []);
      return list || [];
    } catch (err) {
      console.warn('Error al listar los comités de la nube:', err);
      return [];
    }
  };

  const guardarComiteCloud = async (customName) => {
    try {
      setCloudSyncStatus('syncing');
      const finalName = (customName || nombreComite || i18n.t('ui.mainCommittee')).trim();
      const snapshot = generarSnapshotSesion();
      const res = await guardarComite(finalName, snapshot);
      setCloudActiveComiteName(finalName);
      localStorage.setItem('openmun_cloud_active_comite', finalName);
      setCloudSyncStatus('synced');
      setCloudLastSync(new Date());

      // Actualizar lista
      await listarComitesCloud();
      return { success: true, name: finalName, res };
    } catch (err) {
      setCloudSyncStatus('error');
      throw err;
    }
  };

  const cargarComiteCloud = async (comiteId, comiteName) => {
    try {
      setCloudSyncStatus('syncing');
      const data = await cargarComite(comiteId);
      if (!data) throw new Error(t('ui.noDataFoundForThisCommittee'));
      const ok = cargarSesionJSON(data);
      if (ok) {
        if (comiteName) {
          setCloudActiveComiteName(comiteName);
          localStorage.setItem('openmun_cloud_active_comite', comiteName);
        }
        setCloudSyncStatus('synced');
        setCloudLastSync(new Date());
        return true;
      } else {
        setCloudSyncStatus('error');
        throw new Error(t('ui.theCommitteeFileDoesNotContainAValidOpenmunSession'));
      }
    } catch (err) {
      setCloudSyncStatus('error');
      throw err;
    }
  };

  const eliminarComiteCloud = async (comiteId) => {
    try {
      await eliminarComite(comiteId);
      await listarComitesCloud();
      return true;
    } catch (err) {
      throw err;
    }
  };

  // Cargar comités guardados al montar si ya está autenticado
  useEffect(() => {
    if (isCloudLinked) {
      listarComitesCloud();
    }
  }, [isCloudLinked]);

  // La sesión de la nube terminó en el servidor (caducó o se cerró en otro sitio): se deja de guardar
  // y se pide volver a entrar.
  useEffect(() => {
    const ended = (event) => {
      setCloudAccount(null);
      setIsCloudLinked(false);
      setCloudComitesList([]);
      setCloudSignedOutName(event.detail?.name || '');
      setCloudSyncStatus('error');
    };
    window.addEventListener(CLOUD_SIGNED_OUT_EVENT, ended);
    return () => window.removeEventListener(CLOUD_SIGNED_OUT_EVENT, ended);
  }, []);

  // AUTO-GUARDADO CONTINUO EN LA NUBE (Debounce de 2.5s)
  useEffect(() => {
    if (!isCloudLinked || !obtenerCuentaActiva()) return;

    // Saltar el primer ciclo de renderizado para no disparar guardado antes de hidratar
    if (!isInitialCloudSyncRef.current) {
      isInitialCloudSyncRef.current = true;
      return;
    }

    const comiteNameTarget = (cloudActiveComiteName || nombreComite || i18n.t('ui.mainCommittee')).trim();
    if (!comiteNameTarget) return;

    setCloudSyncStatus('syncing');
    const debounceTimer = setTimeout(async () => {
      try {
        const snapshot = generarSnapshotSesion();
        await guardarComite(comiteNameTarget, snapshot);
        setCloudSyncStatus('synced');
        setCloudLastSync(new Date());

        // Actualizar la lista en segundo plano sin interrumpir
        listarComites().then(list => {
          if (list) setCloudComitesList(list);
        }).catch(() => {});
      } catch (err) {
        console.warn('[Autoguardado en la nube]:', err);
        setCloudSyncStatus('error');
      }
    }, 2500);

    return () => clearTimeout(debounceTimer);
  }, [
    paises,
    oradoresCola,
    oradoresCaucus,
    registroIntervenciones,
    mociones,
    historicoMociones,
    caucusActivo,
    votacionSesion,
    agendaSesion,
    nombreComite,
    enmiendasSesion,
    isCloudLinked,
    cloudActiveComiteName,
    generarSnapshotSesion
  ]);

  // 2. CARGAR sesion_activa.json
  const cargarSesionJSON = (rawSesionData, onConfigLoaded) => {
    try {
      const validation = validateSessionJSON(rawSesionData);
      if (!validation.valid) {
        console.warn('Validación de sesión fallida:', validation.message);
        return false;
      }

      const sesionData = validation.data;

      if (sesionData.localStorageSnapshot && typeof sesionData.localStorageSnapshot === 'object') {
        Object.entries(sesionData.localStorageSnapshot).forEach(([key, val]) => {
          if (key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
            if (key.startsWith('openmun_') && !key.includes('__')) {
              if (val !== undefined && val !== null) {
                const stringVal = typeof val === 'string' ? val : JSON.stringify(val);
                localStorage.setItem(key, stringVal);
              }
            }
          }
        });
      }

      const snapshot = sesionData.localStorageSnapshot || {};

      const paisesData = sesionData.paises || snapshot.openmun_paises;
      if (Array.isArray(paisesData)) {
        setPaisesState(paisesData);
        localStorage.setItem('openmun_paises', JSON.stringify(paisesData));
      }

      const oradoresColaData = sesionData.oradoresCola || sesionData.oradoresGSL || snapshot.openmun_oradores;
      if (Array.isArray(oradoresColaData)) {
        setOradoresColaState(oradoresColaData);
        localStorage.setItem('openmun_oradores', JSON.stringify(oradoresColaData));
      }

      const oradoresCaucusData = sesionData.oradoresCaucus || snapshot.openmun_oradores_caucus;
      if (Array.isArray(oradoresCaucusData)) {
        setOradoresCaucusState(oradoresCaucusData);
        localStorage.setItem('openmun_oradores_caucus', JSON.stringify(oradoresCaucusData));
      }

      const intervencionesData = sesionData.registroIntervenciones || sesionData.intervenciones || snapshot.openmun_intervenciones;
      if (Array.isArray(intervencionesData)) {
        setRegistroIntervencionesState(intervencionesData);
        localStorage.setItem('openmun_intervenciones', JSON.stringify(intervencionesData));
      }

      const mocionesData = sesionData.mociones || snapshot.openmun_mociones;
      if (Array.isArray(mocionesData)) {
        setMocionesState(mocionesData);
        localStorage.setItem('openmun_mociones', JSON.stringify(mocionesData));
      }

      const historicoMocionesData = sesionData.historicoMociones || snapshot.openmun_historico_mociones;
      if (Array.isArray(historicoMocionesData)) {
        setHistoricoMocionesState(historicoMocionesData);
        localStorage.setItem('openmun_historico_mociones', JSON.stringify(historicoMocionesData));
      }

      const caucusData = sesionData.caucusActivo || snapshot.openmun_caucus;
      if (caucusData && typeof caucusData === 'object') {
        setCaucusActivoState(caucusData);
        localStorage.setItem('openmun_caucus', JSON.stringify(caucusData));
      }

      const votacionData = sesionData.votacionSesion || snapshot.openmun_votacion;
      if (votacionData && typeof votacionData === 'object') {
        setVotacionSesionState(votacionData);
        localStorage.setItem('openmun_votacion', JSON.stringify(votacionData));
      }

      const agendaData = sesionData.agendaSesion || snapshot.openmun_agenda;
      if (agendaData && typeof agendaData === 'object') {
        setAgendaSesionState(agendaData);
        localStorage.setItem('openmun_agenda', JSON.stringify(agendaData));
      }

      const comiteData = sesionData.nombreComite || sesionData.comision || snapshot.openmun_comite;
      if (typeof comiteData === 'string' && comiteData) {
        setNombreComiteState(comiteData);
        localStorage.setItem('openmun_comite', comiteData);
      }

      // Proyecto de Resolución y Enmiendas
      const rawResData = sesionData.proyectoResolucion || sesionData.enmiendasSesion || sesionData.resolucion || snapshot.openmun_enmiendas;
      let resolucionImportada;
      if (rawResData && typeof rawResData === 'object') {
        const normalizedResolucion = {
          tituloProyecto: rawResData.tituloProyecto || rawResData.titulo || i18n.t('ui.draftResolutionARes791'),
          textoResolucion: rawResData.textoResolucion || rawResData.texto || '',
          articulos: Array.isArray(rawResData.articulos) ? rawResData.articulos : [],
          enmiendas: Array.isArray(rawResData.enmiendas) ? rawResData.enmiendas : []
        };
        setEnmiendasSesionState(normalizedResolucion);
        localStorage.setItem('openmun_enmiendas', JSON.stringify(normalizedResolucion));
        resolucionImportada = normalizedResolucion;
      }

      // Alertas y Eventos de Crisis
      const crisisData = sesionData.eventosCrisis || sesionData.alertasCrisis || sesionData.crisisEventos || sesionData.crisis || snapshot.openmun_crisis_eventos;
      if (Array.isArray(crisisData)) {
        localStorage.setItem('openmun_crisis_eventos', JSON.stringify(crisisData));
      }

      // Reloj de Simulación de Crisis
      const relojData = sesionData.relojCrisis || sesionData.relojSimulacion || sesionData.reloj || snapshot.openmun_crisis_reloj;
      if (relojData && typeof relojData === 'object') {
        localStorage.setItem('openmun_crisis_reloj', JSON.stringify(relojData));
      }

      // Mensajes y Notas (Chairs - Backroom - Delegados)
      const notesData = sesionData.notes || sesionData.openmun_notes || snapshot.openmun_notes;
      if (Array.isArray(notesData)) {
        localStorage.setItem('openmun_notes', JSON.stringify(notesData));
      }

      // Notas de oradores estructuradas
      const notasOradoresData = sesionData.notasOradores || sesionData.openmun_notas_oradores || snapshot.openmun_notas_oradores;
      if (Array.isArray(notasOradoresData)) {
        setNotasOradoresState(notasOradoresData);
        localStorage.setItem('openmun_notas_oradores', JSON.stringify(notasOradoresData));
      }

      // Ajustes de Histórico (discursos, preguntas, tiempo)
      const ajustesData = sesionData.ajustesHistorico || snapshot.openmun_ajustes_historico;
      if (ajustesData && typeof ajustesData === 'object') {
        if (ajustesData.discursosExtra) {
          localStorage.setItem('openmun_historico_discursos_extra', JSON.stringify(ajustesData.discursosExtra));
        }
        if (ajustesData.preguntasExtra) {
          localStorage.setItem('openmun_historico_preguntas_extra', JSON.stringify(ajustesData.preguntasExtra));
        }
        if (ajustesData.tiempoExtra) {
          localStorage.setItem('openmun_historico_tiempo_extra', JSON.stringify(ajustesData.tiempoExtra));
        }
      }

      // Ajustes de Sala P2P / WebSocket
      const roomSettingsData = sesionData.roomSettings || sesionData.openmun_room_settings || snapshot.openmun_room_settings;
      if (roomSettingsData && typeof roomSettingsData === 'object') {
        localStorage.setItem('openmun_room_settings', JSON.stringify(roomSettingsData));
      }

      const configData = sesionData.config || sesionData.openmun_config || snapshot.openmun_config;
      if (configData) {
        try {
          const parsedConfig = typeof configData === 'string' ? JSON.parse(configData) : configData;
          if (parsedConfig && typeof parsedConfig === 'object' && !Array.isArray(parsedConfig)) {
            localStorage.setItem('openmun_config', JSON.stringify(parsedConfig));
            if (typeof onConfigLoaded === 'function') {
              onConfigLoaded(parsedConfig);
            }
          }
        } catch (e) {
          console.warn('Configuración omitida por formato no válido:', e);
        }
      }

      Object.keys(sesionData).forEach(key => {
        if (key !== '__proto__' && key !== 'constructor' && key !== 'prototype') {
          if (key.startsWith('openmun_') && !key.includes('__')) {
            const val = sesionData[key];
            localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
          }
        }
      });

      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('openmun_crisis_update', { 
        detail: { eventos: crisisData, reloj: relojData } 
      }));
      window.dispatchEvent(new CustomEvent('openmun_session_imported', { detail: sesionData }));

      const importado = {
        nombreComite: typeof comiteData === 'string' && comiteData ? comiteData : undefined,
        paises: paisesData,
        oradoresCola: oradoresColaData,
        oradoresCaucus: oradoresCaucusData,
        registroIntervenciones: intervencionesData,
        mociones: mocionesData,
        historicoMociones: historicoMocionesData,
        caucusActivo: caucusData,
        votacionSesion: votacionData,
        agendaSesion: agendaData,
        enmiendasSesion: resolucionImportada,
        roomSettings: roomSettingsData
      };
      publicarEstadoComite(Object.fromEntries(Object.entries(importado).filter(([, valor]) => valor !== undefined && valor !== null)));

      return true;
    } catch (err) {
      console.error('Error al cargar la sesión JSON:', err);
      return false;
    }
  };

  // VACIAR / BORRAR TODOS LOS DATOS LOCALES DE LA SESIÓN
  const borrarDatosLocales = useCallback(() => {
    setPaisesState(PAISES_INICIALES);
    setOradoresColaState([]);
    setOradoresCaucusState([]);
    setRegistroIntervencionesState([]);
    setNotasOradoresState([]);
    setMocionesState([]);
    setHistoricoMocionesState([]);
    setCaucusActivoState({
      activo: false,
      proponente: '',
      posicionProponente: 'Primero',
      tipo: 'Caucus Moderado',
      varianteConsulta: '',
      tema: '',
      tiempoTotal: 600,
      tiempoOrador: 45
    });
    setVotacionSesionState({
      asunto: i18n.t('ui.draftResolutionMotion'),
      tipoVotacion: 'procedural',
      tipoMayoria: 'simple',
      aplicarVeto: true,
      votos: {}
    });
    setAgendaSesionState({
      establecida: false,
      temaActual: '',
      temasPropuestos: []
    });
    setNombreComiteState('');
    setEnmiendasSesionState({
      tituloProyecto: i18n.t('ui.draftResolutionARes791'),
      textoResolucion: '',
      articulos: [],
      enmiendas: []
    });
    setTipoSesionState('formal');
    setRelojGSLState({ segundosRestantes: 60, tiempoInicial: 60, corriendo: false });
    setYieldEvento(null);

    // 1. Limpiar estado de la cuenta de la nube
    cerrarSesionConferencia().catch((e) => {
      console.warn('Error cerrando sesión de conferencia en nube:', e);
    });
    setCloudAccount(null);
    setIsCloudLinked(false);
    setCloudSignedOutName('');
    setCloudSyncStatus('idle');
    setCloudComitesList([]);
    setCloudActiveComiteName('');

    // 2. Limpiar sesión activa y almacenamiento de conferencias
    try {
      conferenceService.limpiarSesionActiva();
    } catch (e) {
      console.warn('Error limpiando sesión activa de conferencia:', e);
    }

    // 3. Limpiar claves de almacenamiento registradas
    const keysToRemove = SESSION_STORAGE_KEYS;
    keysToRemove.forEach(k => {
      try {
        localStorage.removeItem(k);
      } catch (e) {
        console.warn('Error eliminando clave de localStorage:', k, e);
      }
    });

    // 4. Con el servidor: cerrar las sesiones de este navegador y olvidar las claves de salas rápidas.
    if (luaxAccess) {
      try { luaxAccess.clear(); } catch { /* ya sin sesiones */ }
      olvidarSalasRapidas();
      try { localStorage.removeItem('openmun_sala_en_vivo'); } catch { /* nada que borrar */ }
    }

    // 5. Limpiar cualquier clave dinámica de conferencias, comités o tokens
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        Object.keys(localStorage).forEach(k => {
          if (
            k.startsWith('openmun_conf_') ||
            k.startsWith('openmun_comite_') ||
            k.startsWith('openmun_cloud_')
          ) {
            localStorage.removeItem(k);
          }
        });
      } catch (e) {}
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('openmun_crisis_update', { 
        detail: { eventos: [], reloj: { dia: 1, hora: 9, minutos: 0, activo: false } } 
      }));
      window.dispatchEvent(new CustomEvent('openmun_session_cleared'));
      window.dispatchEvent(new CustomEvent('openmun_conference_cleared'));
    }
    emitirAccion('RESET_SESSION', {});
  }, [emitirAccion]);

  const contextValue = useMemo(() => ({
    tipoSesion,
    cambiarTipoSesion,
    paises,
    setPaises,
    cambiarEstatusPais,
    actualizarPais,
    eliminarPais,
    resetearAsistencia,
    toggleVetoPais,
    ordenarPaisesAlfabetico,
    reordenarPaises,
    oradoresCola,
    agregarOrador,
    removerOrador,
    moverOrador,
    vaciarOradoresGSL,
    ordenarOradoresGSLAlfabetico,
    reordenarOradoresGSL,
    cederTiempo,
    oradoresCaucus,
    agregarOradorCaucus,
    removerOradorCaucus,
    avanzarOradorCaucus,
    vaciarOradoresDebate,
    ordenarOradoresDebateAlfabetico,
    reordenarOradoresDebate,
    moverOradorCaucus,
    registroIntervenciones,
    registrarIntervencion,
    notasOradores,
    setNotasOradores: setNotasOradoresState,
    iniciarActividadDebate,
    registrarActividadDebate,
    descargarSesionJSON,
    cargarSesionJSON,
    borrarDatosLocales,
    mociones,
    historicoMociones,
    agregarMocion,
    votarMocion,
    eliminarMocion,
    activarMocion,
    reordenarMociones,
    ordenarMocionesDisruptividad,
    caucusActivo,
    setCaucusActivo,
    relojGSLState,
    actualizarRelojGSL,
    relojDebateState,
    controlarRelojDebate,
    pasarSiguienteOrador,
    yieldEvento,
    votacionSesion,
    registrarVotoPais,
    configurarVotacion,
    resetearVotacion,
    estadoFinVotacion,
    dispararCelebracionVoto,
    enmiendasSesion,
    setEnmiendasSesion,
    guardarResolucionEnmiendas,
    agregarEnmiendaResolucion,
    resolverEnmiendaResolucion,
    eliminarEnmiendaResolucion,
    editarArticulo,
    eliminarArticulo,
    agregarArticulo,
    aceptarPropuestaEnmienda,
    agregarPais,
    agendaSesion,
    establecerAgenda,
    cambiarTemaActual,
    siguienteTemaAgenda,
    irASiguienteTema,
    nombreComite,
    setNombreComite,
    establecerEstadoComiteCompleto,
    ejecutarAccion,
    aplicarEstadoExterno,
    generarSnapshotSesion,
    // Guardado en la nube
    cloudAccount,
    isCloudLinked,
    cloudSignedOutName,
    cloudSyncStatus,
    cloudComitesList,
    cloudLastSync,
    cloudActiveComiteName,
    conectarCloud,
    desconectarCloud,
    listarComitesCloud,
    guardarComiteCloud,
    cargarComiteCloud,
    eliminarComiteCloud
  }), [
    tipoSesion,
    cambiarTipoSesion,
    paises,
    setPaises,
    cambiarEstatusPais,
    actualizarPais,
    eliminarPais,
    resetearAsistencia,
    toggleVetoPais,
    ordenarPaisesAlfabetico,
    reordenarPaises,
    oradoresCola,
    agregarOrador,
    removerOrador,
    moverOrador,
    vaciarOradoresGSL,
    ordenarOradoresGSLAlfabetico,
    reordenarOradoresGSL,
    cederTiempo,
    oradoresCaucus,
    agregarOradorCaucus,
    removerOradorCaucus,
    avanzarOradorCaucus,
    vaciarOradoresDebate,
    ordenarOradoresDebateAlfabetico,
    reordenarOradoresDebate,
    moverOradorCaucus,
    registroIntervenciones,
    registrarIntervencion,
    notasOradores,
    setNotasOradoresState,
    iniciarActividadDebate,
    registrarActividadDebate,
    descargarSesionJSON,
    cargarSesionJSON,
    borrarDatosLocales,
    mociones,
    historicoMociones,
    agregarMocion,
    votarMocion,
    eliminarMocion,
    activarMocion,
    reordenarMociones,
    ordenarMocionesDisruptividad,
    caucusActivo,
    setCaucusActivo,
    relojGSLState,
    actualizarRelojGSL,
    relojDebateState,
    controlarRelojDebate,
    pasarSiguienteOrador,
    yieldEvento,
    votacionSesion,
    registrarVotoPais,
    configurarVotacion,
    resetearVotacion,
    estadoFinVotacion,
    dispararCelebracionVoto,
    enmiendasSesion,
    setEnmiendasSesion,
    guardarResolucionEnmiendas,
    agregarEnmiendaResolucion,
    resolverEnmiendaResolucion,
    eliminarEnmiendaResolucion,
    editarArticulo,
    eliminarArticulo,
    agregarArticulo,
    aceptarPropuestaEnmienda,
    agregarPais,
    agendaSesion,
    establecerAgenda,
    cambiarTemaActual,
    siguienteTemaAgenda,
    irASiguienteTema,
    nombreComite,
    setNombreComite,
    establecerEstadoComiteCompleto,
    ejecutarAccion,
    aplicarEstadoExterno,
    generarSnapshotSesion,
    cloudAccount,
    isCloudLinked,
    cloudSignedOutName,
    cloudSyncStatus,
    cloudComitesList,
    cloudLastSync,
    cloudActiveComiteName,
    conectarCloud,
    desconectarCloud,
    listarComitesCloud,
    guardarComiteCloud,
    cargarComiteCloud,
    eliminarComiteCloud
  ]);

  return (
    <SessionContext.Provider value={contextValue}>
      {children}
      {gavelRunId > 0 && (
        <GavelAnimation
          key={`gavel-${gavelRunId}`}
          onComplete={() => setGavelRunId(0)}
        />
      )}
      {confettiRunId > 0 && (
        <ConfettiAnimation
          key={`confetti-${confettiRunId}`}
          onComplete={() => setConfettiRunId(0)}
        />
      )}
      <NewDebateSessionModal
        isOpen={confirmarSesion}
        onDecision={nueva => confirmarSesionRef.current?.resolve(nueva)}
      />
    </SessionContext.Provider>
  );
};

export const useSession = () => {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error(i18n.t('ui.usesessionMustBeUsedWithinASessionprovider'));
  }
  return context;
};
