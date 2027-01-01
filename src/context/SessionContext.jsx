import i18n from '../languages/index.js';
import { useTranslation } from 'react-i18next';
import { normalizarSesionesDebate, necesitaConfirmarSesion, fechaRegistro } from '../utils/debateSessions';
import NewDebateSessionModal from '../components/modals/NewDebateSessionModal';
import GavelAnimation from '../components/common/GavelAnimation';
import ConfettiAnimation from '../components/common/ConfettiAnimation';
import React, { createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { conferenceService } from '../services/conferenceService';
import {
  registrarConferencia,
  loginConferencia,
  cerrarSesionConferencia,
  listarComites,
  cargarComite,
  eliminarComite,
  obtenerCuentaActiva,
  obtenerCuentaSinSesion,
  idUltimaCuenta,
  CLOUD_SIGNED_OUT_EVENT
} from '../services/cloudService';
import { apuntarCopia, guardarCopia, olvidarCopias } from '../services/copiasNube';
import { validateSessionJSON, normalizarDatosComite, SESSION_STORAGE_KEYS } from '../utils/sessionValidator';
import { guardar, olvidarComiteAnterior } from '../utils/almacen';
import { getFlagEmoji } from '../utils/flags';
import { parsearResolucion, etiquetasResolucion } from '../utils/resolutionUtils';
import { normalizarAjustes, reduceDebate, RELOJ_INICIAL, resultadoVotacion, SESSION_ACTIONS, turnoDe, VOTACION_INICIAL } from '../../backend/luax/src/shared/debate.mjs';
import { luaxAccess } from '../services/luaxAccess';
import { olvidarSalasRapidas, salaRapida, recordarSalaRapida } from '../services/luaxRealtime';
import liveRoom from '../services/liveRoom';
import { canalLocal } from '../services/canalLocal';
import { historial } from '../services/historial';
import { normalizarCamara } from '../../backend/luax/src/shared/camara.mjs';
import { esAccionPuntuacion, normalizarPuntuacion } from '../../backend/luax/src/shared/puntuacion.mjs';
import { copiaDe, olvidarCola, olvidarCopia } from '../services/colaPuntuacion';
import { CLAVE_ASIENTO, usePuntuador } from '../hooks/usePuntuador';
import { llamarEnPase } from '../hooks/usePaseAsistencia';

// Esta Mesa está en la sala en vivo de su comité: el servidor guarda cada cambio.
const mesaEnSala = () => liveRoom.isChair && Boolean(liveRoom.socket);

const SessionContext = createContext();

const PAISES_INICIALES = [];

// En Online, el servidor es el único canal: cada pestaña habla con él. En Local, las pestañas de la Mesa
// en este navegador se ponen de acuerdo entre ellas (services/canalLocal.js).

// Claves del estado de debate que aplican las reglas compartidas con el servidor (reduceDebate).
const CLAVES_DEBATE = ['tipoSesion', 'paises', 'oradoresCola', 'oradoresCaucus', 'registroIntervenciones', 'mociones',
  'historicoMociones', 'caucusActivo', 'votacionSesion', 'agendaSesion', 'nombreComite', 'enmiendasSesion', 'relojDebateState',
  // Solo de la Mesa y la organización: el servidor no se las envía a nadie más.
  'puntuacion', 'historicoEnmiendas', 'historicoVotaciones', 'ajustesHistorico', 'camara'];
const CAMPOS_RELOJ = ['modo', 'corriendo', 'segundosRestantes', 'tiempoInicial', 'tiempoTotalSeg', 'tiempoTotalInicial',
  'tiempoOradorSeg', 'limiteOradorSeg', 'ajusteGSL', 'ajusteOrador'];
// El mismo reloj, con el punto de partida a menos de 1,5 s (la confirmación del servidor de un cambio propio).
const mismoReloj = (a, b) => Boolean(a && b) && CAMPOS_RELOJ.every(campo => (a[campo] ?? 0) === (b[campo] ?? 0)) &&
  (!b.corriendo || Math.abs((a.timestamp || 0) - (b.timestamp || 0)) < 1500);
// Un reloj guardado sigue donde iba, salvo uno que se quedó corriendo en una sesión anterior.
const relojGuardado = (valor) => {
  if (!valor || typeof valor !== 'object') return RELOJ_INICIAL;
  const reloj = { ...RELOJ_INICIAL, ...valor };
  return reloj.corriendo && !(Date.now() - reloj.timestamp < 6 * 3600000) ? { ...reloj, corriendo: false } : reloj;
};
// Guarda un valor en este navegador cuando cambia. Sin espacio o sin permiso (modo privado) la sesión
// sigue funcionando; solo no se recupera al recargar.
// oculto: ref; mientras valga true no se escribe (ver ocultaRef).
const useGuardado = (clave, valor, oculto) => {
  useEffect(() => {
    if (oculto?.current) return;
    guardar(clave, valor);
  }, [clave, valor, oculto]);
};
// Una pestaña de Staff, Backroom o delegación abierta en el navegador de la Mesa comparte su
// almacenamiento: la puntuación no se lee en ella ni se guarda desde ella.
const vistaDeMesa = () => !['staff', 'backroom', 'delegate', 'join'].includes(new URLSearchParams(window.location.search).get('mode'));
const listaGuardada = clave => {
  try {
    const guardado = JSON.parse(localStorage.getItem(clave));
    return Array.isArray(guardado) ? guardado : [];
  } catch { return []; }
};
const enmiendasGuardadas = () => listaGuardada('openmun_historico_enmiendas');
const votacionesGuardadas = () => listaGuardada('openmun_historico_votaciones');
// El modo del comité (formal, votación, receso…) también va en su ficha de la conferencia.
function avisarTipoSesion(tipo) {
  guardar('openmun_tipo_sesion', tipo);
  const comiteId = localStorage.getItem('openmun_current_comite_id');
  if (localStorage.getItem('openmun_mesa_activa') !== 'true' || !comiteId) return;
  conferenceService.actualizarEstadoComite(comiteId, { tipo_sesion: tipo }).catch(err => {
    console.warn('Error al sincronizar tipo_sesion con servidor:', err);
  });
}
// La votación con la que empieza un comité: las reglas son las mismas que pone el servidor.
const votacionInicial = () => ({ asunto: i18n.t('ui.draftResolutionMotion'), ...VOTACION_INICIAL, votos: {} });
// Lo que hace falta para que una enmienda entre en el texto: las etiquetas en el idioma de la Mesa y, si la
// resolución aún no está separada en cláusulas, las que tiene.
const datosParaEnmendar = ({ articulos, textoResolucion } = {}) => ({
  etiquetas: etiquetasResolucion(),
  ...(!(Array.isArray(articulos) && articulos.length > 0) && textoResolucion && { articulosBase: parsearResolucion(textoResolucion) })
});
const puntuacionGuardada = () => {
  try { return normalizarPuntuacion(JSON.parse(localStorage.getItem('openmun_puntuacion'))); } catch { return null; }
};
// Correcciones a mano del Histórico, por tipo: su clave en este navegador.
const CLAVES_AJUSTES = { discursosExtra: 'openmun_historico_discursos_extra', preguntasExtra: 'openmun_historico_preguntas_extra', tiempoExtra: 'openmun_historico_tiempo_extra' };
const SIN_AJUSTES = Object.freeze({});
// leer(clave): el valor guardado de una de ellas, ya leído o como texto.
const ajustesDe = leer => normalizarAjustes(Object.fromEntries(Object.entries(CLAVES_AJUSTES).map(([tipo, clave]) => {
  try {
    const valor = leer(clave);
    return [tipo, typeof valor === 'string' ? JSON.parse(valor) : valor];
  } catch { return [tipo, null]; }
})));
const ajustesGuardados = () => ajustesDe(clave => localStorage.getItem(clave));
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

  // Enmiendas que ya no están en el controlador porque se abrió otro borrador (la puntuación las cuenta).
  const ocultaRef = useRef(null);
  if (ocultaRef.current === null) ocultaRef.current = !vistaDeMesa();
  const [historicoEnmiendas, setHistoricoEnmiendasState] = useState(() => (vistaDeMesa() ? enmiendasGuardadas() : []));
  // Votaciones terminadas, con su resultado y quién votó qué. Solo de la Mesa y la organización.
  const [historicoVotaciones, setHistoricoVotacionesState] = useState(() => (vistaDeMesa() ? votacionesGuardadas() : []));

  // Correcciones a mano del Histórico de delegaciones: del comité, como el registro que corrigen.
  const [ajustesHistorico, setAjustesHistoricoState] = useState(() => (vistaDeMesa() ? ajustesGuardados() : SIN_AJUSTES));

  // Puntuación de las delegaciones (docs/PUNTUACION.md). null: este comité aún no ha puntuado nada.
  const [puntuacion, setPuntuacionState] = useState(() => (vistaDeMesa() ? puntuacionGuardada() : null));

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
    const saved = localStorage.getItem('openmun_votacion');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch { /* ignore */ }
    }
    return votacionInicial();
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

  // Las reglas de un parlamento o de una crisis de personajes; null en un comité de la ONU.
  const [camara, setCamaraState] = useState(() => {
    try { return normalizarCamara(JSON.parse(localStorage.getItem('openmun_camara'))); } catch { return null; }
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

  // El reloj del debate es un punto de partida (valores y hora): relojEn() dice cuánto queda.
  const [relojDebateState, setRelojDebateState] = useState(() => {
    try {
      return relojGuardado(JSON.parse(localStorage.getItem('openmun_reloj_debate')));
    } catch { return RELOJ_INICIAL; }
  });

  // Guardado en la nube (servidor de OpenMUN)
  const [cloudAccount, setCloudAccount] = useState(() => obtenerCuentaActiva());
  const [isCloudLinked, setIsCloudLinked] = useState(() => Boolean(obtenerCuentaActiva()));
  // Cuenta cuya sesión terminó sin cerrarla aquí (caducó, o venía de Supabase): ya no se guarda y hay
  // que volver a entrar. Se muestra como error para que nadie crea que sigue guardando.
  const [cloudSignedOutName, setCloudSignedOutName] = useState(() => obtenerCuentaActiva() ? '' : obtenerCuentaSinSesion());
  const [cloudSyncStatus, setCloudSyncStatus] = useState(() => !obtenerCuentaActiva() && obtenerCuentaSinSesion() ? 'error' : 'idle'); // 'idle' | 'syncing' | 'synced' | 'error' | 'conflict'
  const [cloudComitesList, setCloudComitesList] = useState([]);
  const [cloudLastSync, setCloudLastSync] = useState(null);
  const [cloudActiveComiteName, setCloudActiveComiteName] = useState(() => {
    return (typeof window !== 'undefined' ? localStorage.getItem('openmun_cloud_active_comite') : '') || '';
  });
  // Nombre de una copia que ya existe y no es de esta sesión: con ese nombre no se guarda hasta que la Mesa elija.
  const [cloudConflicto, setCloudConflicto] = useState('');
  const debateAlAbrirRef = useRef(null); // el debate que había al empezar a mirar los cambios para la nube
  // Lo que devolvió el último envío al servidor de una sesión cargada (true, null o el error).
  const ultimaPublicacionRef = useRef(null);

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
    relojDebateState,
    puntuacion,
    historicoEnmiendas,
    historicoVotaciones,
    ajustesHistorico,
    camara
  });

  // Otra sesión en pantalla (importada o vaciada): al pintarse, las demás pestañas de la Mesa la reciben.
  const reemplazoRef = useRef(false);

  // Al terminar de pintar, no después: con useEffect, una acción hecha entre medias (dos ticks seguidos) partía
  // de un estado anterior y la primera se perdía.
  useLayoutEffect(() => {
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
      relojDebateState,
      puntuacion,
      historicoEnmiendas,
      historicoVotaciones,
      ajustesHistorico,
      camara
    };
    if (reemplazoRef.current) {
      reemplazoRef.current = false;
      canalLocal.reemplazo(debateDe(stateRef.current));
    }
  }, [tipoSesion, paises, oradoresCola, oradoresCaucus, registroIntervenciones, mociones, historicoMociones, caucusActivo, votacionSesion, agendaSesion, nombreComite, enmiendasSesion, notasOradores, relojDebateState, puntuacion, historicoEnmiendas, historicoVotaciones, ajustesHistorico, camara]);

  // PERSISTENCIA EN LOCALSTORAGE: cada parte se guarda cuando cambia ella, no con cada cambio de otra.
  useGuardado('openmun_tipo_sesion', tipoSesion);
  useGuardado('openmun_paises', paises);
  useGuardado('openmun_oradores', oradoresCola);
  useGuardado('openmun_oradores_caucus', oradoresCaucus);
  useGuardado('openmun_intervenciones', registroIntervenciones);
  useGuardado('openmun_mociones', mociones);
  useGuardado('openmun_historico_mociones', historicoMociones);
  useGuardado('openmun_caucus', caucusActivo);
  useGuardado('openmun_votacion', votacionSesion);
  useGuardado('openmun_agenda', agendaSesion);
  useGuardado('openmun_comite', nombreComite);
  useGuardado('openmun_camara', camara);
  useGuardado('openmun_enmiendas', enmiendasSesion);
  useGuardado('openmun_reloj_debate', relojDebateState);
  useGuardado('openmun_puntuacion', puntuacion, ocultaRef);
  useGuardado('openmun_historico_enmiendas', historicoEnmiendas, ocultaRef);
  useGuardado('openmun_historico_votaciones', historicoVotaciones, ocultaRef);
  useGuardado(CLAVES_AJUSTES.discursosExtra, ajustesHistorico.discursosExtra ?? SIN_AJUSTES, ocultaRef);
  useGuardado(CLAVES_AJUSTES.preguntasExtra, ajustesHistorico.preguntasExtra ?? SIN_AJUSTES, ocultaRef);
  useGuardado(CLAVES_AJUSTES.tiempoExtra, ajustesHistorico.tiempoExtra ?? SIN_AJUSTES, ocultaRef);
  useEffect(() => { localStorage.removeItem('sesion_activa.json'); }, []); // copia de todo lo anterior que ya nadie lee

  // Cada acción del debate hecha aquí va a la sala en vivo (LiveRoomContext la envía al servidor,
  // que la aplica para todos). Sin sala en vivo, se queda en este navegador.
  const emitirAccion = useCallback((accion, payload, id) => {
    window.dispatchEvent(new CustomEvent('openmun_session_action', {
      detail: { action: accion, payload, id, timestamp: Date.now() }
    }));
  }, []);

  // ESTADO DEL DEBATE: el servidor aplica cada cambio con las mismas reglas (reduceDebate). Esta
  // copia lo muestra al instante y se corrige con lo que el servidor confirma.
  const servidorActivoRef = useRef(false);
  const ultimoServidorRef = useRef(null);
  const pendientesRef = useRef([]);
  // Lo que hay en pantalla deja de ser la copia del comité del servidor: lo que esperaba respuesta era de
  // él, y no se suma a lo siguiente. Lo puntuado sin enviar sigue guardado para cuando se vuelva a su sala.
  const soltarServidor = useCallback(() => {
    servidorActivoRef.current = false;
    ultimoServidorRef.current = null;
    pendientesRef.current = [];
    reemplazoRef.current = true;
    historial.vaciar();
    olvidarCopia();
  }, []);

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
      relojDebateState: setRelojDebateState,
      puntuacion: setPuntuacionState,
      historicoEnmiendas: setHistoricoEnmiendasState,
      historicoVotaciones: setHistoricoVotacionesState,
      ajustesHistorico: setAjustesHistoricoState,
      camara: setCamaraState
    };
    for (const [clave, setter] of Object.entries(setters)) {
      if (siguiente[clave] !== undefined && siguiente[clave] !== actual[clave]) {
        actual[clave] = siguiente[clave];
        setter(siguiente[clave]);
      }
    }
  }, []);

  // Lo que cambió mientras mandaba otra pestaña, o antes de saberse cuál (el navegador tarda un instante en
  // decirlo), no fue a la nube desde aquí: al pasar a mandar esta, se guarda.
  const sinGuardarEnNubeRef = useRef(false);
  const [vezQueOrdena, setVezQueOrdena] = useState(0);
  useEffect(() => canalLocal.conectar({ leer: () => debateDe(stateRef.current), mostrar: aplicarDebate,
    alOrdenar: () => { if (sinGuardarEnNubeRef.current) setVezQueOrdena(vez => vez + 1); } }), [aplicarDebate]);

  // Aplica una acción aquí y, si emitir, la envía a la sala en vivo.
  const despachar = useCallback((type, payload = {}, emitir = true) => {
    const accion = { type, payload, id: nuevoIdAccion(), at: Date.now() };
    const previo = debateDe(stateRef.current);
    const siguiente = reduceDebate(previo, accion);
    if (emitir) historial.apuntar(accion, previo, siguiente);
    if (siguiente !== previo) aplicarDebate(siguiente);
    if (emitir) {
      if (servidorActivoRef.current && liveRoom.socket) {
        // Esperan todas, aunque se hagan cientos sin conexión: ninguna deja de verse.
        pendientesRef.current = [...pendientesRef.current, accion];
      }
      emitirAccion(type, payload, accion.id);
      canalLocal.accion(accion, previo, siguiente);
    }
    return siguiente;
  }, [aplicarDebate, emitirAccion]);

  // Deshacer y rehacer: devuelven qué fue, o null si no hay nada. En una sala, el servidor lo calcula con su
  // copia: solo se le dice qué acciones son.
  const revertir = useCallback((payload) => {
    const accion = { type: 'deshacer', payload, id: nuevoIdAccion(), at: Date.now() };
    const previo = debateDe(stateRef.current);
    const siguiente = reduceDebate(previo, accion);
    if (siguiente !== previo) {
      aplicarDebate(siguiente);
      if (servidorActivoRef.current && liveRoom.socket) pendientesRef.current = [...pendientesRef.current, accion];
      emitirAccion('deshacer', { acciones: payload.acciones }, accion.id);
      canalLocal.accion(accion, previo, siguiente);
    }
    return { accion, previo, siguiente };
  }, [aplicarDebate, emitirAccion]);
  const deshacer = useCallback(() => historial.deshacer(revertir), [revertir]);
  const rehacer = useCallback(() => historial.rehacer(revertir), [revertir]);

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

  // La Mesa abre otra sesión a mano. La última actividad se queda como estaba: así el primer cronómetro
  // sabe que esta sesión está sin estrenar y no pregunta, aunque se abriera antes de una pausa larga.
  const iniciarSesionDebate = useCallback(() => {
    const { sesionesDebate, ultimaActividadDebate } = stateRef.current.agendaSesion;
    actualizarSesionesDebate([...normalizarSesionesDebate(sesionesDebate), Date.now()], ultimaActividadDebate);
  }, [actualizarSesionesDebate]);

  const iniciarActividadDebate = useCallback(async () => {
    if (confirmarSesionRef.current) return confirmarSesionRef.current.promise;
    const agenda = stateRef.current.agendaSesion;
    const sesiones = normalizarSesionesDebate(agenda.sesionesDebate);
    const ultimaActividad = agenda.ultimaActividadDebate ?? stateRef.current.registroIntervenciones.reduce(
      (ultima, i) => Math.max(ultima, fechaRegistro(i) || 0), 0);
    let nueva = sesiones.length === 0;
    if (ultimaActividad > 0 && necesitaConfirmarSesion(ultimaActividad, Date.now(), sesiones.at(-1))) {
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
    if (localStorage.getItem('openmun_mesa_activa') !== 'true') return null;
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
    soltarServidor();
    ocultaRef.current = false;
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
      puntuacion: nuevaPuntuacion,
      historicoEnmiendas: nuevoHistoricoEnmiendas,
      historicoVotaciones: nuevoHistoricoVotaciones,
      notes,
      notasOradores: nuevasNotasOradores,
      ajustesHistorico: nuevosAjustes,
      camara: nuevaCamara,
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
    setHistoricoEnmiendasState(nuevoHistoricoEnmiendas);
    setHistoricoVotacionesState(nuevoHistoricoVotaciones);
    setPuntuacionState(nuevaPuntuacion);
    setAjustesHistoricoState(normalizarAjustes(nuevosAjustes));
    setCamaraState(nuevaCamara);
    setCaucusActivoState(nuevoCaucus);
    setTipoSesionState(nuevoTipo);
    setRelojDebateState(relojGuardado(datosComite?.relojDebateState)); // el reloj de la sesión anterior no sigue en esta
    setVotacionSesionState(nuevaVotacion || votacionInicial());
    setEnmiendasSesionState(nuevasEnmiendas || {
      tituloProyecto: i18n.t('ui.draftResolutionARes791'),
      textoResolucion: '',
      articulos: [],
      enmiendas: []
    });

    // Otro comité en pantalla: el autoguardado de la nube no escribe sobre el que estaba abierto.
    setCloudActiveComiteName('');

    // Persistir claves en localStorage para mantener sincronía inmediata
    try {
      localStorage.removeItem('openmun_cloud_active_comite');
      localStorage.setItem('openmun_comite', comision);
      localStorage.setItem('openmun_paises', JSON.stringify(nuevosPaises));
      localStorage.setItem('openmun_agenda', JSON.stringify(nuevaAgenda));
      localStorage.setItem('openmun_oradores', JSON.stringify(nuevosOradores));
      localStorage.setItem('openmun_oradores_caucus', JSON.stringify(nuevosCaucus));
      localStorage.setItem('openmun_intervenciones', JSON.stringify(nuevasIntervenciones));
      localStorage.setItem('openmun_mociones', JSON.stringify(nuevasMociones));
      localStorage.setItem('openmun_historico_mociones', JSON.stringify(nuevoHistorico));
      localStorage.setItem('openmun_historico_enmiendas', JSON.stringify(nuevoHistoricoEnmiendas));
      localStorage.setItem('openmun_puntuacion', JSON.stringify(nuevaPuntuacion));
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
  }, [publicarEstadoComite, soltarServidor]);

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

        const { discursosExtra = {} } = stateRef.current.ajustesHistorico;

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
          ajustesHistorico: stateRef.current.ajustesHistorico,
          camara: stateRef.current.camara
        };

        // Guardar snapshot local indexado por id de comité
        guardar(`openmun_comite_data_${comiteId}`, sesionData);

        // El debate (listas, votos, mociones, registro de intervenciones) lo guarda el servidor al
        // aplicar cada cambio: la copia periódica lleva solo lo que el servidor no conoce de la Mesa.
        // Una pestaña desfasada no puede así pisar la sala.
        await conferenceService.actualizarComite(comiteId, {
          tipo_sesion: currentTipo,
          topico_actual: currentAgenda.temaActual || '',
          datos_json: { notasOradores: sesionData.notasOradores },
          backupOnly: true
        });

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
    // Un comité que aún no ha puntuado llega sin estas claves: decirlo permite que un tick rechazado
    // deje de verse. A quien no es Mesa nunca le llegan.
    if (meta?.servidor && liveRoom.esDeMesa) estadoRecibido = { puntuacion: null, historicoEnmiendas: [], historicoVotaciones: [], ajustesHistorico: SIN_AJUSTES, ...estadoRecibido };
    // Lo mismo con las reglas de la cámara, que solo tienen algunos comités, y para todos los roles.
    if (meta?.servidor) estadoRecibido = { camara: null, ...estadoRecibido };
    let nuevoEstado = estadoRecibido;
    if (meta?.servidor && liveRoom.isChair) {
      ocultaRef.current = false;
      copiaDe(liveRoom.roomId, liveRoom.evaluador?.id ?? null);
    } else if (meta?.servidor && liveRoom.esDeMesa) {
      // «Mesa privada» en otro dispositivo: ve la puntuación y puntúa, pero este navegador no la guarda.
      ocultaRef.current = true;
    } else if (meta?.servidor && !ocultaRef.current) {
      // Este navegador entra con otro rol: lo que la Mesa puntuó aquí sigue guardado, pero no a la vista.
      ocultaRef.current = true;
      estadoRecibido = { ...estadoRecibido, puntuacion: null, historicoEnmiendas: [], historicoVotaciones: [], ajustesHistorico: SIN_AJUSTES };
      nuevoEstado = estadoRecibido;
    }
    if (meta?.servidor) {
      servidorActivoRef.current = true;
      ultimoServidorRef.current = estadoRecibido;
      const confirmadas = new Set(meta.applied || []);
      // Siguen a la vista hasta que el servidor las confirma o las rechaza, también tras un corte: repetir
      // una no cambia nada, y luaxRealtime las reenvía en orden.
      pendientesRef.current = pendientesRef.current.filter(accion => !confirmadas.has(accion.id));
      if (!meta.applied && liveRoom.esDeMesa) {
        // Una copia completa (al entrar, tras un corte): se le suma lo hecho en este comité que aún no
        // tiene, también lo de antes de recargar.
        const aqui = new Map(pendientesRef.current.map(accion => [accion.id, accion]));
        pendientesRef.current = (liveRoom.luaxQueue || []).map(({ message: { payload } }) => aqui.get(payload.id) ??
          { type: payload.action, payload: payload.payload, id: payload.id, at: payload.timestamp ?? Date.now() });
      }
    }
    if (servidorActivoRef.current && pendientesRef.current.length) {
      // Lo enviado desde aquí que el servidor aún no confirma sigue visible sobre su estado.
      const rebasado = pendientesRef.current.reduce(reduceDebate, { ...debateDe(stateRef.current), ...estadoRecibido });
      nuevoEstado = Object.fromEntries(Object.keys(estadoRecibido).map(clave => [clave, rebasado[clave]]));
    }

    if (nuevoEstado.tipoSesion && typeof nuevoEstado.tipoSesion === 'string') {
      setTipoSesionState(nuevoEstado.tipoSesion);
      stateRef.current.tipoSesion = nuevoEstado.tipoSesion;
      guardar('openmun_tipo_sesion', nuevoEstado.tipoSesion);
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
    if (Array.isArray(nuevoEstado.historicoEnmiendas)) {
      setHistoricoEnmiendasState(nuevoEstado.historicoEnmiendas);
      stateRef.current.historicoEnmiendas = nuevoEstado.historicoEnmiendas;
    }
    if (Array.isArray(nuevoEstado.historicoVotaciones)) {
      setHistoricoVotacionesState(nuevoEstado.historicoVotaciones);
      stateRef.current.historicoVotaciones = nuevoEstado.historicoVotaciones;
    }
    if (nuevoEstado.ajustesHistorico && typeof nuevoEstado.ajustesHistorico === 'object') {
      setAjustesHistoricoState(nuevoEstado.ajustesHistorico);
      stateRef.current.ajustesHistorico = nuevoEstado.ajustesHistorico;
    }
    if (nuevoEstado.puntuacion !== undefined) {
      setPuntuacionState(nuevoEstado.puntuacion);
      stateRef.current.puntuacion = nuevoEstado.puntuacion;
    }
    if (nuevoEstado.camara !== undefined) {
      setCamaraState(nuevoEstado.camara);
      stateRef.current.camara = nuevoEstado.camara;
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
    // El reloj del debate: solo cuando otra Mesa o la Secretaría lo cambió (la confirmación de un
    // cambio propio trae el mismo reloj).
    if (nuevoEstado.relojDebateState && typeof nuevoEstado.relojDebateState === 'object' &&
        !mismoReloj(stateRef.current.relojDebateState, nuevoEstado.relojDebateState)) {
      const r = nuevoEstado.relojDebateState;
      setRelojDebateState(r);
      stateRef.current.relojDebateState = r;
    }
  }, []);

  // ─────────────────────────────────────────────────────────────
  // FUNCIONES DE MUTACIÓN DE ESTADO
  // ─────────────────────────────────────────────────────────────

  // Votación
  // pase: en un pase de lista, a quién le toca después de este voto.
  const registrarVotoPais = useCallback((countryIdentifier, voto, pase) => {
    if (!countryIdentifier) return;
    despachar('registrarVotoPais', { countryIdentifier, voto, ...(pase && { pase }) });
  }, [despachar]);

  const registrarVotos = useCallback((votos, emitir = true) => {
    despachar('registrarVotos', { votos }, emitir);
  }, [despachar]);

  const configurarVotacion = useCallback((ajustes, emitir = true) => {
    despachar('configurarVotacion', { ajustes }, emitir);
  }, [despachar]);

  const resetearVotacion = useCallback((emitir = true) => {
    despachar('resetearVotacion', {}, emitir);
  }, [despachar]);

  const contarManos = useCallback((voto, cambio) => {
    despachar('contarManos', cambio === 'todos' ? { voto, todos: true } : { voto, cambio });
  }, [despachar]);

  // Abrir la votación pone el comité en modo Votando: sale en la pantalla de sala y en los móviles de
  // las delegaciones. Cerrarla apunta el resultado y vuelve al modo de antes.
  const abrirVotacion = useCallback(() => {
    avisarTipoSesion(despachar('abrirVotacion', { asunto: i18n.t('ui.draftResolutionMotion') }).tipoSesion);
  }, [despachar]);

  // Si se votaba una enmienda, el resultado decide la enmienda: se devuelve cómo queda (o null).
  const cerrarVotacion = useCallback(() => {
    const { enmiendasSesion: resolucion, votacionSesion: votacion } = stateRef.current;
    const pendiente = (resolucion?.enmiendas || []).some(e => e.id === votacion?.enmiendaId && e.estado === 'pendiente');
    const siguiente = despachar('cerrarVotacion', pendiente ? datosParaEnmendar(resolucion) : {});
    avisarTipoSesion(siguiente.tipoSesion);
    return pendiente && siguiente.votacionSesion?.cerrada ? siguiente.enmiendasSesion.enmiendas.find(e => e.id === votacion.enmiendaId) : null;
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
    const { finalizada, aprobada } = resultadoVotacion(paises, votacionSesion);
    return { finalizada, aprobada };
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

  // Una plantilla entra de una vez: delegaciones, reglas de la cámara, temas y nombre. Un solo Ctrl+Z la quita.
  const cargarPlantilla = useCallback(plantilla => despachar('cargarPlantilla', plantilla), [despachar]);
  // La cámara propia de la Mesa: sus reglas y sus grupos o personajes, sin perder quién ha llegado ya.
  const configurarCamara = useCallback(cambios => despachar('configurarCamara', cambios), [despachar]);
  const ajustarPersonaje = useCallback((id, cambios) => despachar('ajustarPersonaje', { id, ...cambios }), [despachar]);
  const iniciarFase = useCallback(indice => despachar('iniciarFase', { indice }), [despachar]);
  const cargarTurnos = useCallback(turnos => despachar('cargarTurnos', { turnos }), [despachar]);

  const asignarVotos = useCallback(votos => despachar('asignarVotos', { votos }), [despachar]);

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

  // tipo: 'discursosExtra' | 'preguntasExtra' | 'tiempoExtra' (segundos); clave: día, sesión y delegación.
  const ajustarHistorico = useCallback((tipo, clave, cambio) => {
    despachar('ajustarHistorico', { tipo, clave, cambio });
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

  // Ceder el tiempo. Lo hablado y lo que queda salen del reloj compartido en este momento.
  const cederTiempo = useCallback((tipo, destinoPaisName = '', emitir = true) => {
    const orador = stateRef.current.oradoresCola?.[0];
    if (!orador) return;
    const { tiempoAsignado, tiempoRestante } = turnoDe(stateRef.current.relojDebateState, Date.now(), 'GSL', orador);
    // oradorId: si dos Mesas ceden a la vez, se cede una sola vez.
    despachar('cederTiempo', { tipo, destinoPaisName, segundosRestantes: tiempoRestante, tiempoInicial: tiempoAsignado, oradorId: orador.id }, emitir);
    if (!emitir) return;
    // A la Mesa, el reloj se prepara para el siguiente orador; a otra delegación, sigue corriendo
    // con el tiempo que quedaba. A preguntas, el orador conserva su tiempo.
    if (tipo === 'mesa') controlarRelojRef.current?.('next_speaker', { modo: 'GSL', soloReloj: true });
    else if (tipo === 'delegado' && destinoPaisName) {
      controlarRelojRef.current?.('sync', { modo: 'GSL', segundosRestantes: Math.max(0, tiempoRestante), corriendo: true });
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
    const reloj = () => ({ ...RELOJ_INICIAL, ...stateRef.current.relojDebateState });
    // Sin modo, la orden es para el reloj que corre o, si no corre ninguno, el del debate en curso.
    const modo = payload.modo || (reloj().corriendo ? reloj().modo : stateRef.current.caucusActivo?.activo ? 'CAUCUS' : 'GSL');
    const corre = () => reloj().corriendo && reloj().modo === modo;
    const aplicar = orden => despachar('controlarRelojDebate', { comando: orden, payload: { ...payload, modo } }, emitir);
    if (!emitir) return aplicar(comando);

    if (comando === 'start' || (comando === 'toggle' && !corre())) {
      // Puede preguntar si empieza otra sesión de debate: el reloj arranca con la respuesta.
      iniciarActividadDebate().then(() => aplicar('start'));
      return;
    }
    const corria = corre();
    if (comando === 'next_speaker' && !payload.soloReloj) {
      // Registra la intervención y saca al orador una sola vez, aunque dos Mesas pulsen a la vez.
      const orador = stateRef.current[modo === 'CAUCUS' ? 'oradoresCaucus' : 'oradoresCola']?.[0];
      if (orador) {
        const { tiempoAsignado, tiempoHablado, overtime } = turnoDe(reloj(), Date.now(), modo, orador);
        despachar('pasarSiguienteOrador', { modo, oradorId: orador.id, tiempoAsignado, tiempoHablado, overtime });
      }
    }
    aplicar(comando === 'toggle' ? 'stop' : comando);
    if (corria && !corre()) registrarActividadDebate();
  }, [iniciarActividadDebate, registrarActividadDebate, despachar]);
  controlarRelojRef.current = controlarRelojDebate;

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
    const siguiente = despachar('resolverEnmiendaResolucion', { enmiendaId, nuevoEstado, ...datosParaEnmendar(prev) }, emitir);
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
    despachar('aceptarPropuestaEnmienda', { id, enmiendaData }, emitir);
  }, [despachar]);

  const cambiarTipoSesion = useCallback((nuevoTipo, emitir = true) => {
    const cleanTipo = String(nuevoTipo || 'formal').toLowerCase();
    const { tipoSesion: previo, votacionSesion: votacion, enmiendasSesion: resolucion } = stateRef.current;
    // Salir de la votación puede cerrarla, y con ella decidir la enmienda que se votaba.
    despachar('cambiarTipoSesion', { tipo: cleanTipo, ...(previo === 'votacion' && votacion?.enmiendaId && datosParaEnmendar(resolucion)) }, emitir);
    avisarTipoSesion(cleanTipo);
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
    configurarVotacion, resetearVotacion, setPaises, cambiarEstatusPais, actualizarPais,
    eliminarPais, resetearAsistencia, toggleVetoPais, ordenarPaisesAlfabetico, reordenarPaises,
    agregarOrador, removerOrador, moverOrador, vaciarOradoresGSL, ordenarOradoresGSLAlfabetico,
    reordenarOradoresGSL, cederTiempo, agregarOradorCaucus, removerOradorCaucus, avanzarOradorCaucus,
    vaciarOradoresDebate, ordenarOradoresDebateAlfabetico, reordenarOradoresDebate, moverOradorCaucus,
    setCaucusActivo, establecerAgenda, actualizarSesionesDebate, cambiarTemaActual, irASiguienteTema, setNombreComite, agregarMocion, activarMocion,
    votarMocion, eliminarMocion, reordenarMociones, ordenarMocionesDisruptividad, registrarIntervencion,
    setEnmiendasSesion, guardarResolucionEnmiendas, agregarEnmiendaResolucion,
    resolverEnmiendaResolucion, eliminarEnmiendaResolucion, controlarRelojDebate, despachar
  ]);

  // Una acción que el servidor rechaza, o que tiene ya sin que cambiara nada, deja de sumarse aquí: se ve
  // lo que hay en la sala. (La que cambió algo ya dejó de esperar al llegar ese cambio.)
  useEffect(() => {
    const alResponder = (e) => {
      const id = e.detail?.id;
      if (!id || !pendientesRef.current.some(accion => accion.id === id)) return;
      pendientesRef.current = pendientesRef.current.filter(accion => accion.id !== id);
      if (ultimoServidorRef.current) aplicarEstadoExterno(ultimoServidorRef.current, { servidor: true, applied: [] });
    };
    const eventos = ['openmun_session_action_failed', 'openmun_session_action_done'];
    eventos.forEach(evento => window.addEventListener(evento, alResponder));
    return () => eventos.forEach(evento => window.removeEventListener(evento, alResponder));
  }, [aplicarEstadoExterno]);

  // Lo que es solo de este navegador: las notas de oradores (otra pestaña de esta Mesa) y el
  // vaciado de la sesión al cambiar de sala. El debate y el reloj llegan del servidor.
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key !== 'openmun_notas_oradores' || !e.newValue) return;
      try {
        setNotasOradoresState(JSON.parse(e.newValue));
      } catch (err) {
        console.error('Error leyendo las notas de oradores de otra pestaña:', err);
      }
    };

    const alVolverAMesa = () => {
      if (!ocultaRef.current || liveRoom.socket) return;
      ocultaRef.current = false;
      setPuntuacionState(puntuacionGuardada());
      setHistoricoEnmiendasState(enmiendasGuardadas());
      setHistoricoVotacionesState(votacionesGuardadas());
      setAjustesHistoricoState(ajustesGuardados());
    };

    // La única lista de lo que se vacía: «Eliminar sesión» y entrar en otro comité llegan aquí con el aviso.
    const handleSessionCleared = () => {
      soltarServidor();
      llamarEnPase(null);
      olvidarCopias();
      setCloudActiveComiteName('');
      setCloudConflicto('');
      setPaisesState(PAISES_INICIALES);
      setOradoresColaState([]);
      setOradoresCaucusState([]);
      setRegistroIntervencionesState([]);
      setMocionesState([]);
      setHistoricoMocionesState([]);
      setHistoricoEnmiendasState([]);
      setHistoricoVotacionesState([]);
      setNotasOradoresState([]);
      setPuntuacionState(null);
      setAjustesHistoricoState(SIN_AJUSTES);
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
      setVotacionSesionState(votacionInicial());
      setCamaraState(null);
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
      setRelojDebateState(RELOJ_INICIAL);
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('openmun_session_cleared', handleSessionCleared);
    window.addEventListener('openmun_vista_mesa', alVolverAMesa);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('openmun_session_cleared', handleSessionCleared);
      window.removeEventListener('openmun_vista_mesa', alVolverAMesa);
    };
  }, [soltarServidor]);

  // 1. GENERAR SNAPSHOT sesion_activa.json OPTIMIZADO
  const generarSnapshotSesion = useCallback(() => {
    // Recuperar alertas y eventos de crisis
    let crisisEventosExport = [];
    let crisisRelojExport = null;
    try {
      const savedEventos = localStorage.getItem('openmun_crisis_eventos');
      if (savedEventos) crisisEventosExport = JSON.parse(savedEventos);
    } catch {}
    try {
      const savedReloj = localStorage.getItem('openmun_crisis_reloj');
      if (savedReloj) crisisRelojExport = JSON.parse(savedReloj);
    } catch {}

    // Recuperar mensajes y notas
    let notesExport = [];
    try {
      const savedNotes = localStorage.getItem('openmun_notes');
      if (savedNotes) notesExport = JSON.parse(savedNotes);
    } catch {}

    // Recuperar notas de oradores estructuradas
    let notasOradoresExport = [];
    try {
      const savedOradores = localStorage.getItem('openmun_notas_oradores');
      if (savedOradores) notasOradoresExport = JSON.parse(savedOradores);
    } catch {}
    if (!notasOradoresExport.length && Array.isArray(notasOradores) && notasOradores.length > 0) {
      notasOradoresExport = notasOradores;
    }

    // Computar discursos por país en el snapshot para que queden reflejados en el JSON
    const intervencionesContadas = new Map();
    (registroIntervenciones || []).forEach(i => {
      const pNorm = (i.pais || i.orador || '').toLowerCase().trim();
      if (pNorm) intervencionesContadas.set(pNorm, (intervencionesContadas.get(pNorm) || 0) + 1);
    });
    const discursosExtra = ajustesHistorico.discursosExtra || {};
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
    } catch {}

    // Recuperar ajustes de sala
    let roomSettingsExport = undefined;
    try {
      const savedRoomSettings = localStorage.getItem('openmun_room_settings');
      if (savedRoomSettings) roomSettingsExport = JSON.parse(savedRoomSettings);
    } catch {}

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
      historicoEnmiendas,
      historicoVotaciones,
      puntuacion,
      caucusActivo,
      votacionSesion,
      agendaSesion,
      proyectoResolucion: resolucionData,
      enmiendasSesion: resolucionData,
      eventosCrisis: crisisEventosExport,
      relojCrisis: crisisRelojExport,
      notes: notesExport,
      notasOradores: notasOradoresExport,
      ajustesHistorico,
      camara,
      roomSettings: roomSettingsExport,
      config: configExport,
      // Claves de la sala rápida de este comité (si es uno sin conferencia): con ellas la Mesa vuelve a
      // entrar en su sala desde otro ordenador al cargar esta copia.
      ...(() => {
        const cid = (localStorage.getItem('openmun_current_comite_id') || '').toLowerCase();
        const claves = cid ? salaRapida(cid) : null;
        return claves ? { salaRapida: { comiteId: cid, conferenceId: claves.conferenceId, orgPin: claves.orgPin, chairPin: claves.chairPin, creadaEn: claves.creadaEn } } : {};
      })()
    };
  }, [tipoSesion, paises, oradoresCola, oradoresCaucus, registroIntervenciones, mociones, historicoMociones, caucusActivo, votacionSesion, agendaSesion, nombreComite, enmiendasSesion, notasOradores, puntuacion, historicoEnmiendas, historicoVotaciones, ajustesHistorico, camara]);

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
      window.dispatchEvent(new CustomEvent('openmun_toast', { detail: { type: 'error', message: t('ui.couldNotExportTheSessionCheckYourBrowserPermissionsOr') } }));
    }
  };

  // ─────────────────────────────────────────────────────────────
  // GUARDADO EN LA NUBE (CUENTAS DE CONFERENCIA EN EL SERVIDOR DE OPENMUN)
  // ─────────────────────────────────────────────────────────────
  const nombreEnNube = cloudActiveComiteName || (nombreComite || '').trim() || i18n.t('ui.mainCommittee');
  const olvidarCopiaAbierta = () => {
    olvidarCopias();
    setCloudActiveComiteName('');
    setCloudConflicto('');
  };

  const conectarCloud = async (nombre, password, isRegister = false) => {
    try {
      setCloudSyncStatus('syncing');
      const anterior = idUltimaCuenta();
      const account = isRegister
        ? await registrarConferencia(nombre, password)
        : await loginConferencia(nombre, password);
      if (account.id !== anterior) olvidarCopiaAbierta(); // en otra cuenta, el mismo nombre es otra copia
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
    olvidarCopiaAbierta();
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

  // modo (copiasNube.js): 'propia' no sustituye la copia de otra sesión; 'nueva', ninguna; 'sustituir', la que sea.
  // Si ya existe, falla con error.yaExiste, y quien lo pidió pregunta.
  const guardarComiteCloud = async (customName, modo = 'propia') => {
    const estadoPrevio = cloudSyncStatus;
    try {
      setCloudSyncStatus('syncing');
      const finalName = customName?.trim() || nombreEnNube;
      const snapshot = generarSnapshotSesion();
      const res = await guardarCopia(finalName, snapshot, modo);
      setCloudActiveComiteName(finalName);
      localStorage.setItem('openmun_cloud_active_comite', finalName);
      setCloudConflicto('');
      setCloudSyncStatus('synced');
      setCloudLastSync(new Date());

      // Actualizar lista
      await listarComitesCloud();
      return { success: true, name: finalName, res };
    } catch (err) {
      setCloudSyncStatus(err.yaExiste ? estadoPrevio : 'error');
      throw err;
    }
  };

  const cargarComiteCloud = async (comiteId, comiteName) => {
    try {
      setCloudSyncStatus('syncing');
      const data = await cargarComite(comiteId);
      if (!data) throw new Error(t('ui.noDataFoundForThisCommittee'));
      const ok = cargarSesionJSON(data);
      // En la sala en vivo, la copia reemplaza la sala para todos: se espera al servidor y se dice si no llegó.
      const publicada = await ultimaPublicacionRef.current;
      ultimaPublicacionRef.current = null;
      if (publicada instanceof Error) {
        setCloudSyncStatus('error');
        throw new Error(t('ui.importNotPublished'));
      }
      if (ok) {
        if (comiteName) {
          setCloudActiveComiteName(comiteName);
          localStorage.setItem('openmun_cloud_active_comite', comiteName);
          apuntarCopia(comiteName);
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
    await eliminarComite(comiteId);
    const quedan = await listarComitesCloud();
    if (cloudConflicto && !quedan.some(comite => comite.name === cloudConflicto)) setCloudConflicto('');
    return true;
  };

  // Ya hay una copia con ese nombre y no es de esta sesión: se para y se dice (el aviso está en Dashboard).
  const pararPorConflicto = (nombre) => {
    setCloudConflicto(nombre);
    setCloudSyncStatus('conflict');
    listarComitesCloud(); // la ventana de la nube dice de cuándo es
  };

  // Al abrir una sala rápida con una cuenta en la nube, se guarda una copia en seguida: así la cuenta
  // tiene las claves de la sala y la Mesa puede volver a entrar desde otro ordenador.
  const guardarComiteCloudRef = useRef(null);
  guardarComiteCloudRef.current = guardarComiteCloud;
  const pararPorConflictoRef = useRef(null);
  pararPorConflictoRef.current = pararPorConflicto;
  const nombreEnNubeRef = useRef('');
  nombreEnNubeRef.current = nombreEnNube;
  useEffect(() => liveRoom.subscribe(event => {
    if (event !== 'quick_room' || !obtenerCuentaActiva()) return;
    // Tras el aviso, cuando las claves ya están guardadas en este navegador.
    setTimeout(() => guardarComiteCloudRef.current?.().catch(err => {
      if (err.yaExiste) pararPorConflictoRef.current(nombreEnNubeRef.current);
      else console.warn('[Nube] Copia de la sala rápida:', err);
    }), 0);
  }), []);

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

  // AUTOGUARDADO EN LA NUBE: solo fuera de la sala en vivo. En la sala, el servidor ya guarda cada
  // cambio, y la nube guarda copias cuando la Mesa pulsa «Guardar copia».
  useEffect(() => {
    if (!isCloudLinked || !obtenerCuentaActiva()) return;

    // Abrir la página o entrar en la cuenta no es un cambio. Va antes de mirar si esta pestaña sigue a otra:
    // al abrirla aún no se sabe, y se saltaría el primer cambio de la Mesa.
    if (!debateAlAbrirRef.current) {
      debateAlAbrirRef.current = debateDe(stateRef.current);
      return;
    }
    if (mesaEnSala() || ocultaRef.current) return;
    if (canalLocal.sigueAOtra()) {
      const ahora = debateDe(stateRef.current);
      sinGuardarEnNubeRef.current ||= Object.keys(ahora).some(clave => ahora[clave] !== debateAlAbrirRef.current[clave]);
      return;
    }
    sinGuardarEnNubeRef.current = false;

    if (nombreEnNube === cloudConflicto) return setCloudSyncStatus('conflict');

    setCloudSyncStatus('syncing');
    const debounceTimer = setTimeout(async () => {
      try {
        // null: detrás va otro más nuevo, que dirá cómo ha ido.
        if (!await guardarCopia(nombreEnNube, generarSnapshotSesion(), 'auto')) return;
        setCloudConflicto('');
        setCloudSyncStatus('synced');
        setCloudLastSync(new Date());

        // Actualizar la lista en segundo plano sin interrumpir
        listarComites().then(list => {
          if (list) setCloudComitesList(list);
        }).catch(() => {});
      } catch (err) {
        if (err.yaExiste) return pararPorConflictoRef.current(nombreEnNube);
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
    nombreEnNube,
    cloudConflicto,
    vezQueOrdena,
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
      if (sesionData.puntuacion !== undefined || sesionData.paises) soltarServidor();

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

      // Otra sesión en pantalla: el autoguardado no puede escribirla sobre ninguna copia de la que había
      // (cargar desde la nube vuelve a poner la suya).
      olvidarCopiaAbierta();
      llamarEnPase(null);
      if (sesionData.tipoSesion) setTipoSesionState(sesionData.tipoSesion);
      setRelojDebateState(RELOJ_INICIAL);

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

      // Una copia de un comité trae su puntuación, o ninguna si es anterior a ella: la que había en
      // pantalla era de otras delegaciones. Un archivo que no es de un comité (solo el diseño) no la toca.
      const { puntuacion: puntuacionData, historicoEnmiendas: historicoEnmiendasData, historicoVotaciones: historicoVotacionesData } = sesionData;
      if (puntuacionData !== undefined) {
        setPuntuacionState(puntuacionData);
        setHistoricoEnmiendasState(historicoEnmiendasData);
        setHistoricoVotacionesState(historicoVotacionesData);
        localStorage.setItem('openmun_puntuacion', JSON.stringify(puntuacionData));
        localStorage.setItem('openmun_historico_enmiendas', JSON.stringify(historicoEnmiendasData));
        localStorage.setItem('openmun_historico_votaciones', JSON.stringify(historicoVotacionesData));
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

      // Una copia con delegaciones trae sus reglas, o ninguna: las que había eran de otra cámara.
      const camaraData = normalizarCamara(sesionData.camara !== undefined || paisesData ? sesionData.camara : stateRef.current.camara);
      setCamaraState(camaraData);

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

      // Correcciones del Histórico. Como la puntuación: la copia de un comité trae las suyas, o ninguna.
      const ajustesDelArchivo = sesionData.ajustesHistorico || snapshot.openmun_ajustes_historico;
      const ajustesSueltos = ajustesDe(clave => sesionData[clave] ?? snapshot[clave]);
      const ajustesData = ajustesDelArchivo && typeof ajustesDelArchivo === 'object' ? normalizarAjustes(ajustesDelArchivo)
        : Object.keys(ajustesSueltos).length || puntuacionData !== undefined ? ajustesSueltos : undefined;
      if (ajustesData) setAjustesHistoricoState(ajustesData);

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
        tipoSesion: sesionData.tipoSesion,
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
        roomSettings: roomSettingsData,
        ajustesHistorico: ajustesData,
        camara: camaraData ?? {} // vacía: quita las reglas del comité que había en la sala
      };
      // Una copia con las claves de su sala rápida: este navegador las recuerda. Fuera de esa sala, la
      // Mesa vuelve a ella con «Entrar en la sala» (la sala sigue en el servidor y es más reciente que
      // la copia), así que no se publica. Dentro de esa misma sala, la copia la reemplaza como siempre.
      const claves = sesionData.salaRapida;
      const enEsaSala = mesaEnSala() && String(claves?.comiteId || '').toLowerCase() === (localStorage.getItem('openmun_current_comite_id') || '').toLowerCase();
      if (claves && recordarSalaRapida(claves.comiteId, claves) && !enEsaSala) {
        localStorage.setItem('openmun_current_comite_id', claves.comiteId.toLowerCase());
        localStorage.setItem('openmun_current_conf_id', claves.conferenceId);
        localStorage.setItem('openmun_last_room_id', claves.comiteId.toUpperCase());
        window.dispatchEvent(new CustomEvent('openmun_quick_room_restored', { detail: { comiteId: claves.comiteId } }));
        ultimaPublicacionRef.current = null;
        return true;
      }
      ultimaPublicacionRef.current = publicarEstadoComite({
        ...Object.fromEntries(Object.entries(importado).filter(([, valor]) => valor !== undefined && valor !== null)),
        ...(puntuacionData !== undefined && { puntuacion: puntuacionData, historicoEnmiendas: historicoEnmiendasData, historicoVotaciones: historicoVotacionesData })
      });

      return true;
    } catch (err) {
      console.error('Error al cargar la sesión JSON:', err);
      return false;
    }
  };

  // VACIAR / BORRAR TODOS LOS DATOS LOCALES DE LA SESIÓN
  const borrarDatosLocales = useCallback(() => {
    soltarServidor();
    olvidarCola();

    // 1. Limpiar estado de la cuenta de la nube
    cerrarSesionConferencia().catch((e) => {
      console.warn('Error cerrando sesión de conferencia en nube:', e);
    });
    setCloudAccount(null);
    setIsCloudLinked(false);
    setCloudSignedOutName('');
    setCloudSyncStatus('idle');
    setCloudComitesList([]);

    // 2. Limpiar sesión activa y almacenamiento de conferencias
    try {
      conferenceService.limpiarSesionActiva();
    } catch (e) {
      console.warn('Error limpiando sesión activa de conferencia:', e);
    }

    // 3. Limpiar claves de almacenamiento registradas
    olvidarComiteAnterior();
    const keysToRemove = [...SESSION_STORAGE_KEYS, CLAVE_ASIENTO];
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
      } catch {}
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('openmun_crisis_update', { 
        detail: { eventos: [], reloj: { dia: 1, hora: 9, minutos: 0, activo: false } } 
      }));
      window.dispatchEvent(new CustomEvent('openmun_session_cleared')); // vacía lo que hay en pantalla (handleSessionCleared)
      window.dispatchEvent(new CustomEvent('openmun_conference_cleared'));
    }
    emitirAccion('RESET_SESSION', {});
  }, [emitirAccion, soltarServidor]);

  // Al deshacer la plantilla quedan vacías, sin nada dentro.
  const camaraActiva = camara?.tipo ? camara : null;

  const puntuador = usePuntuador({ despachar, stateRef });

  const contextValue = useMemo(() => ({
    deshacer,
    rehacer,
    tipoSesion,
    cambiarTipoSesion,
    paises,
    setPaises,
    cambiarEstatusPais,
    actualizarPais,
    eliminarPais,
    resetearAsistencia,
    toggleVetoPais,
    asignarVotos,
    camara: camaraActiva,
    cargarPlantilla,
    configurarCamara,
    ajustarPersonaje,
    iniciarFase,
    cargarTurnos,
    ordenarPaisesAlfabetico,
    reordenarPaises,
    oradoresCola,
    agregarOrador,
    removerOrador,
    moverOrador,
    vaciarOradoresGSL,
    ajustesHistorico,
    ajustarHistorico,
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
    iniciarSesionDebate,
    iniciarActividadDebate,
    registrarActividadDebate,
    descargarSesionJSON,
    cargarSesionJSON,
    borrarDatosLocales,
    mociones,
    historicoMociones,
    historicoEnmiendas,
    historicoVotaciones,
    puntuacion,
    puntuador,
    agregarMocion,
    votarMocion,
    eliminarMocion,
    activarMocion,
    reordenarMociones,
    ordenarMocionesDisruptividad,
    caucusActivo,
    setCaucusActivo,
    relojDebateState,
    controlarRelojDebate,
    votacionSesion,
    registrarVotoPais,
    registrarVotos,
    configurarVotacion,
    resetearVotacion,
    abrirVotacion,
    cerrarVotacion,
    contarManos,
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
    cloudConflicto,
    conectarCloud,
    desconectarCloud,
    listarComitesCloud,
    guardarComiteCloud,
    cargarComiteCloud,
    eliminarComiteCloud
  }), [
    deshacer,
    rehacer,
    tipoSesion,
    cambiarTipoSesion,
    paises,
    setPaises,
    cambiarEstatusPais,
    actualizarPais,
    eliminarPais,
    resetearAsistencia,
    toggleVetoPais,
    asignarVotos,
    camaraActiva,
    cargarPlantilla,
    configurarCamara,
    ajustarPersonaje,
    iniciarFase,
    cargarTurnos,
    ordenarPaisesAlfabetico,
    reordenarPaises,
    oradoresCola,
    agregarOrador,
    removerOrador,
    moverOrador,
    vaciarOradoresGSL,
    ajustesHistorico,
    ajustarHistorico,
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
    iniciarSesionDebate,
    iniciarActividadDebate,
    registrarActividadDebate,
    descargarSesionJSON,
    cargarSesionJSON,
    borrarDatosLocales,
    mociones,
    historicoMociones,
    historicoEnmiendas,
    historicoVotaciones,
    puntuacion,
    puntuador,
    agregarMocion,
    votarMocion,
    eliminarMocion,
    activarMocion,
    reordenarMociones,
    ordenarMocionesDisruptividad,
    caucusActivo,
    setCaucusActivo,
    relojDebateState,
    controlarRelojDebate,
    votacionSesion,
    registrarVotoPais,
    registrarVotos,
    configurarVotacion,
    resetearVotacion,
    abrirVotacion,
    cerrarVotacion,
    contarManos,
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
    cloudConflicto,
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
