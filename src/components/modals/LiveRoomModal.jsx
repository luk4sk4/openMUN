import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import {
  X, Radio, Copy, Check, Users, Key, Sliders, MessageSquare, LogIn, LogOut, Eye, EyeOff, RefreshCw,
  ExternalLink, Maximize2, Heart, ChevronDown, ChevronUp, AlertTriangle
} from 'lucide-react';
import { useLiveRoom, generarPassword } from '../../context/LiveRoomContext';
import { useConfirm } from '../../context/ConfirmContext';
import ClavesSalaRapida from './ClavesSalaRapida';
import { useTipoOnline } from '../dashboard/ModoTrabajoSwitch';
import RoomSettingsPanel from '../live/RoomSettingsPanel';
import ConnectedPeersPanel from '../live/ConnectedPeersPanel';
import RequestsPanel from '../live/RequestsPanel';
import '../live/live.css';
import { useDialog } from '../../hooks/useDialog';
import { abrirMesaPrivada } from '../../services/canalLocal';

// Enlace para entrar: la dirección pública si se configuró (VITE_PUBLIC_APP_URL), para no mostrar
// direcciones locales en un proyector; si no, esta misma.
const baseCompartible = () => {
  const publica = import.meta.env?.VITE_PUBLIC_APP_URL;
  if (publica) return publica.replace(/\/$/, '');
  return `${window.location.origin}${window.location.pathname}`.replace(/\/$/, '');
};

