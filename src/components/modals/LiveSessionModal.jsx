import React, { useState, useEffect } from 'react';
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
  Sparkles,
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
import CountryFlag from '../common/CountryFlag';
import { useP2P } from '../../context/P2PContext';
import { useSession } from '../../context/SessionContext';
import MensajeriaComite from '../messaging/MensajeriaComite';

const LiveSessionModal = ({ isOpen, onClose, isLight }) => {
  const { t } = useTranslation();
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
    unreadNotesCount = 0
  } = useP2P();
  const { agregarEnmiendaResolucion } = useSession();
  const totalSolicitudes = (speakingRequests?.length || 0) + (enmiendasPropuestas?.length || 0);

  const [copiado, setCopiado] = useState(false);
  const [mostrarPassSecreto, setMostrarPassSecreto] = useState(false);
  const [mostrarPassBackroom, setMostrarPassBackroom] = useState(false);
  const [mostrarPassStaff, setMostrarPassStaff] = useState(false);
  const [tabActiva, setTabActiva] = useState('SALA'); // 'SALA' | 'AJUSTES' | 'CONEXIONES' | 'SOLICITUDES'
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
      <div style={{
        backgroundColor: 'var(--panel-color)',
        border: '1px solid var(--border-color)',
        borderRadius: '18px',
        width: '740px',
        maxWidth: '95vw',
        maxHeight: '92vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 30px 70px rgba(0,0,0,0.65)',
        color: 'var(--text-color)',
        fontFamily: 'Inter, system-ui, sans-serif',
        overflow: 'hidden'
      }}>
        {/* Modal Header */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: '1px solid var(--subborder-color)',
          backgroundColor: 'var(--card-header-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '12px',
              backgroundColor: isHostActive ? 'rgba(96, 115, 77, 0.16)' : 'color-mix(in srgb, var(--btn-bg) 16.0%, transparent)',
              border: `1px solid ${isHostActive ? '#60734D44' : 'color-mix(in srgb, var(--btn-bg) 26.67%, transparent)'}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: isHostActive ? 'var(--success-text)' : 'var(--info-text)'
            }}>
              <Radio size={22} className={isHostActive ? 'animate-pulse' : ''} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: '800', letterSpacing: '-0.01em' }}>
                  {t('liveSession.title', 'Sesión en Vivo P2P')} {t('liveSession.daisChair', '(Mesa / Chair)')}
                </h3>
                <span style={{
                  fontSize: '0.7rem',
                  fontWeight: '800',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '100px',
                  backgroundColor: isHostActive ? 'rgba(96, 115, 77, 0.2)' : 'rgba(113, 113, 122, 0.2)',
                  color: isHostActive ? 'var(--success-text)' : '#B9AA8D',
                  border: `1px solid ${isHostActive ? '#60734D44' : '#75645244'}`
                }}>
                  {isHostActive ? t('liveSession.onAir', 'En Directo') : t('liveSession.offline', 'Apagado')}
                </span>
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: '800',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  padding: '0.15rem 0.55rem',
                  borderRadius: '100px',
                  backgroundColor: 'rgba(157, 114, 54, 0.15)',
                  color: 'var(--warning-text)',
                  border: '1px solid rgba(157, 114, 54, 0.35)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}>
                  <Sparkles size={11} /> {t('liveSession.wipTag', 'En desarrollo / Work in Progress')}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                {isHostActive
                  ? `${t('liveSession.broadcastingRoom', 'Transmitiendo sala')} • ${connectedPeers.length} ${t('liveSession.connectedDevices', 'delegaciones y mesas conectadas')}`
                  : t('liveSession.configureToStart', 'Configura las opciones de la sala e inicia la transmisión P2P')}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--muted-text)',
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background 0.15s ease'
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
            onClick={() => setTabActiva('SALA')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: tabActiva === 'SALA' ? 'var(--btn-bg)' : 'transparent',
              color: tabActiva === 'SALA' ? 'var(--btn-text)' : 'var(--muted-text)',
              fontWeight: '700',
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
            onClick={() => setTabActiva('AJUSTES')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: tabActiva === 'AJUSTES' ? 'var(--btn-bg)' : 'transparent',
              color: tabActiva === 'AJUSTES' ? 'var(--btn-text)' : 'var(--muted-text)',
              fontWeight: '700',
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
            onClick={() => setTabActiva('CONEXIONES')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: tabActiva === 'CONEXIONES' ? 'var(--btn-bg)' : 'transparent',
              color: tabActiva === 'CONEXIONES' ? 'var(--btn-text)' : 'var(--muted-text)',
              fontWeight: '700',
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
            onClick={() => setTabActiva('SOLICITUDES')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: tabActiva === 'SOLICITUDES' ? 'var(--btn-bg)' : 'transparent',
              color: tabActiva === 'SOLICITUDES' ? 'var(--btn-text)' : 'var(--muted-text)',
              fontWeight: '700',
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
                backgroundColor: '#A13C32',
                boxShadow: '0 0 8px #A13C32'
              }} />
            )}
          </button>

          <button
            onClick={() => setTabActiva('NOTAS')}
            style={{
              padding: '0.5rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              backgroundColor: tabActiva === 'NOTAS' ? 'var(--btn-bg)' : 'transparent',
              color: tabActiva === 'NOTAS' ? 'var(--btn-text)' : 'var(--muted-text)',
              fontWeight: '700',
              fontSize: '0.82rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem',
              position: 'relative',
              transition: 'all 0.15s ease'
            }}
          >
            <Mail size={15} /> Notas & Pajes
            {unreadNotesCount > 0 && (
              <span style={{
                backgroundColor: tabActiva === 'NOTAS' ? '#F4F0E4' : '#A13C32',
                color: tabActiva === 'NOTAS' ? 'var(--info-text)' : '#F4F0E4',
                fontSize: '0.65rem',
                fontWeight: '800',
                padding: '0.1rem 0.45rem',
                borderRadius: '100px'
              }}>
                {unreadNotesCount}
              </span>
            )}
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* ═══════════════════════════════════════════════════════ */}
          {/* PESTAÑA 1: CONTROL DE SALA                              */}
          {/* ═══════════════════════════════════════════════════════ */}
          {tabActiva === 'SALA' && (
            <>
              {/* Card de Estado y Botón de Inicio */}
              <div style={{
                backgroundColor: isHostActive ? 'rgba(96, 115, 77, 0.08)' : 'var(--card-header-bg)',
                border: `1px solid ${isHostActive ? '#60734D44' : 'var(--subborder-color)'}`,
                borderRadius: '14px',
                padding: '1.25rem 1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                flexWrap: 'wrap'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{
                      width: '12px',
                      height: '12px',
                      borderRadius: '50%',
                      backgroundColor: isHostActive ? '#60734D' : '#66533D',
                      boxShadow: isHostActive ? '0 0 12px #60734D' : 'none'
                    }} />
                    <span style={{ fontWeight: '800', fontSize: '1.05rem' }}>
                      {isHostActive ? t('liveSession.p2pServerActive', 'Servidor P2P Activo y Emitiendo') : t('liveSession.p2pServerOff', 'Servidor P2P Desconectado')}
                    </span>
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: '800',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      padding: '0.15rem 0.5rem',
                      borderRadius: '100px',
                      backgroundColor: 'rgba(157, 114, 54, 0.15)',
                      color: 'var(--warning-text)',
                      border: '1px solid rgba(157, 114, 54, 0.35)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem'
                    }}>
                      <Sparkles size={11} /> {t('liveSession.wipTag', 'En desarrollo / Work in Progress')}
                    </span>
                  </div>
                  <p style={{ margin: '0.35rem 0 0 0', fontSize: '0.82rem', color: 'var(--muted-text)', maxWidth: '440px' }}>
                    {isHostActive
                      ? t('liveSession.joinByQR', 'Los delegados pueden unirse escaneando el código QR o introduciendo el código de sala.')
                      : t('liveSession.startServer', 'Inicia el servidor para permitir conexiones en tiempo real de delegados, secretaría y backroom.')}
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '0.6rem' }}>
                  {isHostActive ? (
                    <button
                      onClick={stopHosting}
                      style={{
                        backgroundColor: '#A13C32',
                        color: '#F4F0E4',
                        border: 'none',
                        borderRadius: '10px',
                        padding: '0.65rem 1.4rem',
                        fontWeight: '700',
                        fontSize: '0.88rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        boxShadow: '0 4px 14px rgba(161, 60, 50, 0.3)',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <Radio size={16} /> {t('liveSession.stopRoom', 'Detener Sala')}
                    </button>
                  ) : (
                    <button
                      disabled={isConnecting}
                      onClick={() => startHosting(roomId, secretPassword, backroomPassword, roomSettings, staffPassword)}
                      style={{
                        backgroundColor: 'var(--btn-bg)',
                        color: 'var(--btn-text)',
                        border: 'none',
                        borderRadius: '10px',
                        padding: '0.65rem 1.4rem',
                        fontWeight: '800',
                        fontSize: '0.88rem',
                        cursor: isConnecting ? 'wait' : 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        boxShadow: '0 4px 16px rgba(0,0,0,0.3)',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      <Radio size={16} /> {isConnecting ? t('liveSession.starting', 'Iniciando...') : t('liveSession.startRoom', 'Iniciar Sala P2P')}
                    </button>
                  )}
                </div>
              </div>

              {/* Bloque Informativo de Recursos de Servidor y Donaciones */}
              <div style={{
                backgroundColor: 'rgba(157, 114, 54, 0.06)',
                border: '1px solid rgba(157, 114, 54, 0.25)',
                borderRadius: '14px',
                padding: '1.1rem 1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
                  <div style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    backgroundColor: 'rgba(157, 114, 54, 0.16)',
                    border: '1px solid rgba(157, 114, 54, 0.35)',
                    color: 'var(--warning-text)',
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
                  borderTop: '1px solid rgba(157, 114, 54, 0.18)',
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
                        color: 'var(--warning-text)',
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
                      href="https://buymeacoffee.com"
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
                      border: '1px solid rgba(157, 114, 54, 0.2)',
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
                        <Heart size={16} color="var(--danger-text)" style={{ flexShrink: 0, marginTop: '2px' }} />
                        <span>{t('liveSession.donationP1', 'No estás obligado a donar nada. Creemos firmemente en el acceso gratuito a herramientas de calidad para la comunidad MUN.')}</span>
                      </div>

                      <div style={{
                        backgroundColor: 'rgba(225, 220, 201, 0.03)',
                        borderRadius: '8px',
                        padding: '0.75rem 0.85rem',
                        borderLeft: '3px solid var(--btn-bg)'
                      }}>
                        <strong style={{ color: 'var(--info-text)', display: 'block', marginBottom: '0.2rem' }}>
                          {t('liveSession.noOnlineUse', 'Uso sin sala online:')}
                        </strong>
                        {t('liveSession.donationP2', 'Si utilizas OpenMUN sin sala online, nos genera muy poco coste de mantenimiento. En ese caso, si te gusta la herramienta, con una donación voluntaria de 5€ o 10€ por todo el evento estaríamos más que agradecidos.')}
                      </div>

                      <div style={{
                        backgroundColor: 'rgba(225, 220, 201, 0.03)',
                        borderRadius: '8px',
                        padding: '0.75rem 0.85rem',
                        borderLeft: '3px solid #9D7236'
                      }}>
                        <strong style={{ color: 'var(--warning-text)', display: 'block', marginBottom: '0.2rem' }}>
                          {t('liveSession.donationP3', 'Ahora bien, el modo de "Sala online"...')}
                        </strong>
                        <p style={{ margin: '0 0 0.5rem 0' }}>
                          {t('liveSession.donationP4', 'Las funciones de sincronización en tiempo real entre chairs, delegados, backroom... sí nos cuestan dinero de infraestructura cada mes. Nos gustaría mantener esto abierto para todo el mundo, pero dependemos económicamente de los que puedan aportar su granito de arena para costearlo.')}
                        </p>
                        <p style={{ margin: 0, fontWeight: '700', color: 'var(--text-color)' }}>
                          {t('liveSession.donationP5', 'Si vas a utilizar estas funciones de servidor, calcula que con donar unos 5€ por cada 50 delegados (o por comité) cubres los gastos y nos haces muy felices.')}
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
              <div style={{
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
                        {t('liveSession.roomCode', 'Código de Sala')} (Peer ID)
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
                            color: 'var(--warning-text)',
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
                            border: `1px solid ${roomSettings?.privacyMode === 'hidden' && !revelarCodigoOculto ? 'rgba(157, 114, 54, 0.4)' : 'var(--subborder-color)'}`,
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
                            backgroundColor: copiado ? '#60734D' : 'var(--card-header-bg)',
                            border: '1px solid var(--subborder-color)',
                            color: copiado ? '#F4F0E4' : 'var(--text-color)',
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
                          title="Copiar enlace de invitación para delegados"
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
                      backgroundColor: 'color-mix(in srgb, var(--btn-bg) 8.0%, transparent)',
                      border: '1px dashed color-mix(in srgb, var(--btn-bg) 35.0%, transparent)',
                      borderRadius: '12px',
                      padding: '0.85rem 1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem'
                    }}>
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--text-color)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Layers size={15} color="var(--info-text)" /> {t('liveSession.localSecretariat', 'Secretaría Local')}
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
                          borderRadius: '8px',
                          padding: '0.45rem 0.8rem',
                          fontWeight: '700',
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          whiteSpace: 'nowrap',
                          boxShadow: '0 2px 8px color-mix(in srgb, var(--btn-bg) 30.0%, transparent)'
                        }}
                      >
                        <ExternalLink size={13} /> {t('liveSession.openLocal', 'Abrir')}
                      </button>
                    </div>

                    <div style={{
                      backgroundColor: 'rgba(96, 115, 77, 0.08)',
                      border: '1px dashed rgba(96, 115, 77, 0.35)',
                      borderRadius: '12px',
                      padding: '0.85rem 1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem'
                    }}>
                      <div>
                        <div style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--text-color)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Megaphone size={15} color="var(--success-text)" /> {t('liveSession.localStaff', 'Staff Local')}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                          {t('liveSession.localStaffDesc', 'Consola de logística y avisos oficiales')}
                        </div>
                      </div>
                      <button
                        onClick={handleOpenLocalStaff}
                        style={{
                          backgroundColor: '#60734D',
                          color: '#F4F0E4',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '0.45rem 0.8rem',
                          fontWeight: '700',
                          fontSize: '0.76rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          whiteSpace: 'nowrap',
                          boxShadow: '0 2px 8px rgba(96, 115, 77, 0.3)'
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
                    title="Haz clic para ver el código QR en pantalla completa"
                    style={{
                      backgroundColor: '#F4F0E4',
                      padding: '12px 14px 10px 14px',
                      borderRadius: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 10px 30px rgba(0,0,0,0.4)',
                      alignSelf: 'center',
                      cursor: 'pointer',
                      transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                      userSelect: 'none'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.transform = 'translateY(-3px) scale(1.03)';
                      e.currentTarget.style.boxShadow = '0 14px 35px color-mix(in srgb, var(--btn-bg) 40.0%, transparent)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.transform = 'translateY(0) scale(1)';
                      e.currentTarget.style.boxShadow = '0 10px 30px rgba(0,0,0,0.4)';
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
                      color: '#1F150C',
                      marginTop: '6px'
                    }}>
                      <Maximize2 size={12} color="var(--info-text)" />
                      <span>{t('liveSession.scanToJoin', 'Escanear para Unirse')}</span>
                    </div>
                    <span style={{ fontSize: '0.6rem', fontWeight: '600', color: '#66533D', marginTop: '1px' }}>
                      {t('liveSession.clickToEnlarge', '(Clic para ampliar)')}
                    </span>
                  </div>
                )}
              </div>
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
                borderRadius: '14px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                    <Shield size={18} color="var(--info-text)" /> {t('liveSession.privacyMode', 'Modo de Privacidad y Visualización')}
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
                      border: `1.5px solid ${roomSettings.privacyMode !== 'hidden' ? '#60734D' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.privacyMode !== 'hidden' ? 'rgba(96, 115, 77, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                      borderRadius: '10px',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.privacyMode !== 'hidden' ? 'var(--success-text)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Eye size={15} /> {t('liveSession.modeNormal', 'Modo Normal')}
                      </span>
                      {roomSettings.privacyMode !== 'hidden' && <CheckCircle2 size={16} color="var(--success-text)" />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.modeNormalDesc', 'Muestra el código en la barra superior, código de sala visible y código QR disponible para escanear.')}
                    </span>
                  </div>

                  {/* Opción 2: Modo Oculto */}
                  <div
                    onClick={() => updateRoomSettings({ privacyMode: 'hidden' })}
                    style={{
                      border: `1.5px solid ${roomSettings.privacyMode === 'hidden' ? '#9D7236' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.privacyMode === 'hidden' ? 'rgba(157, 114, 54, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                      borderRadius: '10px',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.privacyMode === 'hidden' ? 'var(--warning-text)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <EyeOff size={15} /> {t('liveSession.modeHidden', 'Modo Oculto')}
                      </span>
                      {roomSettings.privacyMode === 'hidden' && <CheckCircle2 size={16} color="var(--warning-text)" />}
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
                borderRadius: '14px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                    <Zap size={18} color="var(--info-text)" /> {t('liveSession.gslRequestMode', 'Modo de Solicitudes a la Lista de Oradores (GSL)')}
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
                      border: `1.5px solid ${roomSettings.speakerRequestMode === 'direct' ? '#60734D' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.speakerRequestMode === 'direct' ? 'rgba(96, 115, 77, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                      borderRadius: '10px',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.speakerRequestMode === 'direct' ? 'var(--success-text)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Zap size={14} /> {t('liveSession.requestModeDirect', 'Directas')}
                      </span>
                      {roomSettings.speakerRequestMode === 'direct' && <CheckCircle2 size={16} color="var(--success-text)" />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.requestModeDirectGslDesc', 'El delegado entra a la lista automáticamente sin que la Mesa deba aceptar.')}
                    </span>
                  </div>

                  {/* Opción 2: Requiere Aprobación */}
                  <div
                    onClick={() => updateRoomSettings({ speakerRequestMode: 'approval' })}
                    style={{
                      border: `1.5px solid ${roomSettings.speakerRequestMode === 'approval' ? '#9D7236' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.speakerRequestMode === 'approval' ? 'rgba(157, 114, 54, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                      borderRadius: '10px',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.speakerRequestMode === 'approval' ? 'var(--warning-text)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Hand size={14} /> {t('liveSession.requestModeApproval', 'Con Aprobación')}
                      </span>
                      {roomSettings.speakerRequestMode === 'approval' && <CheckCircle2 size={16} color="var(--warning-text)" />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      {t('liveSession.requestModeApprovalGslDesc', 'La solicitud va a la cola de pendientes y el Chair o Secretaría debe aprobarla.')}
                    </span>
                  </div>

                  {/* Opción 3: Deshabilitadas */}
                  <div
                    onClick={() => updateRoomSettings({ speakerRequestMode: 'disabled' })}
                    style={{
                      border: `1.5px solid ${roomSettings.speakerRequestMode === 'disabled' ? '#A13C32' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.speakerRequestMode === 'disabled' ? 'rgba(161, 60, 50, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                      borderRadius: '10px',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.speakerRequestMode === 'disabled' ? 'var(--danger-text)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Lock size={14} /> {t('liveSession.requestModeDisabled', 'Deshabilitadas')}
                      </span>
                      {roomSettings.speakerRequestMode === 'disabled' && <CheckCircle2 size={16} color="var(--danger-text)" />}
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
                borderRadius: '14px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                    <Clock size={18} color="var(--purple-text)" /> {t('liveSession.caucusRequestMode', 'Modo de Solicitudes a Debate')}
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
                      border: `1.5px solid ${roomSettings.caucusRequestMode === 'direct' ? '#60734D' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.caucusRequestMode === 'direct' ? 'rgba(96, 115, 77, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                      borderRadius: '10px',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.caucusRequestMode === 'direct' ? 'var(--success-text)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Zap size={14} /> Directas
                      </span>
                      {roomSettings.caucusRequestMode === 'direct' && <CheckCircle2 size={16} color="var(--success-text)" />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      Ingreso instantáneo a la cola del Caucus.
                    </span>
                  </div>

                  {/* Opción 2: Requiere Aprobación */}
                  <div
                    onClick={() => updateRoomSettings({ caucusRequestMode: 'approval' })}
                    style={{
                      border: `1.5px solid ${roomSettings.caucusRequestMode === 'approval' ? '#9D7236' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.caucusRequestMode === 'approval' ? 'rgba(157, 114, 54, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                      borderRadius: '10px',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.caucusRequestMode === 'approval' ? 'var(--warning-text)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Hand size={14} /> Con Aprobación
                      </span>
                      {roomSettings.caucusRequestMode === 'approval' && <CheckCircle2 size={16} color="var(--warning-text)" />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      La Mesa o Secretaría autoriza cada turno de Caucus.
                    </span>
                  </div>

                  {/* Opción 3: Deshabilitadas */}
                  <div
                    onClick={() => updateRoomSettings({ caucusRequestMode: 'disabled' })}
                    style={{
                      border: `1.5px solid ${roomSettings.caucusRequestMode === 'disabled' ? '#A13C32' : 'var(--subborder-color)'}`,
                      backgroundColor: roomSettings.caucusRequestMode === 'disabled' ? 'rgba(161, 60, 50, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                      borderRadius: '10px',
                      padding: '0.85rem',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: roomSettings.caucusRequestMode === 'disabled' ? 'var(--danger-text)' : 'var(--text-color)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Lock size={14} /> Deshabilitadas
                      </span>
                      {roomSettings.caucusRequestMode === 'disabled' && <CheckCircle2 size={16} color="var(--danger-text)" />}
                    </div>
                    <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', lineHeight: '1.3' }}>
                      Peticiones de orador bloqueadas durante el Caucus.
                    </span>
                  </div>
                </div>
              </div>

              {/* Sección 3: Permisos de Acciones y Notas */}
              <div style={{
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--subborder-color)',
                borderRadius: '14px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                  <Shield size={18} color="var(--success-text)" /> {t('liveSession.delegatePermissions', 'Permisos y Capacidades de Delegados')}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                  {/* Toggle Notas entre Delegados */}
                  <div style={{
                    backgroundColor: 'rgba(225, 220, 201, 0.03)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '10px',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Mail size={15} /> Notas entre Delegaciones
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>Permite pajes privados entre delegados</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roomSettings.allowDelegateNotes}
                      onChange={e => updateRoomSettings({ allowDelegateNotes: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--success-text)' }}
                    />
                  </div>

                  {/* Toggle Notas a la Mesa */}
                  <div style={{
                    backgroundColor: 'rgba(225, 220, 201, 0.03)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '10px',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Landmark size={15} /> Notas a la Mesa (Chair)
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>Permite mensajes directos a la Mesa</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roomSettings.allowChairNotes}
                      onChange={e => updateRoomSettings({ allowChairNotes: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--success-text)' }}
                    />
                  </div>

                  {/* Toggle Proponer Mociones */}
                  <div style={{
                    backgroundColor: 'rgba(225, 220, 201, 0.03)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '10px',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <FileText size={15} /> Proponer Mociones y Puntos
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>Permite formular mociones desde su panel</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roomSettings.allowMotions}
                      onChange={e => updateRoomSettings({ allowMotions: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--success-text)' }}
                    />
                  </div>

                  {/* Toggle Votación en Vivo */}
                  <div style={{
                    backgroundColor: 'rgba(225, 220, 201, 0.03)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '10px',
                    padding: '0.75rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <div>
                      <div style={{ fontSize: '0.82rem', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Vote size={15} /> Votación Telemática en Vivo
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>Permite emitir voto en votaciones activas</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={roomSettings.allowLiveVoting}
                      onChange={e => updateRoomSettings({ allowLiveVoting: e.target.checked })}
                      style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: 'var(--success-text)' }}
                    />
                  </div>
                </div>
              </div>

              {/* Sección 4: Contraseñas de Acceso Especial */}
              <div style={{
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--subborder-color)',
                borderRadius: '14px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '800', fontSize: '0.95rem' }}>
                  <Key size={18} color="var(--warning-text)" /> {t('liveSession.accessPasswords', 'Contraseñas de Secretaría, Staff y Backroom')}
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
                            backgroundColor: 'rgba(225, 220, 201, 0.04)',
                            border: '1px solid var(--subborder-color)',
                            borderRadius: '8px',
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
                          backgroundColor: 'rgba(225, 220, 201, 0.05)',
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
                            backgroundColor: 'rgba(225, 220, 201, 0.04)',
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
                          backgroundColor: 'rgba(225, 220, 201, 0.05)',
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
                            backgroundColor: 'rgba(225, 220, 201, 0.04)',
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
                          backgroundColor: 'rgba(225, 220, 201, 0.05)',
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
                          backgroundColor: '#60734D',
                          boxShadow: '0 0 6px #60734D'
                        }} />
                        <div>
                          <div style={{ fontWeight: '800', fontSize: '0.9rem' }}>
                            {peer.country || 'Sin Nombre'}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>
                            Peer ID: {peer.peerId.substring(0, 10)}... • Rol: {peer.role}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{
                          fontSize: '0.7rem',
                          fontWeight: '700',
                          padding: '0.2rem 0.55rem',
                          borderRadius: '6px',
                          backgroundColor: peer.role === 'secretariat' ? 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)' : (peer.role === 'backroom' ? 'rgba(65, 45, 21, 0.15)' : 'rgba(96, 115, 77, 0.15)'),
                          color: peer.role === 'secretariat' ? 'var(--info-text)' : (peer.role === 'backroom' ? 'var(--orange-text)' : 'var(--success-text)')
                        }}>
                          {peer.role?.toUpperCase()}
                        </span>

                        <button
                          onClick={() => {
                            if (confirm(`¿Deseas desconectar a ${peer.country || peer.peerId}?`)) {
                              kickPeer(peer.peerId);
                            }
                          }}
                          style={{
                            backgroundColor: 'rgba(161, 60, 50, 0.1)',
                            border: '1px solid rgba(161, 60, 50, 0.3)',
                            color: 'var(--danger-text)',
                            borderRadius: '6px',
                            padding: '0.35rem 0.65rem',
                            fontSize: '0.72rem',
                            fontWeight: '700',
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
                  backgroundColor: 'color-mix(in srgb, var(--btn-bg) 8.0%, transparent)',
                  border: '1.5px solid color-mix(in srgb, var(--btn-bg) 40.0%, transparent)',
                  borderRadius: '14px',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.85rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <FileText size={18} color="var(--info-text)" />
                    <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800', color: 'var(--info-text)' }}>
                      Propuestas de Enmienda ({enmiendasPropuestas.length})
                    </h4>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {enmiendasPropuestas.map(prop => (
                      <div
                        key={prop.id}
                        style={{
                          backgroundColor: 'var(--card-header-bg)',
                          border: '1px solid var(--subborder-color)',
                          borderRadius: '10px',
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
                              fontWeight: '800',
                              padding: '0.15rem 0.45rem',
                              borderRadius: '4px',
                              backgroundColor: 'color-mix(in srgb, var(--btn-bg) 20.0%, transparent)',
                              color: 'var(--info-text)'
                            }}>
                              {prop.tipoEnmienda?.toUpperCase() || 'ENMIENDA'}
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <button
                              onClick={() => {
                                if (agregarEnmiendaResolucion) {
                                  agregarEnmiendaResolucion({
                                    articuloId: prop.articuloId,
                                    tipo: prop.tipoEnmienda,
                                    proponente: prop.paisProponente,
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
                                backgroundColor: '#60734D',
                                color: '#F4F0E4',
                                border: 'none',
                                borderRadius: '6px',
                                padding: '0.35rem 0.75rem',
                                fontSize: '0.75rem',
                                fontWeight: '800',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                            >
                              <Check size={13} /> Incorporar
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
                                borderRadius: '6px',
                                padding: '0.35rem 0.65rem',
                                fontSize: '0.75rem',
                                fontWeight: '700',
                                cursor: 'pointer'
                              }}
                            >
                              Descartar
                            </button>
                          </div>
                        </div>

                        {prop.textoPropuesto && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--success-text)', backgroundColor: 'rgba(96, 115, 77, 0.08)', padding: '0.4rem 0.6rem', borderRadius: '6px' }}>
                            <strong>Propuesto:</strong> {prop.textoPropuesto}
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
                  borderRadius: '12px',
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
                        borderRadius: '12px',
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
                            fontWeight: '800',
                            padding: '0.15rem 0.5rem',
                            borderRadius: '4px',
                            backgroundColor: req.speechType === 'GSL' ? 'color-mix(in srgb, var(--btn-bg) 20.0%, transparent)' : (req.speechType === 'CAUCUS' ? 'color-mix(in srgb, var(--accent-color) 20.0%, transparent)' : (req.speechType === 'POINT' ? 'rgba(157, 114, 54, 0.2)' : 'rgba(157, 114, 54, 0.2)')),
                            color: req.speechType === 'GSL' ? 'var(--info-text)' : (req.speechType === 'CAUCUS' ? 'var(--purple-text)' : (req.speechType === 'POINT' ? 'var(--warning-text)' : 'var(--warning-text)'))
                          }}>
                            {req.speechType === 'GSL' ? 'Lista GSL' : (req.speechType === 'CAUCUS' ? 'Debate' : (req.speechType === 'POINT' ? 'Punto Parlamentario (POI)' : (req.details?.tipo === 'Caucus Moderado' ? 'Debate' : (req.details?.tipo || 'Moción'))))}
                          </span>
                          <span style={{ fontWeight: '800', fontSize: '0.95rem' }}>
                            {req.country}
                          </span>
                        </div>

                        {req.details?.tipo && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '4px' }}>
                            Tipo: <strong>{req.details.tipo}</strong> {req.details.tema ? `• Motivo/Tema: ${req.details.tema}` : ''}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <button
                          onClick={() => approveSpeakingRequest(req)}
                          style={{
                            backgroundColor: '#60734D',
                            color: '#F4F0E4',
                            border: 'none',
                            borderRadius: '8px',
                            padding: '0.45rem 0.95rem',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            boxShadow: '0 2px 8px rgba(96, 115, 77, 0.3)'
                          }}
                        >
                          <Check size={14} /> Aceptar
                        </button>

                        <button
                          onClick={() => rejectSpeakingRequest(req.id)}
                          style={{
                            backgroundColor: 'rgba(161, 60, 50, 0.1)',
                            border: '1px solid rgba(161, 60, 50, 0.3)',
                            color: 'var(--danger-text)',
                            borderRadius: '8px',
                            padding: '0.45rem 0.85rem',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            cursor: 'pointer'
                          }}
                        >
                          Rechazar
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
            backgroundColor: 'color-mix(in srgb, var(--panel-color) 95.0%, transparent)',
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
            aria-label="Cerrar pantalla completa"
            title="Cerrar (Esc)"
            style={{
              position: 'absolute',
              top: '24px',
              right: '28px',
              backgroundColor: 'rgba(225, 220, 201, 0.08)',
              border: '1px solid rgba(225, 220, 201, 0.18)',
              color: '#F4F0E4',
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
              e.currentTarget.style.backgroundColor = 'rgba(161, 60, 50, 0.25)';
              e.currentTarget.style.borderColor = 'rgba(161, 60, 50, 0.5)';
              e.currentTarget.style.transform = 'scale(1.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(225, 220, 201, 0.08)';
              e.currentTarget.style.borderColor = 'rgba(225, 220, 201, 0.18)';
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
              color: '#F4F0E4'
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
                backgroundColor: 'color-mix(in srgb, var(--btn-bg) 18.0%, transparent)',
                border: '1px solid color-mix(in srgb, var(--btn-bg) 35.0%, transparent)',
                color: 'var(--info-text)',
                fontSize: '0.85rem',
                fontWeight: '700',
                letterSpacing: '0.04em'
              }}>
                <Radio size={16} color="var(--info-text)" />
                SESIÓN EN DIRECTO OPENMUN
              </div>

              <h2 style={{
                fontSize: '2rem',
                fontWeight: '800',
                margin: '0.35rem 0 0 0',
                color: '#F4F0E4',
                letterSpacing: '-0.02em'
              }}>
                Escanear para Unirse
              </h2>

              <p style={{
                fontSize: '0.95rem',
                color: '#B9AA8D',
                margin: 0,
                maxWidth: '440px',
                lineHeight: 1.45
              }}>
                Apunta con la cámara de tu teléfono móvil o tablet al código QR para conectar inmediatamente con la sala.
              </p>
            </div>

            {/* Contenedor blanco con el QR grande de alta definición */}
            <div style={{
              backgroundColor: '#F4F0E4',
              padding: '24px',
              borderRadius: '24px',
              boxShadow: '0 25px 70px rgba(0, 0, 0, 0.7), 0 0 50px color-mix(in srgb, var(--btn-bg) 25.0%, transparent)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              border: '4px solid rgba(225, 220, 201, 0.95)',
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
                backgroundColor: 'rgba(225, 220, 201, 0.08)',
                border: '1px solid rgba(225, 220, 201, 0.16)',
                padding: '0.65rem 1.4rem',
                borderRadius: '14px',
                backdropFilter: 'blur(8px)'
              }}>
                <span style={{ fontSize: '0.88rem', color: '#B9AA8D', fontWeight: '600' }}>
                  Código de Sala:
                </span>
                <span style={{
                  fontSize: '1.25rem',
                  fontWeight: '800',
                  letterSpacing: '0.12em',
                  fontFamily: 'monospace',
                  color: 'var(--info-text)'
                }}>
                  {roomId}
                </span>
              </div>

              <div style={{ display: 'flex', gap: '0.85rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  onClick={handleCopyLink}
                  style={{
                    backgroundColor: copiado ? '#60734D' : 'var(--btn-bg)',
                    color: 'var(--btn-text)',
                    border: 'none',
                    borderRadius: '12px',
                    padding: '0.65rem 1.25rem',
                    fontWeight: '700',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    transition: 'all 0.2s ease',
                    boxShadow: '0 4px 16px color-mix(in srgb, var(--btn-bg) 40.0%, transparent)'
                  }}
                >
                  {copiado ? <Check size={16} /> : <Copy size={16} />}
                  {copiado ? '¡Enlace Copiado!' : 'Copiar Enlace Directo'}
                </button>

                <button
                  onClick={() => setMostrarQRFullscreen(false)}
                  style={{
                    backgroundColor: 'rgba(225, 220, 201, 0.1)',
                    color: '#F4F0E4',
                    border: '1px solid rgba(225, 220, 201, 0.2)',
                    borderRadius: '12px',
                    padding: '0.65rem 1.25rem',
                    fontWeight: '600',
                    fontSize: '0.88rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <X size={16} /> Salir de Pantalla Completa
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
