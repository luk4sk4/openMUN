import i18n from '../../languages/index.js';
import React, { useState, useEffect } from 'react';
import { 
  Radio, 
  Layers, 
  Search, 
  Filter, 
  Download, 
  Trash2, 
  Users, 
  Clock, 
  MessageSquare, 
  EyeOff,
  RefreshCw,
  Send,
  Building2,
  Sliders,
  Check,
  X,
  UserX,
  Zap,
  Vote,
  FileText,
  AlertCircle,
  FileSpreadsheet,
  BarChart3,
  Calendar,
  UserPlus,
  Flame,
  Tv,
  Map,
  Globe,
  Dices,

  SkipForward,
  Megaphone,
  AlertTriangle,
  HelpCircle,
  ChevronDown,
  LayoutDashboard,
  GripVertical,
  FolderOpen
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../context/ConfirmContext';
import CountryFlag from '../common/CountryFlag';
import SpeakerNotesPanel from '../common/SpeakerNotesPanel';
import SecretariatDebateTimer from '../common/SecretariatDebateTimer';
import { getCurrentSpeaker } from '../../utils/speakerNotes';
import { getFlagEmoji } from '../../utils/flags';
import { useP2P } from '../../context/P2PContext';
import { useSession } from '../../context/SessionContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import SecretariatSettingsModal from '../modals/SecretariatSettingsModal';
import OpenMunLogo from '../common/OpenMunLogo';
import LanguageSelector from '../common/LanguageSelector';
import ConferenceBanner from '../common/ConferenceBanner';
import conferenceService from '../../services/conferenceService';
import useTopBarOverflow from '../../hooks/useTopBarOverflow';
import { formatearMensajeAviso, correspondeAviso, obtenerEtiquetaDestino, ignorarAviso, obtenerAvisosIgnorados } from '../../utils/announcementHelpers';
import MatrizPaises from '../widgets/MatrizPaises';
import HistoricoDelegaciones from '../widgets/HistoricoDelegaciones';
import EstablecerAgenda from '../widgets/EstablecerAgenda';
import ImportarPaises from '../widgets/ImportarPaises';
import GestorCrisis from '../widgets/GestorCrisis';
import VotacionOficial from '../widgets/VotacionOficial';
import MapaVotacion from '../widgets/MapaVotacion';
import AnadirPaises from '../widgets/AnadirPaises';
import PizarraMociones from '../widgets/PizarraMociones';
import SelectorAleatorio from '../widgets/SelectorAleatorio';
import MensajeriaComite from '../messaging/MensajeriaComite';
import MensajeriaConferencia from '../messaging/MensajeriaConferencia';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import './SecretariatView.css';
import { LUAX_API_URL } from '../../services/luaxAccess';
import DocumentosComite from '../documentos/DocumentosComite';

const SecretariatView = ({ isLight: propIsLight, onExit }) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  // Hook para detectar overflow en la barra de secretaría y compactar el logo automáticamente
  const { containerRef: headerRef, isLogoCompact, isExtraCompact } = useTopBarOverflow();

  const {
    paises: sessionPaises,
    oradoresCola: sessionOradoresCola,
    oradoresCaucus: sessionOradoresCaucus,
    caucusActivo: sessionCaucusActivo,
    agendaSesion: sessionAgendaSesion,
    nombreComite: sessionNombreComite,
    tipoSesion,
    cambiarTipoSesion,
    removerOrador,
    removerOradorCaucus,
    avanzarOradorCaucus,
    reordenarOradoresGSL,
    reordenarOradoresDebate,
    ejecutarAccion,
    aplicarEstadoExterno,
    agregarEnmiendaResolucion,
    aceptarPropuestaEnmienda,
    controlarRelojDebate
  } = useSession();

  const {
    roomId,
    notes,
    setNotes,
    connectedPeers,
    remoteSessionState,
    leaveRoom,
    sendNote,
    roomSettings,
    updateRoomSettings,
    speakingRequests,
    enmiendasPropuestas = [],
    eliminarEnmiendaPropuesta,
    approveSpeakingRequest,
    rejectSpeakingRequest,
    respondToPointWithNote,
    kickPeer,
    registerSessionHandlers,
    announcements = [],
    broadcastAnnouncement,
    deleteAnnouncement,
    setViewMode
  } = useP2P();

  // Estados y gestión de retorno / volver atrás
  const [volverMenuOpen, setVolverMenuOpen] = useState(false);
  const confIdActiva = typeof window !== 'undefined' ? localStorage.getItem('openmun_current_conf_id') : null;
  const isLocalTab = typeof window !== 'undefined' && (new URLSearchParams(window.location.search).get('local') === 'true' || Boolean(window.opener));
  const hasMultipleDestinations = Boolean(confIdActiva) || isLocalTab;

  const handleNavigateBack = (destination) => {
    setVolverMenuOpen(false);
    // Limpiar parámetros de modo en URL para evitar quedar atrapado en secretaría
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      let changed = false;
      ['mode', 'local'].forEach(p => {
        if (url.searchParams.has(p)) {
          url.searchParams.delete(p);
          changed = true;
        }
      });
      if (changed) {
        window.history.replaceState({}, document.title, url.pathname + (url.search ? url.search : '') + url.hash);
      }
    }

    if (destination === 'close') {
      if (typeof window !== 'undefined') {
        window.close();
      }
      return;
    }

    if (leaveRoom) {
      leaveRoom();
    }

    if (destination === 'conference') {
      if (confIdActiva) {
        window.dispatchEvent(new CustomEvent('openmun_navigate_view', {
          detail: { view: 'conference', confId: confIdActiva, mode: 'explore' }
        }));
      }
      if (setViewMode) setViewMode('conference');
      return;
    }

    if (onExit) {
      onExit();
    } else if (setViewMode) {
      setViewMode('chair');
    }
  };

  const handleClickVolver = () => {
    if (hasMultipleDestinations) {
      setVolverMenuOpen(prev => !prev);
    } else {
      handleNavigateBack('chair');
    }
  };

  const [respuestasPuntos, setRespuestasPuntos] = useState({});

  // Registrar sincronización bidireccional inmediata con el motor P2P / Host
  useEffect(() => {
    registerSessionHandlers({
      onSyncState: (state, meta) => aplicarEstadoExterno(state, meta),
      onSessionAction: (accion, payload) => ejecutarAccion(accion, payload)
    });
  }, [registerSessionHandlers, aplicarEstadoExterno, ejecutarAccion]);

  // Sincronizar remoteSessionState con SessionContext si ya existe al montar o actualizarse
  useEffect(() => {
    if (remoteSessionState) {
      aplicarEstadoExterno(remoteSessionState);
    }
  }, [remoteSessionState, aplicarEstadoExterno]);

  const [activeTab, setActiveTab] = useState('NOTAS');
  const [subTabNotas, setSubTabNotas] = useState('COMITE'); // 'COMITE' | 'CONFERENCIA' | 'AVISOS'
  const [subTabInfo, setSubTabInfo] = useState('MATRIZ'); // 'MATRIZ' | 'ANADIR' | 'HISTORICO' | 'AGENDA' | 'IMPORTAR' | 'MOCIONES' | 'RULETA'
  const [subTabVotacion, setSubTabVotacion] = useState('OFICIAL'); // 'OFICIAL' | 'MAPA'
  const [subTabDebate, setSubTabDebate] = useState('MONITOR'); // 'MONITOR' | 'ANADIR'
  const [subTabConexiones, setSubTabConexiones] = useState('SOLICITUDES'); // 'SOLICITUDES' | 'CONEXIONES'

  // Estados para Drag & Drop de oradores en el monitor de debate
  const [draggedGslIndex, setDraggedGslIndex] = useState(null);
  const [dragOverGslIndex, setDragOverGslIndex] = useState(null);
  const [draggedCaucusIndex, setDraggedCaucusIndex] = useState(null);
  const [dragOverCaucusIndex, setDragOverCaucusIndex] = useState(null);

  // Estados para Emisión de Avisos desde Secretaría
  const [tituloAvisoSec, setTituloAvisoSec] = useState('');
  const [textoAvisoSec, setTextoAvisoSec] = useState('');
  const [prioridadAvisoSec, setPrioridadAvisoSec] = useState('general');
  const [feedbackAvisoSec, setFeedbackAvisoSec] = useState(null);

  // Avisos de Conferencia (Base de Datos)
  const [avisosDB, setAvisosDB] = useState([]);
  const [comitesConf, setComitesConf] = useState([]);
  const confActiva = conferenceService.obtenerSesionActiva();
  const currentComiteId = roomId || (typeof window !== 'undefined' ? localStorage.getItem('openmun_current_comite_id') : null) || null;

  const [descartadosAnnouncements, setDescartadosAnnouncements] = useState(() => obtenerAvisosIgnorados());

  useEffect(() => {
    const handleSessionCleared = () => {
      setDescartadosAnnouncements(obtenerAvisosIgnorados());
      setAvisosDB([]);
    };
    window.addEventListener('openmun_session_cleared', handleSessionCleared);
    return () => window.removeEventListener('openmun_session_cleared', handleSessionCleared);
  }, []);

  useEffect(() => {
    const handleIgnorado = (e) => {
      if (e.detail?.id) {
        setDescartadosAnnouncements(prev => [...new Set([...prev, String(e.detail.id)])]);
      }
    };
    const handleRestaurado = (e) => {
      if (e.detail?.id) {
        setDescartadosAnnouncements(prev => prev.filter(id => String(id) !== String(e.detail.id)));
      }
    };
    window.addEventListener('openmun_aviso_ignorado', handleIgnorado);
    window.addEventListener('openmun_aviso_restaurado', handleRestaurado);
    return () => {
      window.removeEventListener('openmun_aviso_ignorado', handleIgnorado);
      window.removeEventListener('openmun_aviso_restaurado', handleRestaurado);
    };
  }, []);

  const visibleAnnouncements = (announcements || []).filter(ann => !descartadosAnnouncements.map(String).includes(String(ann.id)));

  const handleIgnorarAnnouncement = (id) => {
    ignorarAviso(id);
    setDescartadosAnnouncements(prev => [...new Set([...prev, String(id)])]);
  };

  // Cargar comités de la conferencia si está vinculada
  useEffect(() => {
    if (confActiva?.id) {
      conferenceService.obtenerResumen(confActiva.id).then(res => {
        if (res?.comites && Array.isArray(res.comites)) {
          setComitesConf(res.comites);
        }
      }).catch(() => {});
    }
  }, [confActiva?.id]);

  const state = remoteSessionState || {};
  const isRemote = Boolean(remoteSessionState);
  const nombreComite = (isRemote ? (state.comision || state.nombreComite) : null) || sessionNombreComite || state.comision || state.nombreComite || i18n.t('ui.liveCommittee');

  useEffect(() => {
    if (!confActiva?.id) return;
    const fetchAvisos = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const res = await conferenceService.obtenerAvisos(confActiva.id, currentComiteId, 'secretariat', nombreComite);
        if (res && Array.isArray(res.avisos)) {
          const filtrados = res.avisos.filter(a => correspondeAviso(a, {
            role: 'secretariat',
            currentComiteId,
            currentComiteNombre: nombreComite,
            comites: comitesConf
          }));
          setAvisosDB(filtrados);
        }
      } catch (e) {}
    };
    fetchAvisos();
    const interval = setInterval(fetchAvisos, 20000);
    const handleVis = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        fetchAvisos();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVis);
    }

    const handleNuevo = (e) => {
      if (e.detail?.conferencia_id === confActiva.id) fetchAvisos();
    };
    const handleDesactivado = (e) => {
      if (e.detail?.id) {
        setAvisosDB(prev => prev.filter(a => String(a.id) !== String(e.detail.id)));
      }
    };
    window.addEventListener('openmun_avisos_actualizados', handleNuevo);
    window.addEventListener('openmun_aviso_desactivado', handleDesactivado);

    return () => {
      clearInterval(interval);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVis);
      }
      window.removeEventListener('openmun_avisos_actualizados', handleNuevo);
      window.removeEventListener('openmun_aviso_desactivado', handleDesactivado);
    };
  }, [confActiva?.id, currentComiteId, nombreComite, comitesConf]);

  const temaActual = (isRemote ? (state.agendaSesion?.temaActual || state.caucusActivo?.tema) : null) || sessionAgendaSesion?.temaActual || sessionCaucusActivo?.tema || state.agendaSesion?.temaActual || state.caucusActivo?.tema || 'En Discusión';
  const oradoresGSL = (isRemote && Array.isArray(state.oradoresCola))
    ? state.oradoresCola
    : (sessionOradoresCola || []);
  const oradoresCaucus = (isRemote && Array.isArray(state.oradoresCaucus))
    ? state.oradoresCaucus
    : (sessionOradoresCaucus || []);
  const caucusActivo = (isRemote && state.caucusActivo && typeof state.caucusActivo === 'object')
    ? state.caucusActivo
    : (sessionCaucusActivo || {});
  const oradorActual = getCurrentSpeaker(oradoresGSL, oradoresCaucus, caucusActivo);
  const paises = (isRemote && Array.isArray(state.paises) && state.paises.length > 0)
    ? state.paises
    : (sessionPaises?.length > 0 ? sessionPaises : (state.paises || []));

  const handleAvanzarOradorCaucus = () => {
    avanzarOradorCaucus();
    if (controlarRelojDebate) {
      const tiempoOrador = caucusActivo?.tiempoOrador || 60;
      controlarRelojDebate('sync', {
        source: 'secretariat',
        signal: 'next_speaker',
        tiempoOradorSeg: tiempoOrador,
        limiteOradorSeg: tiempoOrador,
        corriendo: false,
        modo: 'CAUCUS'
      });
    }
  };

  const handleReordenarGSL = (fromIndex, toIndex) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    if ((!sessionOradoresCola || sessionOradoresCola.length === 0) && state.oradoresCola?.length > 0) {
      aplicarEstadoExterno({ oradoresCola: state.oradoresCola });
    }
    reordenarOradoresGSL(fromIndex, toIndex);
  };

  const handleReordenarCaucus = (fromIndex, toIndex) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    if ((!sessionOradoresCaucus || sessionOradoresCaucus.length === 0) && state.oradoresCaucus?.length > 0) {
      aplicarEstadoExterno({ oradoresCaucus: state.oradoresCaucus });
    }
    reordenarOradoresDebate(fromIndex, toIndex);
  };

  const handleExportarNotasCSV = () => {
    let csv = 'ID,Fecha,De,Rol,Para,Tipo,Mensaje\n';
    notes.forEach(n => {
      const fecha = new Date(n.timestamp || Date.now()).toLocaleTimeString();
      const msg = `"${(n.text || '').replace(/"/g, '""')}"`;
      csv += `${n.id || ''},${fecha},${n.from || ''},${n.fromRole || ''},${n.to || ''},${n.type || ''},${msg}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registro_notas_${roomId || 'openmun'}_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const backOptions = [
    ...(confIdActiva ? [{
      label: t('views.secretariat.backToConference', 'Volver a Conferencia'),
      icon: Building2,
      color: 'var(--accent-color)',
      onClick: () => handleNavigateBack('conference')
    }] : []),
    {
      label: t('views.secretariat.backToDashboard', 'Volver a Modo Mesa (Chair)'),
      icon: LayoutDashboard,
      color: 'var(--accent-color)',
      onClick: () => handleNavigateBack('chair')
    },
    ...(isLocalTab ? [{
      label: t('views.secretariat.closeTab', 'Cerrar esta pestaña'),
      icon: X,
      color: 'var(--danger-color)',
      danger: true,
      onClick: () => handleNavigateBack('close')
    }] : [])
  ];

  const comiteNotesCount = notes.filter(n => n.type !== 'speaker_annotation').length;
  const inboxTabs = [
    { id: 'COMITE', label: t('ui.committeeNotes'), icon: MessageSquare, count: comiteNotesCount },
    { id: 'CONFERENCIA', label: t('ui.conferenceAnnouncements'), icon: Globe, count: avisosDB.length },
    { id: 'AVISOS', label: t('views.secretariat.officialAnnouncements'), icon: Megaphone, count: visibleAnnouncements.length }
  ];

  const totalSolicitudes = speakingRequests.length + enmiendasPropuestas.length;

  const solicitudesConexionesTabs = [
    { id: 'SOLICITUDES', label: t('views.secretariat.speakingRequestsTab', 'Solicitudes'), shortLabel: t('views.secretariat.tabRequests', 'Solicitudes'), icon: Zap, count: totalSolicitudes },
    { id: 'CONEXIONES', label: t('views.secretariat.connections', 'Conexiones'), icon: Users, count: connectedPeers.length }
  ];

  const secretariatTabs = [
    { id: 'NOTAS', label: t('views.delegate.inbox', 'Buzón de Entrada'), icon: MessageSquare, badge: comiteNotesCount + avisosDB.length + visibleAnnouncements.length },
    { id: 'DEBATE', label: t('views.secretariat.debateMonitor', 'Monitor de Debate & Oradores'), shortLabel: t('views.secretariat.tabDebate', 'Debate'), icon: Clock },
    { id: 'SOLICITUDES', label: t('views.secretariat.requestsAndConnections', 'Solicitudes & Conexiones'), shortLabel: t('views.secretariat.tabRequests', 'Solicitudes'), icon: Zap, badge: totalSolicitudes > 0 ? totalSolicitudes : undefined },
    { id: 'VOTACION', label: t('views.secretariat.votingMap', 'Votaciones & Mapa'), shortLabel: t('views.secretariat.tabVoting', 'Votación'), icon: Vote },
    { id: 'INFO', label: t('views.secretariat.committeeManagement', 'Gestión de Comité & Widgets'), shortLabel: t('views.secretariat.tabManagement', 'Comité'), icon: BarChart3 },
    { id: 'CRISIS', label: t('views.secretariat.crisisCabinet', 'Gabinete de Crisis & Noticiero'), shortLabel: t('views.secretariat.tabCrisis', 'Crisis'), icon: Flame },
    ...(LUAX_API_URL ? [{ id: 'DOCUMENTOS', label: t('documents.tab'), icon: FolderOpen }] : [])
  ];

  const secretariatSidebarActions = (
    <>
      <button
        type="button"
        onClick={() => setIsSettingsModalOpen(true)}
        title={t('views.secretariat.settingsPermissions', 'Ajustes y Permisos')}
      >
        <Sliders size={16} aria-hidden="true" />
        <span>{t('views.secretariat.settingsPermissions', 'Ajustes y Permisos')}</span>
      </button>
      <button
        type="button"
        onClick={handleExportarNotasCSV}
        title={t('views.secretariat.exportCsv', 'Exportar notas en CSV')}
      >
        <Download size={16} />
        <span>{t('views.secretariat.exportCsv', 'Exportar CSV')}</span>
      </button>
    </>
  );

  return (
    <div className="dashboard-shell secretariat-shell" style={{
      minHeight: '100vh',
      backgroundColor: 'var(--bg-color)',
      color: 'var(--text-color)',
      fontFamily: 'var(--font-family, Inter, system-ui, sans-serif)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />
      <SecretariatSettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        roomSettings={roomSettings}
        updateRoomSettings={updateRoomSettings}
      />

      <ConsoleNavbar
        title={t('views.secretariat.consoleTitle', 'Consola de Secretaría y Pajes')}
        roleBadge={t('views.secretariat.badge', 'Secretaría')}
        roomId={roomId || 'Local'}
        connectedPeersCount={connectedPeers?.length || 0}
        nombreComite={nombreComite}
        agendaSesion={temaActual}
        tipoSesion={tipoSesion || state.tipoSesion || 'formal'}
        cambiarTipoSesion={cambiarTipoSesion}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        tabs={secretariatTabs}
        isLight={isLight}
        toggleThemeMode={toggleThemeMode}
        setIsAccessOpen={setIsAccessModalOpen}
        onBack={handleClickVolver}
        hasBackDropdown={hasMultipleDestinations}
        backDropdownOpen={volverMenuOpen}
        setBackDropdownOpen={setVolverMenuOpen}
        backOptions={backOptions}
        sidebarActions={secretariatSidebarActions}
        onExit={() => handleNavigateBack(confIdActiva ? 'conference' : 'chair')}
        exitConfirmMessage={t('views.secretariat.confirmExit', '¿Deseas salir del panel de Secretaría?')}
      />

      {/* Banner de Avisos Oficiales */}
      <ConferenceBanner isLight={isLight} role="secretariat" comiteId={currentComiteId} comiteNombre={nombreComite} comites={comitesConf} />

      {/* ── Contenido Principal de Secretaría ── */}
      <main className="openmun-main-content" style={{ padding: activeTab === 'DEBATE' ? '0.75rem 1.25rem' : '1.5rem', flex: 1, overflowY: 'auto' }}>
        {/* ═══════════════════════════════════════════════════════ */}
        {/* PESTAÑA: CRISIS & NOTICIERO                             */}
        {/* ═══════════════════════════════════════════════════════ */}
        {activeTab === 'CRISIS' && (
          <div style={{
            maxWidth: '1200px',
            margin: '0 auto',
            height: 'calc(100vh - 160px)',
            backgroundColor: 'var(--panel-color)',
            borderRadius: '16px',
            border: '1px solid var(--border-color)',
            overflow: 'hidden',
            boxShadow: '0 8px 30px rgba(0,0,0,0.35)'
          }}>
            <GestorCrisis />
          </div>
        )}

        {activeTab === 'NOTAS' && (
          <>
            <div className="secretariat-inbox-tabs" role="group" aria-label={t('views.delegate.inbox')}>
              {inboxTabs.map(({ id, label, icon: Icon, count }) => (
                <button key={id} type="button" aria-pressed={subTabNotas === id} onClick={() => setSubTabNotas(id)}>
                  <Icon size={15} aria-hidden="true" />
                  {label}
                  {count > 0 && <b className="dashboard-unread">{count}</b>}
                </button>
              ))}
            </div>
            {subTabNotas === 'COMITE' && (
              <MensajeriaComite
                currentRole="secretariat"
                currentComiteId={currentComiteId}
                currentComiteNombre={nombreComite}
                paises={paises}
                layout="split"
                showHeader={false}
              />
            )}

            {subTabNotas === 'CONFERENCIA' && (
              <MensajeriaConferencia
                currentRole="secretariat"
                conferenciaId={confActiva?.id || (typeof window !== 'undefined' ? localStorage.getItem('openmun_current_conf_id') : null)}
                currentComiteId={currentComiteId}
                currentComiteNombre={nombreComite}
                comites={comitesConf}
                initialAvisos={avisosDB}
                layout="split"
                showHeader={false}
              />
            )}
          </>
        )}

        {activeTab === 'NOTAS' && subTabNotas === 'AVISOS' && (
          <div className="openmun-grid-2col" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 420px) minmax(0, 1fr)', gap: '1rem', maxWidth: '1200px', margin: '0 auto' }}>
            {/* Formulario de Emisión de Aviso */}
            <div style={{
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              padding: '1.4rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              boxShadow: '0 4px 20px rgba(0,0,0,0.1)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <Megaphone size={20} color="#f59e0b" />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800' }}>
                  {t('views.staff.emitAnnouncement', 'Emitir Aviso a Delegaciones')}
                </h3>
              </div>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--muted-text)', lineHeight: '1.4' }}>
                {t('ui.secretariatAnnouncementsAreImmediatelyDisplayedInTheHeaderAndNotice')}
              </p>

              <form onSubmit={async (e) => {
                e.preventDefault();
                if (!tituloAvisoSec.trim() && !textoAvisoSec.trim()) return;
                const sent = await broadcastAnnouncement({
                  title: tituloAvisoSec.trim() || i18n.t('ui.secretariatAnnouncement'),
                  text: textoAvisoSec.trim(),
                  priority: prioridadAvisoSec,

                });
                if (!sent) return;
                setTituloAvisoSec('');
                setTextoAvisoSec('');
                setFeedbackAvisoSec(t('ui.announcementIssuedSuccessfullyToTheEntireRoom'));
                setTimeout(() => setFeedbackAvisoSec(null), 3500);
              }} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                    {t('views.staff.announcementTitle', 'Título del Aviso')}
                  </label>
                  <input
                    type="text"
                    placeholder={t('ui.eGStartOfVotingClauseSubmission')}
                    value={tituloAvisoSec}
                    onChange={e => setTituloAvisoSec(e.target.value)}
                    style={{
                      width: '100%',
                      marginTop: '0.35rem',
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: '8px',
                      padding: '0.65rem 0.85rem',
                      color: 'var(--text-color)',
                      fontSize: '0.88rem',
                      fontWeight: '700'
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                    {t('views.staff.announcementPriority', 'Categoría / Prioridad')}
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.45rem', marginTop: '0.35rem' }}>
                    {[
                      { id: 'general', label: t('views.staff.priorityGeneral', 'General'), color: '#fbbf24' },
                      { id: 'urgente', label: t('views.staff.priorityUrgent', 'Urgente / Importante'), color: '#ef4444' },
                      { id: 'logistica', label: t('views.staff.priorityLogistics', 'Logística de Sala'), color: '#60a5fa' },
                      { id: 'receso', label: t('views.staff.priorityRecess', 'Receso / Coffee Break'), color: '#34d399' },
                      { id: 'documento', label: t('views.staff.priorityDoc', 'Entrega Documentos'), color: '#c084fc' }
                    ].map(cat => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setPrioridadAvisoSec(cat.id)}
                        style={{
                          backgroundColor: prioridadAvisoSec === cat.id ? 'rgba(245, 158, 11, 0.15)' : 'var(--card-header-bg)',
                          border: `1.5px solid ${prioridadAvisoSec === cat.id ? '#f59e0b' : 'var(--subborder-color)'}`,
                          borderRadius: '8px',
                          padding: '0.5rem 0.4rem',
                          fontSize: '0.76rem',
                          fontWeight: '700',
                          color: prioridadAvisoSec === cat.id ? 'var(--text-color)' : 'var(--muted-text)',
                          cursor: 'pointer',
                          textAlign: 'center',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                    {t('views.staff.announcementMsg', 'Mensaje o Instrucción')}
                  </label>
                  <textarea
                    rows={4}
                    placeholder={t('ui.officialSecretariatInstructionForDelegates')}
                    value={textoAvisoSec}
                    onChange={e => setTextoAvisoSec(e.target.value)}
                    style={{
                      width: '100%',
                      marginTop: '0.35rem',
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: '8px',
                      padding: '0.65rem 0.85rem',
                      color: 'var(--text-color)',
                      fontSize: '0.84rem',
                      resize: 'vertical'
                    }}
                  />
                </div>

                {feedbackAvisoSec && (
                  <div style={{
                    backgroundColor: 'rgba(34, 197, 94, 0.12)',
                    border: '1px solid rgba(34, 197, 94, 0.3)',
                    color: '#22c55e',
                    borderRadius: '8px',
                    padding: '0.55rem 0.75rem',
                    fontSize: '0.78rem',
                    fontWeight: '700',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem'
                  }}>
                    <Check size={14} /> {feedbackAvisoSec}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!tituloAvisoSec.trim() && !textoAvisoSec.trim()}
                  style={{
                    backgroundColor: '#f59e0b',
                    color: '#000000',
                    border: 'none',
                    borderRadius: '10px',
                    padding: '0.75rem',
                    fontWeight: '800',
                    fontSize: '0.9rem',
                    cursor: (tituloAvisoSec.trim() || textoAvisoSec.trim()) ? 'pointer' : 'not-allowed',
                    opacity: (tituloAvisoSec.trim() || textoAvisoSec.trim()) ? 1 : 0.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    boxShadow: '0 4px 16px rgba(245, 158, 11, 0.3)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Send size={16} /> {t('views.staff.sendAnnouncementBtn', 'Emitir Aviso Oficial')}
                </button>
              </form>
            </div>

            {/* Listado de Avisos Activos */}
            <div style={{
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              padding: '1.4rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
              boxShadow: '0 4px 20px rgba(0,0,0,0.1)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                  <Megaphone size={20} color="#f59e0b" />
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800' }}>
                    {t('views.staff.activeAnnouncements', 'Avisos Activos en Sala')} ({visibleAnnouncements.length})
                  </h3>
                </div>
              </div>

              {visibleAnnouncements.length === 0 ? (
                <div style={{
                  padding: '3rem 1.5rem',
                  textAlign: 'center',
                  color: 'var(--muted-text)',
                  border: '1px dashed var(--subborder-color)',
                  borderRadius: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.75rem'
                }}>
                  <Megaphone size={36} style={{ opacity: 0.3 }} />
                  <div style={{ fontSize: '0.9rem', fontWeight: '600' }}>
                    {t('views.staff.noAnnouncements', 'No hay avisos emitidos en este momento.')}
                  </div>
                  <div style={{ fontSize: '0.78rem' }}>
                    {t('ui.useTheSideFormToSendAPriorityAnnouncementTo')}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  {visibleAnnouncements.map((ann) => {
                    const isUrgent = ann.priority === 'urgente';
                    return (
                      <div
                        key={ann.id}
                        style={{
                          backgroundColor: 'var(--card-header-bg)',
                          border: `1px solid ${isUrgent ? 'rgba(239, 68, 68, 0.4)' : 'var(--subborder-color)'}`,
                          borderLeft: `4px solid ${isUrgent ? '#ef4444' : '#f59e0b'}`,
                          borderRadius: '12px',
                          padding: '1.1rem 1.25rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.55rem',
                          position: 'relative'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: '800',
                              backgroundColor: isUrgent ? 'rgba(239, 68, 68, 0.18)' : 'rgba(245, 158, 11, 0.18)',
                              color: isUrgent ? '#ef4444' : '#f59e0b',
                              padding: '0.15rem 0.5rem',
                              borderRadius: '6px',
                              letterSpacing: '0.04em'
                            }}>
                              {(ann.priority || 'general').toUpperCase()}
                            </span>
                            <span style={{ fontSize: '0.74rem', color: 'var(--muted-text)', fontWeight: '600' }}>
                              {t('ui.from')} <strong style={{ color: 'var(--text-color)' }}>{ann.senderName || t('ui.secretariatStaff')}</strong>
                            </span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--muted-text)' }}>
                              • {new Date(ann.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <button
                              onClick={async () => {
                                const ok = await confirm({
                                  title: t('avisos.deleteNoticeTitle', 'Borrar aviso'),
                                  message: t('avisos.deleteNoticeConfirm', '¿Seguro que deseas eliminar este aviso?'),
                                  confirmText: t('common.delete', 'Eliminar'),
                                  cancelText: t('common.cancel', 'Cancelar'),
                                  type: 'danger'
                                });
                                if (ok) {
                                  deleteAnnouncement(ann.id);
                                }
                              }}
                              style={{
                                background: 'rgba(239, 68, 68, 0.12)',
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                color: '#ef4444',
                                cursor: 'pointer',
                                padding: '3px 8px',
                                borderRadius: '5px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                fontSize: '0.72rem',
                                fontWeight: '800',
                                transition: 'all 0.15s ease'
                              }}
                              title={t('avisos.deleteNoticeTooltip', 'Eliminar aviso para toda la sala')}
                              aria-label={t('avisos.deleteNotice', 'Eliminar')}
                            >
                              <Trash2 size={13} color="#ef4444" /> {t('avisos.deleteNotice', 'Eliminar')}
                            </button>
                            <button
                              onClick={() => handleIgnorarAnnouncement(ann.id)}
                              style={{
                                background: 'transparent',
                                border: '1px solid var(--subborder-color)',
                                color: 'var(--muted-text)',
                                cursor: 'pointer',
                                padding: '3px 8px',
                                borderRadius: '5px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                fontSize: '0.72rem',
                                fontWeight: '700',
                                transition: 'all 0.15s ease'
                              }}
                              title={t('avisos.dismissTooltip', 'Descartar este aviso (ocultarlo de tu vista)')}
                            >
                              <EyeOff size={13} /> {t('avisos.dismiss', 'Descartar')}
                            </button>
                          </div>
                        </div>

                        <div style={{ fontSize: '0.98rem', fontWeight: '800', color: 'var(--text-color)' }}>
                          {ann.title}
                        </div>

                        {ann.text && (
                          <div style={{ fontSize: '0.84rem', color: 'var(--muted-text)', lineHeight: '1.45', whiteSpace: 'pre-wrap' }}>
                            {ann.text}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'DEBATE' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxWidth: '1320px', margin: '0 auto' }}>
            {/* Sub-selector de Monitor, Notas y Añadir Países */}
            <div style={{
              display: 'flex',
              gap: '0.5rem',
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: '0.45rem',
              overflowX: 'auto'
            }}>
              <button
                onClick={() => setSubTabDebate('MONITOR')}
                style={{
                  padding: '0.45rem 0.9rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: subTabDebate === 'MONITOR' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabDebate === 'MONITOR' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem'
                }}
              >
                <Users size={15} /> {t('ui.queueMonitorGslCaucus')}
              </button>

              <button
                onClick={() => setSubTabDebate('ANADIR')}
                style={{
                  padding: '0.45rem 0.9rem',
                  borderRadius: '6px',
                  border: '1px solid var(--border-color)',
                  backgroundColor: subTabDebate === 'ANADIR' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabDebate === 'ANADIR' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem'
                }}
              >
                <UserPlus size={15} /> {t('ui.addCountriesToQueues')}
              </button>
            </div>

            {subTabDebate === 'ANADIR' ? (
              <div style={{
                backgroundColor: 'var(--panel-color)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--border-radius, 6px)',
                overflow: 'hidden',
                minHeight: '540px'
              }}>
                <AnadirPaises />
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {/* Cronómetro Sincronizado con la Mesa Principal */}
                <SecretariatDebateTimer
                  oradorActual={oradorActual}
                  caucusActivo={caucusActivo}
                  oradoresGSL={oradoresGSL}
                  oradoresCaucus={oradoresCaucus}
                />

                <div className="secretariat-debate-notes-layout">
                {/* Panel de Notas de Orador */}
                <div style={{
                  backgroundColor: 'var(--panel-color)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius, 6px)',
                  padding: '0.85rem 1rem',
                  boxSizing: 'border-box',
                  minWidth: 0
                }}>
                  <SpeakerNotesPanel
                    orador={oradorActual}
                    modalidad={caucusActivo.activo ? caucusActivo.tipo || 'Caucus' : 'GSL'}
                    tema={temaActual}
                    notes={notes}
                    sendNote={sendNote}
                    paises={paises}
                  />
                </div>

                {/* Monitor de Debate: GSL y Caucus Moderado juntos */}
                <div className="secretariat-debate-queues-stack">
                  {/* Tarjeta Lista General GSL */}
                  <div style={{
                    backgroundColor: 'var(--panel-color)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '0.75rem 0.95rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.55rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div style={{ fontWeight: '800', fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Users size={16} color="var(--accent-color)" /> {t('ui.generalSpeakersList')}{oradoresGSL.length})
                      </div>
                      <button
                        onClick={() => {
                          setActiveTab('DEBATE');
                          setSubTabDebate('ANADIR');
                        }}
                        style={{
                          backgroundColor: 'var(--card-header-bg)',
                          border: '1px solid var(--border-color)',
                          color: 'var(--text-color)',
                          borderRadius: '6px',
                          padding: '0.25rem 0.6rem',
                          fontSize: '0.74rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.3rem'
                        }}
                      >
                        <UserPlus size={12} /> {t('ui.addSpeakers')}
                      </button>
                    </div>

                    {oradoresGSL.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '1.5rem 1rem', color: 'var(--muted-text)', fontSize: '0.82rem' }}>
                        {t('ui.gslListEmpty')}
                      </div>
                    ) : (
                      <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                        maxHeight: '210px',
                        overflowY: 'auto',
                        paddingRight: '3px'
                      }}>
                        {oradoresGSL.map((o, idx) => {
                          const isDragging = draggedGslIndex === idx;
                          const isDragOver = dragOverGslIndex === idx;

                          return (
                            <div
                              key={o.id || idx}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', JSON.stringify({ type: 'gsl', index: idx }));
                                e.dataTransfer.effectAllowed = 'move';
                                setDraggedGslIndex(idx);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                              }}
                              onDragEnter={(e) => {
                                e.preventDefault();
                                if (draggedGslIndex !== idx) {
                                  setDragOverGslIndex(idx);
                                }
                              }}
                              onDragLeave={() => {
                                if (dragOverGslIndex === idx) {
                                  setDragOverGslIndex(null);
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                try {
                                  const raw = e.dataTransfer.getData('text/plain');
                                  let fromIdx = null;
                                  if (raw && raw.startsWith('{')) {
                                    const parsed = JSON.parse(raw);
                                    if (parsed.type === 'gsl') fromIdx = parsed.index;
                                  } else {
                                    fromIdx = parseInt(raw, 10);
                                  }
                                  if (fromIdx !== null && !isNaN(fromIdx) && fromIdx !== idx) {
                                    handleReordenarGSL(fromIdx, idx);
                                  }
                                } catch (err) {
                                  console.error('Error al reordenar oradores GSL:', err);
                                }
                                setDraggedGslIndex(null);
                                setDragOverGslIndex(null);
                              }}
                              onDragEnd={() => {
                                setDraggedGslIndex(null);
                                setDragOverGslIndex(null);
                              }}
                              style={{
                                backgroundColor: isDragging
                                  ? 'var(--accent-soft)'
                                  : (idx === 0 ? 'var(--accent-soft)' : 'var(--card-header-bg)'),
                                border: isDragOver
                                  ? '2px dashed var(--accent-color)'
                                  : `1px solid ${isDragging || idx === 0 ? 'var(--accent-color)' : 'var(--border-color)'}`,
                                borderRadius: 'var(--border-radius, 6px)',
                                padding: '0.35rem 0.65rem',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                opacity: isDragging ? 0.45 : 1,
                                cursor: 'grab',
                                userSelect: 'none',
                                transition: 'background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                                <span
                                  title={t('motions.dragToReorder', 'Arrastrar para reordenar')}
                                  aria-label={t('motions.dragToReorder', 'Arrastrar para reordenar')}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    color: 'var(--muted-text)',
                                    cursor: 'grab',
                                    flexShrink: 0
                                  }}
                                >
                                  <GripVertical size={14} />
                                </span>
                                <span style={{
                                  width: '22px',
                                  height: '22px',
                                  borderRadius: '50%',
                                  backgroundColor: idx === 0 ? 'var(--btn-bg)' : 'var(--input-bg)',
                                  color: idx === 0 ? 'var(--btn-text)' : 'var(--muted-text)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.72rem',
                                  fontWeight: '800',
                                  fontVariantNumeric: 'tabular-nums',
                                  flexShrink: 0
                                }}>
                                  {idx + 1}
                                </span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                                  <CountryFlag bandera={o.bandera} nombre={o.nombre} size="sm" />
                                  <span style={{
                                    fontWeight: '700',
                                    fontSize: '0.85rem',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                  }}>
                                    {o.nombre}
                                  </span>
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                                {idx === 0 && (
                                  <span style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--success-color)' }}>
                                    {t('ui.speaking2')}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removerOrador(o.id || o.nombre);
                                  }}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  title={t('ui.removeFromList')}
                                  aria-label={t('ui.removeFromList')}
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--muted-text)',
                                    cursor: 'pointer',
                                    padding: '0.2rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    borderRadius: '4px'
                                  }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Tarjeta Caucus Moderado */}
                  <div style={{
                    backgroundColor: 'var(--panel-color)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '0.75rem 0.95rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.55rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div style={{ fontWeight: '800', fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Clock size={16} color="var(--accent-color)" /> {t('ui.moderatedCaucus')}{oradoresCaucus.length})
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        {oradoresCaucus.length > 0 && (
                          <button
                            onClick={handleAvanzarOradorCaucus}
                            style={{
                              backgroundColor: 'var(--btn-bg)',
                              border: '1px solid var(--border-color)',
                              color: 'var(--btn-text)',
                              borderRadius: '6px',
                              padding: '0.25rem 0.6rem',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.3rem'
                            }}
                          >
                            <SkipForward size={12} /> {t('ui.next')}
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setActiveTab('DEBATE');
                            setSubTabDebate('ANADIR');
                          }}
                          style={{
                            backgroundColor: 'var(--card-header-bg)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--text-color)',
                            borderRadius: '6px',
                            padding: '0.25rem 0.6rem',
                            fontSize: '0.74rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          <UserPlus size={12} /> {t('ui.addSpeakers')}
                        </button>
                        <span style={{
                          fontSize: '0.7rem',
                          fontWeight: '800',
                          padding: '0.15rem 0.45rem',
                          borderRadius: '4px',
                          backgroundColor: 'var(--card-header-bg)',
                          border: '1px solid var(--subborder-color)',
                          color: caucusActivo.activo ? 'var(--success-color)' : 'var(--muted-text)'
                        }}>
                          {caucusActivo.activo ? t('agenda.active') : t('ui.inactive')}
                        </span>
                      </div>
                    </div>

                    {caucusActivo.activo && caucusActivo.tema && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--muted-text)' }}>
                        {t('ui.topic2')} <strong>{caucusActivo.tema}</strong>
                      </div>
                    )}

                    {oradoresCaucus.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '1.5rem 1rem', color: 'var(--muted-text)', fontSize: '0.82rem' }}>
                        {t('ui.noCaucusSpeakers')}
                      </div>
                    ) : (
                      <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem',
                        maxHeight: '145px',
                        overflowY: 'auto',
                        paddingRight: '3px'
                      }}>
                        {oradoresCaucus.map((o, idx) => {
                          const isDragging = draggedCaucusIndex === idx;
                          const isDragOver = dragOverCaucusIndex === idx;

                          return (
                            <div
                              key={o.id || idx}
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', JSON.stringify({ type: 'caucus', index: idx }));
                                e.dataTransfer.effectAllowed = 'move';
                                setDraggedCaucusIndex(idx);
                              }}
                              onDragOver={(e) => {
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                              }}
                              onDragEnter={(e) => {
                                e.preventDefault();
                                if (draggedCaucusIndex !== idx) {
                                  setDragOverCaucusIndex(idx);
                                }
                              }}
                              onDragLeave={() => {
                                if (dragOverCaucusIndex === idx) {
                                  setDragOverCaucusIndex(null);
                                }
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                try {
                                  const raw = e.dataTransfer.getData('text/plain');
                                  let fromIdx = null;
                                  if (raw && raw.startsWith('{')) {
                                    const parsed = JSON.parse(raw);
                                    if (parsed.type === 'caucus') fromIdx = parsed.index;
                                  } else {
                                    fromIdx = parseInt(raw, 10);
                                  }
                                  if (fromIdx !== null && !isNaN(fromIdx) && fromIdx !== idx) {
                                    handleReordenarCaucus(fromIdx, idx);
                                  }
                                } catch (err) {
                                  console.error('Error al reordenar oradores Caucus:', err);
                                }
                                setDraggedCaucusIndex(null);
                                setDragOverCaucusIndex(null);
                              }}
                              onDragEnd={() => {
                                setDraggedCaucusIndex(null);
                                setDragOverCaucusIndex(null);
                              }}
                              style={{
                                backgroundColor: isDragging
                                  ? 'var(--accent-soft)'
                                  : (idx === 0 ? 'var(--accent-soft)' : 'var(--card-header-bg)'),
                                border: isDragOver
                                  ? '2px dashed var(--accent-color)'
                                  : `1px solid ${isDragging || idx === 0 ? 'var(--accent-color)' : 'var(--border-color)'}`,
                                borderRadius: 'var(--border-radius, 6px)',
                                padding: '0.35rem 0.65rem',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                opacity: isDragging ? 0.45 : 1,
                                cursor: 'grab',
                                userSelect: 'none',
                                transition: 'background-color 0.15s ease, border-color 0.15s ease, opacity 0.15s ease'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                                <span
                                  title={t('motions.dragToReorder', 'Arrastrar para reordenar')}
                                  aria-label={t('motions.dragToReorder', 'Arrastrar para reordenar')}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    color: 'var(--muted-text)',
                                    cursor: 'grab',
                                    flexShrink: 0
                                  }}
                                >
                                  <GripVertical size={14} />
                                </span>
                                <span style={{
                                  width: '22px',
                                  height: '22px',
                                  borderRadius: '50%',
                                  backgroundColor: idx === 0 ? 'var(--btn-bg)' : 'var(--input-bg)',
                                  color: idx === 0 ? 'var(--btn-text)' : 'var(--muted-text)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.72rem',
                                  fontWeight: '800',
                                  fontVariantNumeric: 'tabular-nums',
                                  flexShrink: 0
                                }}>
                                  {idx + 1}
                                </span>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                                  <CountryFlag bandera={o.bandera} nombre={o.nombre} size="sm" />
                                  <span style={{
                                    fontWeight: '700',
                                    fontSize: '0.85rem',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                  }}>
                                    {o.nombre}
                                  </span>
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                                {idx === 0 && (
                                  <span style={{ fontSize: '0.68rem', fontWeight: '800', color: 'var(--success-color)' }}>
                                    {t('ui.speaking2')}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removerOradorCaucus(o.id || o.nombre);
                                  }}
                                  onMouseDown={(e) => e.stopPropagation()}
                                  title={t('ui.removeFromCaucus')}
                                  aria-label={t('ui.removeFromCaucus')}
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--muted-text)',
                                    cursor: 'pointer',
                                    padding: '0.2rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    borderRadius: '4px'
                                  }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════ */}
        {/* PESTAÑA: SOLICITUDES & CONEXIONES (INTEGRADA)          */}
        {/* ═══════════════════════════════════════════════════════ */}
        {(activeTab === 'SOLICITUDES' || activeTab === 'CONEXIONES') && (
          <div style={{ maxWidth: '900px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Sub-selector de Pestaña */}
            <div className="secretariat-inbox-tabs" role="tablist" aria-label={t('views.secretariat.requestsAndConnections', 'Solicitudes & Conexiones')}>
              {solicitudesConexionesTabs.map(({ id, label, icon: Icon, count }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={subTabConexiones === id}
                  aria-pressed={subTabConexiones === id}
                  onClick={() => setSubTabConexiones(id)}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span>{label}</span>
                  {count > 0 && <b className="dashboard-unread">{count}</b>}
                </button>
              ))}
            </div>

            {subTabConexiones === 'SOLICITUDES' && (() => {
              const puntosParlamentarios = speakingRequests.filter(r => r.speechType === 'POINT');
              const otrasSolicitudes = speakingRequests.filter(r => r.speechType !== 'POINT');

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              
              {/* ── SECCIÓN PRIORITARIA: AVISOS ESPECIALES / PUNTOS PARLAMENTARIOS ── */}
              {puntosParlamentarios.length > 0 && (
                <div style={{
                  backgroundColor: 'rgba(234, 179, 8, 0.08)',
                  border: '1.5px solid rgba(234, 179, 8, 0.45)',
                  borderRadius: '16px',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  boxShadow: '0 8px 24px rgba(234, 179, 8, 0.12)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <div style={{
                        backgroundColor: '#eab308',
                        color: '#000000',
                        padding: '0.35rem',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <HelpCircle size={18} />
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', color: '#facc15' }}>
                          {t('ui.specialNoticesParliamentaryPoints')}{puntosParlamentarios.length})
                        </h3>
                        <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.78rem', color: 'var(--muted-text)' }}>
                          {t('ui.pointsOfPrivilegeOrderInquiryOrInformationReplyToThe')}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {puntosParlamentarios.map(point => {
                      const inputVal = respuestasPuntos[point.id] || '';

                      return (
                        <div
                          key={point.id}
                          style={{
                            backgroundColor: 'var(--panel-color)',
                            border: '1px solid rgba(234, 179, 8, 0.35)',
                            borderRadius: '12px',
                            padding: '1.1rem 1.25rem',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '0.75rem',
                            boxShadow: '0 4px 14px rgba(0,0,0,0.15)'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                              <CountryFlag nombre={point.country} size="sm" />
                              <span style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--text-color)' }}>
                                {point.country}
                              </span>
                              <span style={{
                                fontSize: '0.72rem',
                                fontWeight: '800',
                                padding: '0.15rem 0.55rem',
                                borderRadius: '6px',
                                backgroundColor: 'rgba(234, 179, 8, 0.18)',
                                color: '#facc15',
                                border: '1px solid rgba(234, 179, 8, 0.35)'
                              }}>
                                {point.details?.tipo || t('ui.parliamentaryPoint')}
                              </span>
                            </div>

                            <button
                              onClick={() => rejectSpeakingRequest(point.id)}
                              style={{
                                backgroundColor: 'transparent',
                                border: '1px solid var(--subborder-color)',
                                color: 'var(--muted-text)',
                                borderRadius: '6px',
                                padding: '0.3rem 0.65rem',
                                fontSize: '0.74rem',
                                fontWeight: '700',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                              title={t('ui.dismissThisParliamentaryPoint')}
                            >
                              <X size={13} /> {t('avisos.ignore')}
                            </button>
                          </div>

                          {/* Motivo o detalle del punto */}
                          <div style={{
                            backgroundColor: 'var(--card-header-bg)',
                            padding: '0.65rem 0.85rem',
                            borderRadius: '8px',
                            border: '1px solid var(--subborder-color)',
                            fontSize: '0.86rem',
                            color: 'var(--text-color)',
                            lineHeight: '1.45'
                          }}>
                            <strong>{t('ui.reason')}</strong> {point.details?.tema || point.details?.motivo || t('ui.noDetailsSpecified')}
                          </div>

                          {/* Respuestas Rápidas por Nota (Chips) */}
                          <div>
                            <div style={{ fontSize: '0.72rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase', marginBottom: '0.4rem' }}>
                              {t('ui.quickReplyByOfficialNote1Click')}
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                              {[
                                { label: t('ui.chairTakesNote'), text: t('ui.theChairTakesNoteOfYourObservation') },
                                { label: t('ui.inOrder'), text: t('ui.yourParliamentaryPointIsInOrder') },
                                { label: t('ui.outOfOrder'), text: t('ui.yourPointIsOutOfOrderAtThisTime') },
                                { label: t('ui.actionUnderway'), text: t('ui.theSituationRaisedWillBeAddressedAsSoonAsPossible') }
                              ].map(chip => (
                                <button
                                  key={chip.label}
                                  onClick={() => respondToPointWithNote(point, chip.text)}
                                  style={{
                                    backgroundColor: 'rgba(59, 130, 246, 0.12)',
                                    border: '1px solid rgba(59, 130, 246, 0.35)',
                                    color: '#60a5fa',
                                    borderRadius: '6px',
                                    padding: '0.35rem 0.65rem',
                                    fontSize: '0.75rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    transition: 'all 0.15s ease'
                                  }}
                                >
                                  💬 {chip.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Respuesta personalizada por nota */}
                          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.2rem' }}>
                            <input
                              type="text"
                              placeholder={t('ui.orWriteACustomReplyByNote')}
                              value={inputVal}
                              onChange={e => setRespuestasPuntos(prev => ({ ...prev, [point.id]: e.target.value }))}
                              style={{
                                flex: 1,
                                backgroundColor: 'var(--card-header-bg)',
                                border: '1px solid var(--subborder-color)',
                                borderRadius: '8px',
                                padding: '0.45rem 0.75rem',
                                color: 'var(--text-color)',
                                fontSize: '0.8rem'
                              }}
                              onKeyDown={e => {
                                if (e.key === 'Enter' && inputVal.trim()) {
                                  respondToPointWithNote(point, inputVal.trim());
                                  setRespuestasPuntos(prev => ({ ...prev, [point.id]: '' }));
                                }
                              }}
                            />
                            <button
                              disabled={!inputVal.trim()}
                              onClick={() => {
                                if (!inputVal.trim()) return;
                                respondToPointWithNote(point, inputVal.trim());
                                setRespuestasPuntos(prev => ({ ...prev, [point.id]: '' }));
                              }}
                              style={{
                                backgroundColor: 'var(--btn-bg)',
                                color: 'var(--btn-text)',
                                border: 'none',
                                borderRadius: '8px',
                                padding: '0.45rem 0.85rem',
                                fontSize: '0.78rem',
                                fontWeight: '800',
                                cursor: inputVal.trim() ? 'pointer' : 'not-allowed',
                                opacity: inputVal.trim() ? 1 : 0.5,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem'
                              }}
                            >
                              <Send size={13} /> {t('ui.reply')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ── SECCIÓN PRIORITARIA: SOLICITUDES DE ENMIENDAS DE DELEGACIONES ── */}
              {enmiendasPropuestas.length > 0 && (
                <div style={{
                  backgroundColor: 'rgba(168, 85, 247, 0.08)',
                  border: '1.5px solid rgba(168, 85, 247, 0.45)',
                  borderRadius: '16px',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                  boxShadow: '0 8px 24px rgba(168, 85, 247, 0.12)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                      <div style={{
                        backgroundColor: '#a855f7',
                        color: '#ffffff',
                        padding: '0.35rem',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <FileText size={18} />
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', color: '#c084fc' }}>
                          {t('ui.delegationAmendmentRequests')}{enmiendasPropuestas.length})
                        </h3>
                        <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.78rem', color: 'var(--muted-text)' }}>
                          {t('ui.amendmentProposalsSentInRealTimeIncorporateThemIntoThe')}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {enmiendasPropuestas.map(prop => (
                      <div
                        key={prop.id}
                        style={{
                          backgroundColor: 'var(--panel-color)',
                          border: '1px solid rgba(168, 85, 247, 0.35)',
                          borderRadius: '12px',
                          padding: '1.1rem 1.25rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.75rem',
                          boxShadow: '0 4px 14px rgba(0,0,0,0.15)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                            <CountryFlag nombre={prop.paisProponente} size="sm" />
                            <span style={{ fontWeight: '800', fontSize: '1.05rem', color: 'var(--text-color)' }}>
                              {prop.paisProponente || t('history.delegation')}
                            </span>
                            <span style={{
                              fontSize: '0.72rem',
                              fontWeight: '800',
                              padding: '0.15rem 0.55rem',
                              borderRadius: '6px',
                              backgroundColor: prop.tipo === 'supresion' ? 'rgba(239, 68, 68, 0.18)' : (prop.tipo === 'adicion' ? 'rgba(34, 197, 94, 0.18)' : 'rgba(59, 130, 246, 0.18)'),
                              color: prop.tipo === 'supresion' ? '#ef4444' : (prop.tipo === 'adicion' ? '#22c55e' : '#60a5fa'),
                              border: '1px solid currentColor'
                            }}>
                              {prop.tipo?.toUpperCase()} · {prop.articuloNumero || t('ui.clause')}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <button
                              onClick={() => {
                                if (aceptarPropuestaEnmienda) {
                                  aceptarPropuestaEnmienda(prop.id, {
                                    tipo: prop.tipo || 'modificacion',
                                    articuloId: prop.articuloId || null,
                                    articuloNumero: prop.articuloNumero || i18n.t('ui.article4'),
                                    paisProponente: prop.paisProponente || 'Delegación',
                                    rangoTexto: prop.rangoTexto,
                                    textoOriginal: prop.textoOriginal || '',
                                    textoPropuesto: prop.textoPropuesto || '',
                                    justificacion: prop.justificacion || ''
                                  });
                                }
                                if (eliminarEnmiendaPropuesta) {
                                  eliminarEnmiendaPropuesta(prop.id);
                                }
                              }}
                              style={{
                                backgroundColor: '#22c55e',
                                color: '#ffffff',
                                border: 'none',
                                borderRadius: '8px',
                                padding: '0.45rem 0.95rem',
                                fontSize: '0.8rem',
                                fontWeight: '800',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                boxShadow: '0 2px 8px rgba(34, 197, 94, 0.3)'
                              }}
                            >
                              <Check size={14} /> {t('ui.incorporateIntoResolution')}
                            </button>

                            <button
                              onClick={() => {
                                if (eliminarEnmiendaPropuesta) {
                                  eliminarEnmiendaPropuesta(prop.id);
                                }
                              }}
                              style={{
                                backgroundColor: 'transparent',
                                border: '1px solid var(--subborder-color)',
                                color: 'var(--muted-text)',
                                borderRadius: '8px',
                                padding: '0.45rem 0.75rem',
                                fontSize: '0.78rem',
                                fontWeight: '700',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                              title={t('ui.dismissThisAmendmentProposal')}
                            >
                              <X size={13} /> {t('avisos.ignore')}
                            </button>
                          </div>
                        </div>

                        {/* Texto Original vs Propuesto */}
                        <div style={{
                          backgroundColor: 'var(--card-header-bg)',
                          padding: '0.75rem 1rem',
                          borderRadius: '8px',
                          border: '1px solid var(--subborder-color)',
                          fontSize: '0.86rem',
                          lineHeight: '1.45',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.4rem'
                        }}>
                          {prop.textoOriginal && (
                            <div style={{ color: '#ef4444', textDecoration: 'line-through', opacity: 0.9 }}>
                              <strong>{t('ui.originalText')}</strong> {prop.textoOriginal}
                            </div>
                          )}
                          {prop.textoPropuesto && (
                            <div style={{ color: '#22c55e', fontWeight: '600' }}>
                              <strong>{t('ui.proposedText')}</strong> {prop.textoPropuesto}
                            </div>
                          )}
                          {prop.justificacion && (
                            <div style={{ fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '0.2rem', fontStyle: 'italic' }}>
                              {t('ui.motivation')} {prop.justificacion}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ── SECCIÓN GENERAL: COLA DE ORADORES Y MOCIONES ── */}
              <div style={{
                backgroundColor: 'var(--panel-color)',
                border: '1px solid var(--border-color)',
                borderRadius: '14px',
                padding: '1.25rem 1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800' }}>
                    {t('ui.speakerAndMotionRequestQueue')}
                  </h3>
                  <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.82rem', color: 'var(--muted-text)' }}>
                    {t('ui.asSecretariatYouCanApproveOrDenySpeakingTurnsAnd')}
                  </p>
                </div>
                <span style={{
                  fontSize: '0.82rem',
                  fontWeight: '800',
                  padding: '0.3rem 0.75rem',
                  borderRadius: '8px',
                  backgroundColor: otrasSolicitudes.length > 0 ? 'rgba(59, 130, 246, 0.15)' : 'rgba(34, 197, 94, 0.15)',
                  color: otrasSolicitudes.length > 0 ? '#60a5fa' : '#22c55e',
                  border: `1px solid ${otrasSolicitudes.length > 0 ? 'rgba(59, 130, 246, 0.3)' : 'rgba(34, 197, 94, 0.3)'}`
                }}>
                  {otrasSolicitudes.length} {t('ui.pendingSpeakingTurns')}
                </span>
              </div>

              {otrasSolicitudes.length === 0 ? (
                <div style={{
                  padding: '3rem 1.5rem',
                  textAlign: 'center',
                  backgroundColor: 'var(--panel-color)',
                  borderRadius: '14px',
                  border: '1px dashed var(--border-color)',
                  color: 'var(--muted-text)'
                }}>
                  <Zap size={36} style={{ opacity: 0.35, marginBottom: '0.6rem' }} />
                  <div style={{ fontWeight: '700', fontSize: '0.95rem' }}>{t('ui.noPendingSpeakingRequests')}</div>
                  <div style={{ fontSize: '0.78rem', marginTop: '4px' }}>
                    {t('ui.whenADelegateRequestsAGslTurnCaucusTurnOr')}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {otrasSolicitudes.map(req => (
                    <div
                      key={req.id}
                      style={{
                        backgroundColor: 'var(--panel-color)',
                        border: '1px solid var(--border-color)',
                        borderRadius: '12px',
                        padding: '1.1rem 1.4rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem',
                        boxShadow: '0 4px 14px rgba(0,0,0,0.15)'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <CountryFlag nombre={req.country} size="sm" />
                          <span style={{
                            fontSize: '0.72rem',
                            fontWeight: '800',
                            padding: '0.2rem 0.6rem',
                            borderRadius: '6px',
                            backgroundColor: req.speechType === 'GSL' ? 'rgba(59, 130, 246, 0.18)' : (req.speechType === 'CAUCUS' ? 'rgba(168, 85, 247, 0.18)' : 'rgba(234, 179, 8, 0.18)'),
                            color: req.speechType === 'GSL' ? '#60a5fa' : (req.speechType === 'CAUCUS' ? '#c084fc' : '#facc15'),
                            border: `1px solid ${req.speechType === 'GSL' ? '#3b82f644' : (req.speechType === 'CAUCUS' ? '#a855f744' : '#eab30844')}`
                          }}>
                            {req.speechType === 'GSL' ? t('ui.gslList') : (req.speechType === 'CAUCUS' ? t('sidebar.widgets.pizarra_mociones.category') : (req.details?.tipo === 'Caucus Moderado' ? t('sidebar.widgets.pizarra_mociones.category') : (req.details?.tipo || t('ui.motion'))))}
                          </span>
                          <span style={{ fontWeight: '800', fontSize: '1.05rem' }}>
                            {req.country}
                          </span>
                        </div>

                        {req.details?.tema && (
                          <div style={{ fontSize: '0.82rem', color: 'var(--muted-text)', marginTop: '4px' }}>
                            {t('ui.topic2')} <strong style={{ color: 'var(--text-color)' }}>{req.details.tema}</strong>
                            {req.details.tiempoTotal ? ` • ${Math.round(req.details.tiempoTotal / 60)} min` : ''}
                            {req.details.tiempoOrador ? t('ui.sSpeaker', { v0: req.details.tiempoOrador }) : ''}
                            {req.details.posicionProponente ? t('ui.position', { v0: req.details.posicionProponente }) : ''}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <button
                          onClick={() => approveSpeakingRequest(req)}
                          style={{
                            backgroundColor: '#22c55e',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '0.55rem 1.2rem',
                            fontSize: '0.85rem',
                            fontWeight: '800',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            boxShadow: '0 2px 10px rgba(34, 197, 94, 0.35)',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          <Check size={16} /> {t('motions.approve')}
                        </button>

                        <button
                          onClick={() => rejectSpeakingRequest(req.id)}
                          style={{
                            backgroundColor: 'rgba(239, 68, 68, 0.12)',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            color: '#ef4444',
                            borderRadius: '8px',
                            padding: '0.55rem 1rem',
                            fontSize: '0.85rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                        >
                          {t('ui.reject')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {subTabConexiones === 'CONEXIONES' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--border-color)',
              borderRadius: '14px',
              padding: '1.25rem 1.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800' }}>
                  {t('ui.connectedDevicesAndDelegations')}{connectedPeers.length})
                </h3>
                <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.82rem', color: 'var(--muted-text)' }}>
                  {t('ui.monitorLiveConnectionsWithTheAbilityToRemoveParticipants')}
                </p>
              </div>
            </div>

            {connectedPeers.length === 0 ? (
              <div style={{
                padding: '4rem 1.5rem',
                textAlign: 'center',
                backgroundColor: 'var(--panel-color)',
                borderRadius: '14px',
                border: '1px dashed var(--border-color)',
                color: 'var(--muted-text)'
              }}>
                <Users size={36} style={{ opacity: 0.35, marginBottom: '0.6rem' }} />
                <div style={{ fontWeight: '700', fontSize: '0.95rem' }}>{t('ui.noDevicesConnected')}</div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {connectedPeers.map(peer => (
                  <div
                    key={peer.peerId}
                    style={{
                      backgroundColor: 'var(--panel-color)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      padding: '0.9rem 1.2rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <span style={{
                        width: '9px',
                        height: '9px',
                        borderRadius: '50%',
                        backgroundColor: '#22c55e',
                        boxShadow: '0 0 8px #22c55e'
                      }} />
                      <div>
                        <div style={{ fontWeight: '800', fontSize: '0.95rem' }}>
                          {peer.country || t('ui.noIdentifier')}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--muted-text)' }}>
                          ID: {peer.peerId.substring(0, 10)}{t('ui.role')} {peer.role}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span style={{
                        fontSize: '0.72rem',
                        fontWeight: '700',
                        padding: '0.2rem 0.6rem',
                        borderRadius: '6px',
                        backgroundColor: peer.role === 'secretariat' ? 'rgba(59, 130, 246, 0.15)' : (peer.role === 'backroom' ? 'rgba(249, 115, 22, 0.15)' : 'rgba(34, 197, 94, 0.15)'),
                        color: peer.role === 'secretariat' ? '#60a5fa' : (peer.role === 'backroom' ? '#fb923c' : '#4ade80')
                      }}>
                        {peer.role?.toUpperCase()}
                      </span>

                      <button
                        onClick={async () => {
                          const ok = await confirm({
                            title: t('ui.disconnect', 'Desconectar'),
                            message: t('ui.removeFromTheSession', { v0: peer.country || peer.peerId }),
                            confirmText: t('ui.disconnect', 'Desconectar'),
                            cancelText: t('common.cancel', 'Cancelar'),
                            type: 'danger'
                          });
                          if (ok) {
                            kickPeer(peer.peerId);
                          }
                        }}
                        style={{
                          backgroundColor: 'rgba(239, 68, 68, 0.12)',
                          border: '1px solid rgba(239, 68, 68, 0.35)',
                          color: '#ef4444',
                          borderRadius: '6px',
                          padding: '0.35rem 0.75rem',
                          fontSize: '0.75rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        <UserX size={14} /> {t('liveSession.kickPeer')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    )}

        {/* ═══════════════════════════════════════════════════════ */}
        {/* PESTAÑA: VOTACIONES (OFICIAL & MAPA MUNDIAL)            */}
        {/* ═══════════════════════════════════════════════════════ */}
        {activeTab === 'VOTACION' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Sub-selector de Votación */}
            <div style={{
              display: 'flex',
              gap: '0.5rem',
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: '0.75rem',
              overflowX: 'auto'
            }}>
              <button
                onClick={() => setSubTabVotacion('OFICIAL')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabVotacion === 'OFICIAL' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabVotacion === 'OFICIAL' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem'
                }}
              >
                <Vote size={15} /> {t('ui.officialVotingSystemRollCallMajorities')}
              </button>

              <button
                onClick={() => setSubTabVotacion('MAPA')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabVotacion === 'MAPA' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabVotacion === 'MAPA' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem'
                }}
              >
                <Map size={15} /> {t('ui.worldVotingMapGeopolitical')}
              </button>
            </div>

            {/* Renderizado de Votación */}
            <div style={{
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              overflow: 'hidden',
              minHeight: '580px',
              boxShadow: '0 4px 20px rgba(0,0,0,0.15)'
            }}>
              {subTabVotacion === 'OFICIAL' && <VotacionOficial />}
              {subTabVotacion === 'MAPA' && <MapaVotacion />}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════ */}
        {/* PESTAÑA: INFO Y GESTIÓN DE COMITÉ & WIDGETS             */}
        {/* ═══════════════════════════════════════════════════════ */}
        {activeTab === 'DOCUMENTOS' && (
          <div style={{ maxWidth: '960px', margin: '0 auto' }}>
            <DocumentosComite
              comiteId={(currentComiteId || '').toLowerCase()}
              conferenciaId={localStorage.getItem('openmun_current_conf_id')}
              rol="secretariat"
              paises={paises || []}
            />
          </div>
        )}

        {activeTab === 'INFO' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Sub-selector de Widgets de Información y Gestión */}
            <div style={{
              display: 'flex',
              gap: '0.5rem',
              borderBottom: '1px solid var(--border-color)',
              paddingBottom: '0.75rem',
              overflowX: 'auto'
            }}>
              <button
                onClick={() => setSubTabInfo('MATRIZ')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabInfo === 'MATRIZ' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabInfo === 'MATRIZ' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <Globe size={15} /> {t('ui.attendanceQuorumMatrix')}
              </button>

              <button
                onClick={() => setSubTabInfo('ANADIR')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabInfo === 'ANADIR' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabInfo === 'ANADIR' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <UserPlus size={15} /> {t('ui.addCountriesToSpeakers')}
              </button>

              <button
                onClick={() => setSubTabInfo('HISTORICO')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabInfo === 'HISTORICO' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabInfo === 'HISTORICO' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <BarChart3 size={15} /> {t('ui.delegationHistory')}
              </button>

              <button
                onClick={() => setSubTabInfo('AGENDA')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabInfo === 'AGENDA' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabInfo === 'AGENDA' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <Calendar size={15} /> {t('ui.setAgendaAndTopics')}
              </button>

              <button
                onClick={() => setSubTabInfo('IMPORTAR')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabInfo === 'IMPORTAR' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabInfo === 'IMPORTAR' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <Users size={15} /> {t('sidebar.widgets.importar_paises.title')}
              </button>

              <button
                onClick={() => setSubTabInfo('MOCIONES')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabInfo === 'MOCIONES' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabInfo === 'MOCIONES' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <FileText size={15} /> {t('sidebar.widgets.pizarra_mociones.title')}
              </button>

              <button
                onClick={() => setSubTabInfo('RULETA')}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: subTabInfo === 'RULETA' ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                  color: subTabInfo === 'RULETA' ? 'var(--btn-text)' : 'var(--muted-text)',
                  fontWeight: '700',
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  whiteSpace: 'nowrap'
                }}
              >
                <Dices size={15} /> {t('ui.rouletteSelector')}
              </button>
            </div>

            {/* Renderizado dinámico del Widget Activo */}
            <div style={{
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              overflow: 'hidden',
              minHeight: '540px',
              boxShadow: '0 4px 20px rgba(0,0,0,0.15)'
            }}>
              {subTabInfo === 'MATRIZ' && <MatrizPaises />}
              {subTabInfo === 'ANADIR' && <AnadirPaises />}
              {subTabInfo === 'HISTORICO' && <HistoricoDelegaciones />}
              {subTabInfo === 'AGENDA' && <EstablecerAgenda />}
              {subTabInfo === 'IMPORTAR' && <ImportarPaises />}
              {subTabInfo === 'MOCIONES' && <PizarraMociones />}
              {subTabInfo === 'RULETA' && <SelectorAleatorio />}
            </div>
          </div>
        )}

      </main>
    </div>
  );
};

export default SecretariatView;
