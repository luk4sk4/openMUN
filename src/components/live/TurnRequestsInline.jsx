import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X, Hand } from 'lucide-react';
import { useLiveRoom } from '../../context/LiveRoomContext';
import CountryFlag from '../common/CountryFlag';
import './live.css';

// Las peticiones de turno pendientes de una lista (GSL o caucus), para aprobarlas o rechazarlas
// sin salir de la cola en la que van a entrar. Es la misma bandeja que «Solicitudes»: lo que se
// resuelve aquí desaparece también allí y para las demás Mesas.
export default function TurnRequestsInline({ speechType }) {
  const { t } = useTranslation();
  const { speakingRequests = [], approveSpeakingRequest, rejectSpeakingRequest } = useLiveRoom();
  const pendientes = speakingRequests.filter(r => r.speechType === speechType);
  if (pendientes.length === 0) return null;

  const titleId = `turn-requests-${speechType.toLowerCase()}`;
  return (
    <section className="live-inline-requests" aria-labelledby={titleId}>
      <h5 id={titleId} className="live-inline-requests-title">
        <Hand size={13} aria-hidden="true" />{t('liveRoom.pendingTurns', { count: pendientes.length })}
      </h5>
      <ul className="live-inline-requests-list">
        {pendientes.map(req => {
          const pais = req.country || t('history.delegation');
          return (
            <li key={req.id} className="live-inline-request">
              <span className="live-item-who">
                <CountryFlag nombre={req.country} size="sm" />
                <span className="live-inline-request-name">{pais}</span>
              </span>
              <span className="live-inline-request-actions">
                <button type="button" className="live-btn live-btn-small live-btn-success"
                  onClick={() => approveSpeakingRequest(req)}
                  aria-label={t('liveRoom.approveTurnOf', { v0: pais })} title={t('liveRoom.approveTurnOf', { v0: pais })}>
                  <Check size={14} aria-hidden="true" />{t('motions.approve')}
                </button>
                <button type="button" className="live-btn live-btn-small live-btn-danger"
                  onClick={() => rejectSpeakingRequest(req.id)}
                  aria-label={t('liveRoom.rejectTurnOf', { v0: pais })} title={t('liveRoom.rejectTurnOf', { v0: pais })}>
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
