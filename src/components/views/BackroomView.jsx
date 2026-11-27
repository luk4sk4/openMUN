import i18n from '../../languages/index.js';
import React, { useState } from 'react';
import { 
  ShieldAlert, 
  Send, 
  AlertTriangle, 
  MessageSquare, 
  Radio, 
  FileText, 
  Users, 
  Clock,

  Zap,
  Building2,
  Bell,
  Shield,
  CheckCircle2,
  Sliders,
  Tv,
  Flame,
  Volume2,
  Download,
  Trash2,
  Check,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import { useToast } from '../../context/ToastContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import OpenMunLogo from '../common/OpenMunLogo';
import LanguageSelector from '../common/LanguageSelector';
import GestorCrisis from '../widgets/GestorCrisis';
import TeleNoticiasCrisis from '../widgets/TeleNoticiasCrisis';
import MensajeriaComite from '../messaging/MensajeriaComite';
import { playSeverity } from '../crisis/CrisisBanner';
import '../crisis/crisis.css';
import { getFlagEmoji } from '../../utils/flags';

const BackroomView = ({ isLight: propIsLight, onExit }) => {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);

  const {
    roomId,
    connectedPeers,
    notes,
    sendNote,
    remoteSessionState,
    leaveRoom,
    roomSettings,
    updateRoomSettings
  } = useLiveRoom();

  const [activeTab, setActiveTab] = useState('CRISIS'); // 'CRISIS' | 'TV_PREVIEW' | 'DELEGADOS' | 'CHAIR' | 'AJUSTES'
  
  // Ajustes de Backroom
  const [feedbackAjustes, setFeedbackAjustes] = useState(null);

  const state = remoteSessionState || {};
  const nombreComite = state.comision || state.nombreComite || i18n.t('ui.crisisCommitteeCabinet');
  const paises = state.paises || [];

  // Filtrar notas relevantes para el Backroom
  const notasBackroom = notes.filter(n => 
    n.to === 'BACKROOM' || 
    n.fromRole === 'backroom' ||
    n.from?.toUpperCase() === 'BACKROOM' ||
    n.type === 'crisis'
  );

  const showToast = (msg) => {
    addToast({ title: t('views.backroom.badge'), message: msg, type: 'success' });
  };



  const backroomTabs = [
    { id: 'CRISIS', label: t('views.backroom.tabCrisis', 'Gestor de Crisis'), icon: Flame },
    { id: 'TV_PREVIEW', label: t('views.backroom.tabTvPreview', 'Monitor TV Noticiero'), icon: Tv },
    { id: 'DELEGADOS', label: t('views.backroom.tabDelegates', 'Mensajería y Filtraciones'), icon: MessageSquare, badge: notasBackroom.length },
    { id: 'CHAIR', label: t('views.backroom.tabChair', 'Canal Directo Mesa'), icon: Building2 },
    { id: 'AJUSTES', label: t('views.backroom.tabSettings', 'Ajustes'), icon: Sliders }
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
        title={t('views.backroom.title', 'Consola de Backroom y Crisis')}
        roleBadge={t('views.backroom.badge', 'Backroom')}
        roomId={roomId || 'Local'}
        connectedPeersCount={connectedPeers?.length || 0}
        nombreComite={nombreComite}
        agendaSesion={t('views.backroom.subtitle', 'Comando de incidentes, directivas de emergencia e inteligencia')}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        tabs={backroomTabs}
        isLight={isLight}
        toggleThemeMode={toggleThemeMode}
        setIsAccessOpen={setIsAccessModalOpen}
        onExit={() => {
          leaveRoom();
          if (onExit) onExit();
        }}
        exitConfirmMessage={t('views.backroom.confirmExit', '¿Deseas desconectarte del Backroom?')}
      />

{/* ── Contenido Principal ── */}
      <main className="openmun-main-content" style={{ padding: '1.5rem', flex: 1, overflowY: 'auto' }}>
        {/* PESTAÑA: GESTOR DE CRISIS COMPLETO */}
        {activeTab === 'CRISIS' && (
          <div style={{
            maxWidth: '1280px',
            margin: '0 auto',
            height: 'calc(100dvh - 160px)',
            minHeight: '520px',
            backgroundColor: 'var(--panel-color)',
            borderRadius: 'var(--border-radius, 6px)',
            border: '1px solid var(--border-color)',
            overflow: 'hidden'
          }}>
            <GestorCrisis />
          </div>
        )}

        {/* PESTAÑA: MONITOR TV NOTICIERO */}
        {activeTab === 'TV_PREVIEW' && (
          <div style={{
            maxWidth: '900px',
            margin: '0 auto',
            height: 'calc(100vh - 180px)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontSize: '0.9rem', fontWeight: '650', color: 'var(--text-color)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Tv size={16} /> {t('ui.liveNewsPreviewMainScreen')}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--muted-text)' }}>
                {t('ui.eventsIssuedFromTheCrisisManagerAreAutomaticallyProjectedHere')}
              </div>
            </div>
            <div style={{ flex: 1, minHeight: '320px', borderRadius: 'var(--border-radius, 6px)', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
              <TeleNoticiasCrisis />
            </div>
          </div>
        )}

        {/* PESTAÑA: AJUSTES DE BACKROOM */}
        {activeTab === 'AJUSTES' && (
          <div style={{ maxWidth: '650px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            <div style={{
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--border-color)',
              borderRadius: '16px',
              padding: '1.5rem',
              boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.2rem'
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', color: '#f97316', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Sliders size={18} /> {t('ui.backroomSecurityAndControlSettings')}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: 'var(--muted-text)' }}>
                  {t('ui.configureAccessKeysAndBroadcastingPermissionsForTheCrisisTeam')}
                </p>
              </div>

              {/* La contraseña de Backroom la fija la Mesa en «Sala en vivo → Ajustes y permisos». */}
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--muted-text)', lineHeight: 1.5 }}>
                {t('views.backroom.passwordByChair')}
              </p>

              {/* Prueba de Sonido de Alarma */}
              <div style={{
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--border-radius, 6px)',
                padding: '12px 14px',
                flexWrap: 'wrap',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px'
              }}>
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-color)' }}>
                    {t('ui.testCrisisAudioAlert')}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>
                    {t('ui.checkTheEmergencySirenVolumeBeforeBroadcastingToTheRoom')}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <button type="button" className="crisis-btn crisis-btn--small" onClick={() => playSeverity('ultima')}>
                    <Volume2 size={13} aria-hidden="true" /> {t('crisisRoom.severity.ultima')}
                  </button>
                  <button type="button" className="crisis-btn crisis-btn--small" onClick={() => playSeverity('importante')}>
                    <Volume2 size={13} aria-hidden="true" /> {t('crisisRoom.severity.importante')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PESTAÑA: MENSAJERÍA / DELEGADOS / CHAIR */}
        {(activeTab === 'DELEGADOS' || activeTab === 'CHAIR') && (
          <MensajeriaComite
            key={activeTab}
            currentRole="backroom"
            defaultType="crisis"
            defaultDestination={activeTab === 'CHAIR' ? 'CHAIR' : 'TODOS'}
            currentComiteId={roomId}
            currentComiteNombre={nombreComite}
            paises={paises}
            layout="split"
            showHeader={false}
          />
        )}
      </main>
    </div>
  );
};

export default BackroomView;