// «Online» de la Mesa.
//
// La Mesa trabaja en Local (solo en este navegador) u Online. Online, el comité está en el servidor
// de OpenMUN, que lo guarda y aplica cada cambio para todos; puede ser el de una conferencia o uno
// sin conferencia. Desde aquí la Mesa pasa a Online o a Local, comparte el código, ajusta permisos,
// ve quién está conectado y atiende las solicitudes. Pasar a Local no cierra el comité online: las
// delegaciones y las demás Mesas siguen dentro.
export default function LiveRoomModal({ isOpen, onClose, initialTab }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const {
    connectionStatus, chairInRoom, error, roomId, roomSettings, updateRoomSettings,
    connectedPeers = [], kick, speakingRequests = [], enmiendasPropuestas = [], liveModalTab,
    enterRoomAsChair, leaveRoomAsChair, faltaPinMesa, entrarConPinDeMesa, salaRapidaInfo,
    secretPassword, setSecretPassword, staffPassword, setStaffPassword, backroomPassword, setBackroomPassword,
    passwordsAjenas = [], aplicarPasswordsRoles
  } = useLiveRoom();

  const [tab, setTab] = useState(initialTab || liveModalTab || 'SALA');
  const [copiado, setCopiado] = useState(false);
  const [revelar, setRevelar] = useState(false);
  const [proyectar, setProyectar] = useState(false);
  const [verPasswords, setVerPasswords] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [verDonacion, setVerDonacion] = useState(false);
  const { conConferencia, detalle } = useTipoOnline();

  useEffect(() => {
    if (isOpen) setTab(initialTab || liveModalTab || 'SALA');
  }, [isOpen, initialTab, liveModalTab]);

  const dialogRef = useDialog(isOpen, onClose);
  const proyeccionRef = useDialog(Boolean(isOpen && proyectar && roomId), () => setProyectar(false));

  if (!isOpen) return null;

  const estado = chairInRoom ? connectionStatus : (connectionStatus === 'connecting' || connectionStatus === 'error' ? connectionStatus : 'disconnected');
  const oculto = roomSettings?.privacyMode === 'hidden';
  const enlace = `${baseCompartible()}/?room=${encodeURIComponent(roomId || '')}`;
  const totalSolicitudes = speakingRequests.length + enmiendasPropuestas.length;
  const nombresRol = { secretariat: t('connection.roles.secretariat'), staff: t('connection.roles.staff'), backroom: t('connection.roles.backroom') };

  const copiarEnlace = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch { /* sin portapapeles: el enlace sigue a la vista */ }
  };

  const salir = async () => {
    const ok = await confirm({
      title: t('liveRoom.leaveTitle'),
      message: t('liveRoom.leaveConfirm'),
      confirmText: t('liveRoom.leave'),
      cancelText: t('common.cancel'),
      type: 'warning'
    });
    if (ok) leaveRoomAsChair();
  };

  const abrirPestana = rol => window.open(`${window.location.origin}${window.location.pathname}?mode=${rol}&local=true`, '_blank', 'noopener');

  const abrirPanelOrganizacion = () => {
    onClose?.();
    window.dispatchEvent(new CustomEvent('openmun_navigate_view', {
      detail: { view: 'conference', confId: salaRapidaInfo?.conferenceId, mode: 'admin' }
    }));
  };

  const aplicar = async () => {
    setAplicando(true);
    await aplicarPasswordsRoles();
    setAplicando(false);
  };

  const pestañas = [
    { id: 'SALA', icon: Radio, label: t('liveRoom.tabs.room') },
    { id: 'AJUSTES', icon: Sliders, label: t('liveRoom.tabs.settings') },
    { id: 'CONEXIONES', icon: Users, label: t('liveRoom.tabs.connected'), count: chairInRoom ? connectedPeers.length : null, neutral: true },
    { id: 'SOLICITUDES', icon: MessageSquare, label: t('liveRoom.tabs.requests'), count: totalSolicitudes }
  ];

  const campoPassword = (rol, valor, cambiar) => (
    <div className="live-field" key={rol}>
      <label className="live-label" htmlFor={`live-pass-${rol}`}>{nombresRol[rol]}</label>
      <div className="live-input-row">
        <input id={`live-pass-${rol}`} className="live-input live-mono" type={verPasswords ? 'text' : 'password'}
          value={valor} onChange={e => cambiar(e.target.value.trim())} autoComplete="off" spellCheck={false} />
        <button type="button" className="live-btn live-btn-small" onClick={() => cambiar(generarPassword())}
          title={t('liveSession.generateRandomPassword')} aria-label={`${t('liveSession.generateRandomPassword')}: ${nombresRol[rol]}`}>
          <RefreshCw size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );

  return (
    <div role="presentation" onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '16px', backgroundColor: 'rgba(0, 0, 0, 0.6)'
    }}>
      <div ref={dialogRef} className="openmun-mobile-work-dialog" role="dialog" aria-modal="true" aria-labelledby="live-room-title"
        onClick={e => e.stopPropagation()} style={{
          width: '760px', maxWidth: '100%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', overflow: 'hidden',
          backgroundColor: 'var(--panel-color)', color: 'var(--text-color)', border: '1px solid var(--border-color)',
          borderRadius: '10px', fontFamily: 'var(--font-family)'
        }}>
        <header className="openmun-work-dialog-header" style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '14px 16px',
          borderBottom: '1px solid var(--subborder-color)', background: 'var(--card-header-bg)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flexWrap: 'wrap' }}>
            <Radio size={18} aria-hidden="true" style={{ color: 'var(--accent-color)' }} />
            <h3 id="live-room-title" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 750 }}>{t('liveRoom.title')}</h3>
            <span className="live-badge" data-state={estado}>{t(`liveRoom.state.${estado}`)}</span>
          </div>
          <button type="button" className="live-btn live-btn-small" onClick={onClose} aria-label={t('ui.closeModal')}><X size={16} aria-hidden="true" /></button>
        </header>

        <nav className="live-tabs" role="tablist" aria-label={t('liveRoom.title')}>
          {pestañas.map(({ id, icon: Icono, label, count, neutral }) => (
            <button key={id} type="button" role="tab" className="live-tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              <Icono size={15} aria-hidden="true" />{label}
              {count > 0 && (neutral ? <span className="live-tag">{count}</span> : <span className="live-count">{count}</span>)}
            </button>
          ))}
        </nav>

        <div style={{ padding: '16px', overflowY: 'auto', flex: 1 }}>
          {tab === 'SALA' && (
            <div className="live-stack">
              <div className="live-status" data-state={estado}>
                <div className="live-status-text">
                  <p className="live-status-title">
                    {chairInRoom ? t('liveRoom.inRoomTitle', { detail: detalle }) : t('liveRoom.outTitle')}
                  </p>
                  <p className="live-help">
                    {estado === 'reconnecting' ? t('connection.reconnectingChair')
                      : chairInRoom ? t('liveRoom.inRoomHelp', { count: connectedPeers.length })
                        : conConferencia || salaRapidaInfo ? t('liveRoom.outHelp', { detail: detalle }) : t('liveRoom.outHelpQuickRoom')}
                  </p>
                  {estado === 'error' && error && <p className="live-help" role="alert" style={{ color: 'var(--danger-color)' }}>{error}</p>}
                </div>
                {chairInRoom ? (
                  <button type="button" className="live-btn" onClick={salir}><LogOut size={15} aria-hidden="true" />{t('liveRoom.leave')}</button>
                ) : faltaPinMesa ? (
                  <button type="button" className="live-btn live-btn-primary" onClick={entrarConPinDeMesa}>
                    <Key size={15} aria-hidden="true" />{t('liveRoom.enterWithPin')}
                  </button>
                ) : (
                  <button type="button" className="live-btn live-btn-primary" onClick={() => enterRoomAsChair()} disabled={connectionStatus === 'connecting'}>
                    <LogIn size={15} aria-hidden="true" />{connectionStatus === 'connecting' ? t('ui.connecting') : t('liveRoom.enter')}
                  </button>
                )}
              </div>

              {chairInRoom && roomId && (
                <section className="live-section" aria-labelledby="live-invite-title">
                  <h4 id="live-invite-title" className="live-section-title"><Users size={16} aria-hidden="true" />{t('liveRoom.inviteTitle')}</h4>
                  <div className="live-invite">
                    <div className="live-stack" style={{ gap: '8px' }}>
                      <span className="live-label">{t('liveSession.roomCode')}</span>
                      {oculto && !revelar ? (
                        <button type="button" className="live-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setRevelar(true)}>
                          <Eye size={15} aria-hidden="true" />{t('liveSession.clickToReveal', 'Mostrar código')}
                        </button>
                      ) : (
                        <div className="live-actions">
                          <span className="live-code">{roomId}</span>
                          {oculto && <button type="button" className="live-btn live-btn-small" onClick={() => setRevelar(false)}><EyeOff size={13} aria-hidden="true" />{t('liveSession.clickToHide', 'Ocultar código')}</button>}
                        </div>
                      )}
                      <p className="live-help">{t('liveRoom.inviteHelp')}</p>
                      <div className="live-actions">
                        <button type="button" className="live-btn" onClick={copiarEnlace}>
                          {copiado ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                          {copiado ? t('common.copied') : t('liveSession.copyLink')}
                        </button>
                        {!oculto && (
                          <button type="button" className="live-btn" onClick={() => setProyectar(true)}>
                            <Maximize2 size={15} aria-hidden="true" />{t('liveRoom.projectQr')}
                          </button>
                        )}
                      </div>
                    </div>
                    {!oculto && (
                      <button type="button" className="live-qr" onClick={() => setProyectar(true)} aria-label={t('ui.clickToViewTheQrCodeInFullScreen')}>
                        <QRCodeSVG value={enlace} size={124} level="M" />
                        {t('liveSession.scanToJoin')}
                      </button>
                    )}
                  </div>
                </section>
              )}

              {salaRapidaInfo && <ClavesSalaRapida info={salaRapidaInfo} onAbrirOrganizacion={abrirPanelOrganizacion} />}

              <section className="live-section" aria-labelledby="live-private-title">
                <h4 id="live-private-title" className="live-section-title"><ExternalLink size={16} aria-hidden="true" />{t('mesaPrivada.open')}</h4>
                <p className="live-help">{t('mesaPrivada.openHelp')}</p>
                <div className="live-actions">
                  <button type="button" className="live-btn" onClick={abrirMesaPrivada}><ExternalLink size={15} aria-hidden="true" />{t('liveRoom.openAs', { v0: t('mesaPrivada.open') })}</button>
                </div>
                {chairInRoom && roomId && (!oculto || revelar) && (
                  <div className="live-invite">
                    <div className="live-stack" style={{ gap: '8px' }}>
                      <span className="live-label">{t('mesaPrivada.onDevice')}</span>
                      <p className="live-help">{t('mesaPrivada.onDeviceHelp')}</p>
                      <div className="live-actions">
                        <button type="button" className="live-btn" onClick={() => { setTab('AJUSTES'); setVerPasswords(true); }}>
                          <Key size={15} aria-hidden="true" />{t('mesaPrivada.showPassword')}
                        </button>
                      </div>
                    </div>
                    <div className="live-qr" style={{ cursor: 'default' }}><QRCodeSVG value={`${enlace}&role=secretariat`} size={124} level="M" title={t('mesaPrivada.onDevice')} /></div>
                  </div>
                )}
              </section>

              {chairInRoom && (
                <section className="live-section" aria-labelledby="live-tabs-title">
                  <h4 id="live-tabs-title" className="live-section-title"><ExternalLink size={16} aria-hidden="true" />{t('liveRoom.otherTabTitle')}</h4>
                  <p className="live-help">{t('liveRoom.otherTabHelp')}</p>
                  <div className="live-actions">
                    <button type="button" className="live-btn" disabled={passwordsAjenas.includes('staff')} onClick={() => abrirPestana('staff')}
                      title={passwordsAjenas.includes('staff') ? t('liveRoom.otherTabBlocked') : undefined}>
                      <ExternalLink size={15} aria-hidden="true" />{t('liveRoom.openAs', { v0: nombresRol.staff })}
                    </button>
                  </div>
                </section>
              )}

              <section className="live-section">
                <button type="button" className="live-btn" style={{ alignSelf: 'flex-start' }} aria-expanded={verDonacion} onClick={() => setVerDonacion(v => !v)}>
                  <Heart size={15} aria-hidden="true" />{t('liveRoom.costTitle')}{verDonacion ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                </button>
                {verDonacion && (
                  <div className="live-stack" style={{ gap: '8px' }}>
                    <p className="live-help">{t('liveSession.serverResourceNotice')}</p>
                    <p className="live-help">{t('liveSession.donationP1')}</p>
                    <p className="live-help">{t('liveSession.donationP4')}</p>
                    <p className="live-help">{t('liveSession.donationP5')}</p>
                    <p className="live-help">{t('liveSession.donationP6')}</p>
                    <a className="live-btn" style={{ alignSelf: 'flex-start', textDecoration: 'none' }} href="https://buymeacoffee.com/openmun" target="_blank" rel="noopener noreferrer">
                      <Heart size={15} aria-hidden="true" />{t('liveSession.donateButton')}
                    </a>
                  </div>
                )}
              </section>
            </div>
          )}

          {tab === 'AJUSTES' && (
            <div className="live-stack">
              <p className="live-help">{chairInRoom ? t('liveRoom.settingsLiveHelp') : t('liveRoom.settingsOfflineHelp')}</p>
              <RoomSettingsPanel roomSettings={roomSettings} onChange={updateRoomSettings} />
              <section className="live-section" aria-labelledby="live-pass-title">
                <h4 id="live-pass-title" className="live-section-title"><Key size={16} aria-hidden="true" />{t('liveSession.accessPasswords')}</h4>
                <p className="live-help">{t('liveRoom.passwordsHelp')}</p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
                  {campoPassword('secretariat', secretPassword, setSecretPassword)}
                  {campoPassword('staff', staffPassword, setStaffPassword)}
                  {campoPassword('backroom', backroomPassword, setBackroomPassword)}
                </div>
                {passwordsAjenas.length > 0 && (
                  <p className="live-help" role="status" style={{ display: 'flex', gap: '6px', color: 'var(--warning-color)' }}>
                    <AlertTriangle size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                    {t('liveSession.passwordsKept', { v0: passwordsAjenas.map(rol => nombresRol[rol] || rol).join(', ') })}
                  </p>
                )}
                <div className="live-actions">
                  <button type="button" className="live-btn" onClick={() => setVerPasswords(v => !v)} aria-pressed={verPasswords}>
                    {verPasswords ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
                    {verPasswords ? t('liveRoom.hidePasswords') : t('liveRoom.showPasswords')}
                  </button>
                  {chairInRoom && (
                    <button type="button" className="live-btn live-btn-primary" onClick={aplicar} disabled={aplicando}>
                      <Key size={15} aria-hidden="true" />{t('liveSession.applyPasswords')}
                    </button>
                  )}
                </div>
              </section>
            </div>
          )}

          {tab === 'CONEXIONES' && (chairInRoom
            ? <ConnectedPeersPanel peers={connectedPeers} onKick={kick} />
            : <div className="live-empty"><strong>{t('liveRoom.outTitle')}</strong>{t('liveRoom.connectedNeedsRoom')}</div>)}

          {tab === 'SOLICITUDES' && <RequestsPanel />}
        </div>
      </div>

      {proyectar && roomId && (
        <div ref={proyeccionRef} className="live-projection" role="dialog" aria-modal="true" aria-label={t('liveRoom.projectQr')} onClick={e => e.stopPropagation()}>
          <button type="button" className="live-btn live-projection-close" onClick={() => setProyectar(false)}>
            <X size={16} aria-hidden="true" />{t('ui.closeEsc')}
          </button>
          <h2 style={{ margin: 0 }}>{t('liveRoom.projectionTitle')}</h2>
          <div className="live-projection-qr"><QRCodeSVG value={enlace} size={320} level="M" /></div>
          <span className="live-label">{t('liveSession.roomCode')}</span>
          <span className="live-code">{roomId}</span>
          <p className="live-help" style={{ fontSize: '1rem' }}>{t('ui.pointYourPhoneOrTabletCameraAtTheQrCode')}</p>
        </div>
      )}
    </div>
  );
}
