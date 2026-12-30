import i18n from '../../languages/index.js';
import { useCronometroMesa } from '../../hooks/useRelojDebate';
import React, { useState } from 'react';
import { Play, Pause, RotateCcw, SkipForward, Clock, ChevronUp, ChevronDown, PictureInPicture2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import CountryFlag from '../common/CountryFlag';
import { BotonCampana } from '../common/Campana';
import { sinTurnos } from '../../utils/estadoSala';
import FloatingPipTimer from '../common/FloatingPipTimer';
import FullscreenButtonDropdown from '../common/FullscreenButtonDropdown';
import { usePictureInPictureTimer } from '../../hooks/usePictureInPictureTimer';
import { useTranslation } from 'react-i18next';
import { turnoDe } from '../../../backend/luax/src/shared/debate.mjs';

const CronometroDual = ({
  modoInicial = null,
  isLight,
  isMaximized = false,
  fullscreenMode = 'with_left',
  setFullscreenMode,
  toggleMaximize
}) => {
  const { t } = useTranslation();
  const {
    caucusActivo,
    oradoresCaucus,
    setCaucusActivo,
    controlarRelojDebate
  } = useSession();

  const tipoMocion = (caucusActivo?.activo && caucusActivo.tipo) || modoInicial || 'Caucus Moderado';
  const nombreTipo = t(`sessionValues.${tipoMocion}`, { defaultValue: tipoMocion });
  // El tema es del caucus en curso: el de uno que ya acabó no se queda en pantalla.
  const tema = caucusActivo?.activo ? caucusActivo.tema : t('ui.noTopicAssigned');
  const esTiempoSoloGeneral = sinTurnos(tipoMocion === caucusActivo?.tipo ? caucusActivo : { tipo: tipoMocion });

  // El tiempo es el del reloj compartido del comité: este cronómetro solo lo dibuja y le da órdenes.
  const reloj = useCronometroMesa('CAUCUS');
  const { tiempoTotalSeg, tiempoTotalInicial, tiempoOradorSeg, corriendo } = reloj;
  const { tiempoAsignado } = turnoDe(reloj, reloj.timestamp, 'CAUCUS', oradoresCaucus[0]);
  const ordenar = (comando, payload) => controlarRelojDebate(comando, { ...payload, modo: 'CAUCUS' });
  const [mensajeGuardado, setMensajeGuardado] = useState(false);

  // Hook de Picture-in-Picture interactivo
  const { isPipActive, isSupported: isPipSupported, pipContainer, togglePip, closePip } = usePictureInPictureTimer();

  const handleStartPause = () => ordenar(corriendo ? 'stop' : 'start');
  const handleReset = () => ordenar('reset');
  const handleModificarTiempoOrador = (delta) => ordenar('adjust', { delta });
  const handleModificarTiempoTotal = (delta) => ordenar('sync', {
    tiempoTotalSeg: Math.max(0, tiempoTotalSeg + delta),
    tiempoTotalInicial: Math.max(0, tiempoTotalInicial + delta)
  });

  const handleSiguienteOrador = () => {
    ordenar('next_speaker');
    if (oradoresCaucus.length === 0) return; // nada que guardar
    setMensajeGuardado(true);
    setTimeout(() => setMensajeGuardado(false), 2200);
  };

  const formatTimeWithNegative = (seg) => {
    const isNegative = seg < 0;
    const absSeg = Math.abs(seg);
    const mins = Math.floor(absSeg / 60);
    const secs = absSeg % 60;
    const formatted = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    return isNegative ? `-${formatted}` : formatted;
  };

  const getTimerStyle = (seg, isRunning = false) => {
    if (seg < 0) {
      return { className: 'timer-negative', style: {} };
    }
    if (seg <= 5 && seg >= 0) {
      return { className: isRunning ? 'timer-blink-red' : 'timer-warning-red', style: {} };
    }
    if (seg <= 10 && seg > 5) {
      return { className: 'timer-orange', style: {} };
    }
    return {
      className: '',
      style: {
        backgroundColor: 'var(--timer-display-bg, transparent)',
        border: '1px solid var(--timer-display-border, transparent)',
        color: 'var(--text-color)'
      }
    };
  };

  const oradorActual = oradoresCaucus.length > 0
    ? oradoresCaucus[0]
    : { nombre: i18n.t('flow.noSpeaker', 'Sin orador en turno'), bandera: '🇺🇳', isPlaceholder: true };

  const displayOradorState = getTimerStyle(tiempoOradorSeg, corriendo);
  const displayTotalState = getTimerStyle(tiempoTotalSeg, corriendo);
  const tiempoVisible = formatTimeWithNegative(esTiempoSoloGeneral ? tiempoTotalSeg : tiempoOradorSeg);

  const progresoTotalPorcentaje = tiempoTotalInicial > 0
    ? Math.min(100, Math.max(0, ((tiempoTotalInicial - tiempoTotalSeg) / tiempoTotalInicial) * 100))
    : 0;

  const progresoOradorPorcentaje = tiempoAsignado > 0
    ? Math.min(100, Math.max(0, ((tiempoAsignado - tiempoOradorSeg) / tiempoAsignado) * 100))
    : 0;

  return (
    <div style={{
      position: 'relative',
      padding: '1.2rem',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      boxSizing: 'border-box',
      backgroundColor: 'var(--panel-color)',
      color: 'var(--text-color)',
      gap: '0.8rem'
    }}>
      {/* ── 1. Header Único y Despejado (Estilo GSL) ── */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderBottom: '1px solid var(--border-color)',
        paddingBottom: '0.65rem',
        gap: '0.75rem',
        flexWrap: 'wrap',
        flexShrink: 0
      }}>
        {/* Lado Izquierdo: Orador Actual & Siguiente */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0, flex: '1 1 auto', flexWrap: 'wrap', overflowWrap: 'anywhere' }}>
          {!esTiempoSoloGeneral ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
              <CountryFlag bandera={oradorActual.bandera} nombre={oradorActual.nombre} size="xl" />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.68rem', opacity: 0.6, textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '700' }}>
                    {t('timers.currentSpeaker', 'Orador Actual')}
                  </span>
                  {oradorActual.esProponenteUltimo && (
                    <span style={{
                      fontSize: '0.6rem',
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent-color)',
                      border: '1px solid var(--accent-color)',
                      padding: '1px 5px',
                      borderRadius: '3px',
                      fontWeight: '700'
                    }}>
                      {t('ui.proponent2')}
                    </span>
                  )}
                </div>
                <div style={{ fontWeight: '800', fontSize: '1.25rem', color: 'var(--text-color)', lineHeight: 1.2 }}>
                  {oradorActual.nombre}
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <Clock size={24} style={{ color: 'var(--accent-color)' }} />
              <div>
                <div style={{ fontSize: '0.68rem', opacity: 0.6, textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: '700' }}>
                  {nombreTipo}
                </div>
                <div style={{ fontWeight: '800', fontSize: '1.2rem', color: 'var(--text-color)', lineHeight: 1.2 }}>
                  {tema}
                </div>
              </div>
            </div>
          )}

          {/* Siguiente Orador en Cabecera (como en GSL) */}
          {!esTiempoSoloGeneral && oradoresCaucus.length > 1 && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
              padding: '0.35rem 0.75rem',
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--subborder-color)',
              borderRadius: 'var(--border-radius, 6px)',
              minWidth: 0
            }}>
              <CountryFlag bandera={oradoresCaucus[1].bandera} nombre={oradoresCaucus[1].nombre} size="md" />
              <div>
                <div style={{
                  fontSize: '0.62rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--muted-text)',
                  lineHeight: 1
                }}>
                  {t('timers.nextSpeaker', 'Siguiente')}
                </div>
                <div style={{
                  fontSize: '0.92rem',
                  fontWeight: '750',
                  color: 'var(--text-color)',
                  lineHeight: 1.2,
                  marginTop: '2px'
                }}>
                  {oradoresCaucus[1].nombre}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Lado Derecho: Modo de Caucus / Tema & PiP */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap', minWidth: 0, marginInlineStart: 'auto', overflowWrap: 'anywhere' }}>
          {!esTiempoSoloGeneral && (
            <div style={{ textAlign: 'right', minWidth: 0 }}>
              <div style={{
                fontSize: '0.85rem',
                fontWeight: '800',
                color: 'var(--text-color)',
                lineHeight: 1.2,
                maxWidth: '280px'
              }}>
                {nombreTipo}
              </div>
              <div style={{
                fontSize: '0.72rem',
                color: 'var(--accent-color)',
                fontWeight: '600',
                marginTop: '1px',
                maxWidth: '280px'
              }} title={tema}>
                {tema}
              </div>
            </div>
          )}

          <BotonCampana />
          {isPipSupported && (
            <button
              type="button"
              onClick={togglePip}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem',
                padding: '0.35rem 0.65rem',
                fontSize: '0.74rem',
                borderRadius: 'var(--border-radius, 6px)',
                border: `1px solid ${isPipActive ? 'var(--accent-color)' : 'var(--border-color)'}`,
                backgroundColor: isPipActive ? 'var(--accent-soft)' : 'transparent',
                color: isPipActive ? 'var(--accent-color)' : 'var(--text-color)',
                cursor: 'pointer',
                fontWeight: '600',
                transition: 'all 0.15s ease'
              }}
              title={isPipActive ? t('ui.closePipWindow') : t('ui.openFloatingPipWindow')}
            >
              <PictureInPicture2 size={13} />
              <span>PiP</span>
            </button>
          )}

          {/* Fuera de pantalla completa, el botón ya está en la franja de contexto */}
          {isMaximized && (
            <FullscreenButtonDropdown
              activeTab="DEBATE"
              isMaximized={isMaximized}
              fullscreenMode={fullscreenMode}
              setFullscreenMode={setFullscreenMode}
              toggleMaximize={toggleMaximize}
            />
          )}
        </div>
      </div>

      {/* El caucus ha gastado su tiempo: la Mesa decide si sigue */}
      {caucusActivo?.activo && tiempoTotalInicial > 0 && tiempoTotalSeg <= 0 && (
        <div className="caucus-agotado" role="status">
          <strong><AlertTriangle size={16} aria-hidden="true" />{t('timers.caucusTimeUp')}</strong>
          <button type="button" onClick={() => handleModificarTiempoTotal(300)}>{t('timers.extendCaucus')}</button>
          <button type="button" onClick={() => setCaucusActivo({ ...caucusActivo, activo: false })}>{t('timers.endCaucus')}</button>
        </div>
      )}

      {/* ── Banner de Tiempo Total Caucus (Pegado arriba, justo debajo de las banderas) ── */}
      {tipoMocion === 'Caucus Moderado' && (
        <div style={{
          flexWrap: 'wrap',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '1.25rem',
          padding: '0.5rem 1.25rem',
          backgroundColor: 'var(--input-bg)',
          border: '1px solid var(--subborder-color)',
          borderRadius: 'var(--border-radius, 6px)',
          flexShrink: 0,
          marginTop: '-0.3rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{
              fontSize: '0.82rem',
              color: 'var(--muted-text)',
              fontWeight: '750',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
              lineHeight: 1
            }}>
              {t('timers.totalCaucus', 'Total Caucus')}:
            </span>
            <span style={{
              fontFamily: 'monospace',
              fontVariantNumeric: 'tabular-nums',
              fontWeight: '900',
              fontSize: '2.1rem',
              color: tiempoTotalSeg < 0 ? 'var(--danger-color)' : 'var(--text-color)',
              lineHeight: 1
            }}>
              {formatTimeWithNegative(tiempoTotalSeg)}
            </span>
          </div>

          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => handleModificarTiempoTotal(-60)}
              style={{
                padding: '0.35rem 0.65rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                borderRadius: 'var(--border-radius, 6px)',
                cursor: 'pointer',
                fontSize: '0.82rem',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.subtract1MinuteFromTotalCaucusTime')}
            >
              <ChevronDown size={14} />
              <span>-1m</span>
            </button>
            <button
              type="button"
              onClick={() => handleModificarTiempoTotal(60)}
              style={{
                padding: '0.35rem 0.65rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                borderRadius: 'var(--border-radius, 6px)',
                cursor: 'pointer',
                fontSize: '0.82rem',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.add1MinuteToTotalCaucusTime')}
            >
              <ChevronUp size={14} />
              <span>+1m</span>
            </button>
          </div>
        </div>
      )}

      {/* ── 2. Display Central del Reloj (Exacto a GSL: Masivo y Despejado) ── */}
      <div
        className={(esTiempoSoloGeneral ? displayTotalState : displayOradorState).className}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: 0,
          margin: '0.4rem 0',
          padding: '1rem',
          borderRadius: '10px',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
          backgroundColor: 'var(--timer-display-bg, transparent)',
          border: '1px solid var(--timer-display-border, transparent)',
          boxShadow: (esTiempoSoloGeneral ? displayTotalState : displayOradorState).className ? undefined : 'var(--timer-display-shadow, none)',
          ...(esTiempoSoloGeneral ? displayTotalState : displayOradorState).style
        }}
      >
        <div className="timer-readout" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
          <div className="timer-readout-digits" style={{
            fontWeight: '900',
            '--timer-characters': tiempoVisible.length,
            fontFamily: 'monospace',
            fontVariantNumeric: 'tabular-nums',
            letterSpacing: '0.04em',
            lineHeight: 0.95,
            marginTop: '2px',
            marginBottom: '4px',
            textShadow: 'var(--timer-digits-shadow, none)'
          }}>
            {tiempoVisible}
          </div>

          <div style={{
            fontSize: '0.9rem',
            opacity: 0.8,
            marginTop: '0.4rem',
            fontWeight: '700',
            letterSpacing: '0.03em',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem'
          }}>
            {(esTiempoSoloGeneral ? tiempoTotalSeg : tiempoOradorSeg) < 0 ? (
              <>
                <AlertTriangle size={15} color="var(--danger-color)" />
                <span>{t('timers.overtime', 'TIEMPO EXCEDIDO (OVERTIME)')}</span>
              </>
            ) : esTiempoSoloGeneral ? (
              `${t('timers.totalCaucusTime', 'Tiempo Asignado')}: ${Math.floor(tiempoTotalInicial / 60)} min`
            ) : (
              `${t('timers.assignedTime', 'Tiempo Asignado')}: ${tiempoAsignado}s`
            )}
          </div>
        </div>

        {/* Barra de progreso inferior (estilo GSL) */}
        <div style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: '4px',
          backgroundColor: 'rgba(128, 128, 128, 0.15)'
        }}>
          <div style={{
            height: '100%',
            width: `${esTiempoSoloGeneral ? progresoTotalPorcentaje : progresoOradorPorcentaje}%`,
            background: (esTiempoSoloGeneral ? tiempoTotalSeg : tiempoOradorSeg) <= 5
              ? 'var(--danger-color)'
              : (esTiempoSoloGeneral ? tiempoTotalSeg : tiempoOradorSeg) <= 10
                ? 'var(--warning-color)'
                : 'var(--accent-color)',
            boxShadow: (esTiempoSoloGeneral ? tiempoTotalSeg : tiempoOradorSeg) <= 10
              ? '0 0 12px var(--danger-soft)'
              : 'none',
            transition: 'width 0.4s linear, background 0.3s ease',
            borderRadius: '0 2px 2px 0'
          }} />
        </div>

        {/* Notificación flotante de Guardado (estilo GSL) */}
        {mensajeGuardado && (
          <div style={{
            position: 'absolute',
            top: '8px',
            left: '8px',
            backgroundColor: 'var(--success-solid)',
            color: 'var(--btn-text)',
            fontSize: '0.72rem',
            padding: '0.2rem 0.5rem',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            gap: '0.3rem',
            fontWeight: '700'
          }}>
            <CheckCircle2 size={12} /> {t('common.saved', 'Guardado')}
          </div>
        )}
      </div>

      {/* ── 3. Botonera Inferior (Exacta a GSL: Iniciar Verde, Reiniciar, Steppers, Siguiente Orador) ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', justifyContent: 'center', flexShrink: 0 }}>
        {/* Iniciar / Pausar */}
        <button
          onClick={handleStartPause}
          style={{
            flex: '1 1 120px',
            padding: '0.6rem 0.8rem',
            backgroundColor: corriendo ? 'transparent' : 'var(--btn-bg)',
            color: corriendo ? 'var(--text-color)' : 'var(--btn-text)',
            fontWeight: '700',
            border: corriendo ? '1px solid var(--border-color)' : '1px solid var(--btn-bg)',
            borderRadius: 'var(--border-radius, 6px)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem',
            fontSize: '0.85rem',
            transition: 'all 0.15s ease'
          }}
        >
          {corriendo ? <Pause size={16} /> : <Play size={16} />}
          {corriendo ? t('timers.pause', 'Pausar') : t((esTiempoSoloGeneral ? tiempoTotalSeg < tiempoTotalInicial : tiempoOradorSeg < tiempoAsignado) ? 'agenda.startTimer' : 'timers.start')}
        </button>

        {/* Reiniciar */}
        <button
          onClick={handleReset}
          style={{
            flex: '0 1 45px',
            padding: '0.6rem',
            backgroundColor: 'transparent',
            border: '1px solid var(--border-color)',
            color: 'var(--text-color)',
            fontWeight: '600',
            borderRadius: 'var(--border-radius, 6px)',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '0.85rem'
          }}
          title={t('common.reset', 'Reiniciar')}
        >
          <RotateCcw size={15} />
        </button>

        {/* Steppers de tiempo estilo GSL */}
        {!esTiempoSoloGeneral ? (
          <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
            <button
              onClick={() => handleModificarTiempoOrador(-5)}
              style={{
                padding: '0.6rem 0.45rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                fontWeight: '700',
                borderRadius: 'var(--border-radius, 6px)',
                cursor: 'pointer',
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.subtract5SecondsFromSpeakerTime')}
            >
              <ChevronDown size={13} />
              <span>-5s</span>
            </button>

            <button
              onClick={() => handleModificarTiempoOrador(5)}
              style={{
                padding: '0.6rem 0.45rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                fontWeight: '700',
                borderRadius: 'var(--border-radius, 6px)',
                cursor: 'pointer',
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.add5SecondsToSpeakerTime')}
            >
              <ChevronUp size={13} />
              <span>+5s</span>
            </button>

            <button
              onClick={() => handleModificarTiempoOrador(15)}
              style={{
                padding: '0.6rem 0.45rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                fontWeight: '600',
                borderRadius: 'var(--border-radius, 6px)',
                cursor: 'pointer',
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'center',
                gap: '2px',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.add15SecondsToSpeakerTime')}
            >
              <ChevronUp size={13} />
              <span>+15s</span>
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
            <button
              onClick={() => handleModificarTiempoTotal(-60)}
              style={{
                padding: '0.6rem 0.45rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                fontWeight: '700',
                borderRadius: 'var(--border-radius, 6px)',
                cursor: 'pointer',
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'center',
                gap: '2px'
              }}
              title={t('ui.subtract1Minute')}
            >
              <ChevronDown size={13} />
              <span>-1m</span>
            </button>

            <button
              onClick={() => handleModificarTiempoTotal(60)}
              style={{
                padding: '0.6rem 0.45rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                fontWeight: '700',
                borderRadius: 'var(--border-radius, 6px)',
                cursor: 'pointer',
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'center',
                gap: '2px'
              }}
              title={t('ui.add1Minute')}
            >
              <ChevronUp size={13} />
              <span>+1m</span>
            </button>

            <button
              onClick={() => handleModificarTiempoTotal(300)}
              style={{
                padding: '0.6rem 0.45rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                fontWeight: '600',
                borderRadius: 'var(--border-radius, 6px)',
                cursor: 'pointer',
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'center',
                gap: '2px'
              }}
              title={t('ui.add5Minutes')}
            >
              <ChevronUp size={13} />
              <span>+5m</span>
            </button>
          </div>
        )}

        {/* Siguiente Orador (estilo GSL) */}
        {!esTiempoSoloGeneral && (
          <button
            onClick={handleSiguienteOrador}
            style={{
              flex: '1 1 135px',
              padding: '0.6rem 0.8rem',
              backgroundColor: 'transparent',
              color: 'var(--text-color)',
              fontWeight: '700',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius, 6px)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.4rem',
              fontSize: '0.85rem',
              transition: 'all 0.15s ease'
            }}
            title={t('ui.endContributionAndAdvanceToTheNextSpeaker')}
          >
            <SkipForward size={16} /> {t('timers.nextSpeaker', 'Siguiente Orador')}
          </button>
        )}
      </div>

      {/* Renderizado en Portal del Picture-in-Picture */}
      <FloatingPipTimer
        targetContainer={pipContainer}
        oradorActual={esTiempoSoloGeneral ? null : oradorActual}
        tipoDebate={tipoMocion}
        segundosRestantes={esTiempoSoloGeneral ? tiempoTotalSeg : tiempoOradorSeg}
        tiempoInicial={esTiempoSoloGeneral ? tiempoTotalInicial : tiempoAsignado}
        corriendo={corriendo}
        onToggleTimer={handleStartPause}
        onSiguienteOrador={esTiempoSoloGeneral ? null : handleSiguienteOrador}
        onResetTimer={handleReset}
        onAdjustTime={esTiempoSoloGeneral ? handleModificarTiempoTotal : handleModificarTiempoOrador}
        onClosePip={closePip}
      />
    </div>
  );
};

export default CronometroDual;
