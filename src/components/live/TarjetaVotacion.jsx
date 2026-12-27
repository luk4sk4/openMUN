import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, CheckCircle2, ShieldAlert, Vote, X, XCircle } from 'lucide-react';
import { resumenSala } from '../../utils/estadoSala';
import { motivoSinAbstencion } from '../../utils/salaEnVivo';
import { useToast } from '../../context/ToastContext';
import { fueraDeJuego } from '../../../backend/luax/src/shared/camara.mjs';
import { admiteAbstencion, soloObserva, votosDe } from '../../utils/votacion';
import { BotonesConDerechos } from '../widgets/VotosConDerechos';
import './TarjetaVotacion.css';

const ICONO = { aprobada: CheckCircle2, rechazada: XCircle, vetada: ShieldAlert };
const NOMBRE = { favor: 'voting.inFavor', contra: 'voting.against', abstencion: 'voting.abstention', pasar: 'ui.pass' };

// La votación en el móvil de una delegación: votar mientras la Mesa la tiene abierta y, al cerrarla, el resultado.
// pais: su delegación en la lista del comité; votar: envía el voto y dice si el servidor lo registró.
export default function TarjetaVotacion({ state, pais, puedeVotar, votar }) {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const sesion = state.votacionSesion || {};
  const { ronda, asunto, cerrada, manos, derechos } = sesion;
  const abierta = state.tipoSesion === 'votacion' && !cerrada;
  const sinVotos = !Object.keys(sesion.votos || {}).length;
  const [emitido, setEmitido] = useState(null);
  const [vista, setVista] = useState(null); // el resultado que esta persona ya ha quitado

  // Cuando la Mesa reinicia la votación (o pasa de tema), el voto de la anterior deja de mostrarse.
  useEffect(() => { setEmitido(null); }, [ronda, asunto]);
  useEffect(() => { if (sinVotos) setEmitido(null); }, [sinVotos]);

  // La tarjeta sale arriba del todo: quien esté leyendo más abajo se entera por el aviso.
  const avisada = useRef(abierta);
  useEffect(() => {
    if (abierta && !avisada.current) addToast({ title: t('voting.openNow'), description: asunto || t('ui.draftResolutionMotion'), type: 'info' });
    avisada.current = abierta;
  }, [abierta]); // eslint-disable-line react-hooks/exhaustive-deps

  if (cerrada && vista !== ronda) {
    const Icono = ICONO[cerrada.estado] || CheckCircle2;
    return (
      <section className="live-vote live-vote-result" data-state={cerrada.estado} role="status">
        <Icono size={22} aria-hidden="true" />
        <div>
          <strong>{t(`roomScreen.result.${cerrada.estado}`)}{cerrada.decidida && ` · ${t('voting.decidedByChair')}`}</strong>
          {asunto && <span>{asunto}</span>}
          <span>{t('voting.inFavor')}: {cerrada.favor} · {t('voting.against')}: {cerrada.contra}
            {admiteAbstencion(sesion) && <> · {t('voting.abstention')}: {cerrada.abstencion}</>}</span>
        </div>
        <button type="button" onClick={() => setVista(ronda)} aria-label={t('common.close')}><X size={16} /></button>
      </section>
    );
  }
  if (!abierta) return null;

  const enTurno = resumenSala(state).votacion?.enTurno;
  const miVoto = sesion.votos?.[pais?.id ?? pais?.nombre] || emitido;
  const conDerechos = Boolean(derechos?.[pais?.id ?? pais?.nombre] || miVoto?.endsWith('_derechos'));
  const sentido = miVoto?.replace('_derechos', '');
  const sinAbstencion = motivoSinAbstencion(pais, sesion);
  const motivo = !puedeVotar ? 'voting.phonesOff' : manos ? 'voting.byHands' : !pais ? null
    : fueraDeJuego(pais) ? 'chamber.outNoVote' : pais.estatus === 'Ausente' ? 'connection.errors.markedAbsent' : soloObserva(pais, sesion) ? 'voting.observerNoVote' : null;
  const emitir = async opcion => { if (await votar(opcion)) setEmitido(opcion); };

  return (
    <section className="live-vote" aria-label={t('voting.openNow')}>
      <header>
        <span><Vote size={18} aria-hidden="true" />{t('voting.openNow')}</span>
        {miVoto && <span className="live-vote-cast"><Check size={13} aria-hidden="true" />{t('ui.voteCast')} {t(NOMBRE[sentido] || NOMBRE.pasar)}{conDerechos && ` · ${t('voting.withRights')}`}</span>}
      </header>
      <h2>{asunto || t('ui.draftResolutionMotion')}</h2>
      {enTurno && <p className="live-vote-turn" role="status">{enTurno.id === pais?.id ? t('voting.yourTurnToVote') : t('voting.votingNow', { country: enTurno.nombre })}</p>}
      {!motivo && votosDe(pais) > 1 && <p>{t('voting.yourShare', { count: votosDe(pais) })}</p>}
      {motivo ? <p>{t(motivo)}</p> : (
        <>
          {sinAbstencion && sinAbstencion !== 'ui.presentAndVotingCannotAbstain2' && <p>{t(sinAbstencion)}</p>}
          {/* Primero los votos simples; con reservas, en una segunda fila. */}
          <div className="openmun-grid-4col delegate-vote-grid" role="group" aria-label={t('voting.openNow')}>
            {[['favor', 'success'], ['contra', 'danger'], ['abstencion', 'warning'], ['pasar', 'neutral']].map(([opcion, tono]) => {
              const bloqueado = opcion === 'abstencion' && Boolean(sinAbstencion);
              const elegido = sentido === opcion && !conDerechos;
              return (
                <button key={opcion} type="button" className={`delegate-vote-btn is-${tono}`} aria-pressed={elegido} disabled={bloqueado}
                  title={bloqueado ? t(sinAbstencion) : undefined} onClick={() => emitir(opcion)}>
                  {elegido && <Check size={14} aria-hidden="true" />}{t(NOMBRE[opcion])}
                </button>
              );
            })}
          </div>
          <BotonesConDerechos onVote={emitir} voto={sentido} conDerechos={conDerechos} />
        </>
      )}
    </section>
  );
}
