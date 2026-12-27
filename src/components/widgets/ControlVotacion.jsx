import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronLeft, Crown, Minus, Play, Scale, SkipForward, Square, X } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { ajustesDeMayoria, MAX_MINIMO, mayoriaActiva } from '../../../backend/luax/src/shared/camara.mjs';
import { puedeAbstenerse, votosDe } from '../../utils/votacion';
import CountryFlag from '../common/CountryFlag';
import './ControlVotacion.css';

const DECISIONES = [[null, 'voting.byVotes'], ['aprobada', 'voting.stateApproved'], ['rechazada', 'voting.stateRejected']];

// Abrir la votación la pone en la pantalla de sala y en los móviles; cerrarla apunta el resultado.
export function BotonVotacion({ votacion, compacto = false }) {
  const { t } = useTranslation();
  const { abierta, cerrada, abrir, cerrar, votantes } = votacion;
  const enMarcha = abierta && !cerrada;
  const Icono = enMarcha ? Square : Play;
  return (
    <button type="button" className={`vote-open-button${compacto ? ' vote-open-button-compact' : ''}`}
      disabled={!votantes.length} onClick={enMarcha ? cerrar : abrir}
      title={t(enMarcha ? 'voting.closeHint' : 'voting.openHint')}>
      <Icono size={compacto ? 11 : 12} fill="currentColor" aria-hidden="true" />
      <span>{t(enMarcha ? 'voting.close' : cerrada ? 'voting.openNew' : 'voting.open')}</span>
    </button>
  );
}

// Las reglas las pone la Mesa, comité a comité: puede dar el resultado que decida, digan lo que digan
// los votos, y pedir un mínimo de votos a favor. Sin tocar nada, manda el recuento.
export function ReglasVotacion({ votacion }) {
  const { t } = useTranslation();
  const { configurarVotacion } = useSession();
  const id = useId();
  const { decision = null, minimoFavor = null } = votacion.sesion;
  return (
    <div className="vote-rules">
      <div className="vote-rules-group" role="group" aria-labelledby={`${id}-decision`}>
        <span id={`${id}-decision`} title={t('voting.decisionHint')}>{t('voting.decision')}</span>
        <div className="vote-rules-options">
          {DECISIONES.map(([valor, texto]) => (
            <button key={texto} type="button" aria-pressed={(decision ?? null) === valor} title={t('voting.decisionHint')}
              onClick={() => configurarVotacion({ decision: valor })}>{t(texto)}</button>
          ))}
        </div>
      </div>
      <label className="vote-rules-group" title={t('voting.minimumHint')}>
        <span>{t('voting.minimum')}</span>
        <input type="number" inputMode="numeric" min="1" max={MAX_MINIMO} placeholder="—" value={minimoFavor ?? ''}
          onChange={e => configurarVotacion({ minimoFavor: e.target.value === '' ? null : Math.trunc(Number(e.target.value)) })} />
      </label>
    </div>
  );
}

// Las mayorías de una cámara, con su nombre y sus votos: la Absoluta del Congreso son 176 estén o no los 350.
export function MayoriasCamara({ camara, sesion }) {
  const { t } = useTranslation();
  const { configurarVotacion } = useSession();
  const activa = mayoriaActiva(camara, sesion);
  return (
    <div className="vote-rules-options vote-rules-chamber" role="group" aria-label={t('voting.majorityRequired')}>
      {camara.mayorias.map((m, i) => (
        <button key={m.nombre} type="button" aria-pressed={i === activa} onClick={() => configurarVotacion(ajustesDeMayoria(m))}
          title={m.regla === 'mas_si_que_no' ? t('voting.requiredRelative') : undefined}>{m.nombre}{m.votos ? `: ${m.votos}` : ''}</button>
      ))}
    </div>
  );
}

// A quién se llama y sus votos posibles. Quien pasa vota en la segunda ronda. onTerminar: con el último voto.
export function PaseDeLista({ votacion, onTerminar }) {
  const { t } = useTranslation();
  const { enTurno, pase, ronda, sesion, votos, hayVeto } = votacion;
  if (!enTurno) return null;
  const indice = ronda.indexOf(enTurno);
  const votoActual = votos[enTurno.id];
  const abstenerse = puedeAbstenerse(enTurno, sesion);
  const votar = voto => { if (votacion.votarEnTurno(voto)) onTerminar?.(); };
  return (
    <div className="vote-call" data-round={pase.ronda}>
      <div className="vote-call-who">
        <CountryFlag country={enTurno} bandera={enTurno.bandera} nombre={enTurno.nombre} size="lg" />
        <div>
          <strong>{enTurno.nombre}{hayVeto && enTurno.veto && <Crown size={14} aria-label={t('voting.vetoP5')} />}</strong>
          <span>{t(`sessionValues.${enTurno.estatus}`, enTurno.estatus)}{votosDe(enTurno) > 1 && ` · ${t('counts.votes', { count: votosDe(enTurno) })}`}{votoActual && ` · ${t(`voting.cast_${votoActual}`)}`}</span>
        </div>
        <span className="vote-call-turn">{t(pase.ronda === 1 ? 'ui.round1' : 'ui.round2')} · {indice + 1}/{ronda.length}</span>
      </div>
      <div className="vote-call-buttons" role="group" aria-label={t('voting.voteOf', { v0: enTurno.nombre })}>
        <button type="button" onClick={() => votacion.irA(indice - 1)} disabled={indice === 0}
          title={t('ui.goBackToPreviousCountry')} aria-label={t('ui.goBackToPreviousCountry')}><ChevronLeft size={14} /></button>
        <button type="button" data-vote="favor" onClick={() => votar('favor')}><Check size={13} aria-hidden="true" />{t('voting.inFavor')}</button>
        <button type="button" data-vote="contra" onClick={() => votar('contra')}><X size={13} aria-hidden="true" />{t('voting.against')}</button>
        <button type="button" data-vote="abstencion" onClick={() => votar('abstencion')} disabled={!abstenerse}
          title={abstenerse ? undefined : t(enTurno.estatus === 'Presente y Votando' ? 'ui.presentAndVotingCannotAbstain' : 'voting.abstentionForbidden')}>
          <Minus size={13} aria-hidden="true" />{t('voting.abstention')}</button>
        {pase.ronda === 1 && <button type="button" onClick={() => votar('pasar')} title={t('voting.passTurn')}><SkipForward size={13} aria-hidden="true" />{t('voting.pass')}</button>}
      </div>
      <div className="vote-call-buttons vote-call-rights">
        {['favor', 'contra'].map(sentido => (
          <button key={sentido} type="button" onClick={() => votar(`${sentido}_derechos`)} title={t('voting.rightsExplanation')}>
            <Scale size={12} aria-hidden="true" />{t(sentido === 'favor' ? 'voting.inFavorWithRights' : 'voting.againstWithRights')}</button>
        ))}
      </div>
    </div>
  );
}
