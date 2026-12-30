import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Hourglass, Lock, Mic } from 'lucide-react';
import { puestoEnCola } from '../../utils/estadoSala';
import './live.css';

// Pedir la palabra en una lista (GSL o caucus) desde el dispositivo de una delegación, y saber cómo va:
// pedir, esperando a la Mesa, o su puesto en la lista. ajuste: 'direct' | 'approval' | 'disabled'.
// hablando: el reloj de quien va primero ya corre. enPausa: la lista espera a que acabe un caucus.
export default function TarjetaTurno({ titulo, icon: Icon, ajuste, cola, pais, solicitud, hablando, enPausa = false, onPedir, onRetirar }) {
  const { t } = useTranslation();
  const puesto = puestoEnCola(cola, pais);
  const cerrada = ajuste === 'disabled';
  return (
    <section className="live-turn" aria-label={titulo}>
      <div>
        <h3 className="live-section-title"><Icon size={16} aria-hidden="true" />{titulo}</h3>
        <p className="live-help">
          {ajuste === 'direct' ? t('ui.directModeJoinImmediately') : cerrada ? t('ui.requestsClosedByTheChair') : t('ui.requiresChairApproval')}
        </p>
      </div>
      {puesto !== null ? (
        <p className="live-turn-state" data-tone={puesto === 0 && !enPausa ? 'accent' : 'success'} role="status">
          <CheckCircle size={16} aria-hidden="true" />
          {puesto === 0 ? t(enPausa ? 'myTurn.afterCaucus' : hablando ? 'myTurn.now' : 'myTurn.upNow') : puesto === 1 && !enPausa ? t('myTurn.next') : t('myTurn.position', { count: puesto })}
        </p>
      ) : solicitud ? (
        <div className="live-turn-waiting" role="status">
          <span className="live-turn-state" data-tone="warning"><Hourglass size={16} aria-hidden="true" />{t('myTurn.waiting')}</span>
          <button type="button" className="live-btn" onClick={() => onRetirar(solicitud.id)}>{t('myTurn.withdraw')}</button>
        </div>
      ) : (
        <button type="button" className="live-btn live-btn-primary live-turn-ask" disabled={cerrada} onClick={onPedir}>
          {cerrada ? <><Lock size={16} aria-hidden="true" />{t('ui.closed')}</> : <><Mic size={16} aria-hidden="true" />{t('myTurn.ask')}</>}
        </button>
      )}
    </section>
  );
}
