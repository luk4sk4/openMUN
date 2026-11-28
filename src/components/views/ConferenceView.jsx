import i18n from '../../languages/index.js';
import React, { useState, useEffect, useCallback, useRef, useMemo, Suspense, lazy } from 'react';
import {
  Building2,
  Users,
  Shield,
  Radio,
  Search,
  Plus,
  Play,
  Eye,
  Megaphone,
  Download,
  Upload,
  Trash2,
  Lock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  Clock,
  ExternalLink,
  Layers,
  ChevronDown,
  ChevronUp,

  RefreshCw,
  Sliders,
  Settings,
  Globe,
  FileSpreadsheet,
  Check,
  X,
  UserCheck,
  Send,
  EyeOff,
  CheckSquare,
  Square,
  ClipboardList,
  Database,
  Mail,
  Key,
  Copy,
  FolderOpen,
  Unlock,
  GraduationCap,
  IdCard,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../context/ConfirmContext';
import { useToast } from '../../context/ToastContext';
import DocumentosComite from '../documentos/DocumentosComite';
import OpenMunLogo from '../common/OpenMunLogo';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import AccessibilityModal from '../modals/AccessibilityModal';
import conferenceService from '../../services/conferenceService';
import ConferenceBanner from '../common/ConferenceBanner';
import { useP2P } from '../../context/P2PContext';
import { useSession } from '../../context/SessionContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import {
  formatearMensajeAviso,
  correspondeAviso,
  obtenerEtiquetaDestino,
  obtenerOpcionesDestino,
  ignorarAviso,
  obtenerAvisosIgnorados
} from '../../utils/announcementHelpers';
import { normalizarDatosComite, SESSION_STORAGE_KEYS } from '../../utils/sessionValidator';
import EstablecerAgenda from '../widgets/EstablecerAgenda';
import ImportarPaises, { parsearXLSX, parsearTexto } from '../widgets/ImportarPaises';
import RendimientoEquiposTab from '../conference/RendimientoEquiposTab';
import PerfilesTab from '../conference/PerfilesTab';
import AccesoOrganizacionPin from '../conference/AccesoOrganizacionPin';
import { luaxAccess } from '../../services/luaxAccess.js';
import MatrizPaises from '../widgets/MatrizPaises';

const usesLuaxSessions = conferenceService.usesLuaxSessions;
// The checklist is open to the organization and to conference-wide staff (a staff profile without a committee).
const hasLuaxChecklist = id => conferenceService.hasLuaxOrganization(id) || Boolean(luaxAccess?.hasConferenceStaff(id));

