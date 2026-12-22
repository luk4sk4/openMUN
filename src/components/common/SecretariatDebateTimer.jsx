import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Plus, 
  Minus, 
  SkipForward, 
  Clock, 
  AlertTriangle 
} from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import CountryFlag from './CountryFlag';
import { useRelojDebate } from '../../hooks/useRelojDebate';
import { turnoDe } from '../../../backend/luax/src/shared/debate.mjs';
import { playTimerAlarm } from '../../utils/audioAlerts';
import './SecretariatDebateTimer.css';

export default function SecretariatDebateTimer({
  oradorActual,
  caucusActivo,
  oradoresGSL = [],
  oradoresCaucus = []
}) {
  const { t } = useTranslation();
  const { relojDebateState, controlarRelojDebate } = useSession();

  // Se ve el reloj que corre o, si no corre ninguno, el del debate en curso; quien mira puede cambiar
  // de uno a otro, y vuelve a seguir la sala cuando la sala cambia de modo.
  const modoSala = relojDebateState?.corriendo ? relojDebateState.modo : caucusActivo?.activo ? 'CAUCUS' : 'GSL';
  const [modoManual, setModoManual] = useState(null);
  useEffect(() => { setModoManual(null); }, [modoSala]);
  const modoDebate = modoManual || modoSala;
  const caucus = modoDebate === 'CAUCUS';

  const reloj = useRelojDebate(modoDebate);
  const { corriendo, tiempoTotalSeg: tiempoTotalRestante } = reloj;
  const { tiempoAsignado: tiempoInicial, tiempoRestante: segundosRestantes } = turnoDe(reloj, reloj.timestamp, modoDebate,
    (caucus ? oradoresCaucus : oradoresGSL)?.[0]);
  const presetActual = caucus ? reloj.limiteOradorSeg : reloj.tiempoInicial;
  const tiempoTotalInit = reloj.tiempoTotalInicial;
  const alarmPlayedRef = useRef(false);

  // Alerta acústica cuando el contador llega exactamente a 0
  useEffect(() => {
    if (corriendo && segundosRestantes === 0 && !alarmPlayedRef.current) {
      alarmPlayedRef.current = true;
      try {
        playTimerAlarm(0.35);
      } catch { /* ignore */ }
    }
    if (!corriendo) {
      alarmPlayedRef.current = false;
    }
  }, [corriendo, segundosRestantes]);

  const ordenar = (comando, payload) => controlarRelojDebate(comando, { ...payload, modo: modoDebate });
  const handleToggleTimer = () => ordenar(corriendo ? 'stop' : 'start');
  const handleResetTimer = () => ordenar('reset');
  const handleAdjustTime = (delta) => ordenar('adjust', { delta });
  const handleNextSpeaker = () => ordenar('next_speaker');
  const handleSetPreset = (segundos) => ordenar('set_preset', { segundos });

  // Formato mm:ss con soporte de tiempo extra negativo
  const formatTime = (seg) => {
    const isNegative = seg < 0;
    const abs = Math.abs(seg);
    const mins = Math.floor(abs / 60);
    const secs = abs % 60;
    const formatted = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    return isNegative ? `-${formatted}` : formatted;
  };

  // Clases visuales del temporizador según el tiempo restante
  const getDigitsClass = (seg) => {
    if (seg < 0) return 'timer-negative';
    if (seg <= 5) return 'timer-danger';
    if (seg <= 10) return 'timer-warning';
    return '';
  };

  // Porcentaje de progreso de la barra
  const progresoPorcentaje = useMemo(() => {
    if (!tiempoInicial || tiempoInicial <= 0) return 0;
    const consumido = tiempoInicial - segundosRestantes;
    return Math.min(100, Math.max(0, (consumido / tiempoInicial) * 100));
  }, [segundosRestantes, tiempoInicial]);

  // Orador en turno para el modo actual
  const oradorEnTurno = useMemo(() => {
    if (modoDebate === 'CAUCUS') {
      const primer = oradoresCaucus?.[0];
      if (!primer) return null;
      return typeof primer === 'string' ? { nombre: primer } : primer;
    }
    const primer = oradoresGSL?.[0];
    if (!primer) return null;
    return typeof primer === 'string' ? { nombre: primer } : primer;
  }, [modoDebate, oradoresCaucus, oradoresGSL]);

  const presets = modoDebate === 'CAUCUS' ? [30, 45, 60, 90] : [30, 60, 90, 120];

  return (
    <section className="secretariat-debate-timer-bar" aria-label={t('timers.title', 'Cronómetro')}>
      {/* Zona Izquierda: Selector de modo + Orador en turno */}
      <div className="secretariat-timer-zone-left">
        <div className="secretariat-timer-mode-toggle" role="group" aria-label={t('ui.switchTimerMode', 'Cambiar modo de cronómetro')}>
          <button
            type="button"
            className={`secretariat-mode-toggle-btn ${modoDebate === 'GSL' ? 'active' : ''}`}
            onClick={() => setModoManual('GSL')}
            title={t('tabs.gsl', 'GSL')}
          >
            GSL
          </button>
          <button
            type="button"
            className={`secretariat-mode-toggle-btn ${modoDebate === 'CAUCUS' ? 'active' : ''}`}
            onClick={() => setModoManual('CAUCUS')}
            title={t('ui.moderatedCaucus', 'Caucus')}
          >
            Caucus
          </button>
        </div>

        {oradorEnTurno ? (
          <div className="secretariat-timer-speaker" title={`${oradorEnTurno.nombre} (${t('ui.speaking2', 'EN TURNO')})`}>
            <CountryFlag bandera={oradorEnTurno.bandera} nombre={oradorEnTurno.nombre} size="sm" />
            <span className="secretariat-timer-speaker-name">{oradorEnTurno.nombre}</span>
            <span className="secretariat-timer-speaking-tag">
              {t('ui.speaking2', 'EN TURNO')}
            </span>
          </div>
        ) : (
          <span className="secretariat-timer-no-speaker">
            {t('speakerNotes.empty', 'Sin orador en turno')}
          </span>
        )}
      </div>

      {/* Zona Central: Dígitos del cronómetro + tiempo total de caucus si aplica */}
      <div className="secretariat-timer-zone-center">
        <div className={`secretariat-timer-digits ${getDigitsClass(segundosRestantes)}`} role="timer" aria-live="off">
          {formatTime(segundosRestantes)}
        </div>

        {segundosRestantes < 0 && (
          <span className="secretariat-timer-overtime-badge" title={t('ui.overtime', 'Tiempo extra')}>
            <AlertTriangle size={11} />
            <span>{t('ui.overtime', 'Extra')}</span>
          </span>
        )}

        {modoDebate === 'CAUCUS' && tiempoTotalRestante !== null && (
          <div className="secretariat-timer-caucus-total" title={t('motions.totalDuration', 'Duración total')}>
            <Clock size={11} />
            <span>{formatTime(tiempoTotalRestante)}</span>
            <span style={{ opacity: 0.5 }}>/</span>
            <span style={{ opacity: 0.75 }}>{formatTime(tiempoTotalInit)}</span>
          </div>
        )}
      </div>

      {/* Zona Derecha: Controles + Presets + Sync status */}
      <div className="secretariat-timer-zone-right">
        {/* Iniciar / Pausar */}
        <button
          type="button"
          className="secretariat-timer-btn secretariat-timer-btn-primary"
          onClick={handleToggleTimer}
          aria-label={corriendo ? t('agenda.pauseTimer', 'Pausar') : t('agenda.startTimer', 'Iniciar')}
          title={corriendo ? t('agenda.pauseTimer', 'Pausar') : t('agenda.startTimer', 'Iniciar')}
        >
          {corriendo ? <Pause size={13} /> : <Play size={13} />}
          <span>{corriendo ? t('agenda.pauseTimer', 'Pausar') : t('agenda.startTimer', 'Iniciar')}</span>
        </button>

        {/* Reiniciar */}
        <button
          type="button"
          className="secretariat-timer-btn secretariat-timer-btn-icon"
          onClick={handleResetTimer}
          title={t('palette.resetTimer', 'Reiniciar tiempo')}
          aria-label={t('palette.resetTimer', 'Reiniciar tiempo')}
        >
          <RotateCcw size={13} />
        </button>

        {/* Ajuste fino -15s y +15s */}
        <div className="secretariat-timer-adjust-group">
          <button
            type="button"
            className="secretariat-timer-btn secretariat-timer-btn-adjust"
            onClick={() => handleAdjustTime(-15)}
            title="-15s"
            aria-label={t('palette.sub15Sec', 'Restar 15 segundos')}
          >
            <Minus size={11} /> 15s
          </button>
          <button
            type="button"
            className="secretariat-timer-btn secretariat-timer-btn-adjust"
            onClick={() => handleAdjustTime(15)}
            title="+15s"
            aria-label={t('palette.add15Sec', 'Sumar 15 segundos')}
          >
            <Plus size={11} /> 15s
          </button>
        </div>

        {/* Siguiente orador */}
        <button
          type="button"
          className="secretariat-timer-btn secretariat-timer-btn-icon"
          onClick={handleNextSpeaker}
          title={t('ui.next', 'Siguiente orador')}
          aria-label={t('ui.next', 'Siguiente orador')}
        >
          <SkipForward size={13} />
        </button>

        {/* Presets rápidos */}
        <div className="secretariat-timer-presets" role="group" aria-label={t('ui.timerPresets', 'Presets de tiempo')}>
          {presets.map(seg => (
            <button
              key={seg}
              type="button"
              className={`secretariat-timer-preset-chip ${presetActual === seg ? 'active' : ''}`}
              onClick={() => handleSetPreset(seg)}
              title={`${seg}s`}
            >
              {seg}s
            </button>
          ))}
        </div>

        {/* Indicador de sincronización en vivo */}
        <div className="secretariat-sync-pill" title={t('ui.syncedLive', 'Sincronizado en Vivo con la Mesa Directiva')}>
          <span className="secretariat-sync-dot" />
          <span className="secretariat-sync-text">{t('ui.syncedWithChair', 'Sincronizado')}</span>
        </div>
      </div>

      {/* Línea de progreso integrada en el borde inferior */}
      <div className="secretariat-timer-progress-track">
        <div 
          className={`secretariat-timer-progress-fill ${
            segundosRestantes <= 5 ? 'danger' : segundosRestantes <= 10 ? 'warning' : ''
          }`}
          style={{ width: `${progresoPorcentaje}%` }}
        />
      </div>
    </section>
  );
}
