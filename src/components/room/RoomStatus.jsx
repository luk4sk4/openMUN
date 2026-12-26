import React from 'react';
import { useTranslation } from 'react-i18next';
import CountryFlag from '../common/CountryFlag';
import { useReloj } from '../../hooks/useRelojDebate';
import { cuentaAtras, haEmpezado, minutosSegundos, puestoEnCola, resumenSala } from '../../utils/estadoSala';
import './RoomStatus.css';

// One line for a delegate: who has the floor, how long is left and when it is their turn.
export default function RoomStatus({ state, pais }) {
  const { t } = useTranslation();
  const sala = resumenSala(state);
  const reloj = useReloj(sala.reloj, sala.modo);
  const segundos = cuentaAtras(sala.modo, state?.caucusActivo, reloj);
  const puesto = puestoEnCola(sala.cola, pais);
  const aviso = segundos < 0 || (sala.libre && segundos <= 0) ? 'is-over' : segundos <= 10 ? 'is-ending' : '';

  return (
    <section className={`room-status${puesto === 0 && sala.escena === 'debate' ? ' is-mine' : ''}`} aria-label={t('roomScreen.status')}>
      {sala.escena === 'receso' ? <strong>{t('header.stateRecess')}</strong> : (
        <>
          <span className="room-status-mode">{sala.modo === 'CAUCUS' ? t('roomScreen.caucus') : t('tabs.gsl')}</span>
          {sala.libre ? <span className="room-status-speaker">{t(`sessionValues.${state.caucusActivo.tipo}`, state.caucusActivo.tipo)}</span> : sala.orador ? (
            <span className="room-status-speaker">
              <CountryFlag bandera={sala.orador.bandera} nombre={sala.orador.nombre} size="sm" />
              <strong>{sala.orador.nombre}</strong>
              {sala.orador.preguntas && <small>{t('timers.takingQuestions')}</small>}
            </span>
          ) : <span className="room-status-speaker">{t('roomScreen.noSpeaker')}</span>}
          {(sala.orador || sala.libre) && (
            <span className="room-status-time">
              <b className={aviso} role="timer">{minutosSegundos(segundos)}</b>
              {!reloj.corriendo && <small>{t('roomScreen.stopped')}</small>}
            </span>
          )}
          {/* Announced by screen readers when it changes; the clock is not. */}
          <span className="room-status-turn" role="status">
            {puesto === null ? '' : puesto === 0 ? t(haEmpezado(sala.reloj, sala.modo, sala.orador) ? 'roomScreen.yourTurn' : 'myTurn.upNow') : puesto === 1 ? t('roomScreen.youAreNext') : t('roomScreen.ahead', { count: puesto })}
          </span>
        </>
      )}
    </section>
  );
}
