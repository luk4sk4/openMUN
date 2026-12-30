import React from 'react';
import { useTranslation } from 'react-i18next';
import { Monitor, Globe } from 'lucide-react';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { useConfirm } from '../../context/ConfirmContext';
import conferenceService from '../../services/conferenceService';
import { luaxAccess } from '../../services/luaxAccess';
import { entradaDeMesa } from '../../services/luaxRealtime';

// Cómo trabaja esta Mesa, en dos formas:
//   Local: todo se queda en este navegador. No llega a nadie más.
//   Online: el comité está en el servidor de OpenMUN y lo ven delegaciones, Secretaría y otras
//     Mesas. Puede ser el comité de una conferencia o un comité sin conferencia (el servidor crea
//     para él una conferencia de un solo comité y este navegador guarda sus claves).

// Devuelve si es de una conferencia que ya existía y el texto que lo dice («Conferencia «X»», o
// «Conferencia propia» si se creó al pasar este comité a Online).
export function useTipoOnline() {
  const { t } = useTranslation();
  const { salaRapidaInfo, chairInRoom, roomId } = useLiveRoom();
  const activa = conferenceService.obtenerSesionActiva();
  // En Local, la conferencia que recuerda el navegador puede no ser la de este comité.
  const conConferencia = Boolean(activa?.id) && !salaRapidaInfo && (chairInRoom || !luaxAccess || entradaDeMesa(roomId) !== 'crear');
  const nombre = conConferencia ? (activa?.nombre || '') : '';
  const detalle = conConferencia
    ? (nombre ? t('liveRoom.withConferenceNamed', { name: nombre }) : t('liveRoom.withConference'))
    : t('liveRoom.ownConference');
  return { conConferencia, detalle };
}

export default function ModoTrabajoSwitch() {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { chairInRoom, connectionStatus, connectedPeers = [], enterRoomAsChair, leaveRoomAsChair, openLiveModal } = useLiveRoom();
  const { detalle } = useTipoOnline();
  const conectando = connectionStatus === 'connecting';

  const pasarAOnline = () => {
    if (chairInRoom || conectando) openLiveModal('SALA');
    else enterRoomAsChair({ alEmpezar: () => openLiveModal('SALA') });
  };

  const pasarALocal = async () => {
    if (!chairInRoom) return;
    const ok = await confirm({
      title: t('liveRoom.leaveTitle'),
      message: t('liveRoom.leaveConfirm'),
      confirmText: t('liveRoom.leave'),
      cancelText: t('common.cancel'),
      type: 'warning'
    });
    if (ok) leaveRoomAsChair();
  };

  const etiquetaOnline = conectando ? t('liveRoom.state.connecting') : t('liveRoom.online');
  const resumen = chairInRoom
    ? t('liveRoom.switchOnlineTooltip', { detail: detalle, count: connectedPeers.length })
    : t('liveRoom.switchLocalTooltip');

  return (
    <div className="dashboard-mode-switch" role="group" aria-label={t('liveRoom.switchLabel')} title={resumen}>
      <button type="button" className="dashboard-mode-option" aria-pressed={!chairInRoom && !conectando} onClick={pasarALocal}>
        <Monitor size={14} aria-hidden="true" /><span>{t('liveRoom.local')}</span>
      </button>
      <button type="button" className="dashboard-mode-option" aria-pressed={chairInRoom} onClick={pasarAOnline}
        aria-busy={conectando || undefined}>
        <Globe size={14} aria-hidden="true" /><span>{etiquetaOnline}</span>
        {chairInRoom && (
          <>
            <span className="dashboard-mode-detail">· {detalle}</span>
            <span className="dashboard-mode-count" aria-label={t('liveRoom.connectedCount', { count: connectedPeers.length })}>{connectedPeers.length}</span>
          </>
        )}
      </button>
    </div>
  );
}
