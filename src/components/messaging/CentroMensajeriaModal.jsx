import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  Globe,
  X,
  Radio,

  Layers,
  Shield,
  Users,
  Bell
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLiveRoom } from '../../context/LiveRoomContext';
import MensajeriaComite from './MensajeriaComite';
import MensajeriaConferencia from './MensajeriaConferencia';

const CentroMensajeriaModal = ({
  isOpen,
  onClose,
  isLight,
  initialTab = 'COMITE', // 'COMITE' | 'CONFERENCIA'
  currentRole = 'chair',
  currentComiteId,
  currentComiteNombre,
  conferenciaId,
  comites = []
}) => {
  const { t } = useTranslation();
  const liveRoom = useLiveRoom();

  const [activeTab, setActiveTab] = useState(initialTab);

  // Sincronizar tab inicial cuando se abre el modal
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Listener para cerrar con tecla Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isLiveActive = ['connected', 'reconnecting'].includes(liveRoom.connectionStatus);
  const effectiveRole = currentRole || liveRoom.role || 'chair';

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
        width: '1100px',
        maxWidth: '96vw',
        height: '88vh',
        maxHeight: '920px',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: '0 16px 36px rgba(0,0,0,0.4)',
        color: 'var(--text-color)',
        fontFamily: 'var(--font-family)',
        overflow: 'hidden'
      }}>
        {/* Cabecera del Centro de Mensajería */}
        <div className="openmun-work-dialog-header" style={{
          padding: '1rem 1.25rem',
          borderBottom: '1px solid var(--subborder-color)',
          backgroundColor: 'var(--card-header-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '40px',
              height: '40px',
              borderRadius: 'var(--border-radius, 6px)',
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--accent-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent-color)',
              transition: 'all 0.15s ease'
            }}>
              {activeTab === 'COMITE' ? <MessageSquare size={20} /> : <Globe size={20} />}
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', letterSpacing: '-0.01em' }}>
                  {t('ui.messagingAnnouncementsCenter')}
                </h3>
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  padding: '0.15rem 0.55rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  backgroundColor: isLiveActive ? 'var(--success-soft)' : 'var(--panel-color)',
                  color: isLiveActive ? 'var(--success-color)' : 'var(--muted-text)',
                  border: `1px solid ${isLiveActive ? 'var(--success-color)' : 'var(--border-color)'}`
                }}>
                  {isLiveActive ? t('ui.room2', { v0: liveRoom.roomId }) : t('ui.localOffline')}
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                {t('ui.internalRoomCommunicationsP2pWebsocketsAndOfficialConferenceNoticeboard')}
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
              justifyContent: 'center',
              transition: 'background 0.15s ease'
            }}
            title={t('ui.closeEsc')}
          >
            <X size={20} />
          </button>
        </div>

        {/* Barra de Navegación de Pestañas Principales */}
        <div style={{
          display: 'flex',
          borderBottom: '1px solid var(--subborder-color)',
          backgroundColor: 'var(--subnav-bg)',
          padding: '0.4rem 1.25rem',
          gap: '0.5rem'
        }}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'COMITE'}
            onClick={() => setActiveTab('COMITE')}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${activeTab === 'COMITE' ? 'var(--accent-color)' : 'transparent'}`,
              backgroundColor: activeTab === 'COMITE' ? 'var(--accent-soft)' : 'transparent',
              color: activeTab === 'COMITE' ? 'var(--accent-color)' : 'var(--muted-text)',
              fontWeight: activeTab === 'COMITE' ? '700' : '500',
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              transition: 'all 0.15s ease'
            }}
          >
            <MessageSquare size={16} />
            <span>{t('ui.committeeMessagingNotesPages')}</span>
            {liveRoom.unreadNotesCount > 0 && (
              <span style={{
                backgroundColor: 'var(--danger-color)',
                color: 'var(--btn-text)',
                fontSize: '0.66rem',
                fontWeight: '700',
                padding: '1px 6px',
                borderRadius: '100px',
                marginLeft: '4px',
                fontVariantNumeric: 'tabular-nums'
              }}>
                {liveRoom.unreadNotesCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'CONFERENCIA'}
            onClick={() => setActiveTab('CONFERENCIA')}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${activeTab === 'CONFERENCIA' ? 'var(--accent-color)' : 'transparent'}`,
              backgroundColor: activeTab === 'CONFERENCIA' ? 'var(--accent-soft)' : 'transparent',
              color: activeTab === 'CONFERENCIA' ? 'var(--accent-color)' : 'var(--muted-text)',
              fontWeight: activeTab === 'CONFERENCIA' ? '700' : '500',
              fontSize: '0.84rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              transition: 'all 0.15s ease'
            }}
          >
            <Globe size={16} />
            <span>{t('ui.conferenceAnnouncementsGlobalNetwork')}</span>
          </button>
        </div>

        {/* Cuerpo del Modal con scroll autónomo */}
        <div style={{
          padding: '1.25rem 1.5rem',
          overflowY: 'auto',
          flex: 1,
          display: 'flex',
          flexDirection: 'column'
        }}>
          {activeTab === 'COMITE' ? (
            <MensajeriaComite
              currentRole={effectiveRole}
              currentComiteId={currentComiteId}
              currentComiteNombre={currentComiteNombre}
              layout="split"
              showHeader={false}
            />
          ) : (
            <MensajeriaConferencia
              currentRole={effectiveRole}
              conferenciaId={conferenciaId}
              currentComiteId={currentComiteId}
              currentComiteNombre={currentComiteNombre}
              comites={comites}
              layout="split"
              showHeader={false}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default CentroMensajeriaModal;
