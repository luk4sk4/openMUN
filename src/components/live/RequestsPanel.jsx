import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, X, HelpCircle, Hand, FileText, Send } from 'lucide-react';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { useSession } from '../../context/SessionContext';
import BanderaDelegacion from './BanderaDelegacion';
import './live.css';

// Lo que las delegaciones piden a la Mesa desde su dispositivo: puntos parlamentarios, turnos de
// palabra y mociones, y propuestas de enmienda. Todo está en el servidor: aprobar o descartar lo
// aplica él para la sala, así que cualquier Mesa o la Secretaría pueden atenderlo y lo que una
// resuelve desaparece para las demás. Lo usan la Mesa («Sala en vivo») y la Secretaría.
export default function RequestsPanel() {
  const { t } = useTranslation();
  const {
    speakingRequests = [], approveSpeakingRequest, rejectSpeakingRequest, respondToPointWithNote,
    enmiendasPropuestas = [], eliminarEnmiendaPropuesta
  } = useLiveRoom();
  const { aceptarPropuestaEnmienda } = useSession();
  const [respuestas, setRespuestas] = useState({});

  const puntos = speakingRequests.filter(r => r.speechType === 'POINT');
  const turnos = speakingRequests.filter(r => r.speechType !== 'POINT');

  const tipoTurno = req => req.speechType === 'GSL' ? t('liveRoom.requestTypes.gsl')
    : req.speechType === 'CAUCUS' ? t('liveRoom.requestTypes.caucus')
      : req.details?.tipo ? t(`sessionValues.${req.details.tipo}`, { defaultValue: req.details.tipo }) : t('liveRoom.requestTypes.motion');

  const respuestasRapidas = [
    { label: t('ui.chairTakesNote'), text: t('ui.theChairTakesNoteOfYourObservation') },
    { label: t('ui.inOrder'), text: t('ui.yourParliamentaryPointIsInOrder') },
    { label: t('ui.outOfOrder'), text: t('ui.yourPointIsOutOfOrderAtThisTime') },
    { label: t('ui.actionUnderway'), text: t('ui.theSituationRaisedWillBeAddressedAsSoonAsPossible') }
  ];

  const responder = async (punto, texto) => {
    if (!texto?.trim()) return;
    if (await respondToPointWithNote(punto, texto.trim())) setRespuestas(prev => ({ ...prev, [punto.id]: '' }));
  };

  const aceptarPropuesta = prop => {
    aceptarPropuestaEnmienda?.(prop.id, {
      tipo: prop.tipo || 'modificacion',
      articuloId: prop.articuloId || null,
      articuloNumero: prop.articuloNumero || t('ui.article4'),
      paisProponente: prop.paisProponente || t('history.delegation'),
      rangoTexto: prop.rangoTexto,
      textoOriginal: prop.textoOriginal || '',
      textoPropuesto: prop.textoPropuesto || '',
      justificacion: prop.justificacion || ''
    });
    eliminarEnmiendaPropuesta?.(prop.id);
  };

  const quien = nombre => (
    <span className="live-item-who"><BanderaDelegacion nombre={nombre} /><span>{nombre || t('history.delegation')}</span></span>
  );

  return (
    <div className="live-stack">
      {puntos.length > 0 && (
        <section className="live-section" aria-labelledby="live-puntos">
          <h4 id="live-puntos" className="live-section-title"><HelpCircle size={16} aria-hidden="true" />{t('liveRoom.pointsTitle', { count: puntos.length })}</h4>
          <p className="live-help">{t('liveRoom.pointsHelp')}</p>
          <div className="live-list">
            {puntos.map(punto => (
              <article key={punto.id} className="live-item">
                <div className="live-item-head">
                  {quien(punto.country)}
                  <span className="live-tag" data-tone="warning">{punto.details?.tipo || t('ui.parliamentaryPoint')}</span>
                </div>
                <p className="live-item-body"><strong>{t('ui.reason')}</strong> {punto.details?.tema || punto.details?.motivo || t('ui.noDetailsSpecified')}</p>
                <div className="live-actions" aria-label={t('liveRoom.quickReplies')}>
                  {respuestasRapidas.map(r => (
                    <button key={r.label} type="button" className="live-btn live-btn-small" onClick={() => responder(punto, r.text)}>{r.label}</button>
                  ))}
                </div>
                <form className="live-input-row" onSubmit={e => { e.preventDefault(); responder(punto, respuestas[punto.id]); }}>
                  <input className="live-input" value={respuestas[punto.id] || ''} placeholder={t('ui.orWriteACustomReplyByNote')}
                    aria-label={t('ui.orWriteACustomReplyByNote')}
                    onChange={e => setRespuestas(prev => ({ ...prev, [punto.id]: e.target.value }))} />
                  <button type="submit" className="live-btn live-btn-small" disabled={!respuestas[punto.id]?.trim()}>
                    <Send size={13} aria-hidden="true" />{t('ui.reply')}
                  </button>
                  <button type="button" className="live-btn live-btn-small" onClick={() => rejectSpeakingRequest(punto.id)} title={t('ui.dismissThisParliamentaryPoint')}>
                    <X size={13} aria-hidden="true" />{t('avisos.ignore')}
                  </button>
                </form>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="live-section" aria-labelledby="live-turnos">
        <h4 id="live-turnos" className="live-section-title"><Hand size={16} aria-hidden="true" />{t('liveRoom.turnsTitle', { count: turnos.length })}</h4>
        {turnos.length === 0 ? (
          <div className="live-empty"><strong>{t('ui.noPendingSpeakingRequests')}</strong>{t('liveRoom.turnsEmpty')}</div>
        ) : (
          <div className="live-list">
            {turnos.map(req => (
              <article key={req.id} className="live-item">
                <div className="live-item-head">
                  {quien(req.country)}
                  <span className="live-tag" data-tone="accent">{tipoTurno(req)}</span>
                </div>
                {(req.details?.tema || req.details?.tiempoTotal > 0) && (
                  <p className="live-item-body">
                    {req.details.tema && <>{t('ui.topic2')} <strong>{req.details.tema}</strong></>}
                    {req.details.tema && req.details.tiempoTotal > 0 && ' · '}
                    {req.details.tiempoTotal > 0 && t('common.minutesShort', { count: Math.round(req.details.tiempoTotal / 60) })}
                    {req.details.tiempoOrador ? t('ui.sSpeaker', { v0: req.details.tiempoOrador }) : ''}
                  </p>
                )}
                <div className="live-actions">
                  <button type="button" className="live-btn live-btn-small live-btn-success" onClick={() => approveSpeakingRequest(req)}>
                    <Check size={14} aria-hidden="true" />{t('motions.approve')}
                  </button>
                  <button type="button" className="live-btn live-btn-small live-btn-danger" onClick={() => rejectSpeakingRequest(req.id)}>
                    <X size={14} aria-hidden="true" />{t('ui.reject')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="live-section" aria-labelledby="live-enmiendas">
        <h4 id="live-enmiendas" className="live-section-title"><FileText size={16} aria-hidden="true" />{t('liveRoom.proposalsTitle', { count: enmiendasPropuestas.length })}</h4>
        {enmiendasPropuestas.length === 0 ? (
          <div className="live-empty"><strong>{t('liveRoom.proposalsEmptyTitle')}</strong>{t('liveRoom.proposalsEmpty')}</div>
        ) : (
          <div className="live-list">
            {enmiendasPropuestas.map(prop => (
              <article key={prop.id} className="live-item">
                <div className="live-item-head">
                  {quien(prop.paisProponente)}
                  <span className="live-tag" data-tone="accent">{[t(`liveRoom.amendmentTypes.${prop.tipo || 'modificacion'}`, { defaultValue: prop.tipo }), prop.articuloNumero].filter(Boolean).join(' · ')}</span>
                </div>
                {prop.textoOriginal && <p className="live-item-body"><strong>{t('ui.originalText')}</strong> {prop.textoOriginal}</p>}
                {prop.textoPropuesto && <p className="live-item-body"><strong>{t('ui.proposedText')}</strong> {prop.textoPropuesto}</p>}
                {prop.justificacion && <p className="live-item-body"><strong>{t('ui.motivation')}</strong> {prop.justificacion}</p>}
                <div className="live-actions">
                  <button type="button" className="live-btn live-btn-small live-btn-success" onClick={() => aceptarPropuesta(prop)}>
                    <Check size={14} aria-hidden="true" />{t('ui.incorporateIntoResolution')}
                  </button>
                  <button type="button" className="live-btn live-btn-small" onClick={() => eliminarEnmiendaPropuesta(prop.id)} title={t('ui.dismissThisAmendmentProposal')}>
                    <X size={14} aria-hidden="true" />{t('avisos.ignore')}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
