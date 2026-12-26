import { canReceiveNote } from '../../services/liveRoom.js';
import React, { useState, useEffect } from 'react';
import { Building2, Globe, LayoutDashboard, MessageSquare, Radio, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { useSession } from '../../context/SessionContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import conferenceService from '../../services/conferenceService';
import ConferenceBanner from '../common/ConferenceBanner';
import { useAvisos } from '../../services/avisos';
import { useAvisosIgnorados } from '../../utils/announcementHelpers';
import MensajeriaComite from '../messaging/MensajeriaComite';
import MensajeriaConferencia from '../messaging/MensajeriaConferencia';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import RoomStatus from '../room/RoomStatus';
import MonitorSala from './MonitorSala';
import './SecretariatView.css';

const StaffView = ({ isLight: propIsLight, onExit }) => {
  const { t } = useTranslation();
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);

  const session = useSession();
  const {
    paises: sessionPaises,
    oradoresCola: sessionOradoresCola,
    oradoresCaucus: sessionOradoresCaucus,
    caucusActivo: sessionCaucusActivo,
    agendaSesion: sessionAgendaSesion,
    nombreComite: sessionNombreComite,
    tipoSesion,
    aplicarEstadoExterno
  } = session;

  const {
    roomId,
    notes,
    unreadNotesCount,
    remoteSessionState,
    leaveRoom,
    connectedPeers,
    setStateReceiver,
    setViewMode,
    connectionStatus
  } = useLiveRoom();

  // Estados y gestión de retorno / volver atrás
  const [volverMenuOpen, setVolverMenuOpen] = useState(false);
  const confIdActiva = typeof window !== 'undefined' ? localStorage.getItem('openmun_current_conf_id') : null;
  const isLocalTab = typeof window !== 'undefined' && (new URLSearchParams(window.location.search).get('local') === 'true' || Boolean(window.opener));
  const hasMultipleDestinations = Boolean(confIdActiva) || isLocalTab;

  const handleNavigateBack = (destination) => {
    setVolverMenuOpen(false);
    // Limpiar parámetros de modo en URL para evitar quedar atrapado en staff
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
      leaveRoom({ keepConference: destination === 'conference' });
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

  // Cada estado del comité que manda el servidor se aplica a lo que muestra esta pestaña.
  useEffect(() => {
    setStateReceiver((state, meta) => aplicarEstadoExterno?.(state, meta));
    return () => setStateReceiver(null);
  }, [setStateReceiver, aplicarEstadoExterno]);

  const [activeTab, setActiveTab] = useState('COMUNICACION_CONF'); // 'COMUNICACION_CONF' (avisos) | 'MENSAJERIA_COMITE' | 'MONITOR_SALA'

  const [comitesConf, setComitesConf] = useState([]);
  const confActiva = conferenceService.obtenerSesionActiva();
  const [comiteAsignado, setComiteAsignado] = useState(() => (roomId && roomId !== 'TODOS') ? roomId : ((typeof window !== 'undefined' ? localStorage.getItem('openmun_current_comite_id') : null) || 'TODOS'));
  const currentComiteId = comiteAsignado === 'TODOS' ? null : comiteAsignado;
  const currentComiteNombre = currentComiteId ? (comitesConf.find(c => String(c.id).toLowerCase() === String(currentComiteId).toLowerCase())?.nombre || null) : null;

  // Avisos de la conferencia: la misma lista que lee la pestaña de avisos (sin sondeos).
  const confIdAvisos = (confActiva?.id || confIdActiva || '').toLowerCase() || null;
  const comiteIdAvisos = currentComiteId ? String(currentComiteId).toLowerCase() : null;
  const { avisos: avisosConferencia } = useAvisos({ conferenciaId: confIdAvisos, comiteId: comiteIdAvisos, rol: 'staff' });
  const avisosIgnorados = useAvisosIgnorados();
  const avisosPendientes = avisosConferencia.filter(a => !avisosIgnorados.includes(String(a.id))).length;

  useEffect(() => {
    if (roomId && roomId !== 'TODOS') {
      setComiteAsignado(roomId);
    }
  }, [roomId]);

  useEffect(() => {
    const handleSessionCleared = () => {
      setComiteAsignado(roomId || 'TODOS');
    };
    window.addEventListener('openmun_session_cleared', handleSessionCleared);
    return () => window.removeEventListener('openmun_session_cleared', handleSessionCleared);
  }, [roomId]);

  // Cargar comités de la conferencia para selector completo de destinos
  useEffect(() => {
    if (confActiva?.id) {
      conferenceService.obtenerResumen(confActiva.id).then(res => {
        if (res?.comites && Array.isArray(res.comites)) {
          setComitesConf(res.comites);
        }
      }).catch(() => {});
    }
  // La pestaña que abre la Mesa pide la lista antes de estar en la sala: se repite al entrar.
  }, [confActiva?.id, connectionStatus === 'connected']);

  const state = remoteSessionState || {};
  const comisionNombre = sessionNombreComite || state.comision || state.nombreComite || t('ui.munCommittee');
  const oradoresGSL = (sessionOradoresCola && sessionOradoresCola.length > 0) ? sessionOradoresCola : (state.oradoresCola || []);
  const oradoresCaucus = (sessionOradoresCaucus && sessionOradoresCaucus.length > 0) ? sessionOradoresCaucus : (state.oradoresCaucus || []);
  const caucusActivo = (sessionCaucusActivo && sessionCaucusActivo.activo !== undefined) ? sessionCaucusActivo : (state.caucusActivo || {});
  const paises = (sessionPaises && sessionPaises.length > 0) ? sessionPaises : (state.paises || []);

  // Lo que espera a Staff: las notas por aprobar y, si no hay, las nuevas.
  const porAprobar = notes.filter(note => note.status === 'pending' && canReceiveNote(note, 'staff', null)).length;

  const backOptions = [
    ...(confIdActiva ? [{
      label: t('views.staff.backToConference', 'Volver a Conferencia'),
      icon: Building2,
      color: 'var(--accent-color)',
      onClick: () => handleNavigateBack('conference')
    }] : []),
    {
      label: t('views.staff.backToDashboard', 'Volver a Modo Mesa (Chair)'),
      icon: LayoutDashboard,
      color: 'var(--accent-color)',
      onClick: () => handleNavigateBack('chair')
    },
    ...(isLocalTab ? [{
      label: t('views.staff.closeTab', 'Cerrar esta pestaña'),
      icon: X,
      color: 'var(--danger-color)',
      danger: true,
      onClick: () => handleNavigateBack('close')
    }] : [])
  ];

  const staffTabs = [
    { id: 'COMUNICACION_CONF', label: t('avisos.tabNotices'), icon: Globe, badge: avisosPendientes },
    { id: 'MENSAJERIA_COMITE', label: t('views.staff.tabMessaging', 'Mensajería Comité'), icon: MessageSquare, badge: porAprobar || unreadNotesCount },
    { id: 'MONITOR_SALA', label: t('views.staff.tabMonitor', 'Monitor Sala'), icon: Radio }
  ];

  return (
    <div className="dashboard-shell" style={{
      minHeight: '100vh',
      backgroundColor: 'var(--bg-color)',
      color: 'var(--text-color)',
      fontFamily: 'var(--font-family, Inter, system-ui, sans-serif)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />

      <ConsoleNavbar
        title={t('views.staff.title', 'Consola de Staff y Logística')}
        roleBadge={t('views.staff.badge', 'Staff')}
        roomId={roomId || 'Local'}
        connectedPeersCount={connectedPeers?.length || 0}
        nombreComite={comisionNombre}
        agendaSesion={sessionAgendaSesion?.temaActual ? sessionAgendaSesion : state.agendaSesion}
        tipoSesion={tipoSesion || state.tipoSesion || 'formal'}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        tabs={staffTabs}
        isLight={isLight}
        toggleThemeMode={toggleThemeMode}
        setIsAccessOpen={setIsAccessModalOpen}
        onBack={handleClickVolver}
        hasBackDropdown={hasMultipleDestinations}
        backDropdownOpen={volverMenuOpen}
        setBackDropdownOpen={setVolverMenuOpen}
        backOptions={backOptions}
        onExit={() => handleNavigateBack(confIdActiva ? 'conference' : 'chair')}
        exitConfirmMessage={t('views.staff.confirmExit', '¿Deseas salir de la Consola de Staff?')}
      >
        {paises.length > 0 && <RoomStatus state={session} />}
      </ConsoleNavbar>

      {/* Banner de Avisos Oficiales de la Conferencia y Sala */}
      <ConferenceBanner isLight={isLight} role="staff" comiteId={currentComiteId} comiteNombre={currentComiteNombre} comites={comitesConf} />

      {/* ── Contenido Principal según Pestaña ── */}
      <main className="openmun-main-content" style={{ flex: 1, padding: '1.5rem', maxWidth: '1300px', width: '100%', margin: '0 auto' }}>

        {/* ══════════════════════════════════════════════════════════════
            NOTAS DEL COMITÉ (MensajeriaComite)
           ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'MENSAJERIA_COMITE' && (
          <MensajeriaComite
            currentRole="staff"
            currentComiteId={currentComiteId}
            currentComiteNombre={currentComiteNombre}
            paises={paises}
            layout="split"
            showHeader={false}
          />
        )}

        {/* ══════════════════════════════════════════════════════════════
            AVISOS: el redactor y el tablón únicos de avisos (MensajeriaConferencia)
           ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'COMUNICACION_CONF' && (
          <MensajeriaConferencia
            currentRole="staff"
            conferenciaId={confActiva?.id || (typeof window !== 'undefined' ? localStorage.getItem('openmun_current_conf_id') : null)}
            currentComiteId={currentComiteId}
            currentComiteNombre={currentComiteNombre}
            comites={comitesConf}
            layout="split"
            showHeader={false}
          />
        )}

        {activeTab === 'MONITOR_SALA' && (
          <MonitorSala paises={paises} oradoresGSL={oradoresGSL} oradoresCaucus={oradoresCaucus} caucusActivo={caucusActivo} />
        )}
      </main>
    </div>
  );
};

export default StaffView;
