import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X, Hand } from 'lucide-react';
import { useLiveRoom } from '../../context/LiveRoomContext';
import BanderaDelegacion from './BanderaDelegacion';
import './live.css';

// Lo que las delegaciones piden para una lista (GSL o caucus) o para la pizarra (MOTION), para
// aprobarlo o rechazarlo sin salir de donde va a entrar. Es la misma bandeja que «Solicitudes»: lo que se
// resuelve aquí desaparece también allí y para las demás Mesas.
export default function TurnRequestsInline({ speechType }) {
  const { t } = useTranslation();
  const { speakingRequests = [], approveSpeakingRequest, rejectSpeakingRequest } = useLiveRoom();
  const esMocion = speechType === 'MOTION';
  const pendientes = speakingRequests.filter(r => r.speechType === speechType || (esMocion && r.speechType === 'POINT_MOTION'));
  if (pendientes.length === 0) return null;
  const minutos = segundos => t('common.minutesShort', { count: Math.round(segundos / 60) });
  const detalle = ({ details = {} }) => [
    details.tipo && t(`sessionValues.${details.tipo}`, { defaultValue: details.tipo }),
    details.tema !== details.tipo && details.tema,
    details.tiempoTotal > 0 && minutos(details.tiempoTotal),
    details.tiempoOrador > 0 && `${details.tiempoOrador} s`
  ].filter(Boolean).join(' · ');

  const titleId = `turn-requests-${speechType.toLowerCase()}`;
  return (
    <section className="live-inline-requests" aria-labelledby={titleId}>
      <h5 id={titleId} className="live-inline-requests-title">
        <Hand size={13} aria-hidden="true" />{t(esMocion ? 'liveRoom.pendingMotions' : 'liveRoom.pendingTurns', { count: pendientes.length })}
      </h5>
      <ul className="live-inline-requests-list">
        {pendientes.map(req => {
          const pais = req.country || t('history.delegation');
          return (
            <li key={req.id} className="live-inline-request">
              <span className="live-item-who">
                <BanderaDelegacion nombre={req.country} />
                <span className="live-inline-request-name">{pais}{esMocion && <span className="live-inline-request-detail">{detalle(req)}</span>}</span>
              </span>
              <span className="live-inline-request-actions">
                <button type="button" className="live-btn live-btn-small live-btn-success"
                  onClick={() => approveSpeakingRequest(req)}
                  aria-label={t(esMocion ? 'liveRoom.admitMotionOf' : 'liveRoom.approveTurnOf', { v0: pais })} title={t(esMocion ? 'liveRoom.admitMotionOf' : 'liveRoom.approveTurnOf', { v0: pais })}>
                  <Check size={14} aria-hidden="true" />{t(esMocion ? 'liveRoom.toBoard' : 'motions.approve')}
                </button>
                <button type="button" className="live-btn live-btn-small live-btn-danger"
                  onClick={() => rejectSpeakingRequest(req.id)}
                  aria-label={t(esMocion ? 'liveRoom.rejectMotionOf' : 'liveRoom.rejectTurnOf', { v0: pais })} title={t(esMocion ? 'liveRoom.rejectMotionOf' : 'liveRoom.rejectTurnOf', { v0: pais })}>
                  <X size={14} aria-hidden="true" />
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
