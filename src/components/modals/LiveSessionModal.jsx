import React, { useState, useEffect } from 'react';
import '../messaging/NoteModeration.css';
import { 
  X, 
  Radio, 
  Copy, 
  Check, 
  QrCode, 
  Users, 
  Key, 
  ShieldAlert, 
  ExternalLink, 
  UserX, 
  RefreshCw, 
  Eye, 
  EyeOff,

  Layers,
  MessageSquare,
  Sliders,
  CheckCircle2,
  AlertCircle,
  Lock,
  Vote,
  FileText,
  Clock,
  Shield,
  Zap,
  HelpCircle,
  Hand,
  Mail,
  Landmark,
  Server,
  Coffee,
  Heart,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Megaphone
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../context/ConfirmContext';
import { LUAX_API_URL } from '../../services/luaxAccess';
import CountryFlag from '../common/CountryFlag';
import { useP2P } from '../../context/P2PContext';
import { useSession } from '../../context/SessionContext';
import MensajeriaComite from '../messaging/MensajeriaComite';
import ClavesSalaRapida from './ClavesSalaRapida';

const LiveSessionModal = ({ isOpen, onClose, isLight, initialTab }) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const {
    connectionStatus,
    roomId,
    setRoomId,
    secretPassword,
    setSecretPassword,
    backroomPassword,
    setBackroomPassword,
    staffPassword,
    setStaffPassword,
    roomSettings,
    updateRoomSettings,
    connectedPeers,
    startHosting,
    stopHosting,
    kickPeer,
    speakingRequests,
    approveSpeakingRequest,
    rejectSpeakingRequest,
    enmiendasPropuestas = [],
    eliminarEnmiendaPropuesta,
    unreadNotesCount = 0,
    liveModalTab,
    salaRapidaInfo,
    passwordsAjenas = [],
    aplicarPasswordsRoles
  } = useP2P();
  const [aplicandoPasswords, setAplicandoPasswords] = useState(false);
  const nombresRol = { secretariat: t('views.secretariat.badge'), staff: t('conferences.issuerStaff'), backroom: t('views.backroom.badge') };
  const abrirPanelOrganizacion = () => {
    onClose?.();
    window.dispatchEvent(new CustomEvent('openmun_navigate_view', {
      detail: { view: 'conference', confId: salaRapidaInfo?.conferenceId, mode: 'admin' }
    }));
  };
  const { aceptarPropuestaEnmienda } = useSession();
  const totalSolicitudes = (speakingRequests?.length || 0) + (enmiendasPropuestas?.length || 0);

  const [copiado, setCopiado] = useState(false);
  const [mostrarPassSecreto, setMostrarPassSecreto] = useState(false);
  const [mostrarPassBackroom, setMostrarPassBackroom] = useState(false);
  const [mostrarPassStaff, setMostrarPassStaff] = useState(false);
  const [tabActiva, setTabActiva] = useState(initialTab || liveModalTab || 'SALA'); // 'SALA' | 'AJUSTES' | 'CONEXIONES' | 'SOLICITUDES'

  useEffect(() => {
    if (isOpen) {
      const targetTab = initialTab || liveModalTab;
      if (targetTab) {
        setTabActiva(targetTab);
      }
    }
  }, [isOpen, initialTab, liveModalTab]);
  const [filtroConexiones, setFiltroConexiones] = useState('');
  const [mostrarInfoDonacion, setMostrarInfoDonacion] = useState(false);
  const [mostrarQRFullscreen, setMostrarQRFullscreen] = useState(false);
  const [revelarCodigoOculto, setRevelarCodigoOculto] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && mostrarQRFullscreen) {
        setMostrarQRFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mostrarQRFullscreen]);

  if (!isOpen) return null;

  const isHostActive = connectionStatus === 'host_active';
  const isConnecting = connectionStatus === 'connecting';

  // Generar URL completa para que los delegados entren con un solo clic o escaneando QR
  // Si se define VITE_PUBLIC_APP_URL, se utiliza como base pública oficial para evitar filtrar IPs locales o de desarrollo
  const getShareableBase = () => {
    if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_PUBLIC_APP_URL) {
      return import.meta.env.VITE_PUBLIC_APP_URL.replace(/\/$/, '');
    }
    if (typeof window !== 'undefined') {
      const isLocalOrPrivate = /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01]))/.test(window.location.hostname);
      if (isLocalOrPrivate && roomSettings?.privacyMode === 'hidden') {
        return 'https://openmun.org';
      }
      return `${window.location.origin}${window.location.pathname}`.replace(/\/$/, '');
    }
    return 'https://openmun.org';
  };

  const shareableJoinUrl = `${getShareableBase()}/?room=${encodeURIComponent(roomId)}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(shareableJoinUrl);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  };

  const handleOpenLocalSecretariat = () => {
    if (typeof window !== 'undefined') {
      window.open(`${window.location.origin}${window.location.pathname}?mode=secretariat&local=true`, '_blank');
    }
  };

  const handleOpenLocalStaff = () => {
    if (typeof window !== 'undefined') {
      window.open(`${window.location.origin}${window.location.pathname}?mode=staff&local=true`, '_blank');
    }
  };

  const generarPasswordRandom = (tipo) => {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let res = '';
    for (let i = 0; i < 8; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    if (tipo === 'secret') setSecretPassword(res);
    if (tipo === 'backroom') setBackroomPassword(res);
    if (tipo === 'staff') setStaffPassword(res);
  };

  const conexionesFiltradas = connectedPeers.filter(p => {
    if (!filtroConexiones) return true;
    return (p.country || '').toLowerCase().includes(filtroConexiones.toLowerCase()) ||
           (p.role || '').toLowerCase().includes(filtroConexiones.toLowerCase());
  });

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.78)',
      backdropFilter: 'blur(8px)',
      zIndex: 99999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1rem',
      animation: 'fadeIn 0.2s ease-out'
    }}>
      <div className="openmun-mobile-work-dialog" style={{
        backgroundColor: 'var(--panel-color)',
        border: '1px solid var(--border-color)',
        borderRadius: '10px',
        width: '740px',
        maxWidth: '95vw',
        maxHeight: '92vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 16px 36px rgba(0, 0, 0, 0.4)',
        color: 'var(--text-color)',
        fontFamily: 'var(--font-family)',
        overflow: 'hidden'
      }}>
        {/* Modal Header */}
        <div className="openmun-work-dialog-header" style={{
          padding: '1rem 1.25rem',
          borderBottom: '1px solid var(--subborder-color)',
          backgroundColor: 'var(--card-header-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: 'var(--border-radius, 6px)',
              backgroundColor: isHostActive ? 'var(--success-soft)' : 'var(--accent-soft)',
              border: `1px solid ${isHostActive ? 'var(--success-color)' : 'var(--accent-color)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isHostActive ? 'var(--success-color)' : 'var(--accent-color)'
            }}>
              <Radio size={20} className={isHostActive ? 'animate-pulse' : ''} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', letterSpacing: '-0.01em' }}>
                  {t('liveSession.title', 'Sesión en Vivo P2P')} {t('liveSession.daisChair', '(Mesa / Chair)')}
                </h3>
                <span style={{
                  fontSize: '0.7rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  padding: '0.15rem 0.5rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  backgroundColor: isHostActive ? 'var(--success-soft)' : 'var(--panel-color)',
                  color: isHostActive ? 'var(--success-color)' : 'var(--muted-text)',
                  border: `1px solid ${isHostActive ? 'var(--success-color)' : 'var(--border-color)'}`
                }}>
                  {isHostActive ? t('liveSession.onAir', 'En Directo') : t('liveSession.offline', 'Apagado')}
                </span>
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  padding: '0.15rem 0.55rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  backgroundColor: 'var(--warning-soft, rgba(203, 181, 141, 0.15))',
                  color: 'var(--warning-color)',
                  border: '1px solid var(--warning-color)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}>
                  {t('liveSession.wipTag', 'En desarrollo / Work in Progress')}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                {isHostActive
                  ? `${t('liveSession.broadcastingRoom', 'Transmitiendo sala')} • ${connectedPeers.length} ${t('liveSession.connectedDevices', 'delegaciones y mesas conectadas')}`
                  : t('liveSession.configureToStart', 'Configura las opciones de la sala e inicia la transmisión P2P')}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label={t('ui.closeModal')}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--muted-text)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: 'var(--border-radius, 6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div style={{
          display: 'flex',
          borderBottom: '1px solid var(--subborder-color)',
          backgroundColor: 'var(--subnav-bg)',
          padding: '0.4rem 1.25rem',
          gap: '0.5rem',
          overflowX: 'auto'
        }}>
          <button
            type="button"
            role="tab"
            aria-selected={tabActiva === 'SALA'}
            onClick={() => setTabActiva('SALA')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${tabActiva === 'SALA' ? 'var(--accent-color)' : 'transparent'}`,
              backgroundColor: tabActiva === 'SALA' ? 'var(--accent-soft)' : 'transparent',
              color: tabActiva === 'SALA' ? 'var(--accent-color)' : 'var(--muted-text)',
              fontWeight: tabActiva === 'SALA' ? '700' : '500',
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              transition: 'all 0.15s ease'
            }}
          >
            <Radio size={15} /> {t('liveSession.broadcastControl', 'Control de Emisión')}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tabActiva === 'AJUSTES'}
            onClick={() => setTabActiva('AJUSTES')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${tabActiva === 'AJUSTES' ? 'var(--accent-color)' : 'transparent'}`,
              backgroundColor: tabActiva === 'AJUSTES' ? 'var(--accent-soft)' : 'transparent',
              color: tabActiva === 'AJUSTES' ? 'var(--accent-color)' : 'var(--muted-text)',
              fontWeight: tabActiva === 'AJUSTES' ? '700' : '500',
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              transition: 'all 0.15s ease'
            }}
          >
            <Sliders size={15} /> {t('liveSession.settingsAndPermissions', 'Ajustes y Permisos')}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tabActiva === 'CONEXIONES'}
            onClick={() => setTabActiva('CONEXIONES')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${tabActiva === 'CONEXIONES' ? 'var(--accent-color)' : 'transparent'}`,
              backgroundColor: tabActiva === 'CONEXIONES' ? 'var(--accent-soft)' : 'transparent',
              color: tabActiva === 'CONEXIONES' ? 'var(--accent-color)' : 'var(--muted-text)',
              fontWeight: tabActiva === 'CONEXIONES' ? '700' : '500',
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              transition: 'all 0.15s ease'
            }}
          >
            <Users size={15} /> {t('liveSession.connections', 'Conexiones')} ({connectedPeers.length})
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tabActiva === 'SOLICITUDES'}
            onClick={() => setTabActiva('SOLICITUDES')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${tabActiva === 'SOLICITUDES' ? 'var(--accent-color)' : 'transparent'}`,
              backgroundColor: tabActiva === 'SOLICITUDES' ? 'var(--accent-soft)' : 'transparent',
              color: tabActiva === 'SOLICITUDES' ? 'var(--accent-color)' : 'var(--muted-text)',
              fontWeight: tabActiva === 'SOLICITUDES' ? '700' : '500',
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              position: 'relative',
              transition: 'all 0.15s ease'
            }}
          >
            <MessageSquare size={15} /> {t('liveSession.requests', 'Solicitudes')} ({totalSolicitudes})
            {totalSolicitudes > 0 && (
              <span style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                backgroundColor: 'var(--danger-color)'
              }} />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tabActiva === 'NOTAS'}
            onClick={() => setTabActiva('NOTAS')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${tabActiva === 'NOTAS' ? 'var(--accent-color)' : 'transparent'}`,
              backgroundColor: tabActiva === 'NOTAS' ? 'var(--accent-soft)' : 'transparent',
              color: tabActiva === 'NOTAS' ? 'var(--accent-color)' : 'var(--muted-text)',
              fontWeight: tabActiva === 'NOTAS' ? '700' : '500',
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              position: 'relative',
              transition: 'all 0.15s ease'
            }}
          >
            <Mail size={15} /> {t('ui.notesPages')}
            {unreadNotesCount > 0 && (
              <span style={{
                backgroundColor: 'var(--danger-color)',
                color: 'var(--btn-text)',
                fontSize: '0.65rem',
                fontWeight: '700',
                padding: '1px 6px',
                borderRadius: '100px',
                fontVariantNumeric: 'tabular-nums'
              }}>
                {unreadNotesCount}
              </span>
            )}
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '1.25rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* ═══════════════════════════════════════════════════════ */}
          {/* PESTAÑA 1: CONTROL DE SALA                              */}
          {/* ═══════════════════════════════════════════════════════ */}
          {tabActiva === 'SALA' && (
            <>
              {/* Card de Estado y Botón de Inicio */}
              <div style={{
                backgroundColor: isHostActive ? 'var(--success-soft)' : 'var(--card-header-bg)',
                border: `1px solid ${isHostActive ? 'var(--success-color)' : 'var(--subborder-color)'}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1.15rem 1.35rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: isHostActive ? 'var(--success-color)' : 'var(--muted-text)'
                    }} />
                    <span style={{ fontWeight: '800', fontSize: '1rem' }}>
                      {isHostActive ? t('liveSession.p2pServerActive', 'Servidor P2P Activo y Emitiendo') : t('liveSession.p2pServerOff', 'Servidor P2P Desconectado')}
                    </span>
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: '700',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      padding: '0.15rem 0.5rem',
                      borderRadius: 'var(--border-radius, 6px)',
                      backgroundColor: 'var(--warning-soft, rgba(203, 181, 141, 0.15))',
                      color: 'var(--warning-color)',
                      border: '1px solid var(--warning-color)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem'
                    }}>
                      {t('liveSession.wipTag', 'En desarrollo / Work in Progress')}
                    </span>
                  </div>
                  <p style={{ margin: '0.35rem 0 0 0', fontSize: '0.8rem', color: 'var(--muted-text)', maxWidth: '440px', lineHeight: '1.4' }}>
                    {isHostActive
                      ? t('liveSession.joinByQR', 'Los delegados pueden unirse escaneando el código QR o introduciendo el código de sala.')
                      : t('liveSession.startServer', 'Inicia el servidor para permitir conexiones en tiempo real de delegados, secretaría y backroom.')}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '0.6rem' }}>
                  {isHostActive ? (
                    <button
                      onClick={async () => {
                        // Con el servidor solo sale esta Mesa: la sala sigue abierta para las delegaciones.
                        if (LUAX_API_URL && !await confirm({
                          title: t('liveSession.leaveRoomTitle'),
                          message: t('liveSession.leaveRoomConfirm'),
                          confirmText: t('liveSession.leaveRoomTitle'),
                          cancelText: t('common.cancel', 'Cancelar'),
                          type: 'warning'
                        })) return;
                        stopHosting();
                      }}
                      style={{
                        backgroundColor: 'var(--danger-color)',
                        color: 'var(--btn-text)',
                        border: 'none',
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '0.65rem 1.4rem',
                        fontWeight: '700',
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <Radio size={16} /> {LUAX_API_URL ? t('liveSession.leaveRoomTitle') : t('liveSession.stopRoom', 'Detener Sala')}
                    </button>
                  ) : (
                    <button
                      disabled={isConnecting}
                      onClick={() => startHosting(roomId, secretPassword, backroomPassword, roomSettings, staffPassword)}
                      style={{
                        backgroundColor: 'var(--btn-bg)',
                        color: 'var(--btn-text)',
                        border: 'none',
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '0.65rem 1.4rem',
                        fontWeight: '700',
                        fontSize: '0.85rem',
                        cursor: isConnecting ? 'wait' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <Radio size={16} /> {isConnecting ? t('liveSession.starting', 'Iniciando...') : t('liveSession.startRoom', 'Iniciar Sala P2P')}
                    </button>
                  )}
                </div>
              </div>

              {/* Bloque Informativo de Recursos de Servidor y Donaciones */}
              <div style={{
                backgroundColor: 'var(--warning-soft, rgba(203, 181, 141, 0.08))',
                border: '1px solid var(--warning-color)',
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1rem 1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
                  <div style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: 'var(--border-radius, 6px)',
                    backgroundColor: 'var(--warning-soft, rgba(203, 181, 141, 0.16))',
                    border: '1px solid var(--warning-color)',
                    color: 'var(--warning-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Server size={18} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{
                      fontSize: '0.84rem',
                      fontWeight: '600',
                      color: 'var(--text-color)',
                      lineHeight: '1.5'
                    }}>
                      {t('liveSession.serverResourceNotice', 'Mantener comités conectados en tiempo real consume recursos de nuestros servidores. Recuerda destruir la sala al terminar el Modelo para liberar espacio. Si puedes donar, aporta a la comunidad para mantener las funcionalidades gratuitas para todos.')}
                    </div>
                  </div>
                </div>

                {/* Sección Acordeón: ¿Cuánto debería donar? */}
                <div style={{
                  borderTop: '1px solid rgba(245, 158, 11, 0.18)',
                  paddingTop: '0.75rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <button
                      onClick={() => setMostrarInfoDonacion(!mostrarInfoDonacion)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#f59e0b',
                        fontWeight: '800',
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        padding: '0.2rem 0',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <HelpCircle size={16} />
                      <span>{t('liveSession.howMuchDonate', '¿Cuánto debería donar?')}</span>
                      {mostrarInfoDonacion ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </button>

                    <a
                      href="https://buymeacoffee.com/openmun"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        padding: '0.45rem 0.95rem',
                        borderRadius: '8px',
                        backgroundColor: '#ffdd00',
                        color: '#000000',
                        fontSize: '0.8rem',
                        fontWeight: '800',
                        textDecoration: 'none',
                        boxShadow: '0 2px 8px rgba(255, 221, 0, 0.25)',
                        transition: 'transform 0.15s ease'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-1px)'}
                      onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}
                    >
                      <Coffee size={15} />
                      {t('liveSession.donateButton', 'Invítanos a un café / Donar')}
                    </a>
                  </div>

                  {/* Detalle Desplegado de Donación */}
                  {mostrarInfoDonacion && (
                    <div style={{
                      backgroundColor: 'rgba(0, 0, 0, 0.25)',
                      border: '1px solid rgba(245, 158, 11, 0.2)',
                      borderRadius: '10px',
                      padding: '1rem 1.15rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem',
                      fontSize: '0.82rem',
                      lineHeight: '1.5',
                      color: 'var(--text-color)',
                      animation: 'fadeIn 0.2s ease-out'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                        <Heart size={16} color="#ef4444" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <span>{t('liveSession.donationP1', 'No estás obligado a donar nada. Creemos firmemente en el acceso gratuito a herramientas de calidad para la comunidad MUN.')}</span>
                      </div>

                      <div style={{
                        backgroundColor: 'rgba(255, 255, 255, 0.03)',
                        borderRadius: '8px',
                        padding: '0.75rem 0.85rem',
                        borderLeft: '3px solid #3b82f6'
                      }}>
                        <strong style={{ color: '#60a5fa', display: 'block', marginBottom: '0.2rem' }}>
                          {t('liveSession.noOnlineUse', 'Uso sin sala online:')}
                        </strong>
                        {t('liveSession.donationP2', 'Si utilizas OpenMUN sin sala online, nos genera muy poco coste de mantenimiento. En ese caso, si te gusta la herramienta, con una donación voluntaria de 5€ o 10€ por todo el evento estaríamos más que agradecidos.')}
                      </div>

                      <div style={{
                        backgroundColor: 'rgba(255, 255, 255, 0.03)',
                        borderRadius: '8px',
                        padding: '0.75rem 0.85rem',
                        borderLeft: '3px solid #f59e0b'
                      }}>
                        <strong style={{ color: '#fbbf24', display: 'block', marginBottom: '0.2rem' }}>
                          {t('liveSession.donationP3', 'Ahora bien, el modo de "Sala online"...')}
                        </strong>
                        <p style={{ margin: '0 0 0.5rem 0' }}>
                          {t('liveSession.donationP4', 'Las funciones de sincronización en tiempo real entre chairs, delegados, backroom... sí nos cuestan dinero de infraestructura cada mes. Nos gustaría mantener esto abierto para todo el mundo, pero dependemos económicamente de los que puedan aportar su granito de arena para costearlo.')}
                        </p>
                        <p style={{ margin: 0, fontWeight: '700', color: 'var(--text-color)' }}>
                          {t('liveSession.donationP5', 'Si vas a utilizar estas funciones de servidor, calcula unos 0,30 € por delegado (15 € por cada 50 delegados, nunca más de 150 € por evento): así cubres los gastos y el proyecto sigue vivo.')}
                        </p>
                      </div>

                      <div style={{ color: 'var(--muted-text)', fontStyle: 'italic' }}>
                        {t('liveSession.donationP6', 'Si puedes aportar más, ¡fantástico! Y si no puedes dar nada, ¡no te preocupes en absoluto! Disfruta de la herramienta, sácale el máximo partido y ayúdanos hablando de OpenMUN a todo el mundo.')}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Panel de Código de Sala y QR */}
              <div className="openmun-grid-2col" style={{
                display: 'grid',
                gridTemplateColumns: isHostActive && roomSettings?.privacyMode !== 'hidden' ? '1fr 200px' : '1fr',
                gap: '1.25rem',
                alignItems: 'center'
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {/* Input Código de Sala */}
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                      <label style={{ fontSize: '0.76rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        {t('liveSession.roomCode', 'Código de Sala')}
                      </label>
                      {roomSettings?.privacyMode === 'hidden' && (
                        <button
                          type="button"
                          onClick={() => setRevelarCodigoOculto(prev => !prev)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            fontSize: '0.72rem',
                            color: '#f59e0b',
                            fontWeight: '700',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          {revelarCodigoOculto ? <EyeOff size={13} /> : <Eye size={13} />}
                          <span>{revelarCodigoOculto ? t('liveSession.clickToHide', 'Ocultar código') : t('liveSession.clickToReveal', 'Censurado (Clic para ver)')}</span>
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <div style={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
                        <input
                          type={roomSettings?.privacyMode === 'hidden' && !revelarCodigoOculto ? 'password' : 'text'}
                          disabled={isHostActive}
                          value={roomId}
                          onChange={e => setRoomId(e.target.value.toUpperCase())}
                          onClick={() => {
                            if (roomSettings?.privacyMode === 'hidden') {
                              setRevelarCodigoOculto(prev => !prev);
                            }
                          }}
                          style={{
                            width: '100%',
                            backgroundColor: 'var(--card-header-bg)',
                            border: `1px solid ${roomSettings?.privacyMode === 'hidden' && !revelarCodigoOculto ? 'rgba(245, 158, 11, 0.4)' : 'var(--subborder-color)'}`,
                            borderRadius: '10px',
                            padding: roomSettings?.privacyMode === 'hidden' ? '0.7rem 2.5rem 0.7rem 1rem' : '0.7rem 1rem',
                            color: 'var(--text-color)',
                            fontWeight: '800',
                            fontFamily: 'monospace',
                            fontSize: '1.15rem',
                            letterSpacing: '0.06em',
                            cursor: roomSettings?.privacyMode === 'hidden' ? 'pointer' : 'text'
                          }}
                          title={roomSettings?.privacyMode === 'hidden' ? (revelarCodigoOculto ? t('liveSession.clickToHide', 'Clic para ocultar') : t('liveSession.clickToReveal', 'Clic para revelar')) : undefined}
                        />
                        {roomSettings?.privacyMode === 'hidden' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRevelarCodigoOculto(prev => !prev);
                            }}
                            style={{
                              position: 'absolute',
                              right: '10px',
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--muted-text)',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '4px'
                            }}
                            title={revelarCodigoOculto ? t('liveSession.clickToHide', 'Ocultar código') : t('liveSession.clickToReveal', 'Mostrar código')}
                          >
                            {revelarCodigoOculto ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        )}
                      </div>
                      {isHostActive && (
                        <button
                          onClick={handleCopyLink}
                          style={{
                            backgroundColor: copiado ? '#22c55e' : 'var(--card-header-bg)',
                            border: '1px solid var(--subborder-color)',
                            color: copiado ? '#ffffff' : 'var(--text-color)',
                            borderRadius: '10px',
                            padding: '0 1.2rem',
                            fontWeight: '700',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            transition: 'all 0.15s ease'
                          }}
                          title={t('ui.copyInvitationLinkForDelegates')}
                        >
                          {copiado ? <Check size={16} /> : <Copy size={16} />}
                          {copiado ? t('common.copied', '¡Copiado!') : t('liveSession.copyLink', 'Copiar Link')}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Botones de Acceso Rápido a Pantallas Locales (Doble Monitor) */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                    <div style={{
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem 1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem'
                    }}>
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--text-color)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Layers size={15} style={{ color: 'var(--accent-color)' }} /> {t('liveSession.localSecretariat', 'Secretaría Local')}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                          {t('liveSession.localSecretariatDesc', 'Pestaña secundaria para proyector o pajes')}
                        </div>
                      </div>
                      <button
                        onClick={handleOpenLocalSecretariat}
                        style={{
                          backgroundColor: 'var(--btn-bg)',
                          color: 'var(--btn-text)',
                          border: 'none',
                          borderRadius: 'var(--border-radius, 6px)',
                          padding: '0.45rem 0.85rem',
                          fontWeight: '700',
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        <ExternalLink size={13} /> {t('liveSession.openLocal', 'Abrir')}
                      </button>
                    </div>

                    <div style={{
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem 1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem'
                    }}>
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--text-color)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Megaphone size={15} style={{ color: 'var(--success-color)' }} /> {t('liveSession.localStaff', 'Staff Local')}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                          {t('liveSession.localStaffDesc', 'Consola de logística y avisos oficiales')}
                        </div>
                      </div>
                      <button
                        onClick={handleOpenLocalStaff}
                        style={{
                          backgroundColor: 'var(--btn-bg)',
                          color: 'var(--btn-text)',
                          border: 'none',
                          borderRadius: 'var(--border-radius, 6px)',
                          padding: '0.45rem 0.85rem',
                          fontWeight: '700',
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        <ExternalLink size={13} /> {t('liveSession.openLocal', 'Abrir')}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Código QR si el Host está activo y NO está en modo oculto */}
                {isHostActive && roomSettings?.privacyMode !== 'hidden' && (
                  <div
                    onClick={() => setMostrarQRFullscreen(true)}
                    title={t('ui.clickToViewTheQrCodeInFullScreen')}
                    style={{
                      backgroundColor: '#ffffff',
                      padding: '12px 14px 10px 14px',
                      borderRadius: 'var(--border-radius, 6px)',
                      border: '1px solid var(--border-color)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.25)',
                      alignSelf: 'center',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      userSelect: 'none'
                    }}
                  >
                    <QRCodeSVG
                      value={shareableJoinUrl}
                      size={160}
                      level="M"
                      includeMargin={false}
                    />
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '0.7rem',
                      fontWeight: '800',
                      color: '#18181b',
                      marginTop: '6px'
                    }}>
                      <Maximize2 size={12} color="#18181b" />
                      <span>{t('liveSession.scanToJoin', 'Escanear para Unirse')}</span>
                    </div>
                    <span style={{ fontSize: '0.6rem', fontWeight: '600', color: '#64748b', marginTop: '1px' }}>
                      {t('liveSession.clickToEnlarge', '(Clic para ampliar)')}
                    </span>
                  </div>
                )}
              </div>

              {/* Sala rápida (comité sin conferencia): sus claves, para otras Mesas y la organización */}
              {isHostActive && salaRapidaInfo?.conferenceId && (
                <ClavesSalaRapida info={salaRapidaInfo} onAbrirOrganizacion={abrirPanelOrganizacion} />
              )}
            </>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* PESTAÑA 2: AJUSTES Y PERMISOS DE DELEGADOS               */}
          {/* ═══════════════════════════════════════════════════════ */}
          {tabActiva === 'AJUSTES' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.4rem' }}>
              {/* Sección 0: Modo de Privacidad y Visualización de la Sala */}
              <div style={{
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--subborder-color)',
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                    <Shield size={18} style={{ color: 'var(--accent-color)' }} /> {t('liveSession.privacyMode', 'Modo de Privacidad y Visualización')}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                    {t('liveSession.privacyModeDesc', 'Configura cómo se muestra el código y el QR de la sala en la interfaz.')}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.75rem' }}>
                  {/* Opción 1: Modo Normal */}
                  <div
                    onClick={() => updateRoomSettings({ privacyMode: 'normal' })}
                    style={{
                      border: `1px solid ${roomSettings.privacyMode !== 'hidden' ? 'var(--accent-color)' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.privacyMode !== 'hidden' ? 'var(--accent-soft)' : 'transparent',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.privacyMode !== 'hidden' ? 'var(--accent-color)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Eye size={15} /> {t('liveSession.modeNormal', 'Modo Normal')}
                      </span>
                      {roomSettings.privacyMode !== 'hidden' && <CheckCircle2 size={16} style={{ color: 'var(--accent-color)' }} />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.modeNormalDesc', 'Muestra el código en la barra superior, código de sala visible y código QR disponible para escanear.')}
                    </span>
                  </div>

                  {/* Opción 2: Modo Oculto */}
                  <div
                    onClick={() => updateRoomSettings({ privacyMode: 'hidden' })}
                    style={{
                      border: `1px solid ${roomSettings.privacyMode === 'hidden' ? 'var(--warning-color)' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.privacyMode === 'hidden' ? 'var(--warning-soft, rgba(203, 181, 141, 0.12))' : 'transparent',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.privacyMode === 'hidden' ? 'var(--warning-color)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <EyeOff size={15} /> {t('liveSession.modeHidden', 'Modo Oculto')}
                      </span>
                      {roomSettings.privacyMode === 'hidden' && <CheckCircle2 size={16} style={{ color: 'var(--warning-color)' }} />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.modeHiddenDesc', 'Muestra "En Vivo" en la barra superior, código censurado (clic para ver) y oculta el código QR.')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sección 1: Modo de Solicitud de Oradores (GSL y Caucus) */}
              <div style={{
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--subborder-color)',
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                    <Zap size={18} style={{ color: 'var(--accent-color)' }} /> {t('liveSession.gslRequestMode', 'Modo de Solicitudes a la Lista de Oradores (GSL)')}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                    {t('liveSession.gslRequestModeDesc', 'Define cómo se procesan las peticiones de los delegados para incorporarse a la Lista General de Oradores.')}
                  </div>
                </div>

                {/* 3 opciones selector en tarjetas */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
                  {/* Opción 1: Directas */}
                  <div
                    onClick={() => updateRoomSettings({ speakerRequestMode: 'direct' })}
                    style={{
                      border: `1px solid ${roomSettings.speakerRequestMode === 'direct' ? 'var(--success-color)' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.speakerRequestMode === 'direct' ? 'var(--success-soft)' : 'transparent',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.speakerRequestMode === 'direct' ? 'var(--success-color)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Zap size={14} /> {t('liveSession.requestModeDirect', 'Directas')}
                      </span>
                      {roomSettings.speakerRequestMode === 'direct' && <CheckCircle2 size={16} style={{ color: 'var(--success-color)' }} />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.requestModeDirectGslDesc', 'El delegado entra a la lista automáticamente sin que la Mesa deba aceptar.')}
                    </span>
                  </div>

                  {/* Opción 2: Requiere Aprobación */}
                  <div
                    onClick={() => updateRoomSettings({ speakerRequestMode: 'approval' })}
                    style={{
                      border: `1px solid ${roomSettings.speakerRequestMode === 'approval' ? 'var(--warning-color)' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.speakerRequestMode === 'approval' ? 'var(--warning-soft, rgba(203, 181, 141, 0.12))' : 'transparent',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.speakerRequestMode === 'approval' ? 'var(--warning-color)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Hand size={14} /> {t('liveSession.requestModeApproval', 'Con Aprobación')}
                      </span>
                      {roomSettings.speakerRequestMode === 'approval' && <CheckCircle2 size={16} style={{ color: 'var(--warning-color)' }} />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.requestModeApprovalGslDesc', 'La solicitud va a la cola de pendientes y el Chair o Secretaría debe aprobarla.')}
                    </span>
                  </div>

                  {/* Opción 3: Deshabilitadas */}
                  <div
                    onClick={() => updateRoomSettings({ speakerRequestMode: 'disabled' })}
                    style={{
                      border: `1px solid ${roomSettings.speakerRequestMode === 'disabled' ? 'var(--danger-color)' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.speakerRequestMode === 'disabled' ? 'var(--danger-soft)' : 'transparent',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.speakerRequestMode === 'disabled' ? 'var(--danger-color)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Lock size={14} /> {t('liveSession.requestModeDisabled', 'Deshabilitadas')}
                      </span>
                      {roomSettings.speakerRequestMode === 'disabled' && <CheckCircle2 size={16} style={{ color: 'var(--danger-color)' }} />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.requestModeDisabledGslDesc', 'Los delegados no pueden solicitar añadirse a la lista desde su interfaz.')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sección 2: Solicitudes de Debate */}
              <div style={{
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--subborder-color)',
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                    <Clock size={18} style={{ color: 'var(--accent-color)' }} /> {t('liveSession.caucusRequestMode', 'Modo de Solicitudes a Debate')}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                    {t('liveSession.caucusRequestModeDesc', 'Control de incorporación de delegados a la lista de oradores durante un debate.')}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
                  {/* Opción 1: Directas */}
                  <div
                    onClick={() => updateRoomSettings({ caucusRequestMode: 'direct' })}
                    style={{
                      border: `1px solid ${roomSettings.caucusRequestMode === 'direct' ? 'var(--success-color)' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.caucusRequestMode === 'direct' ? 'var(--success-soft)' : 'transparent',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.caucusRequestMode === 'direct' ? 'var(--success-color)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Zap size={14} /> {t('liveSession.requestModeDirect')}
                      </span>
                      {roomSettings.caucusRequestMode === 'direct' && <CheckCircle2 size={16} style={{ color: 'var(--success-color)' }} />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.requestModeDirectCaucusDesc')}
                    </span>
                  </div>

                  {/* Opción 2: Requiere Aprobación */}
                  <div
                    onClick={() => updateRoomSettings({ caucusRequestMode: 'approval' })}
                    style={{
                      border: `1px solid ${roomSettings.caucusRequestMode === 'approval' ? 'var(--warning-color)' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.caucusRequestMode === 'approval' ? 'var(--warning-soft, rgba(203, 181, 141, 0.12))' : 'transparent',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.caucusRequestMode === 'approval' ? 'var(--warning-color)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Hand size={14} /> {t('liveSession.requestModeApproval')}
                      </span>
                      {roomSettings.caucusRequestMode === 'approval' && <CheckCircle2 size={16} style={{ color: 'var(--warning-color)' }} />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.requestModeApprovalCaucusDesc')}
                    </span>
                  </div>

                  {/* Opción 3: Deshabilitadas */}
                  <div
                    onClick={() => updateRoomSettings({ caucusRequestMode: 'disabled' })}
                    style={{
                      border: `1px solid ${roomSettings.caucusRequestMode === 'disabled' ? 'var(--danger-color)' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.caucusRequestMode === 'disabled' ? 'var(--danger-soft)' : 'transparent',
                      borderRadius: 'var(--border-radius, 6px)',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.caucusRequestMode === 'disabled' ? 'var(--danger-color)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Lock size={14} /> {t('liveSession.requestModeDisabled')}
                      </span>
                      {roomSettings.caucusRequestMode === 'disabled' && <CheckCircle2 size={16} style={{ color: 'var(--danger-color)' }} />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.requestModeDisabledCaucusDesc')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Sección 3: Permisos de Acciones y Notas */}
              <div style={{
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--subborder-color)',
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                  <Shield size={18} style={{ color: 'var(--accent-color)' }} /> {t('liveSession.delegatePermissions', 'Permisos y Capacidades de Delegados')}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                  {/* Toggle Notas entre Delegados */}
                  <div style={{
                    backgroundColor: 'var(--panel-color)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Mail size={15} /> {t('liveSession.allowDelegateNotes')}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>{t('liveSession.allowDelegateNotesDesc')}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roomSettings.allowDelegateNotes}
                      onChange={e => updateRoomSettings({ allowDelegateNotes: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--accent-color)' }}
                    />
                  </div>

                  <label className="note-approval-toggle" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', padding: '12px 16px', border: '1px solid var(--subborder-color)', borderRadius: 'var(--border-radius, 6px)' }}>
                    <span>
                      <span style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700 }}>{t('ui.requireStaffApprovalForDelegateNotes')}</span>
                      <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--muted-text)' }}>{t('ui.staffMustApproveEachNoteBeforeDeliveryWithoutStaffNotes')}</span>
                    </span>
                    <input type="checkbox" checked={!!roomSettings.requireStaffNoteApproval} onChange={e => updateRoomSettings({ requireStaffNoteApproval: e.target.checked })} style={{ width: '18px', height: '18px', flexShrink: 0, accentColor: 'var(--accent-color)' }} />
                  </label>

                  {/* Toggle Notas a la Mesa */}
                  <div style={{
                    backgroundColor: 'var(--panel-color)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Landmark size={15} /> {t('liveSession.allowChairNotes')}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>{t('liveSession.allowChairNotesDesc')}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roomSettings.allowChairNotes}
                      onChange={e => updateRoomSettings({ allowChairNotes: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--accent-color)' }}
                    />
                  </div>

                  {/* Toggle Proponer Mociones */}
                  <div style={{
                    backgroundColor: 'var(--panel-color)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <FileText size={15} /> {t('liveSession.allowMotions')}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>{t('liveSession.allowMotionsDesc')}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roomSettings.allowMotions}
                      onChange={e => updateRoomSettings({ allowMotions: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--accent-color)' }}
                    />
                  </div>

                  {/* Toggle Votación en Vivo */}
                  <div style={{
                    backgroundColor: 'var(--panel-color)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Vote size={15} /> {t('liveSession.allowLiveVoting')}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>{t('liveSession.allowLiveVotingDesc')}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roomSettings.allowLiveVoting}
                      onChange={e => updateRoomSettings({ allowLiveVoting: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--accent-color)' }}
                    />
                  </div>
                </div>
              </div>

              {/* Sección 4: Contraseñas de Acceso Especial */}
              <div style={{
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--subborder-color)',
                borderRadius: 'var(--border-radius, 6px)',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                  <Key size={18} style={{ color: 'var(--accent-color)' }} /> {t('liveSession.accessPasswords', 'Contraseñas de Secretaría, Staff y Backroom')}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                  {/* Pass Secretaría */}
                  <div>
                    <label style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                      {t('liveSession.secretariatPassword', 'Contraseña Secretaría')}
                    </label>
                    <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.35rem' }}>
                      <div style={{ position: 'relative', flex: 1 }}>
                        <input
                          type={mostrarPassSecreto ? 'text' : 'password'}
                          value={secretPassword}
                          onChange={e => setSecretPassword(e.target.value)}
                          style={{
                            width: '100%',
                            backgroundColor: 'var(--input-bg)',
                            border: '1px solid var(--border-color)',
                            borderRadius: 'var(--border-radius, 6px)',
                            padding: '0.55rem 2rem 0.55rem 0.75rem',
                            color: 'var(--text-color)',
                            fontSize: '0.85rem'
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarPassSecreto(!mostrarPassSecreto)}
                          style={{
                            position: 'absolute',
                            right: '6px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--muted-text)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                        >
                          {mostrarPassSecreto ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => generarPasswordRandom('secret')}
                        style={{
                          backgroundColor: 'rgba(255,255,255,0.05)',
                          border: '1px solid var(--subborder-color)',
                          borderRadius: '8px',
                          padding: '0 0.6rem',
                          color: 'var(--text-color)',
                          cursor: 'pointer'
                        }}
                        title={t('liveSession.generateRandomPassword', 'Generar contraseña aleatoria')}
                      >
                        <RefreshCw size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Pass Staff */}
                  <div>
                    <label style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                      {t('liveSession.staffPasswordLabel', 'Contraseña Staff / Logística')}
                    </label>
                    <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.35rem' }}>
                      <div style={{ position: 'relative', flex: 1 }}>
                        <input
                          type={mostrarPassStaff ? 'text' : 'password'}
                          value={staffPassword}
                          onChange={e => setStaffPassword(e.target.value)}
                          style={{
                            width: '100%',
                            backgroundColor: 'rgba(255,255,255,0.04)',
                            border: '1px solid var(--subborder-color)',
                            borderRadius: '8px',
                            padding: '0.55rem 2rem 0.55rem 0.75rem',
                            color: 'var(--text-color)',
                            fontSize: '0.85rem'
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarPassStaff(!mostrarPassStaff)}
                          style={{
                            position: 'absolute',
                            right: '6px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--muted-text)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                        >
                          {mostrarPassStaff ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => generarPasswordRandom('staff')}
                        style={{
                          backgroundColor: 'rgba(255,255,255,0.05)',
                          border: '1px solid var(--subborder-color)',
                          borderRadius: '8px',
                          padding: '0 0.6rem',
                          color: 'var(--text-color)',
                          cursor: 'pointer'
                        }}
                        title={t('liveSession.generateRandomPassword', 'Generar contraseña aleatoria')}
                      >
                        <RefreshCw size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Pass Backroom */}
                  <div>
                    <label style={{ fontSize: '0.74rem', fontWeight: '700', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                      {t('liveSession.backroomPasswordLabel', 'Contraseña Backroom / Crisis')}
                    </label>
                    <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.35rem' }}>
                      <div style={{ position: 'relative', flex: 1 }}>
                        <input
                          type={mostrarPassBackroom ? 'text' : 'password'}
                          value={backroomPassword}
                          onChange={e => setBackroomPassword(e.target.value)}
                          style={{
                            width: '100%',
                            backgroundColor: 'rgba(255,255,255,0.04)',
                            border: '1px solid var(--subborder-color)',
                            borderRadius: '8px',
                            padding: '0.55rem 2rem 0.55rem 0.75rem',
                            color: 'var(--text-color)',
                            fontSize: '0.85rem'
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarPassBackroom(!mostrarPassBackroom)}
                          style={{
                            position: 'absolute',
                            right: '6px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--muted-text)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center'
                          }}
                        >
                          {mostrarPassBackroom ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => generarPasswordRandom('backroom')}
                        style={{
                          backgroundColor: 'rgba(255,255,255,0.05)',
                          border: '1px solid var(--subborder-color)',
                          borderRadius: '8px',
                          padding: '0 0.6rem',
                          color: 'var(--text-color)',
                          cursor: 'pointer'
                        }}
                        title={t('liveSession.generateRandomPassword', 'Generar contraseña aleatoria')}
                      >
                        <RefreshCw size={14} />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Las contraseñas se aplican en la sala al pulsar; al iniciar, solo se fijan si faltan */}
                {isHostActive && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    {passwordsAjenas.length > 0 && (
                      <p role="status" style={{
                        margin: 0,
                        display: 'flex',
                        gap: '0.45rem',
                        alignItems: 'flex-start',
                        fontSize: '0.78rem',
                        lineHeight: 1.45,
                        color: 'var(--text-color)',
                        backgroundColor: 'var(--warning-soft)',
                        border: '1px solid var(--border-color)',
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '0.6rem 0.75rem'
                      }}>
                        <AlertCircle size={15} style={{ color: 'var(--warning-color)', flexShrink: 0, marginTop: '1px' }} />
                        <span>{t('liveSession.passwordsKept', { v0: passwordsAjenas.map(rol => nombresRol[rol] || rol).join(', ') })}</span>
                      </p>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        disabled={aplicandoPasswords}
                        onClick={async () => {
                          setAplicandoPasswords(true);
                          await aplicarPasswordsRoles?.();
                          setAplicandoPasswords(false);
                        }}
                        style={{
                          backgroundColor: 'var(--btn-bg)',
                          color: 'var(--btn-text)',
                          border: 'none',
                          borderRadius: 'var(--border-radius, 6px)',
                          padding: '0.5rem 0.95rem',
                          fontWeight: '700',
                          fontSize: '0.8rem',
                          cursor: aplicandoPasswords ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.4rem'
                        }}
                      >
                        <Key size={14} /> {t('liveSession.applyPasswords')}
                      </button>
                      <span style={{ fontSize: '0.74rem', color: 'var(--muted-text)', lineHeight: 1.45, flex: '1 1 220px' }}>
                        {t('liveSession.applyPasswordsHelp')}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* PESTAÑA 3: CONEXIONES EN VIVO                           */}
          {/* ═══════════════════════════════════════════════════════ */}
          {tabActiva === 'CONEXIONES' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: '700' }}>
                  {t('liveSession.connectedDevicesCount', 'Dispositivos Conectados')} ({connectedPeers.length})
                </div>
                <input
                  type="text"
                  placeholder={t('liveSession.searchCountryRole', 'Buscar país o rol...')}
                  value={filtroConexiones}
                  onChange={e => setFiltroConexiones(e.target.value)}
                  style={{
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '8px',
                    padding: '0.45rem 0.8rem',
                    fontSize: '0.8rem',
                    color: 'var(--text-color)',
                    width: '200px'
                  }}
                />
              </div>

              {conexionesFiltradas.length === 0 ? (
                <div style={{
                  padding: '3rem 1.5rem',
                  textAlign: 'center',
                  backgroundColor: 'var(--card-header-bg)',
                  borderRadius: '12px',
                  border: '1px dashed var(--subborder-color)',
                  color: 'var(--muted-text)',
                  fontSize: '0.85rem'
                }}>
                  <Users size={32} style={{ opacity: 0.35, marginBottom: '0.5rem' }} />
                  <div>{t('liveSession.noDevicesConnected', 'No hay dispositivos conectados en este momento.')}</div>
                  <div style={{ fontSize: '0.75rem', marginTop: '4px' }}>
                    {t('liveSession.shareToJoin', 'Comparte el enlace o código para que los delegados se unan.')}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {conexionesFiltradas.map(peer => (
                    <div
                      key={peer.peerId}
                      style={{
                        backgroundColor: 'var(--card-header-bg)',
                        border: '1px solid var(--subborder-color)',
                        borderRadius: '10px',
                        padding: '0.75rem 1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <span style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--success-color)'
                        }} />
                        <div>
                          <div style={{ fontWeight: '800', fontSize: '0.9rem' }}>
                            {peer.country || t('ui.unnamed')}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>
                            {t(`connection.roles.${peer.role}`, { defaultValue: peer.role })}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{
                          fontSize: '0.7rem',
                          fontWeight: '700',
                          padding: '0.2rem 0.55rem',
                          borderRadius: 'var(--border-radius, 6px)',
                          backgroundColor: peer.role === 'secretariat' ? 'var(--info-soft, rgba(166, 184, 201, 0.15))' : (peer.role === 'backroom' ? 'var(--warning-soft, rgba(203, 181, 141, 0.15))' : 'var(--accent-soft)'),
                          color: peer.role === 'secretariat' ? 'var(--info-color)' : (peer.role === 'backroom' ? 'var(--warning-color)' : 'var(--accent-color)'),
                          border: `1px solid ${peer.role === 'secretariat' ? 'var(--info-color)' : (peer.role === 'backroom' ? 'var(--warning-color)' : 'var(--accent-color)')}`
                        }}>
                          {peer.role?.toUpperCase()}
                        </span>

                        <button
                          onClick={async () => {
                            const ok = await confirm({
                              title: t('ui.disconnect', 'Desconectar'),
                              message: t('ui.disconnect2', { v0: peer.country || peer.peerId }),
                              confirmText: t('ui.disconnect', 'Desconectar'),
                              cancelText: t('common.cancel', 'Cancelar'),
                              type: 'danger'
                            });
                            if (ok) {
                              kickPeer(peer.peerId);
                            }
                          }}
                          style={{
                            backgroundColor: 'transparent',
                            border: '1px solid var(--border-color)',
                            color: 'var(--danger-color)',
                            borderRadius: 'var(--border-radius, 6px)',
                            padding: '0.35rem 0.65rem',
                            fontSize: '0.72rem',
                            fontWeight: '600',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                          title={t('common.delete', 'Expulsar de la sesión')}
                        >
                          <UserX size={13} /> {t('liveSession.kickPeer', 'Expulsar')}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* PESTAÑA 4: COLA DE SOLICITUDES DE ORADORES               */}
          {/* ═══════════════════════════════════════════════════════ */}
          {tabActiva === 'SOLICITUDES' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              
              {/* Sección de Propuestas de Enmienda */}
              {enmiendasPropuestas.length > 0 && (
                <div style={{
                  backgroundColor: 'var(--card-header-bg)',
                  border: '1px solid var(--subborder-color)',
                  borderRadius: 'var(--border-radius, 6px)',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.85rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <FileText size={18} style={{ color: 'var(--accent-color)' }} />
                    <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800', color: 'var(--accent-color)' }}>
                      {t('ui.amendmentProposals')}{enmiendasPropuestas.length})
                    </h4>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {enmiendasPropuestas.map(prop => (
                      <div
                        key={prop.id}
                        style={{
                          backgroundColor: 'var(--panel-color)',
                          border: '1px solid var(--border-color)',
                          borderRadius: 'var(--border-radius, 6px)',
                          padding: '0.85rem 1rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.5rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <CountryFlag nombre={prop.paisProponente} size="sm" />
                            <span style={{ fontWeight: '800', fontSize: '0.9rem' }}>{prop.paisProponente}</span>
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: '700',
                              padding: '0.15rem 0.45rem',
                              borderRadius: 'var(--border-radius, 6px)',
                              backgroundColor: 'var(--accent-soft)',
                              color: 'var(--accent-color)',
                              border: '1px solid var(--accent-color)'
                            }}>
                              {prop.tipoEnmienda?.toUpperCase() || t('ui.amendment')}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <button
                              onClick={() => {
                                if (aceptarPropuestaEnmienda) {
                                  aceptarPropuestaEnmienda(prop.id, {
                                    articuloId: prop.articuloId,
                                    tipo: prop.tipo || prop.tipoEnmienda,
                                    paisProponente: prop.paisProponente,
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
                                backgroundColor: 'var(--btn-bg)',
                                color: 'var(--btn-text)',
                                border: 'none',
                                borderRadius: 'var(--border-radius, 6px)',
                                padding: '0.35rem 0.75rem',
                                fontSize: '0.75rem',
                                fontWeight: '700',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                            >
                              <Check size={13} /> {t('ui.incorporate')}
                            </button>
                            <button
                              onClick={() => {
                                if (eliminarEnmiendaPropuesta) {
                                  eliminarEnmiendaPropuesta(prop.id);
                                }
                              }}
                              style={{
                                backgroundColor: 'transparent',
                                border: '1px solid var(--border-color)',
                                color: 'var(--muted-text)',
                                borderRadius: 'var(--border-radius, 6px)',
                                padding: '0.35rem 0.65rem',
                                fontSize: '0.75rem',
                                fontWeight: '600',
                                cursor: 'pointer'
                              }}
                            >
                              {t('avisos.ignore')}
                            </button>
                          </div>
                        </div>

                        {prop.textoPropuesto && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--success-color)', backgroundColor: 'var(--success-soft)', padding: '0.4rem 0.6rem', borderRadius: 'var(--border-radius, 6px)', border: '1px solid var(--success-color)' }}>
                            <strong>{t('ui.proposed')}</strong> {prop.textoPropuesto}
                          </div>
                        )}
                        {prop.justificacion && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', fontStyle: 'italic' }}>
                            {prop.justificacion}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ fontSize: '0.85rem', fontWeight: '700' }}>
                {t('liveSession.pendingRequestsTitle', 'Solicitudes de Turno y Mociones Pendientes')} ({speakingRequests.length})
              </div>

              {speakingRequests.length === 0 ? (
                <div style={{
                  padding: '3rem 1.5rem',
                  textAlign: 'center',
                  backgroundColor: 'var(--card-header-bg)',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: '1px dashed var(--subborder-color)',
                  color: 'var(--muted-text)',
                  fontSize: '0.85rem'
                }}>
                  <MessageSquare size={32} style={{ opacity: 0.35, marginBottom: '0.5rem' }} />
                  <div>{t('liveSession.noRequestsPending', 'No hay solicitudes pendientes en este momento.')}</div>
                  <div style={{ fontSize: '0.75rem', marginTop: '4px' }}>
                    {t('liveSession.noRequestsPendingDesc', 'Cuando un delegado solicite turno o proponga una moción en modo aprobación, aparecerá aquí.')}
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  {speakingRequests.map(req => (
                    <div
                      key={req.id}
                      style={{
                        backgroundColor: 'var(--card-header-bg)',
                        border: '1px solid var(--subborder-color)',
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '1rem 1.2rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <CountryFlag nombre={req.country} size="sm" />
                          <span style={{
                            fontSize: '0.7rem',
                            fontWeight: '700',
                            padding: '0.15rem 0.5rem',
                            borderRadius: 'var(--border-radius, 6px)',
                            backgroundColor: req.speechType === 'GSL' ? 'var(--info-soft, rgba(166, 184, 201, 0.15))' : (req.speechType === 'CAUCUS' ? 'var(--accent-soft)' : 'var(--warning-soft, rgba(203, 181, 141, 0.15))'),
                            color: req.speechType === 'GSL' ? 'var(--info-color)' : (req.speechType === 'CAUCUS' ? 'var(--accent-color)' : 'var(--warning-color)'),
                            border: `1px solid ${req.speechType === 'GSL' ? 'var(--info-color)' : (req.speechType === 'CAUCUS' ? 'var(--accent-color)' : 'var(--warning-color)')}`
                          }}>
                            {req.speechType === 'GSL' ? t('ui.gslList') : (req.speechType === 'CAUCUS' ? t('sidebar.widgets.pizarra_mociones.category') : (req.speechType === 'POINT' ? t('ui.parliamentaryPointPoi') : (req.details?.tipo === 'Caucus Moderado' ? t('sidebar.widgets.pizarra_mociones.category') : (req.details?.tipo || t('ui.motion')))))}
                          </span>
                          <span style={{ fontWeight: '800', fontSize: '0.95rem' }}>
                            {req.country}
                          </span>
                        </div>

                        {req.details?.tipo && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '4px' }}>
                            {t('ui.type')} <strong>{req.details.tipo}</strong> {req.details.tema ? t('ui.reasonTopic', { v0: req.details.tema }) : ''}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <button
                          onClick={() => approveSpeakingRequest(req)}
                          style={{
                            backgroundColor: 'var(--btn-bg)',
                            color: 'var(--btn-text)',
                            border: 'none',
                            borderRadius: 'var(--border-radius, 6px)',
                            padding: '0.45rem 0.95rem',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem'
                          }}
                        >
                          <Check size={14} /> {t('ui.accept')}
                        </button>

                        <button
                          onClick={() => rejectSpeakingRequest(req.id)}
                          style={{
                            backgroundColor: 'transparent',
                            border: '1px solid var(--border-color)',
                            color: 'var(--danger-color)',
                            borderRadius: 'var(--border-radius, 6px)',
                            padding: '0.45rem 0.85rem',
                            fontSize: '0.8rem',
                            fontWeight: '600',
                            cursor: 'pointer'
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
          )}

          {/* ═══════════════════════════════════════════════════════ */}
          {/* PESTAÑA 5: MENSAJERÍA DE SALA & NOTAS                   */}
          {/* ═══════════════════════════════════════════════════════ */}
          {tabActiva === 'NOTAS' && (
            <MensajeriaComite
              currentRole="chair"
              currentComiteId={roomId}
              layout="split"
              showHeader={false}
            />
          )}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════ */}
      {/* VISTA PANTALLA COMPLETA DEL CÓDIGO QR                              */}
      {/* ═══════════════════════════════════════════════════════════════════ */}
      {mostrarQRFullscreen && roomSettings?.privacyMode !== 'hidden' && (
        <div
          onClick={() => setMostrarQRFullscreen(false)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(5, 8, 18, 0.95)',
            backdropFilter: 'blur(16px)',
            zIndex: 100010,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
            animation: 'fadeIn 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
          }}
        >
          {/* Botón Flotante para Cerrar */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setMostrarQRFullscreen(false);
            }}
            aria-label={t('ui.exitFullScreen')}
            title={t('ui.closeEsc')}
            style={{
              position: 'absolute',
              top: '24px',
              right: '28px',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              color: '#ffffff',
              width: '46px',
              height: '46px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              backdropFilter: 'blur(10px)',
              boxShadow: '0 4px 16px rgba(0,0,0,0.4)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.25)';
              e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.5)';
              e.currentTarget.style.transform = 'scale(1.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
              e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.18)';
              e.currentTarget.style.transform = 'scale(1)';
            }}
          >
            <X size={24} />
          </button>

          {/* Tarjeta Central */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '1.25rem',
              maxWidth: '560px',
              width: '100%',
              textAlign: 'center',
              color: '#ffffff'
            }}
          >
            {/* Cabecera / Badge */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.45rem' }}>
              <div style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.4rem 1.1rem',
                borderRadius: '999px',
                backgroundColor: 'rgba(59, 130, 246, 0.18)',
                border: '1px solid rgba(59, 130, 246, 0.35)',
                color: '#60a5fa',
                fontSize: '0.85rem',
                fontWeight: '700',
                letterSpacing: '0.04em'
              }}>
                <Radio size={16} color="#38bdf8" />
                {t('ui.openmunLiveSession')}
              </div>
              
              <h2 style={{
                fontSize: '2rem',
                fontWeight: '800',
                margin: '0.35rem 0 0 0',
                color: '#ffffff',
                letterSpacing: '-0.02em'
              }}>
                {t('liveSession.scanToJoin')}
              </h2>
              
              <p style={{
                fontSize: '0.95rem',
                color: '#94a3b8',
                margin: 0,
                maxWidth: '440px',
                lineHeight: 1.45
              }}>
                {t('ui.pointYourPhoneOrTabletCameraAtTheQrCode')}
              </p>
            </div>

            {/* Contenedor blanco con el QR grande de alta definición */}
            <div style={{
              backgroundColor: '#ffffff',
              padding: '24px',
              borderRadius: '24px',
              boxShadow: '0 25px 70px rgba(0, 0, 0, 0.7), 0 0 50px rgba(59, 130, 246, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              border: '4px solid rgba(255, 255, 255, 0.95)',
              transition: 'transform 0.2s ease'
            }}>
              <QRCodeSVG
                value={shareableJoinUrl}
                size={320}
                level="H"
                includeMargin={false}
              />
            </div>

            {/* Código de Sala y Acciones Rápidas */}
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.85rem',
              width: '100%'
            }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.75rem',
                backgroundColor: 'rgba(255, 255, 255, 0.08)',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                padding: '0.65rem 1.4rem',
                borderRadius: '14px',
                backdropFilter: 'blur(8px)'
              }}>
                <span style={{ fontSize: '0.88rem', color: '#94a3b8', fontWeight: '600' }}>
                  {t('ui.roomCode')}
                </span>
                <span style={{
                  fontSize: '1.25rem',
                  fontWeight: '800',
                  letterSpacing: '0.12em',
                  fontFamily: 'monospace',
                  color: 'var(--accent-color)'
                }}>
                  {roomId}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  onClick={handleCopyLink}
                  style={{
                    backgroundColor: copiado ? 'var(--success-color)' : 'var(--btn-bg)',
                    color: 'var(--btn-text)',
                    border: 'none',
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '0.65rem 1.25rem',
                    fontWeight: '700',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {copiado ? <Check size={16} /> : <Copy size={16} />}
                  {copiado ? t('ui.linkCopied') : t('ui.copyDirectLink')}
                </button>

                <button
                  onClick={() => setMostrarQRFullscreen(false)}
                  style={{
                    backgroundColor: 'transparent',
                    color: 'var(--text-color)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--border-radius, 6px)',
                    padding: '0.65rem 1.25rem',
                    fontWeight: '600',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <X size={16} /> {t('header.exitFullscreen')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LiveSessionModal;
