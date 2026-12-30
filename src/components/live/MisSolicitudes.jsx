import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useLiveRoom } from '../../context/LiveRoomContext';
import './live.css';

const TONO = { accepted: 'success', answered: 'accent', refused: 'danger', onBoard: 'warning', passed: 'success', failed: 'danger', notVoted: 'accent', withdrawn: 'accent' };
const RESPUESTA = { accept: 'accepted', answer: 'answered', reject: 'refused' };

// Lo que esta delegación ha pedido a la Mesa: lo que espera (y se puede retirar) y lo que la Mesa ya
// contestó, hasta que se quita. Los turnos en espera están en su propia tarjeta (TarjetaTurno).
export default function MisSolicitudes() {
  const { t } = useTranslation();
  const { misSolicitudes = [], solicitudesResueltas = [], retirarSolicitud, olvidarSolicitud, remoteSessionState } = useLiveRoom();
  const enEspera = misSolicitudes.filter(s => !['GSL', 'CAUCUS'].includes(s.speechType));
  if (!enEspera.length && !solicitudesResueltas.length) return null;
  const nombre = s => s.tipo ? t(`sessionValues.${s.tipo}`, { defaultValue: s.tipo })
    : t(`liveRoom.requestTypes.${{ GSL: 'gsl', CAUCUS: 'caucus', POINT: 'point', AMENDMENT: 'amendment' }[s.speechType] || 'motion'}`);
  const detalle = s => s.tema && s.tema !== s.tipo ? s.tema : '';
  // Una moción admitida pasa a la pizarra; cuando el comité la vota, el servidor dice qué salió.
  const respuesta = s => remoteSessionState?.mociones?.some(m => m.solicitudId === s.id) ? 'onBoard' : RESPUESTA[s.outcome] || s.outcome;
  return (
    <section className="live-mine" aria-labelledby="mis-solicitudes">
      <h3 id="mis-solicitudes" className="live-section-title">{t('myTurn.title')}</h3>
      <ul className="live-mine-list">
        {enEspera.map(s => (
          <li key={s.id}>
            <span className="live-mine-what"><strong>{nombre(s)}</strong>{detalle(s) && <span>{detalle(s)}</span>}</span>
            <span className="live-tag" data-tone="warning">{t('myTurn.waiting')}</span>
            <button type="button" className="live-btn live-btn-small" onClick={() => retirarSolicitud(s.id)}>{t('myTurn.withdraw')}</button>
          </li>
        ))}
        {solicitudesResueltas.map(s => (
          <li key={s.id}>
            <span className="live-mine-what"><strong>{nombre(s)}</strong>{detalle(s) && <span>{detalle(s)}</span>}</span>
            <span className="live-tag" data-tone={TONO[respuesta(s)]}>{t(`myTurn.outcome.${respuesta(s)}`)}</span>
            <button type="button" className="live-btn live-btn-small" aria-label={t('myTurn.dismiss', { what: nombre(s) })} onClick={() => olvidarSolicitud(s.id)}><X size={14} aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    </section>
  );
}
