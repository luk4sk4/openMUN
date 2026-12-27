import React, { useEffect, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import CountryFlag from '../common/CountryFlag';
import { CrisisSeverity } from '../crisis/CrisisBadges';
import { useCrisis } from '../crisis/useCrisis';
import Hemiciclo from '../camara/Hemiciclo';
import { useSession } from '../../context/SessionContext';
import { useReloj, useRestante } from '../../hooks/useRelojDebate';
import { cuentaAtras, haEmpezado, minutosSegundos, resumenSala } from '../../utils/estadoSala';
import './RoomScreen.css';
import { esParlamento } from '../../../backend/luax/src/shared/camara.mjs';

const SIGUIENTES = 5;
const SEGUNDOS_DEL_RESULTADO = 15;

// Al cerrar una votación la sala vuelve al debate: su resultado se queda un momento en pantalla.
function useRecienCerrada(votacion, ventana) {
  const cierre = votacion?.cerrada ? `${votacion.ronda}|${votacion.cerrada.fecha}` : null;
  const [visto, setVisto] = useState(cierre);
  useEffect(() => {
    if (cierre === visto) return undefined;
    const id = ventana.setTimeout(() => setVisto(cierre), cierre ? SEGUNDOS_DEL_RESULTADO * 1000 : 0);
    return () => ventana.clearTimeout(id);
  }, [cierre, visto, ventana]);
  return Boolean(cierre) && cierre !== visto;
}

// What the whole room reads on the projector: who speaks, how long is left and who is next, or the
// vote, with the crisis event that is on screen for the whole room on top. The Mesa keeps its panel in its own window; this one has no controls and follows the state.
// ventana: the window it is drawn in (Dashboard.jsx opens it).
export default function RoomScreen({ ventana }) {
  const { t } = useTranslation();
  const session = useSession();
  const sala = resumenSala(session, useRecienCerrada(session.votacionSesion, ventana));
  const reloj = useReloj(sala.reloj, sala.modo, ventana);
  const crisis = useCrisis();
  // Only what was sent to everybody: an event for some delegations never reaches the projector.
  const suceso = crisis.events.find(event => event.id === crisis.onAir && event.scope === 'sala');
  const restanteAgenda = useRestante(sala.agenda?.reloj, ventana);
  const caucus = sala.modo === 'CAUCUS';
  const segundos = cuentaAtras(sala.modo, session.caucusActivo, reloj);
  const cifras = minutosSegundos(segundos);
  const agotado = sala.libre && segundos <= 0;
  const parado = !reloj.corriendo && (sala.libre || haEmpezado(sala.reloj, sala.modo, sala.orador));
  const estados = { formal: t('header.stateFormal'), informal: t('header.stateInformal'), receso: t('header.stateRecess'), votacion: t('header.stateVoting') };
  const siguientes = sala.cola.slice(1, 1 + SIGUIENTES);
  const aviso = segundos < 0 || agotado ? 'is-over' : segundos <= 10 ? 'is-ending' : '';

  return (
    <div className={`room-screen${suceso ? ' has-crisis' : ''}`}>
      <header className="room-screen-header">
        <div className="room-screen-title">
          <h1>{sala.comite || t('header.noCommittee')}</h1>
          {sala.tema && <p>{sala.tema}</p>}
        </div>
        <div className="room-screen-facts">
          <span>{estados[session.tipoSesion] || estados.formal}</span>
          {sala.total > 0 && <span><b>{sala.presentes}</b>/{sala.total} {t('flow.quorumPresent')}</span>}
        </div>
      </header>

      {suceso && (
        <section className="room-screen-crisis" aria-label={t('crisisRoom.banner.label')} aria-live="polite">
          <CrisisSeverity event={suceso} />
          <div>
            <h2>{suceso.title}</h2>
            {suceso.text && <p>{suceso.text}</p>}
          </div>
        </section>
      )}

      {sala.escena === 'receso' && <main className="room-screen-main"><p className="room-screen-recess">{t('header.stateRecess')}</p></main>}

      {sala.escena === 'votacion' && (
        <main className="room-screen-main">
          <h2 className="room-screen-question">{sala.votacion.asunto}</h2>
          {sala.votacion.enTurno && (
            <p className="room-screen-called"><CountryFlag bandera={sala.votacion.enTurno.bandera} nombre={sala.votacion.enTurno.nombre} width="clamp(40px, 5vw, 88px)" height="clamp(30px, 3.75vw, 66px)" />
              {t('voting.votingNow', { country: sala.votacion.enTurno.nombre })}</p>
          )}
          {esParlamento(session.camara) ? <div className="room-screen-chamber"><Hemiciclo paises={session.paises} camara={session.camara} sesion={session.votacionSesion} /></div> : <>
          <dl className="room-screen-votes">
            {[['favor', t('voting.inFavor'), 'success'], ['contra', t('voting.against'), 'danger'], ['abstencion', t('voting.abstention'), 'warning'], ['pendientes', t('roomScreen.pending'), 'none']]
              .filter(([clave]) => clave !== 'abstencion' || sala.votacion.conAbstencion).map(([clave, nombre, tono]) => (
              <div key={clave} className={`is-${tono}`}><dt>{nombre}</dt><dd>{sala.votacion[clave]}</dd></div>
            ))}
          </dl>
          <p className={`room-screen-result is-${sala.votacion.estado}`}>
            {['aprobada', 'rechazada', 'vetada'].includes(sala.votacion.estado)
              ? <>{t(`roomScreen.result.${sala.votacion.estado}`)}{sala.votacion.decidida && <small>{t('voting.decidedByChair')}</small>}</>
              : sala.votacion.requeridos > 0 ? t('roomScreen.needed', { count: sala.votacion.requeridos }) : t('voting.consensus')}
          </p>
          </>}
        </main>
      )}

      {sala.escena === 'agenda' && (
        <main className="room-screen-main">
          <p className="room-screen-mode">{t(sala.agenda.fase === 'votacion' ? 'roomScreen.agendaVote' : 'roomScreen.agenda')}</p>
          <h2 className="room-screen-question">{sala.agenda.titulo}</h2>
          {sala.agenda.orador ? (
            <>
              <p className="room-screen-called"><CountryFlag bandera={sala.agenda.orador.bandera} nombre={sala.agenda.orador.nombre} width="clamp(40px, 5vw, 88px)" height="clamp(30px, 3.75vw, 66px)" />
                {sala.agenda.orador.nombre} · {t(`agenda.${sala.agenda.orador.postura}`)}</p>
              <div className={`room-screen-clock ${restanteAgenda <= 0 ? 'is-over' : restanteAgenda <= 10 ? 'is-ending' : ''}`} role="timer" style={{ '--cifras': 7 }}>{minutosSegundos(restanteAgenda)}</div>
            </>
          ) : (
            <dl className="room-screen-votes">
              {[['favor', 'success'], ['contra', 'danger']].map(([clave, tono]) => (
                <div key={clave} className={`is-${tono}`}><dt>{t(`agenda.${clave}`)}</dt><dd>{sala.agenda[clave]}</dd></div>
              ))}
            </dl>
          )}
        </main>
      )}

      {sala.escena === 'debate' && (
        <main className="room-screen-main room-screen-debate">
          <section className="room-screen-turn">
            <p className="room-screen-mode">{caucus ? (session.caucusActivo?.tipo ? t(`sessionValues.${session.caucusActivo.tipo}`, session.caucusActivo.tipo) : t('sessionValues.Caucus Moderado')) : t('roomScreen.gsl')}</p>
            {sala.libre ? null : sala.orador ? (
              <div className="room-screen-speaker">
                <CountryFlag bandera={sala.orador.bandera} nombre={sala.orador.nombre} width="clamp(64px, 11vw, 200px)" height="clamp(48px, 8.25vw, 150px)" />
                <h2>{sala.orador.nombre}</h2>
                {sala.orador.preguntas && <p>{t('timers.takingQuestions')}</p>}
              </div>
            ) : <h2 className="room-screen-empty">{t('roomScreen.noSpeaker')}</h2>}
            <div className={`room-screen-clock ${aviso}`} role="timer" style={{ '--cifras': Math.max(5, cifras.length) }}>{cifras}</div>
            <p className="room-screen-clock-note">
              {agotado ? t('roomScreen.timeUp') : segundos < 0 ? t('ui.overtime') : parado ? t('roomScreen.stopped') : ''}
              {caucus && !sala.libre && <span>{t('timers.totalTime')}: <b>{minutosSegundos(reloj.tiempoTotalSeg)}</b></span>}
            </p>
          </section>
          {!sala.libre && <aside className="room-screen-next">
            <h3>{t('roomScreen.next')}</h3>
            {siguientes.length ? (
              <ol>{siguientes.map((o, i) => (
                <li key={o.id ?? `${o.nombre}-${i}`}><CountryFlag bandera={o.bandera} nombre={o.nombre} width="clamp(32px, 3.4vw, 60px)" height="clamp(24px, 2.55vw, 45px)" /><span>{o.nombre}</span></li>
              ))}</ol>
            ) : <p>{t('roomScreen.emptyList')}</p>}
            {sala.cola.length > 1 + SIGUIENTES && <p>{t('roomScreen.more', { count: sala.cola.length - 1 - SIGUIENTES })}</p>}
          </aside>}
        </main>
      )}

      <button type="button" className="room-screen-full" onClick={() => ventana.document.documentElement.requestFullscreen?.()}>
        <Maximize2 size={18} aria-hidden="true" />{t('roomScreen.fullscreen')}
      </button>
    </div>
  );
}
