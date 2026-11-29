import React, { useEffect } from 'react';
import { X, Sliders } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLiveRoom } from '../../context/LiveRoomContext';
import RoomSettingsPanel from '../live/RoomSettingsPanel';
import '../live/live.css';

// Ajustes y permisos de la sala, para la Secretaría: los mismos que la Mesa ve en «Sala en vivo».
// Los guarda el servidor para todo el comité en cuanto se cambian.
const SecretariatSettingsModal = ({ isOpen, onClose, roomSettings: propSettings, updateRoomSettings: propUpdate }) => {
  const { t } = useTranslation();
  const liveRoom = useLiveRoom();
  const roomSettings = propSettings || liveRoom.roomSettings || {};
  const updateRoomSettings = propUpdate || liveRoom.updateRoomSettings;

  useEffect(() => {
    if (!isOpen) return undefined;
    const alPulsar = e => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div role="presentation" onClick={onClose} style={{
      position: 'fixed', inset: 0, zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '16px', backgroundColor: 'rgba(0, 0, 0, 0.6)'
    }}>
      <div role="dialog" aria-modal="true" aria-labelledby="secretariat-settings-modal-title" onClick={e => e.stopPropagation()} style={{
        width: '100%', maxWidth: '600px', maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden',
        backgroundColor: 'var(--panel-color)', color: 'var(--text-color)', border: '1px solid var(--border-color)',
        borderRadius: '10px', fontFamily: 'var(--font-family)'
      }}>
        <header style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '14px 16px',
          borderBottom: '1px solid var(--subborder-color)', background: 'var(--card-header-bg)'
        }}>
          <h3 id="secretariat-settings-modal-title" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px', fontSize: '1.02rem', fontWeight: 750 }}>
            <Sliders size={17} aria-hidden="true" style={{ color: 'var(--accent-color)' }} />{t('liveRoom.tabs.settings')}
          </h3>
          <button type="button" className="live-btn live-btn-small" onClick={onClose} aria-label={t('common.close')}><X size={16} aria-hidden="true" /></button>
        </header>
        <div style={{ padding: '16px', overflowY: 'auto', flex: 1 }} className="live-stack">
          <p className="live-help">{t('liveRoom.settingsLiveHelp')}</p>
          <RoomSettingsPanel roomSettings={roomSettings} onChange={updateRoomSettings} />
        </div>
        <footer style={{ padding: '12px 16px', borderTop: '1px solid var(--subborder-color)', display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="live-btn live-btn-primary" onClick={onClose}>{t('common.done')}</button>
        </footer>
      </div>
    </div>
  );
};

export default SecretariatSettingsModal;