const ConferenceView = ({ initialConfId = '', initialMode = 'explore', onExit, isLight: propIsLight }) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { isLight: contextIsLight, toggleThemeMode, isAccessOpen, setIsAccessOpen } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const { setViewMode, joinRoom } = useP2P();
  const {
    setNombreComite,
    aplicarEstadoExterno,
    establecerEstadoComiteCompleto,
    cambiarTipoSesion,
    paises,
    agendaSesion,
    nombreComite,
    oradoresCola,
    oradoresCaucus,
    registroIntervenciones,
    mociones,
    historicoMociones,
    caucusActivo,
    votacionSesion,
    enmiendasSesion,
    tipoSesion
  } = useSession();

  // Estados de la conferencia
  const [confIdInput, setConfIdInput] = useState(initialConfId);
  const [pinAccesoInput, setPinAccesoInput] = useState(() => {
    if (usesLuaxSessions) return '';
    if (initialConfId) {
      try {
        return localStorage.getItem(`openmun_conf_pin_${initialConfId.toLowerCase().trim()}`) || '';
      } catch (e) { return ''; }
    }
    return '';
  });
  const [mostrarPinAcceso, setMostrarPinAcceso] = useState(false);
  const [conferencia, setConferencia] = useState(null);
  const [comites, setComites] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [profileOnlyConfId, setProfileOnlyConfId] = useState('');
  const [filtroComite, setFiltroComite] = useState('');

  // Pestaña Principal Superior: 'VER_COMITES' | 'STAFF' | 'SECRETARIA'
  const [activeMainTab, setActiveMainTab] = useState(() => {
    if (initialMode === 'admin') return 'SECRETARIA';
    if (initialMode === 'staff') return 'STAFF';
    if (initialMode === 'equipos' || initialMode === 'teams') return 'EQUIPOS';
    return 'VER_COMITES';
  });

  // Estados de Admin / Secretaría (Auto-recuperado de localStorage si ya fue ingresado)
  const [adminPinInput, setAdminPinInput] = useState(() => {
    if (usesLuaxSessions) return '';
    if (initialConfId) {
      try {
        return localStorage.getItem(`openmun_conf_admin_pin_${initialConfId.toLowerCase().trim()}`) || '';
      } catch (e) { return ''; }
    }
    return '';
  });
  const [mostrarAdminPin, setMostrarAdminPin] = useState(false);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(() => {
    if (usesLuaxSessions) return conferenceService.hasLuaxOrganization(initialConfId.toLowerCase().trim());
    if (initialConfId) {
      try {
        const saved = localStorage.getItem(`openmun_conf_admin_pin_${initialConfId.toLowerCase().trim()}`);
        return Boolean(saved);
      } catch (e) { return false; }
    }
    return false;
  });
  const [resumenData, setResumenData] = useState([]);

  // Estados de Configuración General de Conferencia (PATCH /api/conferencias/:id)
  const confSettingsInicializadoRef = useRef(false);
  const [confNombreInput, setConfNombreInput] = useState('');
  const [confEmailAdminInput, setConfEmailAdminInput] = useState('');
  const [cambiarPinAcceso, setCambiarPinAcceso] = useState(false);
  const [confPinAccesoInput, setConfPinAccesoInput] = useState('');
  const [mostrarConfPinAcceso, setMostrarConfPinAcceso] = useState(false);
  const [confNuevoPinAdmin, setConfNuevoPinAdmin] = useState('');
  const [mostrarConfNuevoPin, setMostrarConfNuevoPin] = useState(false);
  const [confPinAdminActual, setConfPinAdminActual] = useState('');
  const [mostrarConfPinActual, setMostrarConfPinActual] = useState(false);
  const [confPinDocentesInput, setConfPinDocentesInput] = useState(() => {
    if (initialConfId) {
      try {
        return localStorage.getItem(`openmun_conf_faculty_pin_${initialConfId.toLowerCase().trim()}`) || '';
      } catch (e) { return ''; }
    }
    return '';
  });
  const [mostrarConfPinDocentes, setMostrarConfPinDocentes] = useState(false);
  const [guardandoConfSettings, setGuardandoConfSettings] = useState(false);
  const [confSettingsFeedback, setConfSettingsFeedback] = useState(null);
  const [secretariaSubTab, setSecretariaSubTab] = useState('COMITES'); // 'COMITES' | 'AVISOS' | 'CONFIG' | 'BACKUP'

  const [importandoJSON, setImportandoJSON] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const dragCounterRef = useRef(0);
  const fileInputRef = useRef(null);
  const singleComiteFileInputRef = useRef(null);

  // Sincronizar inputs cuando se carga la conferencia por primera vez o se actualiza
  useEffect(() => {
    if (conferencia) {
      if (conferencia.nombre && !confNombreInput) setConfNombreInput(conferencia.nombre);
      if (conferencia.email_admin !== undefined && conferencia.email_admin !== null) {
        setConfEmailAdminInput(conferencia.email_admin || '');
      }
      setCambiarPinAcceso(Boolean(conferencia.requierePin));
      try {
        const savedFacPin = localStorage.getItem(`openmun_conf_faculty_pin_${conferencia.id.toLowerCase().trim()}`) || '';
        if (savedFacPin) setConfPinDocentesInput(savedFacPin);
      } catch (e) {}
      confSettingsInicializadoRef.current = true;
    }
  }, [conferencia]);

  // Estados para nuevo comité desde Secretaría
  const [nuevoNombreComite, setNuevoNombreComite] = useState('');
  const [nuevoPinMesa, setNuevoPinMesa] = useState('');
  const [creandoComite, setCreandoComite] = useState(false);

  // Estados para nuevo aviso desde Secretaría (Base de Datos)
  const [avisoDestino, setAvisoDestino] = useState(''); // '' = Global
  const [avisoTipo, setAvisoTipo] = useState('info');
  const [avisoMensaje, setAvisoMensaje] = useState('');
  const [avisosActivos, setAvisosActivos] = useState([]);
  const [enviandoAviso, setEnviandoAviso] = useState(false);
  const [avisoFeedback, setAvisoFeedback] = useState(null);

  // Estados para Panel Staff (Base de Datos y Checklist)
  const [staffDestino, setStaffDestino] = useState('SECRETARIA'); // 'SECRETARIA' | 'GLOBAL' | 'STAFF_ALL' | comiteId
  const [staffPrioridad, setStaffPrioridad] = useState('info');
  const [staffMensaje, setStaffMensaje] = useState('');
  const [enviandoMensajeStaff, setEnviandoMensajeStaff] = useState(false);
  const [staffFeedback, setStaffFeedback] = useState(null);
  const [nuevaTareaStaff, setNuevaTareaStaff] = useState('');
  const [nuevaTareaAsignado, setNuevaTareaAsignado] = useState('');
  const [nuevaTareaComiteId, setNuevaTareaComiteId] = useState('GLOBAL');
  const [filtroComiteChecklist, setFiltroComiteChecklist] = useState('TODOS');
  const checklistAction = useRef(false);
  const checklistVersion = useRef(0);
  const [checklistStaff, setChecklistStaff] = useState(() => {
    if (usesLuaxSessions) return [];
    try {
      const saved = localStorage.getItem('openmun_staff_panel_checklist');
      if (saved) return JSON.parse(saved);
      return [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (!conferencia?.id) return;
    if (usesLuaxSessions) {
      checklistVersion.current++;
      setChecklistStaff([]);
      return;
    }
    try {
      const saved = localStorage.getItem(`openmun_staff_panel_checklist_${conferencia.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setChecklistStaff(parsed);
        }
      }
    } catch (e) { }
  }, [conferencia?.id]);

  useEffect(() => {
    if (usesLuaxSessions) return;
    try {
      if (conferencia?.id) {
        localStorage.setItem(`openmun_staff_panel_checklist_${conferencia.id}`, JSON.stringify(checklistStaff));
      }
      localStorage.setItem('openmun_staff_panel_checklist', JSON.stringify(checklistStaff));
    } catch (e) { }
  }, [checklistStaff, conferencia?.id]);

  // Modal para PIN de mesa directiva
  const [comiteSeleccionado, setComiteSeleccionado] = useState(null);
  const [pinMesaInput, setPinMesaInput] = useState('');
  const [pinMesaError, setPinMesaError] = useState(null);

  // Modal de Configuración Integral de Comité desde Secretaría (Agenda, Importar, Matriz, Ajustes)
  const [comiteEnEdicion, setComiteEnEdicion] = useState(null);
  const [secretariaWidgetTab, setSecretariaWidgetTab] = useState('AGENDA'); // 'AGENDA' | 'IMPORTAR' | 'MATRIZ' | 'AJUSTES'
  const [comiteEditorPinMesa, setComiteEditorPinMesa] = useState('');
  const comiteEditorTienePin = Boolean(comiteEditorPinMesa?.trim() || (usesLuaxSessions && comiteEditorPinMesa !== null && comiteEnEdicion?.requierePinMesa));
  const [mostrarComiteEditorPinMesa, setMostrarComiteEditorPinMesa] = useState(false);
  const [comiteEditorTipoSesion, setComiteEditorTipoSesion] = useState('formal');
  const [guardandoComite, setGuardandoComite] = useState(false);
  const [guardadoFeedback, setGuardadoFeedback] = useState(null);

  // Cargar conferencia inicial (con auto-recuperación de PINs)
  const cargarConferencia = useCallback(async (id, pin = '') => {
    if (!id || !id.trim()) return;
    const cleanId = id.trim().toLowerCase();
    const effectivePin = pin || (!usesLuaxSessions && localStorage.getItem(`openmun_conf_pin_${cleanId}`)) || '';
    setLoading(true);
    setErrorMsg(null);
    try {
      const active = conferenceService.obtenerSesionActiva();
      const res = await conferenceService.accederConferencia(cleanId, effectivePin);
      if (res && res.id) {
        if (effectivePin && !usesLuaxSessions) {
          try {
            localStorage.setItem(`openmun_conf_pin_${cleanId}`, effectivePin);
          } catch (e) {}
        }
        const emailAdmin = res.email_admin || res.email || (!usesLuaxSessions && active?.id === res.id ? active.email_admin : null) || null;
        setConferencia({
          id: res.id,
          nombre: res.nombre,
          requierePin: res.requierePin,
          email_admin: emailAdmin
        });
        if (emailAdmin) {
          setConfEmailAdminInput(emailAdmin);
        }
        let initialComites = Array.isArray(res.comites) ? res.comites : [];
        if (!usesLuaxSessions) try {
          const localConfComites = localStorage.getItem(`openmun_conf_comites_${res.id}`);
          if (localConfComites) {
            const parsedLocal = JSON.parse(localConfComites);
            if (Array.isArray(parsedLocal) && parsedLocal.length > 0) {
              if (initialComites.length > 0) {
                const serverIds = new Set(initialComites.map(c => c.id));
                const map = new Map(initialComites.map(c => [c.id, c]));
                parsedLocal.forEach(lc => {
                  if (lc && lc.id && serverIds.has(lc.id)) {
                    map.set(lc.id, { ...lc, ...(map.get(lc.id) || {}) });
                  }
                });
                initialComites = Array.from(map.values());
              } else {
                initialComites = parsedLocal;
              }
            }
          }
          localStorage.setItem(`openmun_conf_comites_${res.id}`, JSON.stringify(initialComites));
        } catch (e) { }

        setComites(initialComites);

        // Auto-autenticar sesión de Secretaría si ya existe el PIN guardado
        const savedAdminPin = usesLuaxSessions ? '' : localStorage.getItem(`openmun_conf_admin_pin_${res.id}`) ||
          (active?.id === res.id ? active?.pin_admin : '') || '';

        if (savedAdminPin) {
          setAdminPinInput(savedAdminPin);
          setConfPinAdminActual(savedAdminPin);
          setIsAdminAuthenticated(true);
        } else {
          setIsAdminAuthenticated(usesLuaxSessions && conferenceService.hasLuaxOrganization(res.id));
          setAdminPinInput('');
        }

        conferenceService.guardarSesionActiva({
          id: res.id,
          nombre: res.nombre,
          email_admin: emailAdmin,
          ...(savedAdminPin ? { pin_admin: savedAdminPin } : {}),
          ...(!usesLuaxSessions && effectivePin ? { pin_acceso: effectivePin } : {})
        });
      }
    } catch (err) {
      setProfileOnlyConfId(usesLuaxSessions && err.status === 403 ? cleanId : '');
      if (err.status === 401) {
        setErrorMsg(t('ui.thisConferenceRequiresAnAccessPinOrThePinEntered'));
      } else {
        setErrorMsg(err.message || t('ui.couldNotFindTheConference'));
      }
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    // Al estar en la vista de conferencia o secretaría, asegurar que no haya mesa activa interfiriendo en segundo plano
    localStorage.removeItem('openmun_mesa_activa');
    localStorage.removeItem('openmun_current_comite_id');
  }, []);

  useEffect(() => {
    if (initialConfId) {
      cargarConferencia(initialConfId);
    } else {
      const active = conferenceService.obtenerSesionActiva();
      if (active?.id) {
        setConfIdInput(active.id);
        const savedPin = usesLuaxSessions ? '' : localStorage.getItem(`openmun_conf_pin_${active.id.toLowerCase()}`) || active.pin_acceso || '';
        if (savedPin) setPinAccesoInput(savedPin);
        cargarConferencia(active.id, savedPin);
      }
    }
  }, [initialConfId, cargarConferencia]);

  // Auto-autenticar Secretaría al cambiar de pestaña si ya hay un PIN registrado
  useEffect(() => {
    if (usesLuaxSessions) return;
    if (activeMainTab === 'SECRETARIA' && conferencia?.id && !isAdminAuthenticated) {
      const savedAdminPin = localStorage.getItem(`openmun_conf_admin_pin_${conferencia.id.toLowerCase()}`) ||
        (conferenceService.obtenerSesionActiva()?.id === conferencia.id.toLowerCase() ? conferenceService.obtenerSesionActiva()?.pin_admin : '');
      if (savedAdminPin) {
        setAdminPinInput(savedAdminPin);
        setConfPinAdminActual(savedAdminPin);
        setIsAdminAuthenticated(true);
      }
    }
  }, [activeMainTab, conferencia?.id, isAdminAuthenticated]);

  // Una sesión que el servidor ya no acepta (caducó o se cerró) se explica una vez; no es una
  // caída de internet, así que no dispara el aviso de red.
  const { addToast } = useToast();
  const avisoSesionRef = useRef({ org: false, observador: false });
  const adminRef = useRef(isAdminAuthenticated);
  useEffect(() => { adminRef.current = isAdminAuthenticated; }, [isAdminAuthenticated]);
  const avisarSesionCaducada = useCallback((tipo) => {
    if (avisoSesionRef.current[tipo]) return;
    avisoSesionRef.current[tipo] = true;
    addToast({
      id: 'openmun_conference_session_' + tipo,
      type: 'warning',
      title: t('connection.sessionEndedTitleConference'),
      message: tipo === 'org' ? t('connection.orgSessionEnded') : t('connection.conferenceSessionEnded'),
      duration: 12000
    });
  }, [addToast, t]);

  // Polling optimizado de Resumen y Avisos desde Base de Datos (en paralelo, con deduplicación y detección de pestaña activa)
  const isFetchingRef = useRef(false);
  const fetchResumen = useCallback(async () => {
    if (!conferencia?.id || isFetchingRef.current) return;
    isFetchingRef.current = true;
    const version = checklistVersion.current;
    try {
      const [resResult, avisosResult, checklistResult] = await Promise.allSettled([
        conferenceService.obtenerResumen(conferencia.id),
        conferenceService.obtenerAvisos(conferencia.id, null, 'secretaria', null, true),
        !usesLuaxSessions || hasLuaxChecklist(conferencia.id)
          ? conferenceService.obtenerChecklist(conferencia.id) : null
      ]);

      if (usesLuaxSessions && version === checklistVersion.current &&
          !conferenceService.hasLuaxOrganization(conferencia.id)) {
        if (adminRef.current) avisarSesionCaducada('org');
        setIsAdminAuthenticated(false);
        if (!hasLuaxChecklist(conferencia.id)) setChecklistStaff(prev => prev.length ? [] : prev);
      }

      if (resResult.status === 'fulfilled' && resResult.value) {
        const res = resResult.value;
        if (Array.isArray(res.comites)) {
          setResumenData(res.comites);

          setComites(prevComites => {
            if (usesLuaxSessions) return res.comites;
            const map = new Map();
            try {
              const localSaved = localStorage.getItem(`openmun_conf_comites_${conferencia.id}`);
              if (localSaved) {
                const parsed = JSON.parse(localSaved);
                if (Array.isArray(parsed)) {
                  parsed.forEach(lc => {
                    if (lc && lc.id) map.set(lc.id, lc);
                  });
                }
              }
            } catch (e) { }

            res.comites.forEach(rc => {
              if (rc && rc.id) {
                const prev = map.get(rc.id) || {};
                map.set(rc.id, {
                  ...prev,
                  ...rc,
                  id: rc.id,
                  nombre: rc.nombre || prev.nombre || rc.id,
                  pin_mesa: rc.pin_mesa !== undefined ? rc.pin_mesa : prev.pin_mesa,
                  requierePinMesa: rc.requierePinMesa !== undefined ? rc.requierePinMesa : (rc.pin_mesa ? true : prev.requierePinMesa),
                  datos_json: rc.datos_json || prev.datos_json || {}
                });
              }
            });
            const serverIds = new Set(res.comites.map(c => c.id));
            const list = Array.from(map.values()).filter(c => serverIds.has(c.id));
            try {
              localStorage.setItem(`openmun_conf_comites_${conferencia.id}`, JSON.stringify(list));
            } catch (e) { }
            return list;
          });
        }
        if (res.email_admin !== undefined && res.email_admin !== null) {
          setConferencia(prev => prev ? { ...prev, email_admin: res.email_admin } : prev);
          setConfEmailAdminInput(prev => prev || res.email_admin || '');
        }
      }

      if (avisosResult.status === 'fulfilled' && avisosResult.value && Array.isArray(avisosResult.value.avisos)) {
        setAvisosActivos(avisosResult.value.avisos);
      }

      if (checklistResult.status === 'fulfilled' && Array.isArray(checklistResult.value?.checklist) &&
          (!usesLuaxSessions || (version === checklistVersion.current && hasLuaxChecklist(conferencia.id)))) {
        setChecklistStaff(checklistResult.value.checklist);
      }

      if (resResult.status === 'rejected' && avisosResult.status === 'rejected') {
        if (resResult.reason?.status === 401) avisarSesionCaducada('observador');
        else if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('openmun_network_failure'));
        }
      } else if (resResult.status === 'fulfilled') {
        avisoSesionRef.current = { org: avisoSesionRef.current.org && !conferenceService.hasLuaxOrganization(conferencia.id), observador: false };
      }
    } catch (err) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('openmun_network_failure'));
      }
      console.warn('Error al actualizar datos de conferencia:', err);
    } finally {
      isFetchingRef.current = false;
    }
  }, [conferencia?.id]);

  const fetchAvisos = fetchResumen;

  useEffect(() => {
    if (!conferencia?.id) return;

    // Fetch inicial
    fetchResumen();

    // Solo consultar activamente cuando la ventana / pestaña esté visible
    let interval = null;
    const startPolling = () => {
      if (!interval) {
        interval = setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
            fetchResumen();
          }
        }, 20000);
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        fetchResumen();
      }
    };

    const handleNuevoAviso = (e) => {
      if (e.detail?.conferencia_id === conferencia.id) fetchResumen();
    };

    const handleAvisoDesactivado = (e) => {
      if (e.detail?.id) {
        setAvisosActivos(prev => prev.filter(a => String(a.id) !== String(e.detail.id)));
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('openmun_avisos_actualizados', handleNuevoAviso);
      window.addEventListener('openmun_aviso_desactivado', handleAvisoDesactivado);
    }
    startPolling();

    return () => {
      if (interval) clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('openmun_avisos_actualizados', handleNuevoAviso);
        window.removeEventListener('openmun_aviso_desactivado', handleAvisoDesactivado);
      }
    };
  }, [conferencia?.id, fetchResumen]);

  const runLuaxChecklistAction = async action => {
    if (checklistAction.current) return false;
    const id = conferencia?.id;
    if (!id || !hasLuaxChecklist(id)) {
      setStaffFeedback(t('ui.secretariatPinRequired'));
      return false;
    }
    checklistAction.current = true;
    const version = ++checklistVersion.current;
    try {
      setStaffFeedback(null);
      await action(id);
    } catch (error) {
      setStaffFeedback(error.message);
      return false;
    } finally {
      checklistAction.current = false;
    }
    if (version === checklistVersion.current && hasLuaxChecklist(id)) {
      const refreshVersion = ++checklistVersion.current;
      try {
        const result = await conferenceService.obtenerChecklist(id);
        if (refreshVersion === checklistVersion.current && hasLuaxChecklist(id)) {
          setChecklistStaff(result.checklist);
        }
      } catch (error) {
        if (refreshVersion === checklistVersion.current) setStaffFeedback(error.message);
      }
    }
    return true;
  };

  // Handlers para Checklist de Staff (Indexada)
  const handleCrearTareaChecklist = async (e) => {
    if (e) e.preventDefault();
    if (!nuevaTareaStaff.trim()) return;
    const titulo = nuevaTareaStaff.trim();
    const asignado_a = nuevaTareaAsignado.trim() || null;
    const comite_id = nuevaTareaComiteId && nuevaTareaComiteId !== 'GLOBAL' ? nuevaTareaComiteId : null;
    if (usesLuaxSessions) {
      if (await runLuaxChecklistAction(id => conferenceService.crearTareaChecklist(id, { comite_id, titulo, asignado_a }))) {
        setNuevaTareaStaff(value => value.trim() === titulo ? '' : value);
      }
      return;
    }

    const tempId = `c_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const tempItem = {
      id: tempId,
      conferencia_id: conferencia?.id,
      comite_id,
      titulo,
      completado: 0,
      asignado_a,
      creado_en: new Date().toISOString()
    };

    setChecklistStaff(prev => [tempItem, ...(prev || [])]);
    setNuevaTareaStaff('');

    if (conferencia?.id) {
      try {
        const res = await conferenceService.crearTareaChecklist(conferencia.id, {
          comite_id,
          titulo,
          asignado_a
        });
        if (res?.id) {
          setChecklistStaff(prev => (prev || []).map(item => item.id === tempId ? { ...item, id: res.id } : item));
        }
      } catch (err) {
        console.warn('Error al guardar tarea de checklist en servidor:', err);
      }
    }
  };

  const handleToggleTareaChecklist = async (task) => {
    const nuevoCompletado = !Boolean(task.completado || task.done);
    if (usesLuaxSessions) {
      await runLuaxChecklistAction(id => conferenceService.toggleTareaChecklist(task.id, nuevoCompletado, id));
      return;
    }
    setChecklistStaff(prev =>
      (prev || []).map(i => i.id === task.id ? { ...i, completado: nuevoCompletado ? 1 : 0, done: nuevoCompletado } : i)
    );

    try {
      await conferenceService.toggleTareaChecklist(task.id, nuevoCompletado);
    } catch (err) {
      console.warn('Error al alternar tarea en servidor:', err);
    }
  };

  const handleEliminarTareaChecklist = async (tareaId) => {
    if (usesLuaxSessions) {
      await runLuaxChecklistAction(id => conferenceService.eliminarTareaChecklist(tareaId, id));
      return;
    }
    setChecklistStaff(prev => (prev || []).filter(i => i.id !== tareaId));

    try {
      await conferenceService.eliminarTareaChecklist(tareaId);
    } catch (err) {
      console.warn('Error al eliminar tarea de checklist en servidor:', err);
    }
  };

  const handleEliminarTareasCompletadas = async () => {
    const comiteFiltro = filtroComiteChecklist !== 'TODOS' ? filtroComiteChecklist : null;
    const msg = comiteFiltro === 'GLOBAL'
      ? i18n.t('ui.permanentlyDeleteAllCompletedGlobalVenueTasks')
      : comiteFiltro
      ? i18n.t('ui.permanentlyDeleteAllCompletedTasksForThisCommittee')
      : i18n.t('ui.permanentlyDeleteAllCompletedTasksForTheConference');
    const ok = await confirm({
      title: t('common.areYouSure', '¿Estás seguro?'),
      message: msg,
      confirmText: t('common.delete', 'Eliminar'),
      cancelText: t('common.cancel', 'Cancelar'),
      type: 'danger'
    });
    if (!ok) return;

    if (usesLuaxSessions) {
      await runLuaxChecklistAction(id => conferenceService.eliminarTareasCompletadas(id, comiteFiltro));
      return;
    }
    setChecklistStaff(prev => (prev || []).filter(i => {
      const isDone = Boolean(i.completado || i.done);
      if (!isDone) return true;
      if (comiteFiltro === 'GLOBAL') return Boolean(i.comite_id && i.comite_id !== 'GLOBAL');
      if (comiteFiltro) return i.comite_id !== comiteFiltro;
      return false;
    }));

    if (conferencia?.id) {
      try {
        await conferenceService.eliminarTareasCompletadas(conferencia.id, comiteFiltro);
      } catch (err) {
        console.warn('Error al purgar tareas completadas en servidor:', err);
      }
    }
  };

  const checklistFiltrada = useMemo(() => {
    let items = (checklistStaff || []).map(task => ({
      ...task,
      titulo: task.titulo || task.text || '',
      completado: Boolean(task.completado !== undefined ? task.completado : task.done)
    }));

    if (filtroComiteChecklist === 'GLOBAL') {
      items = items.filter(task => !task.comite_id || task.comite_id === 'GLOBAL');
    } else if (filtroComiteChecklist && filtroComiteChecklist !== 'TODOS') {
      items = items.filter(task => task.comite_id === filtroComiteChecklist);
    }

    // Ordenar: completado ASC, creado_en DESC
    return items.sort((a, b) => {
      if (a.completado !== b.completado) {
        return a.completado ? 1 : -1;
      }
      const timeA = a.creado_en ? new Date(a.creado_en).getTime() : 0;
      const timeB = b.creado_en ? new Date(b.creado_en).getTime() : 0;
      return timeB - timeA;
    });
  }, [checklistStaff, filtroComiteChecklist]);

  // Exportar Archivo JSON Completo con las 4 tablas de la base de datos
  const handleExportarConferenciaJSON = async () => {
    if (!conferencia?.id) return;
    try {
      const confData = {
        id: conferencia.id,
        nombre: conferencia.nombre,
        requierePin: Boolean(conferencia.requierePin),
        email_admin: conferencia.email_admin || null
      };

      const exportCommittees = usesLuaxSessions
        ? await Promise.all((comites || []).map(c => conferenceService.obtenerComite(c.id))) : (comites || []);
      const comitesData = await Promise.all(exportCommittees.map(async c => {
        let comiteState = c.datos_json;
        if (!comiteState || Object.keys(comiteState).length === 0) {
          try {
            const local = localStorage.getItem(`openmun_comite_data_${c.id}`);
            if (local) comiteState = JSON.parse(local);
          } catch (e) { }
        }
        return {
          id: c.id,
          nombre: c.nombre,
          pin_mesa: c.pin_mesa || null,
          tipo_sesion: c.tipo_sesion || 'formal',
          topico_actual: c.topico_actual || '',
          datos_json: comiteState || {},
          ...(usesLuaxSessions && { mensajes: await conferenceService.exportarHistorialComite(conferencia.id, c.id) })
        };
      }));

      const checklistData = checklistStaff || [];

      const fullBackup = {
        version: '2.1',
        tipo: 'openmun_conferencia_completa',
        generado_en: new Date().toISOString(),
        tablas: {
          conferencias: confData,
          comites: comitesData,
          checklist: checklistData
        }
      };

      const jsonStr = JSON.stringify(fullBackup, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `openmun_${conferencia.id}_completo_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(t('ui.errorExportingFullConferenceJson') + err.message);
    }
  };

  // Escuchar petición global de exportación para la conferencia (ej. desde el toast de desconexión)
  useEffect(() => {
    const handleExportRequest = () => {
      handleExportarConferenciaJSON();
    };
    window.addEventListener('openmun_export_conference_request', handleExportRequest);
    return () => {
      window.removeEventListener('openmun_export_conference_request', handleExportRequest);
    };
  });

  // Procesar archivo JSON de conferencia o comité individual (vía selector de archivo o Drag & Drop)
  const procesarArchivoConferenciaJSON = async (file, forceSingleComiteMode = false) => {
    if (!file) return;
    if (file.name && !file.name.toLowerCase().endsWith('.json') && file.type && !file.type.includes('json')) {
      setConfSettingsFeedback({
        type: 'error',
        text: t('ui.pleaseSelectOrDropAValidJsonFile')
      });
      return;
    }

    setImportandoJSON(true);
    setConfSettingsFeedback(null);

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const raw = event.target?.result;
        if (!raw) throw new Error(t('ui.theFileIsEmpty'));
        const parsed = JSON.parse(raw);

        // Identificar si es un backup de un solo comité / sesión activa (tipo 'openmun_full_backup' o contiene paises/agendaSesion/datos_json)
        const isSingleComiteSession = forceSingleComiteMode || (!parsed.tablas && !parsed.conferencias && !parsed.conferencia && (
          parsed.tipo === 'openmun_full_backup' ||
          Boolean(parsed.paises && Array.isArray(parsed.paises)) ||
          Boolean(parsed.agendaSesion) ||
          Boolean(parsed.oradoresCola) ||
          Boolean(parsed.comision && !parsed.comites) ||
          Boolean(parsed.nombreComite && !parsed.comites) ||
          Boolean(parsed.datos_json && !parsed.comites)
        ));

        if (isSingleComiteSession) {
          // ── MODO IMPORTAR UN COMITÉ INDIVIDUAL (DESDE sesion_activa.json O CONTROL DE COMITÉ) ──
          const cleanNom = (parsed.comision || parsed.nombreComite || parsed.nombre || parsed.datos_json?.comision || parsed.datos_json?.nombreComite || file.name?.replace(/\.json$/i, '').replace(/^sesion_/i, '').replace(/_/g, ' ') || i18n.t('ui.importedCommittee')).trim();
          const customId = parsed.id ? String(parsed.id).toLowerCase().trim() : `${conferencia.id.toLowerCase()}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;

          const comiteState = normalizarDatosComite(parsed, cleanNom);
          if (!comiteState) throw new Error(t('ui.couldNotExtractValidCommitteeData'));

          let idFinal = customId;
          try {
            const res = await conferenceService.crearOActualizarComite(conferencia.id, {
              id: customId,
              nombre: cleanNom,
              pin_mesa: parsed.pin_mesa || comiteState.pin_mesa || null,
              datos_json: comiteState
            });
            if (res?.comiteId) idFinal = res.comiteId;
          } catch (e) {
            if (parsed.mensajes !== undefined && e.status !== 409) throw e;
            console.warn('Sincronización en servidor omitida o fallida:', e);
          }
          if (parsed.mensajes !== undefined) {
            await conferenceService.restaurarHistorialComite(conferencia.id, idFinal, parsed.mensajes);
          }

          try {
            localStorage.setItem(`openmun_comite_data_${idFinal}`, JSON.stringify(comiteState));
            if (parsed.id && parsed.id !== idFinal) {
              localStorage.setItem(`openmun_comite_data_${parsed.id}`, JSON.stringify(comiteState));
            }
          } catch (e) { }

          const nuevoComiteObj = {
            id: idFinal,
            nombre: cleanNom,
            pin_mesa: parsed.pin_mesa || comiteState.pin_mesa || null,
            requierePinMesa: Boolean(parsed.pin_mesa || comiteState.pin_mesa),
            datos_json: comiteState,
            tipo_sesion: comiteState.tipoSesion || 'formal',
            topico_actual: comiteState.agendaSesion?.temaActual || ''
          };

          setComites(prev => {
            const map = new Map((prev || []).map(item => [item.id, item]));
            map.set(idFinal, nuevoComiteObj);
            const list = Array.from(map.values());
            try {
              localStorage.setItem(`openmun_conf_comites_${conferencia.id}`, JSON.stringify(list));
            } catch (e) { }
            return list;
          });

          setResumenData(prev => {
            const map = new Map((prev || []).map(item => [item.id, item]));
            map.set(idFinal, nuevoComiteObj);
            return Array.from(map.values());
          });

          conferenceService.invalidarCache?.(conferencia.id);
          fetchResumen();

          setConfSettingsFeedback({
            type: 'success',
            text: t('ui.committeeAddedSuccessfullyDelegationsAgendaAndModulesLoaded', { v0: cleanNom, v1: comiteState.paises.length })
          });
          return;
        }

        // ── MODO IMPORTAR CONFERENCIA COMPLETA (3 TABLAS BD) ──
        const tablas = parsed.tablas || parsed;
        const confData = tablas.conferencias || tablas.conferencia || parsed.conferencia || (parsed.id && parsed.nombre ? parsed : null);

        let rawComites = tablas.comites || parsed.comites || tablas.comite || parsed.comite;
        if (!rawComites && Array.isArray(parsed)) {
          rawComites = parsed;
        } else if (rawComites && typeof rawComites === 'object' && !Array.isArray(rawComites)) {
          rawComites = Object.values(rawComites);
        }

        const avisosData = tablas.avisos || parsed.avisos;

        if (!confData && !rawComites && !avisosData) {
          throw new Error(t('ui.theFileDoesNotContainAValidOpenmunConferenceOr'));
        }

        // 1. Restaurar Comités (Se importan únicamente los comités en la conferencia actual, preservando los datos de la conferencia actual)
        let countComites = 0;
        const comitesRestaurados = [];
        if (Array.isArray(rawComites)) {
          for (const c of rawComites) {
            const nombreComite = (c.nombre || c.comision || c.nombreComite || c.name || '').trim();
            if (!nombreComite && !c.id) continue;

            const cleanNom = nombreComite || c.id;
            const comiteId = c.id ? String(c.id).toLowerCase().trim() : `${conferencia.id.toLowerCase()}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;

            const datosComite = normalizarDatosComite(c.datos_json || c.datos || c.state || c, cleanNom) || {
              comision: cleanNom,
              nombreComite: cleanNom,
              paises: [],
              agendaSesion: {},
              tipoSesion: c.tipo_sesion || c.tipoSesion || 'formal'
            };

            let idFinal = comiteId;
            try {
              const resComite = await conferenceService.crearOActualizarComite(conferencia.id, {
                id: comiteId,
                nombre: cleanNom,
                pin_mesa: c.pin_mesa || datosComite.pin_mesa || null,
                datos_json: datosComite
              });
              if (resComite?.comiteId) idFinal = resComite.comiteId;
            } catch (errC) {
              if (c.mensajes !== undefined && errC.status !== 409) throw errC;
              console.warn('Error al guardar comité en backend:', cleanNom, errC);
            }
            if (c.mensajes !== undefined) {
              await conferenceService.restaurarHistorialComite(conferencia.id, idFinal, c.mensajes);
            }

            try {
              localStorage.setItem(`openmun_comite_data_${idFinal}`, JSON.stringify(datosComite));
              if (c.id && c.id !== idFinal) {
                localStorage.setItem(`openmun_comite_data_${c.id}`, JSON.stringify(datosComite));
              }
            } catch (e) { }

            comitesRestaurados.push({
              id: idFinal,
              nombre: cleanNom,
              pin_mesa: c.pin_mesa || datosComite.pin_mesa || null,
              requierePinMesa: Boolean(c.pin_mesa || datosComite.pin_mesa),
              tipo_sesion: c.tipo_sesion || c.tipoSesion || datosComite?.tipoSesion || 'formal',
              topico_actual: c.topico_actual || datosComite?.agendaSesion?.temaActual || '',
              datos_json: datosComite
            });
            countComites++;
          }
        }

        // 3. Restaurar Avisos
        let countAvisos = 0;
        if (Array.isArray(avisosData)) {
          for (const av of avisosData) {
            if (!av.mensaje) continue;
            try {
              await conferenceService.crearAviso(conferencia.id, {
                comite_id: av.comite_id || null,
                emisor: av.emisor || 'organizacion',
                tipo: av.tipo || 'info',
                mensaje: av.mensaje
              });
              countAvisos++;
            } catch (errAv) {
              console.warn('Error al restaurar aviso:', errAv);
            }
          }
        }

        // 4. Restaurar Checklist
        const checklistData = tablas.checklist || parsed.checklist;
        let countChecklist = 0;
        if (Array.isArray(checklistData)) {
          for (const item of checklistData) {
            const titulo = item.titulo || item.text;
            if (!titulo) continue;
            try {
              await conferenceService.crearTareaChecklist(conferencia.id, {
                comite_id: item.comite_id || null,
                titulo: titulo,
                asignado_a: item.asignado_a || null
              });
              countChecklist++;
            } catch (errChk) {
              console.warn('Error al restaurar tarea de checklist:', errChk);
            }
          }
        }

        // 5. Actualizar Estado de Comités en React inmediatamente y persistir
        if (comitesRestaurados.length > 0) {
          setComites(prev => {
            const map = new Map((prev || []).map(item => [item.id, item]));
            comitesRestaurados.forEach(nc => map.set(nc.id, { ...(map.get(nc.id) || {}), ...nc }));
            const list = Array.from(map.values());
            try {
              localStorage.setItem(`openmun_conf_comites_${conferencia.id}`, JSON.stringify(list));
            } catch (e) { }
            return list;
          });
          setResumenData(prev => {
            const map = new Map((prev || []).map(item => [item.id, item]));
            comitesRestaurados.forEach(nc => map.set(nc.id, { ...(map.get(nc.id) || {}), ...nc }));
            return Array.from(map.values());
          });
        }

        // Invalidar caché y forzar refresco
        conferenceService.invalidarCache?.(conferencia.id);
        await fetchResumen();

        setConfSettingsFeedback({
          type: 'success',
          text: t('ui.importCompletedRestoredCommitteesAnnouncementsAndChecklistTasksTo', { v0: countComites, v1: countAvisos, v2: countChecklist })
        });
      } catch (err) {
        setConfSettingsFeedback({
          type: 'error',
          text: t('ui.errorProcessingJsonFile') + err.message
        });
      } finally {
        setImportandoJSON(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (singleComiteFileInputRef.current) singleComiteFileInputRef.current.value = '';
      }
    };

    reader.onerror = () => {
      setConfSettingsFeedback({
        type: 'error',
        text: t('ui.errorReadingFileFromDevice')
      });
      setImportandoJSON(false);
    };

    reader.readAsText(file);
  };

  // Importar Archivo JSON vía selector de archivo
  const handleImportarConferenciaJSON = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await procesarArchivoConferenciaJSON(file);
  };

  // Manejadores de Drag & Drop para importar JSON arrastrando a la conferencia
  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    // Si estamos editando un comité o hay modal activo, NO interferir con el drag de widgets
    if (comiteEnEdicion || comiteSeleccionado) return;

    const hasFiles = Array.from(e.dataTransfer?.types || []).some(t => t === 'Files');
    if (!hasFiles) return;

    dragCounterRef.current += 1;
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (comiteEnEdicion || comiteSeleccionado) {
      dragCounterRef.current = 0;
      setIsDraggingFile(false);
      return;
    }
    dragCounterRef.current -= 1;
    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0;
      setIsDraggingFile(false);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounterRef.current = 0;
    setIsDraggingFile(false);
    if (comiteEnEdicion || comiteSeleccionado) return;

    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      const file = files[0];
      await procesarArchivoConferenciaJSON(file);
    }
  };

  // Helper para resolver el nombre legible del destinatario del aviso
  const getNombreDestino = (comiteId) => {
    return obtenerEtiquetaDestino(comiteId, listaComitesConsolidada || comites || []).label;
  };

  // Manejar Login Admin de Organización
  const handleAdminLogin = async (e) => {
    if (e) e.preventDefault();
    if (!adminPinInput.trim() || !conferencia?.id) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      await conferenceService.verificarAdmin(conferencia.id, adminPinInput.trim());
      setIsAdminAuthenticated(true);
      if (usesLuaxSessions) setAdminPinInput('');
      else try {
        localStorage.setItem(`openmun_conf_admin_pin_${conferencia.id.toLowerCase()}`, adminPinInput.trim());
      } catch (err) {}
      fetchResumen();
    } catch (err) {
      setErrorMsg(err.message || t('ui.incorrectOrganizerPin'));
    } finally {
      setLoading(false);
    }
  };

  // Guardar / Actualizar Configuración Integral de la Conferencia en Base de Datos (PATCH /api/conferencias/:id)
  const handleGuardarConfiguracionConferencia = async (e) => {
    e.preventDefault();
    if (!conferencia?.id) return;

    // Con el servidor, la sesión de organización ya autoriza el cambio: no se pide el PIN actual (quien
    // entró con su código personal no lo conoce).
    const pinActual = confPinAdminActual.trim() || adminPinInput.trim();
    if (!pinActual && !usesLuaxSessions) {
      setConfSettingsFeedback({
        type: 'error',
        text: t('ui.enterTheCurrentSecretariatPinToAuthorizeChanges')
      });
      return;
    }

    if (usesLuaxSessions && confNuevoPinAdmin.trim() && confNuevoPinAdmin.trim().length < 8) {
      setConfSettingsFeedback({ type: 'error', text: t('ui.orgPinTooShort') });
      return;
    }

    setGuardandoConfSettings(true);
    setConfSettingsFeedback(null);

    try {
      const payload = {
        pin_admin_actual: pinActual
      };

      if (confNombreInput.trim() && confNombreInput.trim() !== conferencia.nombre) {
        payload.nombre = confNombreInput.trim();
      }

      const emailVal = confEmailAdminInput.trim();
      if (emailVal !== (conferencia.email_admin || '')) {
        payload.email_admin = emailVal || null;
      }

      if (cambiarPinAcceso) {
        if (confPinAccesoInput.trim()) {
          payload.pin_acceso = confPinAccesoInput.trim();
        }
      } else if (conferencia.requierePin) {
        payload.pin_acceso = null;
      }

      if (confNuevoPinAdmin.trim()) {
        payload.nuevo_pin_admin = confNuevoPinAdmin.trim();
      }

      const res = await conferenceService.actualizarConferencia(conferencia.id, payload);

      const nuevoNombre = payload.nombre || conferencia.nombre;
      const nuevoEmail = payload.email_admin !== undefined ? payload.email_admin : conferencia.email_admin;
      const nuevoRequierePin = payload.pin_acceso !== undefined ? Boolean(payload.pin_acceso) : conferencia.requierePin;

      setConferencia(prev => prev ? {
        ...prev,
        nombre: nuevoNombre,
        email_admin: nuevoEmail,
        requierePin: nuevoRequierePin
      } : prev);

      if (payload.nuevo_pin_admin) {
        setAdminPinInput(payload.nuevo_pin_admin);
        setConfPinAdminActual(payload.nuevo_pin_admin);
        setConfNuevoPinAdmin('');
      }

      setConfSettingsFeedback({
        type: 'success',
        text: res?.mensaje || t('ui.conferenceUpdatedSuccessfullyInTheDatabase')
      });

      setTimeout(() => setConfSettingsFeedback(null), 5000);
      fetchResumen();
    } catch (err) {
      let mensajeError = err.message || i18n.t('ui.errorUpdatingTheConference');
      if (err.status === 400) {
        mensajeError = i18n.t('ui.theCurrentSecretariatPinIsRequiredToAuthorizeTheOperation');
      } else if (err.status === 401) {
        mensajeError = i18n.t('ui.theCurrentSecretariatPinDoesNotMatchTheRegisteredPin');
      } else if (err.status === 404) {
        mensajeError = 'Conferencia no encontrada en el servidor (Error 404).';
      }
      setConfSettingsFeedback({
        type: 'error',
        text: mensajeError
      });
    } finally {
      setGuardandoConfSettings(false);
    }
  };

  // Crear nuevo comité desde Secretaría (con estado independiente y aislado)
  // PIN de Mesa recién generado para un comité nuevo: se muestra una vez para apuntarlo.
  const [pinMesaGenerado, setPinMesaGenerado] = useState(null);

  const handleCrearComite = async (e) => {
    e.preventDefault();
    if (!nuevoNombreComite.trim() || !conferencia?.id) return;
    // Con el servidor, todo comité tiene PIN de Mesa: sin él, solo se entra como Mesa con la sesión de
    // organización, que se quedaría en el portátil de la Mesa, y la Mesa no podría volver a entrar
    // cuando caducara su sesión. Si se deja vacío, se genera uno.
    let pinMesaNuevo = nuevoPinMesa.trim();
    if (usesLuaxSessions && pinMesaNuevo && pinMesaNuevo.length < 6) {
      alert(t('ui.chairPinTooShort'));
      return;
    }
    const pinGenerado = usesLuaxSessions && !pinMesaNuevo;
    if (pinGenerado) {
      pinMesaNuevo = Array.from(crypto.getRandomValues(new Uint32Array(6)), n => String(n % 10)).join('');
    }
    setCreandoComite(true);
    try {
      const cleanNom = nuevoNombreComite.trim();
      const customId = `${conferencia.id.toLowerCase()}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;

      const initialComiteState = {
        comision: cleanNom,
        nombreComite: cleanNom,
        paises: [],
        agendaSesion: {},
        oradoresCola: [],
        oradoresCaucus: [],
        mociones: [],
        tipoSesion: 'formal'
      };

      // Guardar localmente indexado por ID
      try {
        localStorage.setItem(`openmun_comite_data_${customId}`, JSON.stringify(initialComiteState));
      } catch (e) { }

      // Guardar en la Base de Datos
      const res = await conferenceService.crearOActualizarComite(conferencia.id, {
        id: customId,
        nombre: cleanNom,
        pin_mesa: pinMesaNuevo || null,
        datos_json: initialComiteState
      });

      const nuevoComiteObj = {
        id: res?.comiteId || customId,
        nombre: cleanNom,
        pin_mesa: usesLuaxSessions ? null : (pinMesaNuevo || null),
        requierePinMesa: Boolean(pinMesaNuevo),
        datos_json: initialComiteState,
        tipo_sesion: 'formal'
      };

      setComites(prev => {
        const updated = [...prev, nuevoComiteObj];
        try {
          localStorage.setItem(`openmun_conf_comites_${conferencia.id}`, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });
      setNuevoNombreComite('');
      setNuevoPinMesa('');
      setPinMesaGenerado(pinGenerado ? { comite: cleanNom, codigo: nuevoComiteObj.id, pin: pinMesaNuevo } : null);
      fetchResumen();
    } catch (err) {
      alert(t('ui.errorCreatingCommittee') + err.message);
    } finally {
      setCreandoComite(false);
    }
  };

  // Emitir aviso desde Secretaría por Base de Datos
  const handleEmitirAviso = async (e) => {
    e.preventDefault();
    if (!avisoMensaje.trim() || !conferencia?.id) return;
    setEnviandoAviso(true);
    setAvisoFeedback(null);
    try {
      let targetComite = null;
      if (avisoDestino === 'STAFF' || avisoDestino === 'STAFF_ALL') {
        targetComite = 'STAFF_ALL';
      } else if (avisoDestino === 'CHAIRS_ALL') {
        targetComite = 'CHAIRS_ALL';
      } else if (avisoDestino && avisoDestino !== '' && avisoDestino !== 'GLOBAL') {
        targetComite = avisoDestino;
      }

      const res = await conferenceService.crearAviso(conferencia.id, {
        comite_id: targetComite,
        emisor: 'Organización / Secretaría General',
        tipo: avisoTipo,
        mensaje: avisoMensaje.trim()
      });
      if (res) {
        setAvisoMensaje('');
        setAvisoFeedback(t('ui.announcementSavedToTheDatabaseAndIssuedSuccessfully'));
        fetchResumen();
        setTimeout(() => setAvisoFeedback(null), 3000);
      }
    } catch (err) {
      alert(t('ui.errorIssuingAnnouncement') + err.message);
    } finally {
      setEnviandoAviso(false);
    }
  };

  // Emitir mensaje / aviso desde Staff por Base de Datos
  const handleEnviarMensajeStaff = async (e) => {
    e.preventDefault();
    if (!staffMensaje.trim() || !conferencia?.id) return;
    setEnviandoMensajeStaff(true);
    setStaffFeedback(null);
    try {
      let targetComite = null;

      if (staffDestino === 'SECRETARIA' || staffDestino === 'ORGANIZACION') {
        targetComite = 'SECRETARIA';
      } else if (staffDestino === 'STAFF_ALL') {
        targetComite = 'STAFF_ALL';
      } else if (staffDestino === 'CHAIRS_ALL') {
        targetComite = 'CHAIRS_ALL';
      } else if (staffDestino === 'GLOBAL' || !staffDestino) {
        targetComite = null;
      } else {
        targetComite = staffDestino; // e.g. 'STAFF_COMITE_<id>', 'CHAIR_<id>', '<id>'
      }

      const res = await conferenceService.crearAviso(conferencia.id, {
        comite_id: targetComite,
        emisor: 'Staff General',
        tipo: staffPrioridad,
        mensaje: staffMensaje.trim()
      });

      if (res) {
        setStaffMensaje('');
        setStaffFeedback(t('ui.messageSentSuccessfullyToTheCentralDatabase'));
        fetchResumen();
        setTimeout(() => setStaffFeedback(null), 3000);
      }
    } catch (err) {
      alert(t('ui.errorSendingMessage') + err.message);
    } finally {
      setEnviandoMensajeStaff(false);
    }
  };

  // Borrar aviso en Base de Datos (toda la conferencia)
  const handleBorrarAviso = async (avisoId) => {
    const ok = await confirm({
      title: t('avisos.deleteNoticeTitle', 'Borrar aviso'),
      message: t('avisos.deleteNoticeConfirm', '¿Seguro que deseas borrar este aviso para toda la conferencia?'),
      confirmText: t('common.delete', 'Eliminar'),
      cancelText: t('common.cancel', 'Cancelar'),
      type: 'danger'
    });
    if (!ok) return;
    try {
      await conferenceService.desactivarAviso(avisoId, conferencia?.id);
      setAvisosActivos(prev => prev.filter(a => a.id !== avisoId));
    } catch (err) {
      confirm.alert(t('ui.errorDeletingAnnouncement') + err.message);
    }
  };

  // Ignorar aviso en la vista actual
  const handleIgnorarAviso = (avisoId) => {
    ignorarAviso(avisoId);
    setAvisosActivos(prev => prev.filter(a => a.id !== avisoId));
  };

  // Eliminar comité
  const handleEliminarComite = async (comiteId) => {
    if (!comiteId) return;
    const ok = await confirm({
      title: t('ui.deleteCommittee', 'Eliminar comité'),
      message: t('ui.deleteThisCommitteeFromTheConferenceThisActionCannotBe'),
      confirmText: t('common.delete', 'Eliminar'),
      cancelText: t('common.cancel', 'Cancelar'),
      type: 'danger'
    });
    if (!ok) return;
    try {
      await conferenceService.eliminarComite(comiteId, conferencia?.id);
      
      // Limpiar datos locales específicos del comité
      try {
        localStorage.removeItem(`openmun_comite_data_${comiteId}`);
      } catch (e) {}

      // Actualizar localStorage de comités de la conferencia
      if (conferencia?.id) {
        try {
          const localSaved = localStorage.getItem(`openmun_conf_comites_${conferencia.id}`);
          if (localSaved) {
            const parsed = JSON.parse(localSaved);
            if (Array.isArray(parsed)) {
              const filtrados = parsed.filter(c => c.id !== comiteId);
              localStorage.setItem(`openmun_conf_comites_${conferencia.id}`, JSON.stringify(filtrados));
            }
          }
        } catch (e) {}
      }

      setComites(prev => prev.filter(c => c.id !== comiteId));
      setResumenData(prev => prev.filter(c => c.id !== comiteId));

      if (comiteEnEdicion?.id === comiteId) {
        setComiteEnEdicion(null);
      }

      conferenceService.invalidarCache?.(conferencia?.id);
      await fetchResumen();
    } catch (err) {
      alert(t('ui.errorDeletingCommittee') + err.message);
    }
  };

  // Sincronizar nombre de comité en edición si cambia desde el widget EstablecerAgenda
  useEffect(() => {
    if (comiteEnEdicion && nombreComite && nombreComite.trim() && nombreComite.trim() !== comiteEnEdicion.nombre) {
      setComiteEnEdicion(prev => prev ? { ...prev, nombre: nombreComite.trim() } : null);
    }
  }, [nombreComite, comiteEnEdicion]);

  // Abrir editor integral de Secretaría para un comité (aislado e independiente)
  const handleAbrirEditorComite = async (comite) => {
    if (usesLuaxSessions) {
      try {
        comite = await conferenceService.obtenerComite(comite.id, conferencia.id);
      } catch (err) {
        alert(t('ui.errorLoadingCommittee') + ': ' + err.message);
        return;
      }
    }

    // Asegurar que ninguna mesa activa sincronice datos en segundo plano mientras estamos en Secretaría
    localStorage.removeItem('openmun_mesa_activa');

    setComiteEnEdicion(comite);
    setSecretariaWidgetTab('AGENDA');
    setGuardadoFeedback(null);
    setComiteEditorPinMesa(usesLuaxSessions ? '' : (comite.pin_mesa || ''));
    setComiteEditorTipoSesion(comite.tipo_sesion || 'formal');

    // Cargar datos aislados estrictos de este comité
    let datos = comite.datos_json;
    if (typeof datos === 'string') {
      try { datos = JSON.parse(datos); } catch (e) { datos = null; }
    }
    
    // Si no tiene datos completos o están vacíos, pedir directamente al servidor remoto
    if (!usesLuaxSessions && (!datos || Object.keys(datos).length === 0 || (!datos.paises && !datos.agendaSesion))) {
      try {
        const remoto = await conferenceService.obtenerComite(comite.id);
        if (remoto?.datos_json) {
          let parsedRemoto = remoto.datos_json;
          if (typeof parsedRemoto === 'string') {
            try { parsedRemoto = JSON.parse(parsedRemoto); } catch (e) {}
          }
          if (parsedRemoto && Object.keys(parsedRemoto).length > 0) {
            datos = parsedRemoto;
          }
        }
      } catch (e) {
        console.warn('Error al obtener comité remoto para edición:', e);
      }
    }

    if (!usesLuaxSessions && (!datos || Object.keys(datos).length === 0)) {
      try {
        const localSaved = localStorage.getItem(`openmun_comite_data_${comite.id}`);
        if (localSaved) datos = JSON.parse(localSaved);
      } catch (e) { }
    }

    establecerEstadoComiteCompleto(datos || {
      comision: comite.nombre,
      nombreComite: comite.nombre,
      paises: [],
      agendaSesion: {},
      oradoresCola: [],
      mociones: [],
      tipoSesion: comite.tipo_sesion || 'formal'
    }, comite.nombre);
  };

  // Datos del comité tal como los tiene el editor (lo que se guardaría).
  const datosDelEditor = (prevDatos, nombreActualizado, tipoSesionActualizado, pinMesaActualizado) => {
    return {
      ...prevDatos,
      comision: nombreActualizado,
      nombreComite: nombreActualizado,
      paises: Array.isArray(paises) ? paises : (prevDatos.paises || []),
      agendaSesion: agendaSesion || prevDatos.agendaSesion || {},
      oradoresCola: Array.isArray(oradoresCola) ? oradoresCola : (prevDatos.oradoresCola || []),
      oradoresCaucus: Array.isArray(oradoresCaucus) ? oradoresCaucus : (prevDatos.oradoresCaucus || []),
      registroIntervenciones: Array.isArray(registroIntervenciones) && registroIntervenciones.length > 0 ? registroIntervenciones : (prevDatos.registroIntervenciones || []),
      mociones: Array.isArray(mociones) ? mociones : (prevDatos.mociones || []),
      historicoMociones: Array.isArray(historicoMociones) && historicoMociones.length > 0 ? historicoMociones : (prevDatos.historicoMociones || []),
      caucusActivo: caucusActivo !== undefined && caucusActivo !== null ? caucusActivo : (prevDatos.caucusActivo || null),
      votacionSesion: votacionSesion !== undefined && votacionSesion !== null ? votacionSesion : (prevDatos.votacionSesion || null),
      enmiendasSesion: enmiendasSesion !== undefined && enmiendasSesion !== null ? enmiendasSesion : (prevDatos.enmiendasSesion || null),
      proyectoResolucion: enmiendasSesion !== undefined && enmiendasSesion !== null ? enmiendasSesion : (prevDatos.proyectoResolucion || null),
      eventosCrisis: prevDatos.eventosCrisis || [],
      relojCrisis: prevDatos.relojCrisis || null,
      notes: prevDatos.notes || [],
      notasOradores: (prevDatos.notasOradores && prevDatos.notasOradores.length > 0)
        ? prevDatos.notasOradores
        : (() => {
            try {
              const local = JSON.parse(localStorage.getItem('openmun_notas_oradores') || '[]');
              return Array.isArray(local) ? local : [];
            } catch { return []; }
          })(),
      ajustesHistorico: (prevDatos.ajustesHistorico && Object.keys(prevDatos.ajustesHistorico).length > 0)
        ? prevDatos.ajustesHistorico
        : {
            discursosExtra: (() => { try { return JSON.parse(localStorage.getItem('openmun_historico_discursos_extra') || '{}'); } catch { return {}; } })(),
            preguntasExtra: (() => { try { return JSON.parse(localStorage.getItem('openmun_historico_preguntas_extra') || '{}'); } catch { return {}; } })(),
            tiempoExtra: (() => { try { return JSON.parse(localStorage.getItem('openmun_historico_tiempo_extra') || '{}'); } catch { return {}; } })()
          },
      roomSettings: prevDatos.roomSettings || null,
      config: prevDatos.config || null,
      tipoSesion: tipoSesionActualizado,
      pin_mesa: usesLuaxSessions ? undefined : pinMesaActualizado
    };
  };

  const datosAbiertos = (comite) => {
    let datos = comite?.datos_json;
    if (typeof datos === 'string') {
      try { datos = JSON.parse(datos); } catch { datos = {}; }
    }
    return datos && typeof datos === 'object' ? datos : {};
  };

  // Lo que había en el editor al abrirlo. Con la sala en vivo, guardar envía solo lo que el
  // editor cambió: una copia entera devolvería la sala al momento de abrir el editor y borraría
  // lo que las Mesas hicieron desde entonces (lista de oradores, votos, mociones).
  const baseEditorRef = useRef(null);
  useEffect(() => {
    if (!comiteEnEdicion) {
      baseEditorRef.current = null;
      return;
    }
    if (!usesLuaxSessions || baseEditorRef.current?.id === comiteEnEdicion.id) return;
    const prevDatos = datosAbiertos(comiteEnEdicion);
    baseEditorRef.current = {
      id: comiteEnEdicion.id,
      datos: datosDelEditor(prevDatos, (nombreComite || comiteEnEdicion.nombre || '').trim(), comiteEditorTipoSesion || tipoSesion || 'formal', undefined)
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comiteEnEdicion?.id, usesLuaxSessions]);

  // Guardar cambios del comité en Base de Datos
  const handleGuardarCambiosComite = async () => {
    if (!comiteEnEdicion || !conferencia?.id) return;
    if (usesLuaxSessions && comiteEditorPinMesa?.trim() && comiteEditorPinMesa.trim().length < 6) {
      alert(t('ui.chairPinTooShort'));
      return false;
    }
    setGuardandoComite(true);
    setGuardadoFeedback(null);
    try {
      const nombreActualizado = (nombreComite || comiteEnEdicion.nombre || '').trim();
      const pinMesaActualizado = comiteEditorPinMesa?.trim() || (usesLuaxSessions && comiteEditorPinMesa !== null ? undefined : null);
      const tipoSesionActualizado = comiteEditorTipoSesion || tipoSesion || 'formal';

      const prevDatos = datosAbiertos(comiteEnEdicion);
      const estadoActual = datosDelEditor(prevDatos, nombreActualizado, tipoSesionActualizado, pinMesaActualizado);
      const base = baseEditorRef.current?.id === comiteEnEdicion.id ? baseEditorRef.current.datos : null;
      const datosCambiados = usesLuaxSessions && base
        ? Object.fromEntries(Object.entries(estadoActual).filter(([clave, valor]) =>
            clave !== 'pin_mesa' && JSON.stringify(valor ?? null) !== JSON.stringify(base[clave] ?? null)))
        : estadoActual;

      const cambios = {
        nombre: nombreActualizado,
        pin_mesa: pinMesaActualizado,
        ...(Object.keys(datosCambiados).length ? { datos_json: datosCambiados } : {})
      };
      if (usesLuaxSessions) {
        await conferenceService.actualizarComite(comiteEnEdicion.id, {
          ...cambios,
          tipo_sesion: tipoSesionActualizado
        }, conferencia.id);
        setComiteEditorPinMesa(current => current === comiteEditorPinMesa ? '' : current);
        baseEditorRef.current = { id: comiteEnEdicion.id, datos: estadoActual };
      } else {
        await conferenceService.crearOActualizarComite(conferencia.id, { id: comiteEnEdicion.id, ...cambios });
      }

      // Guardar también localmente para este comité
      try {
        localStorage.setItem(`openmun_comite_data_${comiteEnEdicion.id}`, JSON.stringify(estadoActual));
        if (!usesLuaxSessions && pinMesaActualizado) {
          localStorage.setItem(`openmun_comite_pin_${comiteEnEdicion.id}`, pinMesaActualizado);
        } else {
          localStorage.removeItem(`openmun_comite_pin_${comiteEnEdicion.id}`);
        }
      } catch (e) { }

      // Actualizar en el estado local de comites y persistir
      setComites(prev => {
        const updated = prev.map(c => c.id === comiteEnEdicion.id ? {
          ...c,
          nombre: nombreActualizado,
          pin_mesa: estadoActual.pin_mesa,
          requierePinMesa: comiteEditorTienePin,
          tipo_sesion: tipoSesionActualizado,
          datos_json: estadoActual
        } : c);
        try {
          localStorage.setItem(`openmun_conf_comites_${conferencia.id}`, JSON.stringify(updated));
        } catch (e) { }
        return updated;
      });

      setResumenData(prev => prev.map(r => r.id === comiteEnEdicion.id ? {
        ...r,
        nombre: nombreActualizado,
        pin_mesa: estadoActual.pin_mesa,
        requierePinMesa: comiteEditorTienePin,
        tipo_sesion: tipoSesionActualizado,
        datos_json: estadoActual
      } : r));

      setComiteEnEdicion(prev => prev ? {
        ...prev,
        nombre: nombreActualizado,
        pin_mesa: estadoActual.pin_mesa,
        requierePinMesa: comiteEditorTienePin,
        tipo_sesion: tipoSesionActualizado,
        datos_json: estadoActual
      } : null);

      conferenceService.invalidarCache?.(conferencia.id);

      setGuardadoFeedback(t('ui.committeeDataSavedSuccessfullyToTheCentralServer'));
      setTimeout(() => setGuardadoFeedback(null), 3000);
      fetchResumen();
      return true;
    } catch (err) {
      alert(t('ui.errorSavingCommitteeData') + err.message);
      return false;
    } finally {
      setGuardandoComite(false);
    }
  };

  // Cerrar modal de comité guardando también los cambios / archivo
  const handleCerrarEditorComite = async () => {
    if (guardandoComite || (comiteEnEdicion && conferencia?.id && !(await handleGuardarCambiosComite()))) return;
    setComiteEnEdicion(null);
  };

  // Entrar a Comité como Mesa Directiva (Chair) - Carga JSON aislado y entra
  const handleEntrarComoMesa = async (comite) => {
    if (comite.requierePinMesa) {
      if (usesLuaxSessions && conferenceService.hasLuaxChair(comite.id)) {
        await ejecutarEntradaMesa(comite);
        return;
      }
      const savedPin = usesLuaxSessions ? '' : localStorage.getItem(`openmun_comite_pin_${comite.id}`);
      if (savedPin && (!comite.pin_mesa || savedPin === comite.pin_mesa)) {
        await ejecutarEntradaMesa(comite, savedPin);
        return;
      }
      setComiteSeleccionado(comite);
      setPinMesaInput(savedPin || '');
      setPinMesaError(null);
      return;
    }
    await ejecutarEntradaMesa(comite);
  };

  const ejecutarEntradaMesa = async (comite, pin = '') => {
    setLoading(true);
    try {
      if (usesLuaxSessions) {
        if (!conferenceService.hasLuaxChair(comite.id)) {
          if (comite.requierePinMesa) await conferenceService.verificarPinMesa(comite.id, pin);
          else await conferenceService.enterLuaxChairWithoutPin(conferencia.id, comite.id);
        }
      } else if (comite.requierePinMesa) {
        if (!pin || !pin.trim()) {
          throw new Error(t('ui.enterTheChairPinToAccessThisCommittee'));
        }
        await conferenceService.verificarPinMesa(comite.id, pin, comite.pin_mesa);
        try {
          localStorage.setItem(`openmun_comite_pin_${comite.id}`, pin.trim());
        } catch (e) {}
      }

      const prevComiteId = localStorage.getItem('openmun_current_comite_id') || localStorage.getItem('openmun_last_room_id');
      if (prevComiteId && prevComiteId !== comite.id) {
        SESSION_STORAGE_KEYS.forEach(k => {
          // No borrar el PIN que acabamos de guardar
          if (k !== `openmun_comite_pin_${comite.id}`) {
            try { localStorage.removeItem(k); } catch (e) {}
          }
        });
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new CustomEvent('openmun_session_cleared'));
      }

      localStorage.setItem('openmun_current_comite_id', comite.id);
      localStorage.setItem('openmun_current_conf_id', conferencia.id);
      localStorage.setItem('openmun_mesa_activa', 'true');
      localStorage.setItem('openmun_user_role', 'chair');
      localStorage.setItem('openmun_last_room_id', comite.id);

      // Cargar JSON aislado del comité
      let datosComite = comite.datos_json;
      if (typeof datosComite === 'string') {
        try {
          datosComite = JSON.parse(datosComite);
        } catch (e) {
          datosComite = null;
        }
      }
      if (!datosComite || Object.keys(datosComite).length === 0 || (!datosComite.paises && !datosComite.agendaSesion)) {
        try {
          const remoto = await conferenceService.obtenerComite(comite.id);
          if (remoto?.datos_json) {
            let parsedRemoto = remoto.datos_json;
            if (typeof parsedRemoto === 'string') {
              try { parsedRemoto = JSON.parse(parsedRemoto); } catch (e) {}
            }
            if (parsedRemoto && Object.keys(parsedRemoto).length > 0) {
              datosComite = parsedRemoto;
            }
          }
        } catch (e) { }
      }
      if (!datosComite || Object.keys(datosComite).length === 0) {
        try {
          const localSaved = localStorage.getItem(`openmun_comite_data_${comite.id}`);
          if (localSaved) datosComite = JSON.parse(localSaved);
        } catch (e) { }
      }

      establecerEstadoComiteCompleto(datosComite || {
        comision: comite.nombre,
        nombreComite: comite.nombre,
        paises: [],
        agendaSesion: {},
        tipoSesion: comite.tipo_sesion || 'formal'
      }, comite.nombre);

      if (comite.tipo_sesion) {
        cambiarTipoSesion(comite.tipo_sesion, false);
      }

      // Indicar que la navegación debe ir a COMIENZO con toast de confirmación
      localStorage.setItem('openmun_pending_nav_tab', 'COMIENZO');
      localStorage.setItem('openmun_pending_toast', JSON.stringify({
        type: 'success',
        title: t('ui.sessionLoadedSuccessfully'),
        message: t('ui.youHaveJoinedTheChairOf', { v0: comite.nombre }),
        duration: 4000
      }));

      // Entrar al Dashboard de moderación directamente
      if (typeof onExit === 'function') {
        onExit();
      } else {
        setViewMode('chair');
      }
    } catch (err) {
      setPinMesaError(err.message || t('ui.incorrectChairPin2'));
    } finally {
      setLoading(false);
    }
  };

  // Entrar directamente como Staff a un comité específico
  const handleEntrarComoStaff = async (comite) => {
    const prevComiteId = localStorage.getItem('openmun_current_comite_id') || localStorage.getItem('openmun_last_room_id');
    if (prevComiteId && prevComiteId !== comite.id) {
      SESSION_STORAGE_KEYS.forEach(k => {
        try { localStorage.removeItem(k); } catch (e) {}
      });
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('openmun_session_cleared'));
    }

    localStorage.setItem('openmun_current_comite_id', comite.id);
    localStorage.setItem('openmun_current_conf_id', conferencia.id);
    localStorage.setItem('openmun_user_role', 'staff');
    localStorage.setItem('openmun_last_room_id', comite.id);
    if (!usesLuaxSessions) {
      setViewMode('staff');
      return;
    }
    // Con el servidor la consola de Staff tiene que estar en la sala para ver el comité en vivo y
    // enviar notas y avisos: la organización abre la sesión de Staff sin contraseña; el Staff de toda
    // la conferencia entra con la suya. Sin ninguna, se pide la contraseña de Staff del comité.
    try {
      if (conferenceService.hasLuaxOrganization(conferencia.id)) {
        await conferenceService.enterLuaxRoleWithoutPin(conferencia.id, comite.id, 'staff');
      }
      if (conferenceService.hasLuaxOrganization(conferencia.id) || conferenceService.hasLuaxConferenceStaff(conferencia.id)) {
        if (await joinRoom({ targetRoomId: comite.id, targetRole: 'staff' })) return;
      }
    } catch { /* se pide la contraseña abajo */ }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', comite.id);
      url.searchParams.set('role', 'staff');
      window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    } catch { /* sin URL: el código se escribe a mano */ }
    setViewMode('join');
  };

  // Helper para estados de sesión según openmun-design (tokens y semántica)
  const getStatusBadge = (tipo) => {
    switch (tipo) {
      case 'informal':
        return {
          label: t('conferences.statusInformal'),
          color: 'var(--warning-color)',
          bg: 'var(--warning-soft)',
          border: 'var(--subborder-color)',
          solidBg: 'var(--warning-solid)',
          solidText: '#ffffff'
        };
      case 'receso':
        return {
          label: t('conferences.statusRecess'),
          color: 'var(--muted-text)',
          bg: 'var(--input-bg)',
          border: 'var(--subborder-color)',
          solidBg: 'var(--muted-text)',
          solidText: '#ffffff'
        };
      case 'votacion':
        return {
          label: t('conferences.statusVoting'),
          color: 'var(--info-color)',
          bg: 'var(--info-soft)',
          border: 'var(--subborder-color)',
          solidBg: 'var(--info-solid)',
          solidText: '#ffffff'
        };
      case 'formal':
      default:
        return {
          label: t('conferences.statusFormal'),
          color: 'var(--success-color)',
          bg: 'var(--success-soft)',
          border: 'var(--subborder-color)',
          solidBg: 'var(--success-solid)',
          solidText: '#ffffff'
        };
    }
  };

  // Combinar y consolidar todos los comités (desde comites locales, resumenData de BD y almacenamiento persistente)
  const listaComitesConsolidada = useMemo(() => {
    const comitesMap = new Map();

    try {
      if (conferencia?.id) {
        const localSaved = localStorage.getItem(`openmun_conf_comites_${conferencia.id}`);
        if (localSaved) {
          const parsed = JSON.parse(localSaved);
          if (Array.isArray(parsed)) {
            parsed.forEach(lc => {
              if (lc && (lc.id || lc.nombre)) {
                const idKey = String(lc.id || lc.nombre).toLowerCase().trim();
                comitesMap.set(idKey, { ...lc, id: lc.id || idKey });
              }
            });
          }
        }
      }
    } catch (e) { }

    (comites || []).forEach(c => {
      if (c && (c.id || c.nombre)) {
        const idKey = String(c.id || c.nombre).toLowerCase().trim();
        comitesMap.set(idKey, { ...(comitesMap.get(idKey) || {}), ...c, id: c.id || idKey });
      }
    });

    (resumenData || []).forEach(r => {
      if (r && (r.id || r.nombre)) {
        const idKey = String(r.id || r.nombre).toLowerCase().trim();
        const existing = comitesMap.get(idKey) || {};
        comitesMap.set(idKey, {
          ...existing,
          ...r,
          id: r.id || existing.id || idKey,
          // Preservar existing.nombre si ya tiene nombre modificado localmente
          nombre: existing.nombre || r.nombre || idKey,
          pin_mesa: r.pin_mesa !== undefined ? r.pin_mesa : existing.pin_mesa,
          requierePinMesa: r.requierePinMesa !== undefined ? r.requierePinMesa : (r.pin_mesa ? true : existing.requierePinMesa),
          tipo_sesion: r.tipo_sesion || existing.tipo_sesion || 'formal',
          topico_actual: r.topico_actual || existing.topico_actual || '',
          actualizado_en: r.actualizado_en || existing.actualizado_en || '',
          datos_json: r.datos_json || existing.datos_json || {}
        });
      }
    });
    return Array.from(comitesMap.values());
  }, [comites, resumenData, conferencia?.id]);

  const comitesFiltrados = listaComitesConsolidada.filter(c =>
    c.nombre?.toLowerCase().includes(filtroComite.toLowerCase()) ||
    c.id?.toLowerCase().includes(filtroComite.toLowerCase())
  );

  // Tokens de estilo
  const bgMain = 'var(--bg-color)';
  const bgCard = 'var(--panel-color)';
  const borderCol = 'var(--border-color)';
  const textMuted = 'var(--muted-text)';
  const headerBg = 'var(--card-header-bg)';

  // ─────────────────────────────────────────────────────────────
  // VISTA 1: BUSCADOR SI NO HAY CONFERENCIA CARGADA (UNIRSE A CONFERENCIA)
  // ─────────────────────────────────────────────────────────────
  if (!conferencia) {
    return (
      <div
        style={{
          minHeight: '100vh',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '8rem 1rem 1.5rem',
          backgroundColor: 'var(--bg-color)',
          color: 'var(--text-color)',
          fontFamily: 'var(--font-family)',
          position: 'relative',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
          <ConsoleNavbar
            title={t('conferences.title', 'Conferencias')}
            showContext={false}
            isLight={isLight}
            toggleThemeMode={toggleThemeMode}
            setIsAccessOpen={setIsAccessOpen}
            onBack={onExit}
          />
        </div>

        {/* Tarjeta de Acceso alineada al sistema de diseño */}
        <div
          style={{
            width: '100%',
            maxWidth: '440px',
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius, 6px)',
            padding: '2rem 1.75rem',
            boxShadow: isLight ? '0 1px 3px rgba(0, 0, 0, 0.05)' : 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            boxSizing: 'border-box'
          }}
        >
          {/* Cabecera / Identidad */}
          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'center' }}>
              <OpenMunLogo height={48} isLight={isLight} />
            </div>

            <h1
              style={{
                fontSize: '1.2rem',
                fontWeight: '650',
                margin: '0 0 0.35rem 0',
                color: 'var(--text-color)',
                letterSpacing: '-0.01em'
              }}
            >
              {t('conferences.joinTitle', 'Unirse a una Conferencia')}
            </h1>

            <p
              style={{
                fontSize: '0.82rem',
                color: 'var(--muted-text)',
                margin: 0,
                lineHeight: 1.45,
                maxWidth: '380px'
              }}
            >
              {t('conferences.joinSubtitle', 'Introduce el código o ID de la conferencia para acceder a sus comités o al panel de secretaría.')}
            </p>
          </div>

          {/* Banner semántico de error */}
          {errorMsg && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem',
                padding: '0.65rem 0.85rem',
                borderRadius: 'var(--border-radius, 6px)',
                backgroundColor: 'var(--danger-soft)',
                border: '1px solid var(--danger-color)',
                color: 'var(--danger-color)',
                fontSize: '0.82rem',
                lineHeight: 1.4
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
              <div style={{ flex: 1, fontWeight: '500' }}>{errorMsg}</div>
            </div>
          )}

          {/* Formulario */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              cargarConferencia(confIdInput, pinAccesoInput);
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}
          >
            {/* Campo Código / ID */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', textAlign: 'left' }}>
              <label
                htmlFor="conference-join-id"
                style={{
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  color: 'var(--text-color)'
                }}
              >
                {t('conferences.confId', 'Código / Identificador (ID)')}
              </label>

              <div>
                <input
                  id="conference-join-id"
                  type="text"
                  required
                  autoFocus
                  autoComplete="off"
                  spellCheck="false"
                  value={confIdInput}
                  onChange={(e) => {
                    const val = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, '');
                    setConfIdInput(val);
                    try {
                      const savedPin = localStorage.getItem(`openmun_conf_pin_${val}`);
                      if (savedPin) setPinAccesoInput(savedPin);
                    } catch (err) {}
                  }}
                  placeholder={t('conferences.confIdPlaceholder', 'ej. hmun2026')}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--input-bg)',
                    color: 'var(--text-color)',
                    fontSize: '0.88rem',
                    fontFamily: 'monospace',
                    boxSizing: 'border-box',
                    outline: 'none',
                    transition: 'border-color 0.15s ease, box-shadow 0.15s ease'
                  }}
                  onFocus={(e) => {
                    e.target.style.borderColor = 'var(--accent-color)';
                    e.target.style.boxShadow = '0 0 0 2px var(--accent-soft)';
                  }}
                  onBlur={(e) => {
                    e.target.style.borderColor = 'var(--border-color)';
                    e.target.style.boxShadow = 'none';
                  }}
                />
              </div>

              <span style={{ fontSize: '0.74rem', color: 'var(--muted-text)', lineHeight: 1.35 }}>
                {t('conferences.confIdHelp', 'Identificador único y corto para que los delegados encuentren tu evento.')}
              </span>
            </div>

            {/* Campo PIN de Acceso */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', textAlign: 'left' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label
                  htmlFor="conference-join-pin"
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    color: 'var(--text-color)'
                  }}
                >
                  {t('conferences.accessPin', 'PIN de Acceso General')}
                </label>
                <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>
                  {t('common.optional', '(Opcional)')}
                </span>
              </div>

              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <input
                  id="conference-join-pin"
                  type={mostrarPinAcceso ? 'text' : 'password'}
                  value={pinAccesoInput}
                  onChange={(e) => setPinAccesoInput(e.target.value)}
                  placeholder="••••••"
                  style={{
                    width: '100%',
                    padding: '0.65rem 2.4rem 0.65rem 0.85rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    border: '1px solid var(--border-color)',
                    backgroundColor: 'var(--input-bg)',
                    color: 'var(--text-color)',
                    fontSize: '0.88rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                    transition: 'border-color 0.15s ease, box-shadow 0.15s ease'
                  }}
                  onFocus={(e) => {
                    e.target.style.borderColor = 'var(--accent-color)';
                    e.target.style.boxShadow = '0 0 0 2px var(--accent-soft)';
                  }}
                  onBlur={(e) => {
                    e.target.style.borderColor = 'var(--border-color)';
                    e.target.style.boxShadow = 'none';
                  }}
                />

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={mostrarPinAcceso ? t('ui.hidePin') : t('ui.showPin')}
                  onClick={() => setMostrarPinAcceso(!mostrarPinAcceso)}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    background: 'none',
                    border: 'none',
                    color: 'var(--muted-text)',
                    cursor: 'pointer',
                    padding: '4px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: '4px',
                    transition: 'color 0.15s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.color = 'var(--text-color)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.color = 'var(--muted-text)';
                  }}
                >
                  {mostrarPinAcceso ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>

              <span style={{ fontSize: '0.74rem', color: 'var(--muted-text)', lineHeight: 1.35 }}>
                {t('conferences.accessPinHelp', 'Si se deja vacío, la lista de comités será pública para cualquier participante.')}
              </span>
            </div>

            {/* Botón Principal de Envío */}
            <button
              type="submit"
              disabled={loading}
              style={{
                marginTop: '0.5rem',
                padding: '0.72rem 1.15rem',
                borderRadius: 'var(--border-radius, 6px)',
                backgroundColor: 'var(--btn-bg)',
                color: 'var(--btn-text, #ffffff)',
                border: '1px solid transparent',
                fontSize: '0.88rem',
                fontWeight: '650',
                cursor: loading ? 'not-allowed' : 'pointer',
                opacity: loading ? 0.6 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                transition: 'filter 0.15s ease, opacity 0.15s ease',
                outline: 'none'
              }}
              onMouseEnter={(e) => {
                if (!loading) e.currentTarget.style.filter = 'brightness(1.08)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.filter = 'none';
              }}
              onFocus={(e) => {
                e.currentTarget.style.outline = '2px solid var(--accent-color)';
                e.currentTarget.style.outlineOffset = '2px';
              }}
              onBlur={(e) => {
                e.currentTarget.style.outline = 'none';
              }}
            >
              {loading ? (
                <>
                  <RefreshCw className="animate-spin" size={16} />
                  <span>{t('common.loading', 'Accediendo...')}</span>
                </>
              ) : (
                <>
                  <Building2 size={16} />
                  <span>{t('conferences.enterConf', 'Entrar a la Conferencia')}</span>
                </>
              )}
            </button>
          </form>

          {profileOnlyConfId && profileOnlyConfId === confIdInput.trim().toLowerCase() && (
            <AccesoOrganizacionPin
              conferenceId={profileOnlyConfId}
              onAccess={() => { setProfileOnlyConfId(''); setActiveMainTab('SECRETARIA'); cargarConferencia(profileOnlyConfId); }}
            />
          )}
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // VISTA PRINCIPAL CON 3 PESTAÑAS
  // ─────────────────────────────────────────────────────────────
  return (
    <div
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={`dashboard-shell openmun-conference-layout ${isLight ? 'is-light' : 'is-dark'}`}
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: bgMain,
        color: 'var(--text-color)',
        position: 'relative'
      }}
    >
      {/* Overlay Drag & Drop cuando se arrastra un archivo JSON sobre la conferencia */}
      {isDraggingFile && !comiteEnEdicion && !comiteSeleccionado && (
        <div style={{
          position: 'fixed',
          inset: 0,
          zIndex: 99999,
          backgroundColor: isLight ? 'rgba(241, 245, 249, 0.88)' : 'rgba(15, 23, 42, 0.88)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          pointerEvents: 'none',
          padding: '2rem'
        }}>
          <div style={{
            border: '2px dashed var(--accent-color)',
            borderRadius: 'var(--border-radius, 6px)',
            padding: '3.5rem 2.5rem',
            backgroundColor: 'var(--accent-soft)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            textAlign: 'center',
            maxWidth: '560px',
            width: '90%'
          }}>
            <div style={{
              width: '64px',
              height: '64px',
              borderRadius: 'var(--border-radius, 6px)',
              backgroundColor: 'var(--btn-bg)',
              color: 'var(--btn-text, #ffffff)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '1.5rem'
            }}>
              <Upload size={40} />
            </div>
            <h2 style={{ fontSize: '1.6rem', fontWeight: '900', margin: '0 0 0.5rem 0', color: 'var(--text-color)' }}>
              {t('ui.dropYourJsonFileHere')}
            </h2>
            <p style={{ fontSize: '0.95rem', color: textMuted, margin: 0, maxWidth: '420px', lineHeight: 1.5 }}>
              {t('ui.conferenceCommitteesAnnouncementsAndSettingsWillBeImportedAutomatically')} <strong>{conferencia?.nombre || ''}</strong>.
            </p>
          </div>
        </div>
      )}

      <ConsoleNavbar
        title={t('conferences.title', 'Conferencias')}
        nombreComite={conferencia.nombre}
        roleBadge={t('conferences.title', 'Conferencias')}
        agendaSesion={`${listaComitesConsolidada.length} ${t('conferences.committees', 'Comités')}`}
        roomId={conferencia.id}
        liveRoom={false}
        activeTab={activeMainTab}
        setActiveTab={setActiveMainTab}
        tabs={[
          { id: 'VER_COMITES', label: t('conferences.exploreCommittees', 'Ver Comités (Mesas)'), icon: Layers },
          { id: 'STAFF', label: t('conferences.staffPanel', 'Panel Staff'), icon: Users },
          { id: 'SECRETARIA', label: t('conferences.organizationPanel', 'Panel Organización'), icon: Shield },
          { id: 'EQUIPOS', label: t('conferences.teamsPerformance', 'Equipos / Faculty Advisors'), icon: GraduationCap }
        ]}
        isLight={isLight}
        toggleThemeMode={toggleThemeMode}
        setIsAccessOpen={setIsAccessOpen}
        onBack={() => { if (onExit) onExit(); else setViewMode('chair'); }}
        sidebarActions={<>
          {conferencia.email_admin && <span className="dashboard-sidebar-detail"><Mail size={16} />{conferencia.email_admin}</span>}
          <button type="button" onClick={() => cargarConferencia(conferencia.id)} title={t('conferences.sync', 'Sincronizar')}>
            <RefreshCw size={16} /><span>{t('conferences.sync', 'Sincronizar')}</span>
          </button>
          {(!usesLuaxSessions || isAdminAuthenticated) && <button type="button" onClick={handleExportarConferenciaJSON} title={t('conferences.exportDatabase')}>
            <Download size={16} /><span>{t('conferences.exportDatabase')}</span>
          </button>}
          <button type="button" onClick={() => { conferenceService.limpiarSesionActiva(); setConferencia(null); }} title={t('conferences.switchConference', 'Cambiar Conferencia')}>
            <Building2 size={16} /><span>{t('conferences.switchConference', 'Cambiar Conferencia')}</span>
          </button>
        </>}
      />

      {/* Banner de Avisos Oficiales de la Conferencia y Salas */}
      <ConferenceBanner
        isLight={isLight}
        role={activeMainTab === 'STAFF' ? 'staff_global' : (isAdminAuthenticated ? 'secretaria' : 'general')}
      />

      {/* CUERPO SEGÚN PESTAÑA */}
      <main className="openmun-main-content" style={{ padding: '1.5rem', flex: 1, maxWidth: '1400px', width: '100%', margin: '0 auto' }}>

        {/* ════════════════════════════════════════════════════════════════════════
            PESTAÑA 1: VER COMITÉS (MESAS DIRECTIVAS)
        ════════════════════════════════════════════════════════════════════════ */}
        {activeMainTab === 'VER_COMITES' && (
          <div>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '1.5rem',
              flexWrap: 'wrap',
              gap: '1rem'
            }}>
              <div>
                <h2 style={{ fontSize: '1.3rem', fontWeight: '800', margin: '0 0 0.25rem 0' }}>
                  {t('conferences.committeeList')}
                </h2>
                <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0 }}>
                  {t('ui.selectYourCommitteeToJoinAsChairAndModerateLoads')}
                </p>
              </div>

              {/* Buscador de comités */}
              <div style={{ position: 'relative', minWidth: 'min(100%, 260px)' }}>
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: textMuted }} />
                <input
                  type="text"
                  value={filtroComite}
                  onChange={(e) => setFiltroComite(e.target.value)}
                  placeholder={t('ui.searchCommittee')}
                  style={{
                    width: '100%',
                    padding: '0.55rem 0.75rem 0.55rem 2.25rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    border: `1px solid ${borderCol}`,
                    backgroundColor: bgCard,
                    color: 'var(--text-color)',
                    fontSize: '0.85rem'
                  }}
                />
              </div>
            </div>

            {comitesFiltrados.length === 0 ? (
              <div style={{
                textAlign: 'center',
                padding: '3rem 1rem',
                backgroundColor: bgCard,
                borderRadius: 'var(--border-radius, 6px)',
                border: `1px solid ${borderCol}`
              }}>
                <Layers size={40} style={{ color: textMuted, marginBottom: '0.75rem' }} />
                <h3 style={{ fontSize: '1.1rem', fontWeight: '700', margin: '0 0 0.4rem 0' }}>{t('ui.noCommitteesFound')}</h3>
                <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0 }}>
                  {t('ui.theSecretariatCanAddCommitteesFromTheSecretariatPanelTab')}
                </p>
              </div>
            ) : (
              <div className="openmun-conf-comites-grid" style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))',
                gap: '1.25rem'
              }}>
                {comitesFiltrados.map((comite) => {
                  const badge = getStatusBadge(comite.tipo_sesion);
                  return (
                    <div
                      key={comite.id}
                      style={{
                        backgroundColor: bgCard,
                        border: `1px solid ${borderCol}`,
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '1.25rem',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '1rem',
                        boxShadow: 'none',
                        transition: 'border-color 0.15s ease'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.6rem' }}>
                          {/* Badge de Estado con colores vibrantes */}
                          <span style={{
                            padding: '0.25rem 0.65rem',
                            borderRadius: '6px',
                            backgroundColor: badge.bg,
                            border: `1px solid ${badge.border}`,
                            color: badge.color,
                            fontSize: '0.75rem',
                            fontWeight: '800',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem'
                          }}>
                            <span style={{
                              width: '8px',
                              height: '8px',
                              borderRadius: '50%',
                              backgroundColor: badge.color,
                              boxShadow: `0 0 6px ${badge.color}`
                            }} />
                            {badge.label}
                          </span>

                          {comite.requierePinMesa && (
                            <span style={{
                              padding: '0.2rem 0.5rem',
                              borderRadius: '6px',
                              backgroundColor: isLight ? '#f1f5f9' : 'rgba(255,255,255,0.08)',
                              color: textMuted,
                              fontSize: '0.7rem',
                              fontWeight: '700',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem'
                            }}>
                              <Lock size={12} /> {t('ui.chairPin')}
                            </span>
                          )}
                        </div>

                        <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: '0 0 0.35rem 0', color: 'var(--text-color)' }}>
                          {comite.nombre}
                        </h3>

                        {comite.topico_actual && (
                          <p style={{ fontSize: '0.82rem', color: textMuted, margin: '0 0 0.5rem 0', lineHeight: '1.4' }}>
                            <strong>{t('ui.currentTopic')}</strong> {comite.topico_actual}
                          </p>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.5rem' }}>
                        <button
                          onClick={() => handleEntrarComoMesa(comite)}
                          style={{
                            flex: 1,
                            padding: '0.65rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'var(--btn-bg)',
                            color: 'var(--btn-text, #ffffff)',
                            border: 'none',
                            fontWeight: '650',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.45rem'
                          }}
                        >
                          <Play size={15} /> {t('conferences.joinAsChair')}
                        </button>
                        <button
                          onClick={() => handleEntrarComoStaff(comite)}
                          title={t('ui.openThisCommitteeSStaffConsole')}
                          style={{
                            padding: '0.65rem 0.95rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'transparent',
                            color: 'var(--text-color)',
                            border: `1px solid ${borderCol}`,
                            fontWeight: '600',
                            fontSize: '0.82rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.35rem'
                          }}
                        >
                          <Users size={15} /> {t('conferences.issuerStaff')}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════════
            PESTAÑA 2: PANEL STAFF (OPERACIONES, COMUNICACIÓN Y CHECKLIST VÍA BASE DE DATOS)
        ════════════════════════════════════════════════════════════════════════ */}
        {activeMainTab === 'STAFF' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>

            {/* Header explicativo */}
            <div style={{
              backgroundColor: bgCard,
              border: `1px solid ${borderCol}`,
              borderRadius: 'var(--border-radius, 6px)',
              padding: '1.25rem 1.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', color: 'var(--accent-color)', marginBottom: '0.25rem' }}>
                  <Users size={22} />
                  <h2 style={{ fontSize: '1.25rem', fontWeight: '800', margin: 0, color: 'var(--text-color)' }}>
                    {t('ui.staffLogisticsPanel')}
                  </h2>
                </div>
                <p style={{ fontSize: '0.84rem', color: textMuted, margin: 0 }}>
                  {t('ui.sendRequestsAndAnnouncementsDirectlyToTheSecretariatOrChairs')}
                </p>
              </div>
            </div>

            {/* Grid 2 Columnas: Formulario de Mensajería + Checklist Operativo */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', gap: '1.5rem' }}>

              {/* Bloque 1: Mensajería */}
              <div style={{
                backgroundColor: bgCard,
                border: `1px solid ${borderCol}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1.5rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                  <Send size={18} color="var(--accent-color)" />
                  <h3 style={{ fontSize: '1.05rem', fontWeight: '800', margin: 0 }}>
                    {t('ui.sendMessageRequestToSecretariatOrChairs')}
                  </h3>
                </div>
                <p style={{ fontSize: '0.8rem', color: textMuted, margin: 0 }}>
                  {t('ui.sendARequestOrReportToDisplayInTheConference')}
                </p>

                {staffFeedback && (
                  <div style={{
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: isLight ? '#dcfce7' : 'rgba(34, 197, 94, 0.2)',
                    color: isLight ? '#15803d' : '#4ade80',
                    fontSize: '0.82rem',
                    fontWeight: '700'
                  }}>
                    {staffFeedback}
                  </div>
                )}

                <form onSubmit={handleEnviarMensajeStaff} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.3rem' }}>
                      {t('messaging.recipient')}
                    </label>
                    <select
                      value={staffDestino}
                      onChange={(e) => setStaffDestino(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.6rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        border: `1px solid ${borderCol}`,
                        backgroundColor: headerBg,
                        color: 'var(--text-color)',
                        fontSize: '0.85rem'
                      }}
                    >
                      <optgroup label={t('avisos.generalChannels')}>
                        <option value="SECRETARIA">{t('ui.organizersSecretariat')}</option>
                        <option value="STAFF_ALL">{t('ui.allConferenceStaff')}</option>
                        <option value="GLOBAL">{t('conferences.targetGlobal')}</option>
                        <option value="CHAIRS_ALL">{t('ui.allChairs')}</option>
                      </optgroup>
                      <optgroup label={t('avisos.chairsDais')}>
                        {listaComitesConsolidada.map(c => (
                          <option key={`CHAIR_${c.id}`} value={`CHAIR_${c.id}`}>{t('ui.chairOf')} {c.nombre || c.id}</option>
                        ))}
                      </optgroup>
                      <optgroup label={t('ui.assignedRoomStaff')}>
                        {listaComitesConsolidada.map(c => (
                          <option key={`STAFF_${c.id}`} value={`STAFF_COMITE_${c.id}`}>{t('ui.staffOf')} {c.nombre || c.id}</option>
                        ))}
                      </optgroup>
                      <optgroup label={t('ui.entireRoomChairDelegates')}>
                        {listaComitesConsolidada.map(c => (
                          <option key={`ALL_${c.id}`} value={c.id}>{t('ui.roomOf')} {c.nombre || c.id}</option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.3rem' }}>
                      {t('conferences.priority')}
                    </label>
                    <select
                      value={staffPrioridad}
                      onChange={(e) => setStaffPrioridad(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.6rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        border: `1px solid ${borderCol}`,
                        backgroundColor: headerBg,
                        color: 'var(--text-color)',
                        fontSize: '0.85rem'
                      }}
                    >
                      <option value="info">{t('ui.informationStandardRequest')}</option>
                      <option value="alerta">{t('ui.alertRoomLogistics')}</option>
                      <option value="urgente">{t('ui.urgentCriticalIncident')}</option>
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.3rem' }}>
                      {t('ui.messageRequest')}
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={staffMensaje}
                      onChange={(e) => setStaffMensaje(e.target.value)}
                      placeholder={t('ui.eGWaterNeededInScResolutionPrintoutsReady')}
                      style={{
                        width: '100%',
                        padding: '0.65rem 0.85rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        border: `1px solid ${borderCol}`,
                        backgroundColor: headerBg,
                        color: 'var(--text-color)',
                        fontSize: '0.85rem',
                        resize: 'vertical'
                      }}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={enviandoMensajeStaff}
                    style={{
                      padding: '0.65rem 1rem',
                      borderRadius: 'var(--border-radius, 6px)',
                      backgroundColor: 'var(--btn-bg)',
                      color: 'var(--btn-text, #ffffff)',
                      border: 'none',
                      fontWeight: '650',
                      fontSize: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.45rem'
                    }}
                  >
                    <Send size={16} /> {enviandoMensajeStaff ? t('ui.sending') : t('views.delegate.sendNote')}
                  </button>
                </form>
              </div>

              {/* Bloque 2: Checklist Operativo de Staff (Indexada) */}
              <div style={{
                backgroundColor: bgCard,
                border: `1px solid ${borderCol}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1.5rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '1rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <ClipboardList size={18} color="var(--accent-color)" />
                      <h3 style={{ fontSize: '1.05rem', fontWeight: '800', margin: 0 }}>
                        {t('views.staff.checklistTitle')}
                      </h3>
                    </div>
                    <span style={{ fontSize: '0.78rem', color: textMuted, fontWeight: '600' }}>
                      {checklistFiltrada.filter(i => i.completado).length} {t('ui.of')} {checklistFiltrada.length} {t('ui.lists')}
                    </span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: textMuted, margin: '0 0 0.85rem 0' }}>
                    {t('ui.operationalTasksOrganizedByConferenceAndCommitteeAssignableAndSynced')}
                  </p>

                  {/* Filtro por Comité */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
                    <span style={{ fontSize: '0.75rem', fontWeight: '700', color: textMuted, whiteSpace: 'nowrap' }}>
                      {t('ui.filterBy')}
                    </span>
                    <select
                      value={filtroComiteChecklist}
                      onChange={(e) => setFiltroComiteChecklist(e.target.value)}
                      style={{
                        flex: 1,
                        padding: '0.4rem 0.65rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        border: `1px solid ${borderCol}`,
                        backgroundColor: headerBg,
                        color: 'var(--text-color)',
                        fontSize: '0.78rem',
                        fontWeight: '600'
                      }}
                    >
                      <option value="TODOS">{t('ui.allTasksGlobalAllCommittees')}</option>
                      <option value="GLOBAL">{t('ui.globalTasksOnlyVenue')}</option>
                      <optgroup label={t('ui.byCommittee')}>
                        {listaComitesConsolidada.map(c => (
                          <option key={`FILTRO_${c.id}`} value={c.id}>🏛️ {c.nombre}</option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  {/* Formulario Añadir Tarea */}
                  <form
                    onSubmit={handleCrearTareaChecklist}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                      marginBottom: '1rem',
                      backgroundColor: headerBg,
                      padding: '0.75rem',
                      borderRadius: 'var(--border-radius, 6px)',
                      border: `1px solid ${borderCol}`
                    }}
                  >
                    <input
                      type="text"
                      required
                      value={nuevaTareaStaff}
                      onChange={(e) => setNuevaTareaStaff(e.target.value)}
                      placeholder={t('ui.newOperationalTaskEGTakeCopiesToSc')}
                      style={{
                        width: '100%',
                        padding: '0.55rem 0.75rem',
                        borderRadius: '6px',
                        border: `1px solid ${borderCol}`,
                        backgroundColor: bgCard,
                        color: 'var(--text-color)',
                        fontSize: '0.82rem'
                      }}
                    />

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem' }}>
                      <input
                        type="text"
                        value={nuevaTareaAsignado}
                        onChange={(e) => setNuevaTareaAsignado(e.target.value)}
                        placeholder={t('ui.assignToEGLogistics')}
                        style={{
                          padding: '0.45rem 0.65rem',
                          borderRadius: '6px',
                          border: `1px solid ${borderCol}`,
                          backgroundColor: bgCard,
                          color: 'var(--text-color)',
                          fontSize: '0.78rem'
                        }}
                      />

                      <select
                        value={nuevaTareaComiteId}
                        onChange={(e) => setNuevaTareaComiteId(e.target.value)}
                        style={{
                          padding: '0.45rem 0.65rem',
                          borderRadius: '6px',
                          border: `1px solid ${borderCol}`,
                          backgroundColor: bgCard,
                          color: 'var(--text-color)',
                          fontSize: '0.78rem'
                        }}
                      >
                        <option value="GLOBAL">{t('ui.globalVenue')}</option>
                        {listaComitesConsolidada.map(c => (
                          <option key={`ADD_${c.id}`} value={c.id}>🏛️ {c.nombre}</option>
                        ))}
                      </select>

                      <button
                        type="submit"
                        disabled={!nuevaTareaStaff.trim()}
                        style={{
                          padding: '0.45rem 0.85rem',
                          borderRadius: '6px',
                          backgroundColor: nuevaTareaStaff.trim() ? 'var(--btn-bg)' : 'transparent',
                          color: nuevaTareaStaff.trim() ? 'var(--btn-text, #ffffff)' : textMuted,
                          border: nuevaTareaStaff.trim() ? 'none' : `1px solid ${borderCol}`,
                          fontWeight: '650',
                          fontSize: '0.78rem',
                          cursor: nuevaTareaStaff.trim() ? 'pointer' : 'not-allowed',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.3rem'
                        }}
                      >
                        <Plus size={14} /> {t('sidebar.add')}
                      </button>
                    </div>
                  </form>

                  {/* Lista de Tareas Indexadas */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '280px', overflowY: 'auto' }}>
                    {checklistFiltrada.length === 0 ? (
                      <div style={{
                        padding: '1.5rem 1rem',
                        textAlign: 'center',
                        color: textMuted,
                        fontSize: '0.8rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        border: `1px dashed ${borderCol}`
                      }}>
                        {t('ui.noChecklistTasksMatchThisFilterCreateOneToGet')}
                      </div>
                    ) : (
                      checklistFiltrada.map((task) => {
                        const comiteObj = task.comite_id ? (listaComitesConsolidada || []).find(c => c.id === task.comite_id) : null;
                        const nombreComite = comiteObj?.nombre || task.comite_id;

                        return (
                          <div
                            key={task.id}
                            onClick={() => handleToggleTareaChecklist(task)}
                            style={{
                              padding: '0.6rem 0.8rem',
                              borderRadius: 'var(--border-radius, 6px)',
                              backgroundColor: task.completado ? 'rgba(34, 197, 94, 0.05)' : headerBg,
                              border: `1px solid ${task.completado ? 'rgba(34, 197, 94, 0.35)' : borderCol}`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.6rem',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: 1, minWidth: 0 }}>
                              {task.completado ? (
                                <CheckSquare size={17} color="#22c55e" style={{ flexShrink: 0 }} />
                              ) : (
                                <Square size={17} color="var(--muted-text)" style={{ flexShrink: 0 }} />
                              )}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', minWidth: 0, flex: 1 }}>
                                <span style={{
                                  fontSize: '0.84rem',
                                  color: task.completado ? 'var(--muted-text)' : 'var(--text-color)',
                                  textDecoration: task.completado ? 'line-through' : 'none',
                                  wordBreak: 'break-word',
                                  fontWeight: task.completado ? 'normal' : '600'
                                }}>
                                  {task.titulo}
                                </span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  {task.comite_id ? (
                                    <span style={{
                                      fontSize: '0.68rem',
                                      backgroundColor: 'rgba(59, 130, 246, 0.12)',
                                      color: '#3b82f6',
                                      padding: '0.08rem 0.35rem',
                                      borderRadius: '4px',
                                      fontWeight: '600'
                                    }}>
                                      🏛️ {nombreComite}
                                    </span>
                                  ) : (
                                    <span style={{
                                      fontSize: '0.68rem',
                                      backgroundColor: 'rgba(107, 114, 128, 0.12)',
                                      color: textMuted,
                                      padding: '0.08rem 0.35rem',
                                      borderRadius: '4px',
                                      fontWeight: '600'
                                    }}>
                                      {t('ui.global')}
                                    </span>
                                  )}
                                  {task.asignado_a && (
                                    <span style={{
                                      fontSize: '0.68rem',
                                      backgroundColor: 'rgba(245, 158, 11, 0.12)',
                                      color: '#f59e0b',
                                      padding: '0.08rem 0.35rem',
                                      borderRadius: '4px',
                                      fontWeight: '600'
                                    }}>
                                      👤 {task.asignado_a}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEliminarTareaChecklist(task.id);
                              }}
                              title={t('ui.deleteTask')}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#ef4444',
                                cursor: 'pointer',
                                padding: '0.25rem',
                                opacity: 0.7,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Acciones del pie: Borrado masivo de completadas */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.6rem', borderTop: `1px solid ${borderCol}`, flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.74rem', color: textMuted }}>
                    {checklistFiltrada.filter(i => !i.completado).length} {t('ui.pending')}
                  </span>

                  {checklistFiltrada.some(i => i.completado) && (
                    <button
                      type="button"
                      onClick={handleEliminarTareasCompletadas}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#ef4444',
                        fontSize: '0.74rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        padding: '0.2rem 0.4rem',
                        borderRadius: '4px'
                      }}
                    >
                      <Trash2 size={13} /> {t('ui.clearCompleted')}{checklistFiltrada.filter(i => i.completado).length})
                    </button>
                  )}
                </div>
              </div>

            </div>

            {/* Bloque 3: Buzón de Avisos y Comunicados Recibidos para Staff */}
            <div style={{
              backgroundColor: bgCard,
              border: `1px solid ${borderCol}`,
              borderRadius: 'var(--border-radius, 6px)',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Megaphone size={18} color="var(--accent-color)" /> {t('ui.receivedAnnouncementsAndMessages')}{avisosActivos.filter(a => correspondeAviso(a, { role: 'staff_global', currentComiteId: (filtroComiteChecklist === 'TODOS' || filtroComiteChecklist === 'GLOBAL') ? null : filtroComiteChecklist, comites: listaComitesConsolidada })).length})
                  </h3>
                  <p style={{ fontSize: '0.82rem', color: textMuted, margin: 0 }}>
                    {t('ui.viewOfficialAnnouncementsAddressedToStaff')} {filtroComiteChecklist !== 'TODOS' && filtroComiteChecklist !== 'GLOBAL' ? t('ui.fromTheSelectedRoom', { v0: filtroComiteChecklist }) : t('ui.fromTheEntireConference')}.
                  </p>
                </div>

                <button
                  onClick={fetchAvisos}
                  style={{
                    padding: '0.45rem 0.85rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: isLight ? '#f1f5f9' : 'rgba(255,255,255,0.08)',
                    border: `1px solid ${borderCol}`,
                    color: 'var(--text-color)',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <RefreshCw size={13} /> {t('ui.refreshAnnouncements')}
                </button>
              </div>

              {(() => {
                const comiteFiltradoAviso = (filtroComiteChecklist === 'TODOS' || filtroComiteChecklist === 'GLOBAL') ? null : filtroComiteChecklist;
                const avisosParaStaff = avisosActivos.filter(a => correspondeAviso(a, { role: 'staff_global', currentComiteId: comiteFiltradoAviso, comites: listaComitesConsolidada }));

                if (avisosParaStaff.length === 0) {
                  return (
                    <div style={{
                      textAlign: 'center',
                      padding: '2.5rem 1rem',
                      backgroundColor: headerBg,
                      borderRadius: 'var(--border-radius, 6px)',
                      border: `1px dashed ${borderCol}`,
                      color: textMuted
                    }}>
                      <Megaphone size={32} style={{ opacity: 0.35, marginBottom: '0.5rem' }} />
                      <div style={{ fontSize: '0.9rem', fontWeight: '700' }}>{t('ui.noAnnouncementsOrMessagesForStaff')}</div>
                      <div style={{ fontSize: '0.78rem', marginTop: '4px' }}>
                        {t('ui.officialAnnouncementsAddressedToStaffOrEveryoneWillAppearHere')}
                      </div>
                    </div>
                  );
                }

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {avisosParaStaff.map((av) => (
                    <div
                      key={av.id}
                      style={{
                        backgroundColor: headerBg,
                        border: `1px solid ${borderCol}`,
                        borderLeft: `4px solid ${av.tipo === 'urgente' ? '#ef4444' : av.tipo === 'alerta' ? '#f59e0b' : '#3b82f6'}`,
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '0.9rem 1.15rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.45rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: '800',
                            backgroundColor: av.tipo === 'urgente' ? '#ef4444' : (av.tipo === 'alerta' ? '#f59e0b' : '#3b82f6'),
                            color: '#ffffff',
                            padding: '0.12rem 0.45rem',
                            borderRadius: '4px',
                            textTransform: 'uppercase'
                          }}>
                            {av.emisor}
                          </span>

                          <span style={{ fontSize: '0.78rem', color: textMuted, fontWeight: '600' }}>
                            {t('ui.destination')} <strong style={{ color: 'var(--text-color)' }}>
                              {getNombreDestino(av.comite_id)}
                            </strong>
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span style={{ fontSize: '0.72rem', color: textMuted }}>
                            {av.creado_en || ''}
                          </span>
                          <button
                            onClick={() => handleBorrarAviso(av.id)}
                            style={{
                              background: 'rgba(239, 68, 68, 0.1)',
                              border: '1px solid rgba(239, 68, 68, 0.35)',
                              color: '#ef4444',
                              fontSize: '0.72rem',
                              fontWeight: '800',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '5px'
                            }}
                            title={t('avisos.deleteNoticeTooltip', 'Borrar aviso para toda la conferencia')}
                          >
                            <Trash2 size={12} /> {t('avisos.deleteNotice', 'Borrar')}
                          </button>
                          <button
                            onClick={() => handleIgnorarAviso(av.id)}
                            style={{
                              background: 'transparent',
                              border: '1px solid var(--subborder-color)',
                              color: 'var(--muted-text)',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '5px'
                            }}
                            title={t('avisos.ignoreTooltip', 'Ignorar este aviso (ocultarlo de tu vista)')}
                          >
                            <EyeOff size={12} /> {t('avisos.ignore', 'Ignorar')}
                          </button>
                        </div>
                      </div>

                      <div style={{ fontSize: '0.88rem', color: 'var(--text-color)', lineHeight: '1.4' }}>
                        {formatearMensajeAviso(av.mensaje)}
                      </div>
                    </div>
                  ))}
                </div>
                );
              })()}
            </div>

            {/* Bloque 3: Estado de Comités en Tiempo Real (Base de Datos) */}
            <div style={{
              backgroundColor: bgCard,
              border: `1px solid ${borderCol}`,
              borderRadius: 'var(--border-radius, 6px)',
              padding: '1.5rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Layers size={18} color="var(--accent-color)" /> {t('ui.roomAndCommitteeStatusCentralDatabase')}
                  </h3>
                  <p style={{ fontSize: '0.82rem', color: textMuted, margin: 0 }}>
                    {t('ui.monitorDebateStatusAndActiveTopicsAcrossTheConferenceIn')}
                  </p>
                </div>

                <button
                  onClick={fetchResumen}
                  style={{
                    padding: '0.45rem 0.85rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: isLight ? '#f1f5f9' : 'rgba(255,255,255,0.08)',
                    border: `1px solid ${borderCol}`,
                    color: 'var(--text-color)',
                    fontSize: '0.8rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <RefreshCw size={13} /> {t('ui.refreshStatus')}
                </button>
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
                gap: '1rem'
              }}>
                {listaComitesConsolidada.map((comite) => {
                  const badge = getStatusBadge(comite.tipo_sesion);
                  return (
                    <div
                      key={comite.id}
                      style={{
                        backgroundColor: headerBg,
                        border: `1px solid ${badge.border || borderCol}`,
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '1rem 1.15rem',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: '0.75rem'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                          <strong style={{ fontSize: '0.98rem', color: 'var(--text-color)' }}>
                            {comite.nombre}
                          </strong>
                          <span style={{
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            backgroundColor: badge.bg,
                            border: `1px solid ${badge.border}`,
                            color: badge.color,
                            fontSize: '0.72rem',
                            fontWeight: '800'
                          }}>
                            {badge.label}
                          </span>
                        </div>

                        {comite.topico_actual && (
                          <p style={{ fontSize: '0.8rem', color: textMuted, margin: '0 0 0.35rem 0', lineHeight: '1.3' }}>
                            <strong>{t('ui.topic')}</strong> {comite.topico_actual}
                          </p>
                        )}
                      </div>

                      {comite.actualizado_en && (
                        <span style={{ fontSize: '0.72rem', color: textMuted, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                          <Clock size={12} /> {t('ui.activity')} {comite.actualizado_en}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════════
            PESTAÑA 3: PANEL SECRETARÍA (LOGÍSTICA, GESTIÓN DE COMITÉS, WIDGETS Y AVISOS)
        ════════════════════════════════════════════════════════════════════════ */}
        {activeMainTab === 'SECRETARIA' && (
          <div>
            {!isAdminAuthenticated ? (
              <div style={{
                maxWidth: '420px',
                margin: '3rem auto',
                backgroundColor: bgCard,
                border: `1px solid ${borderCol}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '2rem',
                textAlign: 'center',
                boxShadow: 'none'
              }}>
                <div style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: 'var(--border-radius, 6px)',
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1.25rem auto'
                }}>
                  <Shield size={26} />
                </div>

                <h2 style={{ fontSize: '1.25rem', fontWeight: '800', margin: '0 0 0.4rem 0', color: 'var(--text-color)' }}>
                  {t('ui.organizerAccess')}
                </h2>
                <p style={{ fontSize: '0.85rem', color: textMuted, margin: '0 0 1.5rem 0', lineHeight: '1.4' }}>
                  {t('ui.enterTheOrganizerPinSetWhenCreatingTheConference')}
                </p>

                {errorMsg && (
                  <div style={{
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: 'var(--danger-soft)',
                    border: '1px solid var(--danger-color)',
                    color: 'var(--danger-color)',
                    fontSize: '0.82rem',
                    marginBottom: '1.25rem',
                    fontWeight: '600',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem'
                  }}>
                    <AlertTriangle size={15} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleAdminLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div style={{ position: 'relative', textAlign: 'left' }}>
                    <input
                      type={mostrarAdminPin ? 'text' : 'password'}
                      required
                      value={adminPinInput}
                      onChange={(e) => setAdminPinInput(e.target.value)}
                      placeholder={t('ui.organizerPin')}
                      style={{
                        width: '100%',
                        padding: '0.75rem 2.5rem 0.75rem 0.85rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        border: `1px solid ${borderCol}`,
                        backgroundColor: headerBg,
                        color: 'var(--text-color)',
                        fontSize: '0.9rem',
                        outline: 'none'
                      }}
                      onFocus={(e) => { e.target.style.borderColor = 'var(--accent-color)'; }}
                      onBlur={(e) => { e.target.style.borderColor = borderCol; }}
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarAdminPin(!mostrarAdminPin)}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'transparent',
                        border: 'none',
                        color: textMuted,
                        cursor: 'pointer',
                        padding: '4px',
                        display: 'flex',
                        alignItems: 'center'
                      }}
                    >
                      {mostrarAdminPin ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    style={{
                      padding: '0.75rem 1rem',
                      borderRadius: 'var(--border-radius, 6px)',
                      backgroundColor: 'var(--btn-bg)',
                      color: 'var(--btn-text, #ffffff)',
                      border: 'none',
                      fontWeight: '650',
                      fontSize: '0.9rem',
                      cursor: loading ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                      opacity: loading ? 0.7 : 1,
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <Shield size={16} /> {loading ? t('ui.verifying', 'Verificando...') : t('ui.enterOrganizersPanel')}
                  </button>
                </form>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

                {/* BARRA SUPERIOR DE CONTEXTO Y BLOQUEO DE SECRETARÍA */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '1rem',
                  padding: '0.85rem 1.25rem',
                  backgroundColor: bgCard,
                  border: `1px solid ${borderCol}`,
                  borderRadius: 'var(--border-radius, 6px)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <div style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: 'var(--border-radius, 6px)',
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-color)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <Shield size={20} />
                    </div>
                    <div>
                      <h2 style={{ fontSize: '1.05rem', fontWeight: '800', margin: 0, color: 'var(--text-color)' }}>
                        {t('ui.organizerAccess')}
                      </h2>
                      <p style={{ fontSize: '0.8rem', color: textMuted, margin: 0 }}>
                        {conferencia.nombre || t('ui.conference', 'Conferencia')} • {conferencia.requierePin ? t('ui.delegatesWithPin') : t('ui.publicAccess')}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: t('ui.lockPanel', 'Bloquear panel'),
                        message: t('ui.lockTheOrganizersPanelThePinWillBeRequiredNext'),
                        confirmText: t('ui.lock', 'Bloquear'),
                        cancelText: t('common.cancel', 'Cancelar'),
                        type: 'warning'
                      });
                      if (ok) {
                        setIsAdminAuthenticated(false);
                        setAdminPinInput('');
                        setConfPinAdminActual('');
                        if (conferencia?.id) {
                          conferenceService.lockLuaxOrganization(conferencia.id);
                          if (usesLuaxSessions) {
                            checklistVersion.current++;
                            setChecklistStaff([]);
                          }
                          try {
                            localStorage.removeItem(`openmun_conf_admin_pin_${conferencia.id.toLowerCase()}`);
                          } catch (e) {}
                        }
                      }
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      padding: '0.45rem 0.85rem',
                      borderRadius: 'var(--border-radius, 6px)',
                      backgroundColor: 'transparent',
                      border: `1px solid ${borderCol}`,
                      color: 'var(--muted-text)',
                      fontSize: '0.82rem',
                      fontWeight: '650',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.color = 'var(--danger-color)';
                      e.currentTarget.style.borderColor = 'var(--danger-color)';
                      e.currentTarget.style.backgroundColor = 'var(--danger-soft)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.color = 'var(--muted-text)';
                      e.currentTarget.style.borderColor = borderCol;
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                    title={t('ui.lockTheOrganizersPanelAndRequireThePinAgain')}
                  >
                    <Lock size={14} /> {t('ui.lock')}
                  </button>
                </div>

                {/* BARRA DE SUB-PESTAÑAS DE SECRETARÍA */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  borderBottom: `1px solid ${borderCol}`,
                  paddingBottom: '0.5rem',
                  overflowX: 'auto',
                  scrollbarWidth: 'none'
                }}>
                  {[
                    { id: 'COMITES', label: t('ui.committees', 'Comités y Salas'), icon: Layers, badge: listaComitesConsolidada.length },
                    ...(usesLuaxSessions ? [{ id: 'PERFILES', label: t('profiles.tabLabel'), icon: IdCard }] : []),
                    { id: 'AVISOS', label: t('avisos.navTitle', 'Centro de Avisos'), icon: Megaphone, badge: avisosActivos.length },
                    { id: 'CONFIG', label: t('ui.generalSettings', 'Configuración General'), icon: Settings },
                    { id: 'BACKUP', label: t('ui.backupTab', 'Copia de Seguridad'), icon: Database }
                  ].map((tab) => {
                    const isActive = secretariaSubTab === tab.id;
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSecretariaSubTab(tab.id)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          padding: '0.55rem 0.95rem',
                          borderRadius: 'var(--border-radius, 6px)',
                          backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                          color: isActive ? 'var(--accent-color)' : textMuted,
                          border: isActive ? '1px solid var(--accent-color)' : `1px solid transparent`,
                          fontSize: '0.85rem',
                          fontWeight: isActive ? '700' : '600',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        <Icon size={16} />
                        <span>{tab.label}</span>
                        {typeof tab.badge === 'number' && (
                          <span style={{
                            padding: '0.1rem 0.45rem',
                            borderRadius: '10px',
                            fontSize: '0.72rem',
                            fontWeight: '700',
                            backgroundColor: isActive ? 'var(--btn-bg)' : (isLight ? '#e2e8f0' : 'rgba(255,255,255,0.1)'),
                            color: isActive ? '#ffffff' : textMuted
                          }}>
                            {tab.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {usesLuaxSessions && secretariaSubTab === 'PERFILES' && (
                  <PerfilesTab conferenceId={conferencia.id} conferenceName={conferencia.nombre} />
                )}

                {/* SUB-PESTAÑA 1: GESTIÓN DE COMITÉS */}
                {secretariaSubTab === 'COMITES' && (
                  <div style={{
                    backgroundColor: bgCard,
                    border: `1px solid ${borderCol}`,
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '1.5rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
                      <div>
                        <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <Layers size={20} color="var(--accent-color)" /> {t('ui.committeeManagementWidgetSettings')}
                        </h3>
                        <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0 }}>
                          {t('ui.addOrDeleteCommitteesAndConfigureEachCommitteeSCountry')}
                        </p>
                      </div>
                    </div>

                    {/* Formulario Añadir Comité / Importar Comité Individual */}
                    <input
                      type="file"
                      ref={singleComiteFileInputRef}
                      accept=".json,application/json"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) procesarArchivoConferenciaJSON(f, true);
                      }}
                    />

                    <div
                      onDragOver={handleDragOver}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const files = e.dataTransfer?.files;
                        if (files && files.length > 0) {
                          procesarArchivoConferenciaJSON(files[0], true);
                        }
                      }}
                      style={{
                        marginBottom: '1.5rem',
                        padding: '1.1rem',
                        backgroundColor: headerBg,
                        borderRadius: 'var(--border-radius, 6px)',
                        border: `1px solid ${borderCol}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.75rem',
                        transition: 'border-color 0.2s ease'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem', fontWeight: '700', color: 'var(--accent-color)' }}>
                          <Plus size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
                          {t('ui.addANewCommitteeManuallyOrImportFromAJson')}
                        </span>
                        <span style={{ fontSize: '0.74rem', color: textMuted }}>
                          {t('ui.youCanImportThe')} <code>{t('ui.activeSessionJson')}</code> {t('ui.exportedFromACommittee')}
                        </span>
                      </div>

                      <form onSubmit={handleCrearComite} style={{
                        display: 'flex',
                        gap: '0.75rem',
                        flexWrap: 'wrap',
                        alignItems: 'center'
                      }}>
                        <input
                          type="text"
                          required
                          value={nuevoNombreComite}
                          onChange={(e) => setNuevoNombreComite(e.target.value)}
                          placeholder={t('ui.newCommitteeNameEGUnhcr')}
                          style={{
                            flex: 2,
                            minWidth: 'min(100%, 200px)',
                            padding: '0.65rem 0.85rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            border: `1px solid ${borderCol}`,
                            backgroundColor: bgCard,
                            color: 'var(--text-color)',
                            fontSize: '0.88rem'
                          }}
                        />
                        <input
                          type="text"
                          value={nuevoPinMesa}
                          onChange={(e) => setNuevoPinMesa(e.target.value)}
                          placeholder={usesLuaxSessions ? t('ui.chairPinAutoGenerated') : t('ui.chairPinOptional')}
                          style={{
                            flex: 1,
                            minWidth: '160px',
                            padding: '0.65rem 0.85rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            border: `1px solid ${borderCol}`,
                            backgroundColor: bgCard,
                            color: 'var(--text-color)',
                            fontSize: '0.88rem'
                          }}
                        />
                        <button
                          type="submit"
                          disabled={creandoComite}
                          style={{
                            padding: '0.65rem 1.15rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'var(--btn-bg)',
                            color: 'var(--btn-text, #ffffff)',
                            border: 'none',
                            fontWeight: '650',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            boxShadow: 'none'
                          }}
                        >
                          <Plus size={16} /> {creandoComite ? t('ui.creating') : t('ui.createCommittee')}
                        </button>

                        <button
                          type="button"
                          disabled={importandoJSON}
                          onClick={() => singleComiteFileInputRef.current?.click()}
                          style={{
                            padding: '0.65rem 1.15rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'transparent',
                            border: `1px solid ${borderCol}`,
                            color: 'var(--text-color)',
                            fontWeight: '650',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            boxShadow: 'none',
                            transition: 'all 0.15s ease'
                          }}
                          title={t('ui.importAnIndividualCommitteeFromAJsonFileActiveSession')}
                        >
                          <Upload size={16} /> {t('ui.importCommitteeJson')}
                        </button>
                      </form>

                      {/* El PIN de Mesa generado: una sola vez, para dárselo a la Mesa */}
                      {pinMesaGenerado && (
                        <div role="status" style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: '0.75rem',
                          padding: '0.75rem 0.9rem',
                          backgroundColor: 'var(--card-header-bg)',
                          border: '1px solid var(--border-color)',
                          borderRadius: 'var(--border-radius, 6px)'
                        }}>
                          <Key size={16} aria-hidden="true" style={{ color: 'var(--accent-color)', flexShrink: 0 }} />
                          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                            <div style={{ fontSize: '0.84rem', fontWeight: '700' }}>
                              {t('ui.chairPinGeneratedTitle', { v0: pinMesaGenerado.comite })}{' '}
                              <span style={{ fontFamily: 'monospace', fontSize: '1rem', letterSpacing: '0.08em', fontVariantNumeric: 'tabular-nums' }}>
                                {pinMesaGenerado.pin}
                              </span>
                            </div>
                            <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--muted-text)', lineHeight: 1.45 }}>
                              {t('ui.chairPinGeneratedHelp', { v0: pinMesaGenerado.codigo })}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigator.clipboard?.writeText(pinMesaGenerado.pin).catch(() => {})}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              background: 'transparent',
                              border: '1px solid var(--border-color)',
                              borderRadius: 'var(--border-radius, 6px)',
                              color: 'var(--text-color)',
                              padding: '0.4rem 0.7rem',
                              fontSize: '0.78rem',
                              fontWeight: '700',
                              cursor: 'pointer'
                            }}
                          >
                            <Copy size={14} aria-hidden="true" /> {t('liveSession.copyValue')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPinMesaGenerado(null)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--muted-text)',
                              fontSize: '0.78rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                              textDecoration: 'underline'
                            }}
                          >
                            {t('ui.chairPinGeneratedDone')}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Lista de comités con botón para configurar widgets */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {listaComitesConsolidada.map((comite) => {
                        const badge = getStatusBadge(comite.tipo_sesion);
                        return (
                          <div
                            key={comite.id}
                            style={{
                              padding: '1rem 1.25rem',
                              borderRadius: 'var(--border-radius, 6px)',
                              border: `1px solid ${borderCol}`,
                              backgroundColor: headerBg,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              flexWrap: 'wrap',
                              gap: '1rem'
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.2rem' }}>
                                <strong style={{ fontSize: '1rem', color: 'var(--text-color)' }}>{comite.nombre}</strong>
                                <span style={{
                                  padding: '0.15rem 0.45rem',
                                  borderRadius: '4px',
                                  backgroundColor: badge.bg,
                                  color: badge.color,
                                  fontSize: '0.7rem',
                                  fontWeight: '800'
                                }}>
                                  {badge.label}
                                </span>
                                <code style={{ fontSize: '0.75rem', color: textMuted, overflowWrap: 'anywhere' }}>
                                  {t('liveSession.roomCode', 'Código de Sala')}: {comite.id}
                                </code>
                                {/* Enlace para entrar en la sala de este comité: más fácil que dictar el código */}
                                <button
                                  type="button"
                                  title={t('ui.copyCommitteeJoinLink')}
                                  aria-label={`${t('ui.copyCommitteeJoinLink')}: ${comite.nombre}`}
                                  onClick={() => {
                                    const base = (import.meta.env?.VITE_PUBLIC_APP_URL || `${window.location.origin}${window.location.pathname}`).replace(/\/$/, '');
                                    navigator.clipboard?.writeText(`${base}/?room=${encodeURIComponent(comite.id)}`)
                                      .then(() => addToast({ type: 'success', message: t('ui.committeeJoinLinkCopied', { v0: comite.nombre }), duration: 2500 }))
                                      .catch(() => {});
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    background: 'transparent',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: 'var(--border-radius, 6px)',
                                    color: 'var(--text-color)',
                                    padding: '0.15rem 0.45rem',
                                    fontSize: '0.7rem',
                                    fontWeight: '700',
                                    cursor: 'pointer'
                                  }}
                                >
                                  <Copy size={12} aria-hidden="true" /> {t('ui.copyLinkShort')}
                                </button>
                              </div>
                              {comite.topico_actual && (
                                <span style={{ fontSize: '0.8rem', color: textMuted }}>
                                  {t('ui.topic2')} {comite.topico_actual}
                                </span>
                              )}
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                              <button
                                onClick={() => handleAbrirEditorComite(comite)}
                                style={{
                                  padding: '0.5rem 0.95rem',
                                  borderRadius: 'var(--border-radius, 6px)',
                                  backgroundColor: 'var(--btn-bg)',
                                  color: 'var(--btn-text, #ffffff)',
                                  border: 'none',
                                  fontSize: '0.82rem',
                                  fontWeight: '650',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '0.4rem',
                                  boxShadow: 'none'
                                }}
                              >
                                <Settings size={14} /> {t('ui.manageCommitteeAgendaCountriesMatrix')}
                              </button>

                              <button
                                onClick={() => handleEliminarComite(comite.id)}
                                style={{
                                  padding: '0.5rem',
                                  borderRadius: 'var(--border-radius, 6px)',
                                  backgroundColor: 'var(--danger-soft)',
                                  border: '1px solid var(--danger-color)',
                                  color: 'var(--danger-color)',
                                  cursor: 'pointer',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center'
                                }}
                                title={t('ui.deleteCommittee')}
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* SUB-PESTAÑA 2: CENTRO DE AVISOS */}
                {secretariaSubTab === 'AVISOS' && (
                  <div style={{
                    backgroundColor: bgCard,
                    border: `1px solid ${borderCol}`,
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '1.5rem'
                  }}>
                    <div style={{ marginBottom: '1.25rem' }}>
                      <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Megaphone size={20} color="var(--accent-color)" /> {t('avisos.navTitle')}
                      </h3>
                      <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0 }}>
                        {t('ui.sendAnnouncementsToTheEntireConferenceStaffOrSpecificRooms')}
                      </p>
                    </div>

                    {avisoFeedback && (
                      <div style={{
                        padding: '0.75rem 1rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        backgroundColor: isLight ? '#dcfce7' : 'rgba(34, 197, 94, 0.2)',
                        border: '1px solid rgba(34, 197, 94, 0.4)',
                        color: isLight ? '#15803d' : '#4ade80',
                        fontSize: '0.85rem',
                        fontWeight: '700',
                        marginBottom: '1rem'
                      }}>
                        {avisoFeedback}
                      </div>
                    )}

                    <form onSubmit={handleEmitirAviso} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: '0.75rem' }}>
                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.25rem' }}>{t('messaging.recipient')}</label>
                          <select
                            value={avisoDestino}
                            onChange={(e) => setAvisoDestino(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.55rem',
                              borderRadius: 'var(--border-radius, 6px)',
                              border: `1px solid ${borderCol}`,
                              backgroundColor: headerBg,
                              color: 'var(--text-color)',
                              fontSize: '0.85rem'
                            }}
                          >
                            <optgroup label={t('avisos.generalChannels')}>
                              <option value="">{t('conferences.targetGlobal')}</option>
                              <option value="STAFF_ALL">{t('ui.allConferenceStaff')}</option>
                              <option value="CHAIRS_ALL">{t('ui.allChairs')}</option>
                            </optgroup>
                            <optgroup label={t('ui.committeeChairs')}>
                              {listaComitesConsolidada.map(c => (
                                <option key={`SEC_CHAIR_${c.id}`} value={`CHAIR_${c.id}`}>{t('ui.chairOf')} {c.nombre || c.id}</option>
                              ))}
                            </optgroup>
                            <optgroup label={t('ui.assignedRoomStaff2')}>
                              {listaComitesConsolidada.map(c => (
                                <option key={`SEC_STAFF_${c.id}`} value={`STAFF_COMITE_${c.id}`}>{t('ui.staffOf')} {c.nombre || c.id}</option>
                              ))}
                            </optgroup>
                            <optgroup label={t('ui.entireRoomChairDelegates')}>
                              {listaComitesConsolidada.map(c => (
                                <option key={`SEC_ALL_${c.id}`} value={c.id}>{t('ui.roomOf')} {c.nombre || c.id}</option>
                              ))}
                            </optgroup>
                          </select>
                        </div>

                        <div>
                          <div style={{ fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.25rem' }}>{t('conferences.issuer')}</div>
                          <div>{t('ui.secretariatOrganizers')}</div>
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.25rem' }}>{t('ui.priority')}</label>
                          <select
                            value={avisoTipo}
                            onChange={(e) => setAvisoTipo(e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.55rem',
                              borderRadius: 'var(--border-radius, 6px)',
                              border: `1px solid ${borderCol}`,
                              backgroundColor: headerBg,
                              color: 'var(--text-color)',
                              fontSize: '0.85rem'
                            }}
                          >
                            <option value="info">{t('ui.information')}</option>
                            <option value="urgente">{t('ui.urgent')}</option>
                            <option value="alerta">{t('ui.alertLogistics')}</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: '700', marginBottom: '0.25rem' }}>{t('avisos.noticeMessage')}</label>
                        <textarea
                          required
                          rows={2}
                          value={avisoMensaje}
                          onChange={(e) => setAvisoMensaje(e.target.value)}
                          placeholder={t('ui.writeTheAnnouncementToDisplayOnProjectorsAndScreens')}
                          style={{
                            width: '100%',
                            padding: '0.65rem 0.85rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            border: `1px solid ${borderCol}`,
                            backgroundColor: headerBg,
                            color: 'var(--text-color)',
                            fontSize: '0.88rem',
                            resize: 'vertical'
                          }}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={enviandoAviso}
                        style={{
                          alignSelf: 'flex-start',
                          padding: '0.65rem 1.25rem',
                          borderRadius: 'var(--border-radius, 6px)',
                          backgroundColor: 'var(--btn-bg)',
                          color: 'var(--btn-text, #ffffff)',
                          border: 'none',
                          fontWeight: '650',
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem'
                        }}
                      >
                        <Send size={15} /> {enviandoAviso ? t('ui.issuing') : t('ui.issueAnnouncement')}
                      </button>
                    </form>

                    {/* Avisos Activos */}
                    <div>
                      <h4 style={{ fontSize: '0.95rem', fontWeight: '800', marginBottom: '0.65rem' }}>
                        {t('ui.activeAnnouncementsInTheSystem')}{avisosActivos.length})
                      </h4>

                      {avisosActivos.length === 0 ? (
                        <p style={{ fontSize: '0.82rem', color: textMuted, margin: 0 }}>{t('ui.noActiveAnnouncementsAtThisTime')}</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          {avisosActivos.map((av) => (
                            <div
                              key={av.id}
                              style={{
                                padding: '0.85rem 1.1rem',
                                borderRadius: 'var(--border-radius, 6px)',
                                backgroundColor: headerBg,
                                border: `1px solid ${borderCol}`,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.45rem'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                  <span style={{
                                    padding: '0.15rem 0.45rem',
                                    borderRadius: '4px',
                                    backgroundColor: av.tipo === 'urgente' ? '#ef4444' : (av.tipo === 'alerta' ? '#f59e0b' : '#3b82f6'),
                                    color: '#ffffff',
                                    fontSize: '0.68rem',
                                    fontWeight: '800',
                                    textTransform: 'uppercase'
                                  }}>
                                    {av.emisor}
                                  </span>
                                  <span style={{ fontSize: '0.76rem', color: textMuted, fontWeight: '600' }}>
                                    {t('ui.destination')} <strong style={{ color: 'var(--text-color)' }}>{getNombreDestino(av.comite_id)}</strong>
                                  </span>
                                  {av.creado_en && (
                                    <span style={{ fontSize: '0.7rem', color: textMuted }}>
                                      • {av.creado_en}
                                    </span>
                                  )}
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                  <button
                                    onClick={() => handleBorrarAviso(av.id)}
                                    style={{
                                      background: 'rgba(239, 68, 68, 0.1)',
                                      border: '1px solid rgba(239, 68, 68, 0.35)',
                                      color: '#ef4444',
                                      fontSize: '0.73rem',
                                      fontWeight: '800',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      padding: '0.2rem 0.45rem',
                                      borderRadius: '5px'
                                    }}
                                    title={t('avisos.deleteNoticeTooltip', 'Borrar aviso para toda la conferencia')}
                                  >
                                    <Trash2 size={12} /> {t('avisos.deleteNotice', 'Borrar')}
                                  </button>
                                  <button
                                    onClick={() => handleIgnorarAviso(av.id)}
                                    style={{
                                      background: 'transparent',
                                      border: '1px solid var(--subborder-color)',
                                      color: 'var(--muted-text)',
                                      fontSize: '0.73rem',
                                      fontWeight: '700',
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      padding: '0.2rem 0.45rem',
                                      borderRadius: '5px'
                                    }}
                                    title={t('avisos.ignoreTooltip', 'Ignorar este aviso (ocultarlo de tu vista)')}
                                  >
                                    <EyeOff size={12} /> {t('avisos.ignore', 'Ignorar')}
                                  </button>
                                </div>
                              </div>

                              <div style={{ fontSize: '0.86rem', color: 'var(--text-color)', lineHeight: '1.4' }}>
                                {formatearMensajeAviso(av.mensaje)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* SUB-PESTAÑA 3: CONFIGURACIÓN GENERAL */}
                {secretariaSubTab === 'CONFIG' && (
                  <div style={{
                    backgroundColor: bgCard,
                    border: `1px solid ${borderCol}`,
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '1.5rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                      <div>
                        <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <Settings size={20} color="var(--accent-color)" /> {t('ui.generalConferenceSettingsDatabase')}
                        </h3>
                        <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0 }}>
                          {t('ui.manageCentralDataContactEmailDelegatePinAndSecretariatCredentials')}
                        </p>
                      </div>

                      {/* Badges de estado actual */}
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        {conferencia.email_admin ? (
                          <span style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'var(--accent-soft)',
                            border: '1px solid var(--subborder-color)',
                            color: 'var(--accent-color)',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem'
                          }}>
                            <Mail size={14} /> {t('ui.email')} <strong>{conferencia.email_admin}</strong>
                          </span>
                        ) : (
                          <span style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'var(--warning-soft)',
                            border: '1px solid var(--subborder-color)',
                            color: 'var(--warning-color)',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem'
                          }}>
                            <AlertTriangle size={14} /> {t('ui.noEmailRegistered')}
                          </span>
                        )}

                        {conferencia.requierePin ? (
                          <span style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'var(--info-soft)',
                            border: '1px solid var(--subborder-color)',
                            color: 'var(--info-color)',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem'
                          }}>
                            <Lock size={14} /> {t('ui.delegatesWithPin')}
                          </span>
                        ) : (
                          <span style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'var(--success-soft)',
                            border: '1px solid var(--subborder-color)',
                            color: 'var(--success-color)',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem'
                          }}>
                            <Globe size={14} /> {t('ui.publicAccess')}
                          </span>
                        )}
                      </div>
                    </div>

                    {confSettingsFeedback && (
                      <div style={{
                        padding: '0.75rem 1rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        backgroundColor: confSettingsFeedback.type === 'success' ? 'var(--success-soft)' : 'var(--danger-soft)',
                        border: `1px solid ${confSettingsFeedback.type === 'success' ? 'var(--success-color)' : 'var(--danger-color)'}`,
                        color: confSettingsFeedback.type === 'success' ? 'var(--success-color)' : 'var(--danger-color)',
                        fontSize: '0.85rem',
                        fontWeight: '700',
                        marginBottom: '1.25rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem'
                      }}>
                        {confSettingsFeedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                        {confSettingsFeedback.text}
                      </div>
                    )}

                    <form onSubmit={handleGuardarConfiguracionConferencia} style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '1.25rem'
                    }}>
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
                        gap: '1.25rem'
                      }}>
                        {/* 1. Nombre de la Conferencia */}
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '700', marginBottom: '0.35rem' }}>
                            {t('conferences.confName')}
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              type="text"
                              value={confNombreInput}
                              onChange={(e) => setConfNombreInput(e.target.value)}
                              placeholder={t('conferences.confNamePlaceholder')}
                              style={{
                                width: '100%',
                                padding: '0.65rem 0.85rem 0.65rem 2.4rem',
                                borderRadius: 'var(--border-radius, 6px)',
                                border: `1px solid ${borderCol}`,
                                backgroundColor: headerBg,
                                color: 'var(--text-color)',
                                fontSize: '0.9rem'
                              }}
                            />
                            <Building2
                              size={16}
                              style={{
                                position: 'absolute',
                                left: '12px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                color: textMuted
                              }}
                            />
                          </div>
                        </div>

                        {/* 2. Correo de Secretaría */}
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '700', marginBottom: '0.35rem' }}>
                            {t('ui.secretariatEmailAddressAdmin')}
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              type="email"
                              value={confEmailAdminInput}
                              onChange={(e) => setConfEmailAdminInput(e.target.value)}
                              placeholder={t('ui.eGSecretaryGeneralHmunOrg')}
                              style={{
                                width: '100%',
                                padding: '0.65rem 0.85rem 0.65rem 2.4rem',
                                borderRadius: 'var(--border-radius, 6px)',
                                border: `1px solid ${borderCol}`,
                                backgroundColor: headerBg,
                                color: 'var(--text-color)',
                                fontSize: '0.9rem'
                              }}
                            />
                            <Mail
                              size={16}
                              style={{
                                position: 'absolute',
                                left: '12px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                color: textMuted
                              }}
                            />
                          </div>
                        </div>

                        {/* 3. PIN de Acceso General / Delegados */}
                        <div style={{
                          padding: '0.85rem',
                          borderRadius: 'var(--border-radius, 6px)',
                          backgroundColor: headerBg,
                          border: `1px solid ${borderCol}`,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          gap: '0.5rem'
                        }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.85rem', fontWeight: '700' }}>
                            <input
                              type="checkbox"
                              checked={cambiarPinAcceso}
                              onChange={(e) => setCambiarPinAcceso(e.target.checked)}
                            />
                            {t('ui.protectDelegateAccessWithAPin')}
                          </label>

                          {cambiarPinAcceso && (
                            <div style={{ position: 'relative' }}>
                              <input
                                type={mostrarConfPinAcceso ? 'text' : 'password'}
                                value={confPinAccesoInput}
                                onChange={(e) => setConfPinAccesoInput(e.target.value)}
                                placeholder={t('ui.newDelegateAccessPin')}
                                style={{
                                  width: '100%',
                                  padding: '0.55rem 2.5rem 0.55rem 0.75rem',
                                  borderRadius: 'var(--border-radius, 6px)',
                                  border: `1px solid ${borderCol}`,
                                  backgroundColor: bgCard,
                                  color: 'var(--text-color)',
                                  fontSize: '0.85rem'
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => setMostrarConfPinAcceso(!mostrarConfPinAcceso)}
                                style={{
                                  position: 'absolute',
                                  right: '8px',
                                  top: '50%',
                                  transform: 'translateY(-50%)',
                                  background: 'transparent',
                                  border: 'none',
                                  color: textMuted,
                                  cursor: 'pointer'
                                }}
                              >
                                {mostrarConfPinAcceso ? <EyeOff size={15} /> : <Eye size={15} />}
                              </button>
                            </div>
                          )}
                        </div>

                        {/* 4. Cambiar Contraseña / PIN de Secretaría (Admin) */}
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '700', marginBottom: '0.35rem' }}>
                            {t('ui.changeSecretariatPinPassword')}
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              type={mostrarConfNuevoPin ? 'text' : 'password'}
                              value={confNuevoPinAdmin}
                              onChange={(e) => setConfNuevoPinAdmin(e.target.value)}
                              placeholder={t('ui.leaveBlankToKeepUnchanged')}
                              style={{
                                width: '100%',
                                padding: '0.65rem 2.5rem 0.65rem 2.4rem',
                                borderRadius: 'var(--border-radius, 6px)',
                                border: `1px solid ${borderCol}`,
                                backgroundColor: headerBg,
                                color: 'var(--text-color)',
                                fontSize: '0.9rem'
                              }}
                            />
                            <Key
                              size={16}
                              style={{
                                position: 'absolute',
                                left: '12px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                color: textMuted
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => setMostrarConfNuevoPin(!mostrarConfNuevoPin)}
                              style={{
                                position: 'absolute',
                                right: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                background: 'transparent',
                                border: 'none',
                                color: textMuted,
                                cursor: 'pointer'
                              }}
                            >
                              {mostrarConfNuevoPin ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                          <p style={{ margin: '0.4rem 0 0', fontSize: '0.75rem', color: 'var(--muted-text)', lineHeight: 1.45 }}>
                            {t('ui.orgPinRecoveryHint')}
                          </p>
                          <span style={{ fontSize: '0.74rem', color: textMuted, marginTop: '0.25rem', display: 'block' }}>
                            {t('ui.onlyEnterAValueToAssignANewSecretariatAccess')}
                          </span>
                        </div>
                      </div>


                        {/* PIN para Faculty Advisors / Profesores Acompañantes */}
                        <div>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '700', marginBottom: '0.35rem', color: 'var(--text-color)' }}>
                            {t('conferences.facultyAdvisorPinLabel', 'PIN para Faculty Advisors / Docentes (Opcional)')}
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              type={mostrarConfPinDocentes ? 'text' : 'password'}
                              value={confPinDocentesInput}
                              onChange={(e) => setConfPinDocentesInput(e.target.value)}
                              placeholder={t('conferences.facultyAdvisorPinPlaceholder', 'Ej. faculty2026 (opcional)')}
                              style={{
                                width: '100%',
                                padding: '0.6rem 2.5rem 0.6rem 2.2rem',
                                borderRadius: 'var(--border-radius, 6px)',
                                border: `1px solid ${borderCol}`,
                                backgroundColor: bgCard,
                                color: 'var(--text-color)',
                                fontSize: '0.88rem'
                              }}
                            />
                            <Users
                              size={16}
                              style={{
                                position: 'absolute',
                                left: '12px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                color: textMuted
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => setMostrarConfPinDocentes(!mostrarConfPinDocentes)}
                              style={{
                                position: 'absolute',
                                right: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                background: 'transparent',
                                border: 'none',
                                color: textMuted,
                                cursor: 'pointer'
                              }}
                            >
                              {mostrarConfPinDocentes ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                          <span style={{ fontSize: '0.74rem', color: textMuted, marginTop: '0.25rem', display: 'block' }}>
                            {t('conferences.facultyAdvisorPinDesc', 'Permite a los profesores acompañantes consultar el rendimiento de sus alumnos en la pestaña Equipos sin tener acceso administrativo. Si se deja vacío, se podrá acceder con el PIN de Organización.')}
                          </span>
                        </div>

                        {/* Bloque de Autorización con PIN Actual y Botón Guardar */}
                      <div style={{
                        padding: '1rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        backgroundColor: 'var(--accent-soft)',
                        border: '1px solid var(--subborder-color)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem',
                        marginTop: '0.5rem'
                      }}>
                        <div style={{ flex: 1, minWidth: 'min(100%, 240px)', display: usesLuaxSessions ? 'none' : undefined }}>
                          <label style={{ display: 'block', fontSize: '0.84rem', fontWeight: '700', marginBottom: '0.35rem', color: 'var(--text-color)' }}>
                            {t('ui.currentSecretariatPinRequiredAuthorization')}
                          </label>
                          <div style={{ position: 'relative' }}>
                            <input
                              type={mostrarConfPinActual ? 'text' : 'password'}
                              required={!usesLuaxSessions}
                              value={confPinAdminActual}
                              onChange={(e) => setConfPinAdminActual(e.target.value)}
                              placeholder={t('ui.currentSecretariatPin')}
                              style={{
                                width: '100%',
                                padding: '0.6rem 2.5rem 0.6rem 2.2rem',
                                borderRadius: 'var(--border-radius, 6px)',
                                border: `1px solid ${borderCol}`,
                                backgroundColor: bgCard,
                                color: 'var(--text-color)',
                                fontSize: '0.9rem'
                              }}
                            />
                            <Shield
                              size={15}
                              style={{
                                position: 'absolute',
                                left: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                color: 'var(--accent-color)'
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => setMostrarConfPinActual(!mostrarConfPinActual)}
                              style={{
                                position: 'absolute',
                                right: '10px',
                                top: '50%',
                                transform: 'translateY(-50%)',
                                background: 'transparent',
                                border: 'none',
                                color: textMuted,
                                cursor: 'pointer'
                              }}
                            >
                              {mostrarConfPinActual ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={guardandoConfSettings}
                          style={{
                            padding: '0.75rem 1.5rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: 'var(--btn-bg)',
                            color: 'var(--btn-text, #ffffff)',
                            border: 'none',
                            fontWeight: '650',
                            fontSize: '0.85rem',
                            cursor: guardandoConfSettings ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.5rem',
                            boxShadow: 'none',
                            opacity: guardandoConfSettings ? 0.7 : 1,
                            alignSelf: 'flex-end'
                          }}
                        >
                          <Check size={18} />
                          {guardandoConfSettings ? t('ui.savingToDatabase') : t('ui.saveSettingsToDatabase')}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* SUB-PESTAÑA 4: COPIA DE SEGURIDAD */}
                {secretariaSubTab === 'BACKUP' && (
                  <div style={{
                    backgroundColor: bgCard,
                    border: `1px solid ${borderCol}`,
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '1.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1.5rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: 'var(--border-radius, 6px)',
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-color)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <Database size={22} />
                        </div>
                        <div>
                          <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: 0, color: 'var(--text-color)' }}>
                            {t('ui.conferenceBackup3DatabaseTables')}
                          </h3>
                          <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0 }}>
                            {t('ui.exportOrImportByDroppingOrSelectingTheJsonFile')}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleExportarConferenciaJSON}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          padding: '0.65rem 1.25rem',
                          borderRadius: 'var(--border-radius, 6px)',
                          backgroundColor: 'var(--btn-bg)',
                          color: 'var(--btn-text, #ffffff)',
                          border: 'none',
                          fontSize: '0.88rem',
                          fontWeight: '650',
                          cursor: 'pointer'
                        }}
                      >
                        <Download size={16} /> {t('ui.exportJsonFile3Tables')}
                      </button>
                    </div>

                    <input
                      type="file"
                      ref={fileInputRef}
                      accept=".json,application/json"
                      style={{ display: 'none' }}
                      onChange={handleImportarConferenciaJSON}
                    />

                    <div
                      onDragOver={handleDragOver}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      style={{
                        border: `1.5px dashed ${isDraggingFile ? 'var(--accent-color)' : borderCol}`,
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '2.5rem 1.5rem',
                        textAlign: 'center',
                        backgroundColor: headerBg,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.75rem',
                        cursor: 'pointer',
                        transition: 'border-color 0.15s ease'
                      }}
                    >
                      <div style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: 'var(--border-radius, 6px)',
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-color)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <Upload size={24} />
                      </div>
                      <div>
                        <strong style={{ fontSize: '0.95rem', color: 'var(--text-color)', display: 'block', marginBottom: '0.2rem' }}>
                          {importandoJSON ? t('ui.importingJson') : t('ui.importJsonFile')}
                        </strong>
                        <span style={{ fontSize: '0.82rem', color: textMuted }}>
                          {t('conferences.backupDropzoneHint', 'Arrastra aquí el archivo JSON de respaldo o haz clic para seleccionarlo de tu dispositivo')}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════════════════════════════
            PESTAÑA 4: RENDIMIENTO DE EQUIPOS (FACULTY ADVISORS / PROFESORES)
        ════════════════════════════════════════════════════════════════════════ */}
        {activeMainTab === 'EQUIPOS' && (
          <RendimientoEquiposTab
            conferencia={conferencia}
            listaComites={listaComitesConsolidada}
            isAdmin={isAdminAuthenticated}
            isLight={isLight}
            onRefresh={fetchResumen}
          />
        )}
      </main>

      {/* ════════════════════════════════════════════════════════════════════════
          MODAL DE CONFIGURACIÓN INTEGRAL DE COMITÉ (REWORK: ESPACIOSO, MULTI-WIDGET & AJUSTES)
      ════════════════════════════════════════════════════════════════════════ */}
      {comiteEnEdicion && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const files = e.dataTransfer?.files;
            if (files && files.length > 0) {
              setSecretariaWidgetTab('IMPORTAR');
              const file = files[0];
              try {
                const ext = file.name ? file.name.split('.').pop().toLowerCase() : '';
                let newCountries = [];
                if (ext === 'xlsx' || ext === 'xls') {
                  newCountries = await parsearXLSX(file);
                } else if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
                  newCountries = parsearTexto(await file.text());
                } else if (ext === 'json') {
                  const raw = await file.text();
                  const norm = normalizarDatosComite(raw, file.name.replace(/\.json$/i, ''));
                  if (norm?.paises?.length > 0) newCountries = norm.paises;
                }
                if (newCountries && newCountries.length > 0) {
                  setPaises(newCountries);
                  setGuardadoFeedback({
                    type: 'success',
                    text: `¡Se importaron ${newCountries.length} delegaciones de "${file.name}"!`
                  });
                }
              } catch (errDrop) {
                console.warn('Error al procesar archivo en modal:', errDrop);
              }
            }
          }}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            backdropFilter: 'blur(10px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem'
          }}
        >
          <div style={{
            backgroundColor: bgCard,
            border: `1px solid ${borderCol}`,
            borderRadius: '20px',
            width: '96vw',
            maxWidth: '1440px',
            height: '94vh',
            maxHeight: '94vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 25px 60px rgba(0,0,0,0.6)',
            overflow: 'hidden'
          }}>
            {/* Header Modal Editor de Alta Productividad */}
            <div style={{
              padding: '1.25rem 1.75rem',
              borderBottom: `1px solid ${borderCol}`,
              backgroundColor: headerBg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1.25rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: 1, minWidth: 'min(100%, 300px)' }}>
                <div style={{
                  width: '46px',
                  height: '46px',
                  borderRadius: 'var(--border-radius, 6px)',
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-color)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  <Layers size={24} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                    <input
                      type="text"
                      value={nombreComite || comiteEnEdicion.nombre || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNombreComite(val);
                        setComiteEnEdicion(prev => prev ? { ...prev, nombre: val } : null);
                      }}
                      placeholder={t('ui.committeeName')}
                      style={{
                        padding: '0.45rem 0.85rem',
                        borderRadius: 'var(--border-radius, 6px)',
                        border: `1px solid ${borderCol}`,
                        backgroundColor: bgCard,
                        color: 'var(--text-color)',
                        fontSize: '1.15rem',
                        fontWeight: '800',
                        minWidth: 'min(100%, 260px)',
                        maxWidth: '450px'
                      }}
                    />
                    <code style={{
                      fontSize: '0.74rem',
                      color: textMuted,
                      backgroundColor: isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)',
                      padding: '0.2rem 0.5rem',
                      borderRadius: '6px'
                    }}>
                      ID: {comiteEnEdicion.id}
                    </code>

                    {/* Badges de Estado en Vivo */}
                    <span style={{
                      fontSize: '0.75rem',
                      fontWeight: '700',
                      padding: '0.2rem 0.6rem',
                      borderRadius: '6px',
                      backgroundColor: 'var(--info-soft)',
                      color: 'var(--info-color)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem'
                    }}>
                      <Users size={12} /> {paises.length} {t('ui.delegations')}
                    </span>

                    <span style={{
                      fontSize: '0.75rem',
                      fontWeight: '700',
                      padding: '0.2rem 0.6rem',
                      borderRadius: '6px',
                      backgroundColor: 'var(--success-soft)',
                      color: 'var(--success-color)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem'
                    }}>
                      <Globe size={12} /> {(agendaSesion?.temas || []).length} {t('ui.topics')}
                    </span>

                    <span style={{
                      fontSize: '0.75rem',
                      fontWeight: '700',
                      padding: '0.2rem 0.6rem',
                      borderRadius: '6px',
                      backgroundColor: comiteEditorTienePin ? 'var(--warning-soft)' : 'var(--input-bg)',
                      color: comiteEditorTienePin ? 'var(--warning-color)' : textMuted,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem'
                    }}>
                      {comiteEditorTienePin ? <Lock size={12} /> : <Unlock size={12} />}
                      {comiteEditorTienePin ? t('ui.chairPinEnabled') : t('ui.noChairPin')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Botones de acción del editor */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => comiteEditorPinMesa
                    ? ejecutarEntradaMesa(comiteEnEdicion, comiteEditorPinMesa)
                    : handleEntrarComoMesa(comiteEnEdicion)}
                  style={{
                    padding: '0.55rem 1rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: 'var(--btn-bg)',
                    color: 'var(--btn-text, #ffffff)',
                    border: 'none',
                    fontWeight: '650',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                  title={t('ui.openTheChairModerationViewDirectlyForThisCommittee')}
                >
                  <Play size={15} /> {t('conferences.joinAsChair')}
                </button>

                <button
                  type="button"
                  onClick={() => handleEliminarComite(comiteEnEdicion.id)}
                  style={{
                    padding: '0.55rem 0.95rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: isLight ? '#fee2e2' : 'rgba(239, 68, 68, 0.15)',
                    color: '#ef4444',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    fontWeight: '700',
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem'
                  }}
                  title={t('ui.deleteThisCommitteeFromTheConference')}
                >
                  <Trash2 size={15} /> {t('avisos.deleteNotice')}
                </button>

                <button
                  type="button"
                  onClick={handleGuardarCambiosComite}
                  disabled={guardandoComite}
                  style={{
                    padding: '0.55rem 1.25rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: 'var(--btn-bg)',
                    color: 'var(--btn-text, #ffffff)',
                    border: 'none',
                    fontWeight: '650',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                >
                  <Check size={16} /> {guardandoComite ? t('ui.savingToServer') : t('ui.saveChanges')}
                </button>

                <button
                  type="button"
                  onClick={handleCerrarEditorComite}
                  style={{
                    background: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
                    border: 'none',
                    borderRadius: 'var(--border-radius, 6px)',
                    color: 'var(--text-color)',
                    cursor: 'pointer',
                    padding: '0.5rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center'
                  }}
                  title={t('ui.saveAndCloseWindow')}
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {guardadoFeedback && (
              <div style={{
                padding: '0.75rem 1.75rem',
                backgroundColor: isLight ? '#dcfce7' : 'rgba(34, 197, 94, 0.2)',
                color: isLight ? '#15803d' : '#4ade80',
                fontSize: '0.85rem',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <CheckCircle2 size={16} /> {guardadoFeedback}
              </div>
            )}

            {/* Pestañas de Widgets: Agenda, Importar, Matriz y Ajustes con Badges */}
            <div style={{
              display: 'flex',
              padding: '0.75rem 1.75rem',
              backgroundColor: bgCard,
              borderBottom: `1px solid ${borderCol}`,
              gap: '0.75rem',
              flexWrap: 'wrap'
            }}>
              <button
                onClick={() => setSecretariaWidgetTab('AGENDA')}
                style={{
                  padding: '0.6rem 1.15rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: 'none',
                  backgroundColor: secretariaWidgetTab === 'AGENDA' ? 'var(--accent-soft)' : 'transparent',
                  color: secretariaWidgetTab === 'AGENDA' ? 'var(--accent-color)' : textMuted,
                  border: secretariaWidgetTab === 'AGENDA' ? '1px solid var(--accent-color)' : '1px solid transparent',
                  fontWeight: '800',
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <Globe size={16} /> {t('ui.committeeAgenda')}
              </button>

              <button
                onClick={() => setSecretariaWidgetTab('IMPORTAR')}
                style={{
                  padding: '0.6rem 1.15rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: 'none',
                  backgroundColor: secretariaWidgetTab === 'IMPORTAR' ? 'var(--accent-soft)' : 'transparent',
                  color: secretariaWidgetTab === 'IMPORTAR' ? 'var(--accent-color)' : textMuted,
                  border: secretariaWidgetTab === 'IMPORTAR' ? '1px solid var(--accent-color)' : '1px solid transparent',
                  fontWeight: '800',
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <FileSpreadsheet size={16} /> {t('ui.importCountriesDelegations')}
                <span style={{
                  padding: '0.1rem 0.45rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  backgroundColor: secretariaWidgetTab === 'IMPORTAR' ? 'var(--btn-bg)' : (isLight ? '#e2e8f0' : 'rgba(255,255,255,0.1)'),
                  color: secretariaWidgetTab === 'IMPORTAR' ? '#ffffff' : textMuted,
                  fontSize: '0.72rem',
                  fontWeight: '800'
                }}>
                  {paises.length}
                </span>
              </button>

              <button
                onClick={() => setSecretariaWidgetTab('MATRIZ')}
                style={{
                  padding: '0.6rem 1.15rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: 'none',
                  backgroundColor: secretariaWidgetTab === 'MATRIZ' ? 'var(--accent-soft)' : 'transparent',
                  color: secretariaWidgetTab === 'MATRIZ' ? 'var(--accent-color)' : textMuted,
                  border: secretariaWidgetTab === 'MATRIZ' ? '1px solid var(--accent-color)' : '1px solid transparent',
                  fontWeight: '800',
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <UserCheck size={16} /> {t('ui.countryMatrixAttendance')}
                <span style={{
                  padding: '0.1rem 0.45rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  backgroundColor: secretariaWidgetTab === 'MATRIZ' ? 'var(--btn-bg)' : (isLight ? '#e2e8f0' : 'rgba(255,255,255,0.1)'),
                  color: secretariaWidgetTab === 'MATRIZ' ? '#ffffff' : textMuted,
                  fontSize: '0.72rem',
                  fontWeight: '800'
                }}>
                  {paises.length}
                </span>
              </button>

              <button
                onClick={() => setSecretariaWidgetTab('AJUSTES')}
                style={{
                  padding: '0.6rem 1.15rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: 'none',
                  backgroundColor: secretariaWidgetTab === 'AJUSTES' ? 'var(--accent-soft)' : 'transparent',
                  color: secretariaWidgetTab === 'AJUSTES' ? 'var(--accent-color)' : textMuted,
                  border: secretariaWidgetTab === 'AJUSTES' ? '1px solid var(--accent-color)' : '1px solid transparent',
                  fontWeight: '800',
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <Sliders size={16} /> {t('ui.chairPinSettings')}
              </button>

              {usesLuaxSessions && (
                <button
                  onClick={() => setSecretariaWidgetTab('DOCUMENTOS')}
                  style={{
                    padding: '0.6rem 1.15rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: secretariaWidgetTab === 'DOCUMENTOS' ? 'var(--accent-soft)' : 'transparent',
                    color: secretariaWidgetTab === 'DOCUMENTOS' ? 'var(--accent-color)' : textMuted,
                    border: secretariaWidgetTab === 'DOCUMENTOS' ? '1px solid var(--accent-color)' : '1px solid transparent',
                    fontWeight: '800',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <FolderOpen size={16} /> {t('documents.tab')}
                </button>
              )}
            </div>

            {/* Contenedor Ampliado del Widget Activo */}
            <div style={{
              flex: 1,
              overflowY: 'auto',
              padding: '1.75rem',
              backgroundColor: isLight ? '#f8fafc' : 'rgba(0, 0, 0, 0.2)'
            }}>
              <Suspense fallback={<div style={{ textAlign: 'center', padding: '3rem', fontSize: '1rem', fontWeight: '700' }}>{t('ui.loadingSettingsModule')}</div>}>
                {secretariaWidgetTab === 'AGENDA' && <EstablecerAgenda />}
                {secretariaWidgetTab === 'IMPORTAR' && <ImportarPaises />}
                {secretariaWidgetTab === 'MATRIZ' && <MatrizPaises />}
                {secretariaWidgetTab === 'DOCUMENTOS' && comiteEnEdicion && (
                  <div style={{ maxWidth: '900px', margin: '0 auto' }}>
                    <DocumentosComite comiteId={comiteEnEdicion.id} conferenciaId={conferencia?.id} rol="org" paises={paises} />
                  </div>
                )}
                {secretariaWidgetTab === 'AJUSTES' && (
                  <div style={{ maxWidth: '820px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                    
                    {/* Tarjeta: PIN de Mesa Directiva */}
                    <div style={{
                      backgroundColor: bgCard,
                      border: `1px solid ${borderCol}`,
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '1.5rem',
                      boxShadow: '0 4px 15px rgba(0,0,0,0.03)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
                        <Lock size={20} color="var(--accent-color)" />
                        <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: 0 }}>
                          {t('ui.chairAccessPinPresidency')}
                        </h3>
                      </div>
                      <p style={{ fontSize: '0.85rem', color: textMuted, margin: '0 0 1.25rem 0' }}>
                        {t('ui.protectThisCommitteeSChairModeratorRoleWithAnOptional')}
                      </p>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ position: 'relative', maxWidth: '420px' }}>
                          <input
                            type={mostrarComiteEditorPinMesa ? 'text' : 'password'}
                            value={comiteEditorPinMesa ?? ''}
                            onChange={(e) => setComiteEditorPinMesa(e.target.value)}
                            placeholder={usesLuaxSessions && comiteEditorTienePin ? t('ui.chairPin') : t('ui.leaveBlankForAccessWithoutAPin')}
                            style={{
                              width: '100%',
                              padding: '0.75rem 2.5rem 0.75rem 2.4rem',
                              borderRadius: 'var(--border-radius, 6px)',
                              border: `1px solid ${borderCol}`,
                              backgroundColor: headerBg,
                              color: 'var(--text-color)',
                              fontSize: '0.95rem'
                            }}
                          />
                          <Key
                            size={16}
                            style={{
                              position: 'absolute',
                              left: '12px',
                              top: '50%',
                              transform: 'translateY(-50%)',
                              color: textMuted
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setMostrarComiteEditorPinMesa(!mostrarComiteEditorPinMesa)}
                            style={{
                              position: 'absolute',
                              right: '10px',
                              top: '50%',
                              transform: 'translateY(-50%)',
                              background: 'transparent',
                              border: 'none',
                              color: textMuted,
                              cursor: 'pointer'
                            }}
                          >
                            {mostrarComiteEditorPinMesa ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>

                        {comiteEditorTienePin ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                              <CheckCircle2 size={14} /> {t('ui.pinConfiguredForThisCommittee')}
                            </span>
                            <button
                              type="button"
                              onClick={() => setComiteEditorPinMesa(null)}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#ef4444',
                                fontSize: '0.78rem',
                                fontWeight: '700',
                                cursor: 'pointer'
                              }}
                            >
                              {t('ui.removePin')}
                            </button>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: textMuted }}>
                            {t('ui.noPinAnyoneWithConferenceAccessCanJoinThisCommittee')}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Tarjeta: Modo de Sesión Inicial */}
                    <div style={{
                      backgroundColor: bgCard,
                      border: `1px solid ${borderCol}`,
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '1.5rem',
                      boxShadow: '0 4px 15px rgba(0,0,0,0.03)'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
                        <Sliders size={20} color="var(--accent-color)" />
                        <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: 0 }}>
                          {t('ui.defaultSessionType')}
                        </h3>
                      </div>
                      <p style={{ fontSize: '0.85rem', color: textMuted, margin: '0 0 1.25rem 0' }}>
                        {t('ui.selectThisCommitteeSInitialOrCurrentDebateMode')}
                      </p>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
                        {[
                          { id: 'formal', label: t('header.stateFormal'), desc: t('ui.standardSpeakersList'), color: 'var(--success-color)' },
                          { id: 'informal', label: t('ui.informalCaucus'), desc: t('ui.moderatedUnmoderatedDebate'), color: 'var(--warning-color)' },
                          { id: 'receso', label: t('conferences.statusRecess'), desc: t('ui.debateBreakOrRecess'), color: 'var(--muted-text)' },
                          { id: 'votacion', label: t('conferences.statusVoting'), desc: t('ui.draftResolutionVoting'), color: 'var(--info-color)' }
                        ].map((modo) => (
                          <button
                            key={modo.id}
                            type="button"
                            onClick={() => setComiteEditorTipoSesion(modo.id)}
                            style={{
                              padding: '1rem',
                              borderRadius: 'var(--border-radius, 6px)',
                              border: `2px solid ${comiteEditorTipoSesion === modo.id ? modo.color : borderCol}`,
                              backgroundColor: comiteEditorTipoSesion === modo.id ? (isLight ? `${modo.color}15` : `${modo.color}25`) : headerBg,
                              textAlign: 'left',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.3rem',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <span style={{ fontSize: '0.92rem', fontWeight: '800', color: comiteEditorTipoSesion === modo.id ? modo.color : 'var(--text-color)' }}>
                              {modo.label}
                            </span>
                            <span style={{ fontSize: '0.74rem', color: textMuted }}>
                              {modo.desc}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Botón de guardado inferior */}
                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                      <button
                        type="button"
                        onClick={handleGuardarCambiosComite}
                        disabled={guardandoComite}
                        style={{
                          padding: '0.85rem 1.75rem',
                          borderRadius: 'var(--border-radius, 6px)',
                          backgroundColor: '#22c55e',
                          color: '#ffffff',
                          border: 'none',
                          fontWeight: '800',
                          fontSize: '0.95rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          boxShadow: '0 4px 15px rgba(34, 197, 94, 0.4)'
                        }}
                      >
                        <Check size={18} /> {guardandoComite ? t('ui.saving') : t('ui.saveCommitteeSettings')}
                      </button>
                    </div>

                  </div>
                )}
              </Suspense>
            </div>
          </div>
        </div>
      )}

      {/* Modal PIN de Mesa Directiva al entrar */}
      {comiteSeleccionado && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(5px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '1rem'
        }}>
          <div style={{
            backgroundColor: bgCard,
            border: `1px solid ${borderCol}`,
            borderRadius: 'var(--border-radius, 6px)',
            padding: '1.75rem',
            width: '100%',
            maxWidth: '400px',
            textAlign: 'center',
            boxShadow: '0 10px 30px rgba(0,0,0,0.3)'
          }}>
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: 'var(--border-radius, 6px)',
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem auto'
            }}>
              <Lock size={24} />
            </div>

            <h3 style={{ fontSize: '1.2rem', fontWeight: '800', margin: '0 0 0.35rem 0' }}>
              {t('ui.chairPin2')}
            </h3>
            <p style={{ fontSize: '0.85rem', color: textMuted, margin: '0 0 1.25rem 0' }}>
              {t('ui.enterThePinToModerate')} {comiteSeleccionado.nombre}
            </p>

            {pinMesaError && (
              <div style={{
                padding: '0.55rem',
                borderRadius: '6px',
                backgroundColor: isLight ? '#fee2e2' : 'rgba(239, 68, 68, 0.15)',
                color: isLight ? '#b91c1c' : '#fca5a5',
                fontSize: '0.8rem',
                marginBottom: '1rem',
                fontWeight: '600'
              }}>
                {pinMesaError}
              </div>
            )}

            <form onSubmit={(e) => {
              e.preventDefault();
              ejecutarEntradaMesa(comiteSeleccionado, pinMesaInput);
            }}>
              <input
                type="password"
                required
                autoFocus
                value={pinMesaInput}
                onChange={(e) => setPinMesaInput(e.target.value)}
                placeholder={t('ui.chairPin3')}
                style={{
                  width: '100%',
                  padding: '0.7rem 0.85rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: `1px solid ${borderCol}`,
                  backgroundColor: headerBg,
                  color: 'var(--text-color)',
                  fontSize: '0.9rem',
                  marginBottom: '1rem'
                }}
              />

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setComiteSeleccionado(null)}
                  style={{
                    flex: 1,
                    padding: '0.65rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: 'transparent',
                    border: `1px solid ${borderCol}`,
                    color: 'var(--text-color)',
                    fontWeight: '700',
                    fontSize: '0.85rem',
                    cursor: 'pointer'
                  }}
                >
                  {t('toast.cancelBtn')}
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    flex: 1,
                    padding: '0.65rem',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: 'var(--btn-bg)',
                    color: 'var(--btn-text, #ffffff)',
                    border: 'none',
                    fontWeight: '650',
                    fontSize: '0.85rem',
                    cursor: 'pointer'
                  }}
                >
                  {loading ? t('ui.verifying') : t('ui.enter')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Accesibilidad Global */}
      <AccessibilityModal
        isOpen={isAccessOpen}
        onClose={() => setIsAccessOpen(false)}
        isLight={isLight}
      />
    </div>
  );
};

export default ConferenceView;
