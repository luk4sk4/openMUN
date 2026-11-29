import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search, UserX, Users } from 'lucide-react';
import { useConfirm } from '../../context/ConfirmContext';
import CountryFlag from '../common/CountryFlag';
import liveRoom from '../../services/liveRoom';
import './live.css';

const ORDEN_ROLES = ['chair', 'org', 'secretariat', 'staff', 'backroom', 'delegate'];

// Quién está ahora en la sala, según el servidor. Desconectar a alguien cierra su sesión en el
// servidor: tendrá que volver a entrar (y no puede hacerlo con una contraseña que ya cambió).
// Lo usan la Mesa («Sala en vivo → Conectados») y la Secretaría («Solicitudes → Conectados»).
export default function ConnectedPeersPanel({ peers = [], onKick, canKick = true }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const [filtro, setFiltro] = useState('');
  // Esta misma persona (su conexión): no se ofrece desconectarse a sí misma.
  const propio = liveRoom.socket?.id;

  const nombreRol = rol => t(`connection.roles.${rol}`, { defaultValue: rol });
  const nombre = peer => peer.country || nombreRol(peer.role);

  const visibles = useMemo(() => {
    const texto = filtro.trim().toLowerCase();
    return peers
      .filter(peer => !texto || nombre(peer).toLowerCase().includes(texto) || nombreRol(peer.role).toLowerCase().includes(texto))
      .sort((a, b) => (ORDEN_ROLES.indexOf(a.role) - ORDEN_ROLES.indexOf(b.role)) || nombre(a).localeCompare(nombre(b)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peers, filtro, t]);

  const desconectar = async peer => {
    const ok = await confirm({
      title: t('ui.disconnect'),
      message: t('liveRoom.kickConfirm', { v0: nombre(peer) }),
      confirmText: t('ui.disconnect'),
      cancelText: t('common.cancel'),
      type: 'danger'
    });
    if (ok) onKick?.(peer.peerId);
  };

  return (
    <div className="live-stack">
      <div className="live-section">
        <h4 className="live-section-title"><Users size={16} aria-hidden="true" />{t('liveRoom.connectedTitle', { count: peers.length })}</h4>
        <p className="live-help">{t('liveRoom.connectedHelp')}</p>
        {peers.length > 4 && (
          <label className="live-input-row">
            <Search size={15} aria-hidden="true" style={{ color: 'var(--muted-text)' }} />
            <input className="live-input" type="search" value={filtro} onChange={e => setFiltro(e.target.value)}
              placeholder={t('liveRoom.filterPlaceholder')} aria-label={t('liveRoom.filterPlaceholder')} />
          </label>
        )}
      </div>

      {peers.length === 0 ? (
        <div className="live-empty"><strong>{t('ui.noDevicesConnected')}</strong>{t('liveRoom.connectedEmpty')}</div>
      ) : (
        <ul className="live-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {visibles.map(peer => (
            <li key={peer.peerId} className="live-item" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="live-item-who">
                {peer.role === 'delegate' && peer.country && <CountryFlag nombre={peer.country} size="sm" />}
                <span>{nombre(peer)}</span>
                {peer.country && <span className="live-tag">{nombreRol(peer.role)}</span>}
                {peer.peerId === propio && <span className="live-tag" data-tone="accent">{t('liveRoom.you')}</span>}
              </span>
              {canKick && peer.peerId !== propio && (
                <button type="button" className="live-btn live-btn-small live-btn-danger" onClick={() => desconectar(peer)}>
                  <UserX size={14} aria-hidden="true" />{t('ui.disconnect')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
