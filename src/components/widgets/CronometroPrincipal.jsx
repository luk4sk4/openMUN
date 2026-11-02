import { useDebateRunning } from '../../hooks/useDebateRunning';
import { useElapsedInterval } from '../../hooks/useElapsedInterval';
import React, { useState, useEffect, useMemo } from 'react';
import { Play, Pause, RotateCcw, Plus, Minus, Square, Download, Clock, CheckCircle2, ArrowRightLeft, Shield, HelpCircle, SkipForward, AlertTriangle, ChevronUp, ChevronDown, PictureInPicture2, Search, X, Users } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import CountryFlag from '../common/CountryFlag';
import FloatingPipTimer from '../common/FloatingPipTimer';
import { usePictureInPictureTimer } from '../../hooks/usePictureInPictureTimer';
import { useTranslation } from 'react-i18next';

const CronometroPrincipal = () => {
  const { t } = useTranslation();
  const { paises, oradoresCola, removerOrador, registrarIntervencion, descargarSesionJSON, actualizarRelojGSL, yieldEvento, cederTiempo } = useSession();

  const [tiempoInicial, setTiempoInicial] = useState(60);
  const [inputSegundos, setInputSegundos] = useState(60);
  const [segundosRestantes, setSegundosRestantes] = useState(60);
  const [corriendo, setCorriendo] = useDebateRunning();
  const [mensajeGuardado, setMensajeGuardado] = useState(false);
  const [modalYieldOpen, setModalYieldOpen] = useState(false);
  const [delegacionDropdownOpen, setDelegacionDropdownOpen] = useState(false);
  const [delegacionBusqueda, setDelegacionBusqueda] = useState('');

  // Hook de Picture-in-Picture interactivo
  const { isPipActive, isSupported: isPipSupported, pipContainer, togglePip, closePip } = usePictureInPictureTimer();

  const oradorActual = oradoresCola.length > 0 ? oradoresCola[0] : { nombre: 'Delegación en uso', bandera: '🇺🇳' };

  // Lista de delegaciones disponibles para ceder tiempo con filtrado por búsqueda
  const delegacionesCeder = useMemo(() => {
    const lista = (paises || []).filter(p => p.nombre !== oradorActual.nombre);
    if (!delegacionBusqueda.trim()) return lista;
    const q = delegacionBusqueda.toLowerCase().trim();
    return lista.filter(p => (p.nombre || '').toLowerCase().includes(q));
  }, [paises, oradorActual.nombre, delegacionBusqueda]);


  // Sincronizar estado del reloj con SessionContext (sin forzar re-renders masivos del árbol)
  useEffect(() => {
    actualizarRelojGSL(segundosRestantes, tiempoInicial, corriendo, false);
  }, [segundosRestantes, tiempoInicial, corriendo, actualizarRelojGSL]);

  // Reaccionar a eventos de Yield
  useEffect(() => {
    if (!yieldEvento) return;
    if (yieldEvento.tipo === 'mesa') {
      setCorriendo(false);
      setSegundosRestantes(tiempoInicial);
    } else if (yieldEvento.tipo === 'delegado') {
      if (typeof yieldEvento.segundosRestantes === 'number') {
        setSegundosRestantes(yieldEvento.segundosRestantes);
      }
      setCorriendo(true); // Comienza inmediatamente
    }
  }, [yieldEvento, tiempoInicial]);

  useElapsedInterval(corriendo, elapsed => {
    setSegundosRestantes(prev => prev - elapsed);
  });

  const handleStartPause = () => setCorriendo(!corriendo);

  const handleReset = () => {
    setCorriendo(false);
    setSegundosRestantes(tiempoInicial);
  };

  const handleAdd5Sec = () => {
    setSegundosRestantes(prev => prev + 5);
  };

  const handleSubtract5Sec = () => {
    setSegundosRestantes(prev => prev - 5);
  };

  const handleAdd15Sec = () => {
    setSegundosRestantes(prev => prev + 15);
  };

  const handleSubtract15Sec = () => {
    setSegundosRestantes(prev => prev - 15);
  };

  const handleCambiarPreset = (nuevosSegundos) => {
    setCorriendo(false);
    setTiempoInicial(nuevosSegundos);
    setSegundosRestantes(nuevosSegundos);
  };

  const handleSiguienteOrador = () => {
    setCorriendo(false);

    let tiempoHabladoExacto = 0;
    let overtime = 0;
    if (segundosRestantes < 0) {
      overtime = Math.abs(segundosRestantes);
      tiempoHabladoExacto = tiempoInicial + overtime;
    } else {
      tiempoHabladoExacto = tiempoInicial - segundosRestantes;
    }

    if (oradoresCola.length > 0) {
      registrarIntervencion(oradoresCola[0].nombre, tiempoInicial, tiempoHabladoExacto, overtime);
      removerOrador(oradoresCola[0].id);
    }

    setMensajeGuardado(true);
    setTimeout(() => setMensajeGuardado(false), 2500);

    setSegundosRestantes(tiempoInicial);
  };

  const handleEjecutarYield = (tipo, destino = '') => {
    cederTiempo(tipo, destino);
    setModalYieldOpen(false);
  };

  // Escuchar eventos globales de atajos de teclado
  useEffect(() => {
    const handleToggle = () => setCorriendo(prev => !prev);
    const handleNext = () => handleSiguienteOrador();
    const handleResetEv = () => handleReset();
    const handleAdjust = (e) => {
      const delta = e.detail?.delta || 0;
      setSegundosRestantes(prev => prev + delta);
    };

    window.addEventListener('openmun_hotkey_toggle_timer', handleToggle);
    window.addEventListener('openmun_hotkey_next_speaker', handleNext);
    window.addEventListener('openmun_hotkey_reset_timer', handleResetEv);
    window.addEventListener('openmun_hotkey_adjust_time', handleAdjust);

    return () => {
      window.removeEventListener('openmun_hotkey_toggle_timer', handleToggle);
      window.removeEventListener('openmun_hotkey_next_speaker', handleNext);
      window.removeEventListener('openmun_hotkey_reset_timer', handleResetEv);
      window.removeEventListener('openmun_hotkey_adjust_time', handleAdjust);
    };
  }, [tiempoInicial, segundosRestantes, oradoresCola, removerOrador, registrarIntervencion]);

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
        backgroundColor: 'var(--surface-well)',
        boxShadow: 'var(--timer-display-shadow)',
        color: 'var(--ink-12)'
      }
    };
  };

  const displayState = getTimerStyle(segundosRestantes, corriendo);

  const progresoPorcentaje = tiempoInicial > 0
    ? Math.min(100, Math.max(0, ((tiempoInicial - segundosRestantes) / tiempoInicial) * 100))
    : 0;

  return (
    <div style={{
      position: 'relative',
      padding: '1.15rem 1.25rem',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      boxSizing: 'border-box',
      backgroundColor: 'transparent',
      color: 'var(--ink-12)',
    }}>
      {/* Header Orador con Máxima Visibilidad y Vista Previa del Siguiente Orador */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '0.5px solid var(--hairline)', paddingBottom: '0.65rem', gap: '0.6rem', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
          <CountryFlag bandera={oradorActual.bandera} nombre={oradorActual.nombre} size="xl" />
          <div>
            <div style={{ fontSize: '0.68rem', color: 'var(--ink-9)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>
              {t('timers.currentSpeaker', 'En uso de la palabra')}
            </div>
            <div style={{ fontWeight: 600, fontSize: '1.15rem', color: 'var(--ink-12)', lineHeight: 1.25 }}>
              {oradorActual.nombre}
            </div>
            {oradoresCola.length > 1 && (
              <div style={{ fontSize: '0.74rem', color: 'var(--ink-10)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span>{t('timers.nextLabel', 'En preparación')}:</span>
                <CountryFlag bandera={oradoresCola[1].bandera} nombre={oradoresCola[1].nombre} size="xs" />
                <span style={{ color: 'var(--ink-12)', fontWeight: 500 }}>{oradoresCola[1].nombre}</span>
              </div>
            )}
          </div>
        </div>

        {/* Presets, Tiempo Exacto & PiP */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {isPipSupported && (
            <button
              type="button"
              onClick={togglePip}
              className="tactile-btn-secondary"
              style={{
                height: '28px',
                padding: '0 0.55rem',
                fontSize: '0.72rem',
                color: isPipActive ? 'var(--btn-bg)' : 'var(--ink-11)'
              }}
              title={isPipActive ? 'Cerrar ventana Picture-in-Picture' : 'Abrir ventana flotante Picture-in-Picture'}
            >
              <PictureInPicture2 size={13} />
              <span>PiP</span>
            </button>
          )}

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              backgroundColor: 'var(--surface-well)',
              border: '0.5px solid var(--hairline)',
              borderRadius: '6px',
              padding: '2px',
              gap: '2px'
            }}
          >
            {[45, 60, 90, 120].map(s => {
              const active = tiempoInicial === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setInputSegundos(s);
                    handleCambiarPreset(s);
                  }}
                  style={{
                    height: '24px',
                    padding: '0 0.48rem',
                    fontSize: '0.72rem',
                    borderRadius: '4px',
                    border: 'none',
                    backgroundColor: active ? 'var(--surface-control)' : 'transparent',
                    color: active ? 'var(--ink-12)' : 'var(--ink-10)',
                    boxShadow: active ? 'var(--shadow-button)' : 'none',
                    cursor: 'pointer',
                    fontWeight: active ? 600 : 500
                  }}
                >
                  {s}s
                </button>
              );
            })}
          </div>

          {/* Selector de Tiempo Exacto */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.25rem',
            backgroundColor: 'var(--surface-well)',
            padding: '0.15rem 0.4rem',
            borderRadius: '6px',
            border: '0.5px solid var(--hairline)'
          }}>
            <input
              type="number"
              min="1"
              max="3600"
              className="no-spin tabular-nums"
              value={inputSegundos}
              onChange={(e) => {
                const val = Math.max(1, parseInt(e.target.value) || 0);
                setInputSegundos(val);
                handleCambiarPreset(val);
              }}
              style={{
                width: '40px',
                padding: '0.12rem 0.2rem',
                borderRadius: '4px',
                fontSize: '0.75rem',
                fontWeight: 600,
                textAlign: 'center',
                color: 'var(--ink-12)'
              }}
              title="Segundos exactos"
            />
            <span style={{ fontSize: '0.68rem', color: 'var(--ink-9)' }}>s</span>
          </div>
        </div>
      </div>

      {/* Reloj Display Táctil con Números Tabulares */}
      <div
        className={displayState.className}
        style={{
          margin: '0.75rem 0',
          padding: '1.35rem 1rem 1.55rem 1rem',
          borderRadius: '10px',
          textAlign: 'center',
          position: 'relative',
          overflow: 'hidden',
          ...displayState.style
        }}
      >
        <div>
          <div
            data-timer-display
            className="reloj-gsl-display tabular-nums"
            style={{
              fontWeight: 600,
              fontSize: 'clamp(4.6rem, 9.5vw, 6.8rem)',
              fontFamily: 'var(--font-mono)',
              letterSpacing: '-0.03em',
              lineHeight: 0.96,
              marginTop: '4px',
              marginBottom: '6px'
            }}
          >
            {formatTimeWithNegative(segundosRestantes)}
          </div>
          <div className="tabular-nums" style={{ fontSize: '0.78rem', color: 'var(--ink-10)', marginTop: '0.35rem', fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}>
            {segundosRestantes < 0 ? (
              <>
                <AlertTriangle size={14} color="#ef4444" />
                <span style={{ color: '#ef4444', fontWeight: 600 }}>{t('timers.overtime', 'Tiempo excedido')}</span>
              </>
            ) : (
              `${t('timers.assignedTime', 'Tiempo asignado')}: ${tiempoInicial}s`
            )}
          </div>
        </div>

        {/* Barra de progreso inferior fina (3px) */}
        <div style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: '3px',
          backgroundColor: 'var(--hairline)'
        }}>
          <div style={{
            height: '100%',
            width: `${progresoPorcentaje}%`,
            backgroundColor: segundosRestantes <= 5
              ? '#ef4444'
              : segundosRestantes <= 10
                ? '#f59e0b'
                : 'var(--btn-bg)',
            transition: 'width 0.35s linear, background-color 0.25s ease',
            borderRadius: '0 3px 3px 0'
          }} />
        </div>

        {mensajeGuardado && (
          <div style={{
            position: 'absolute',
            top: '10px',
            left: '10px',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            color: '#10b981',
            fontSize: '0.72rem',
            fontWeight: 600,
            padding: '0.2rem 0.55rem',
            borderRadius: '9999px',
            display: 'flex',
            alignItems: 'center',
            gap: '0.3rem'
          }}>
            <CheckCircle2 size={12} /> {t('common.saved', 'Registrado')}
          </div>
        )}
      </div>

      {/* Botones de Control Táctiles (1 solo Primario, resto Secundarios elevados) */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', justifyContent: 'center', alignItems: 'center' }}>
        <button
          type="button"
          onClick={handleStartPause}
          className="tactile-btn-primary"
          style={{
            flex: '1 1 125px',
            height: '36px',
            backgroundColor: corriendo ? 'var(--ink-12)' : 'var(--btn-bg)',
            color: corriendo ? 'var(--ink-1)' : '#ffffff'
          }}
        >
          {corriendo ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
          <span>{corriendo ? t('timers.pause', 'Pausar') : t('timers.start', 'Iniciar')}</span>
        </button>

        <button
          type="button"
          onClick={handleReset}
          className="tactile-btn-secondary"
          style={{ height: '36px', width: '38px', padding: 0 }}
          title="Reiniciar cronómetro"
        >
          <RotateCcw size={14} />
        </button>

        <div style={{ display: 'inline-flex', gap: '0.25rem', alignItems: 'center' }}>
          <button
            type="button"
            onClick={handleSubtract5Sec}
            className="tactile-btn-secondary tabular-nums"
            style={{ height: '36px', padding: '0 0.55rem', color: 'var(--ink-11)' }}
            title="Restar 5 segundos"
          >
            <span>-5s</span>
          </button>

          <button
            type="button"
            onClick={handleAdd5Sec}
            className="tactile-btn-secondary tabular-nums"
            style={{ height: '36px', padding: '0 0.55rem', color: 'var(--ink-11)' }}
            title="Sumar 5 segundos"
          >
            <span>+5s</span>
          </button>

          <button
            type="button"
            onClick={handleAdd15Sec}
            className="tactile-btn-secondary tabular-nums"
            style={{ height: '36px', padding: '0 0.55rem', color: 'var(--ink-11)' }}
            title="Sumar 15 segundos"
          >
            <span>+15s</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setModalYieldOpen(true)}
          disabled={oradoresCola.length === 0}
          className="tactile-btn-secondary"
          style={{
            flex: '1 1 110px',
            height: '36px'
          }}
          title="Ceder el tiempo restante (Yield)"
        >
          <ArrowRightLeft size={14} />
          <span>{t('timers.yield', 'Ceder')}</span>
        </button>

        <button
          type="button"
          onClick={handleSiguienteOrador}
          className="tactile-btn-secondary"
          style={{
            flex: '1 1 130px',
            height: '36px',
            color: 'var(--ink-12)',
            fontWeight: 600
          }}
          title="Concluir turno y avanzar al siguiente orador"
        >
          <SkipForward size={14} />
          <span>{t('timers.nextSpeaker', 'Siguiente')}</span>
        </button>
      </div>

      {/* Menú/Modal de Yield dentro del Cronómetro */}
      {modalYieldOpen && (
        <div style={{
          position: 'absolute',
          top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(8px)',
          zIndex: 50,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '0.8rem',
          boxSizing: 'border-box',
          borderRadius: 'var(--border-radius)'
        }}>
          <div style={{
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius)',
            padding: '1rem',
            width: '100%',
            maxWidth: '320px',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            color: 'var(--text-color)',
            boxShadow: '0 12px 30px rgba(0,0,0,0.5)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <ArrowRightLeft size={18} color="#3b82f6" />
              <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: '700' }}>
                {t('timers.yield', 'Ceder el tiempo (Yield)')}
              </h4>
            </div>

            <p style={{ margin: 0, fontSize: '0.8rem', opacity: 0.75, lineHeight: 1.35 }}>
              {t('timers.yieldDesc', 'El orador actual')} (<strong>{oradorActual.nombre}</strong>) {t('timers.yieldDescSuffix', 'cede su tiempo')} ({segundosRestantes}s) {t('timers.yieldDescTo', 'a')}:
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <button
                onClick={() => handleEjecutarYield('mesa')}
                style={{
                  padding: '0.55rem 0.75rem',
                  backgroundColor: 'var(--card-header-bg)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  color: 'var(--text-color)',
                  fontWeight: '600',
                  fontSize: '0.83rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  textAlign: 'left'
                }}
              >
                <Shield size={16} color="#eab308" /> {t('timers.yieldChair', 'A la Mesa (Chair)')}
              </button>

              <button
                onClick={() => handleEjecutarYield('preguntas')}
                style={{
                  padding: '0.55rem 0.75rem',
                  backgroundColor: 'var(--card-header-bg)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  color: 'var(--text-color)',
                  fontWeight: '600',
                  fontSize: '0.83rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  textAlign: 'left'
                }}
              >
                <HelpCircle size={16} color="#3b82f6" /> {t('timers.yieldQuestions', 'A Preguntas del Pleno')}
              </button>

              <div style={{ borderTop: '1px solid var(--subborder-color)', paddingTop: '0.45rem' }}>
                <div style={{ fontSize: '0.73rem', opacity: 0.7, marginBottom: '0.35rem', fontWeight: '600' }}>
                  {t('timers.yieldDelegation', 'A otra Delegación:')}
                </div>

                {/* Botón trigger del selector de delegación */}
                <button
                  type="button"
                  onClick={() => setDelegacionDropdownOpen(prev => !prev)}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.65rem',
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-color)',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                    textAlign: 'left'
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', opacity: 0.85 }}>
                    <Users size={15} color="#3b82f6" />
                    <span>{t('timers.selectDelegation', 'Seleccionar delegación...')}</span>
                  </span>
                  {delegacionDropdownOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>

                {/* Menú desplegable flotante con CountryFlag y búsqueda */}
                {delegacionDropdownOpen && (
                  <div style={{
                    marginTop: '0.35rem',
                    backgroundColor: 'var(--panel-color)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.55)',
                    overflow: 'hidden',
                    display: 'flex',
                    flexDirection: 'column',
                    maxHeight: '190px'
                  }}>
                    {/* Buscador Rápido de Delegación */}
                    <div style={{
                      padding: '0.35rem 0.5rem',
                      borderBottom: '1px solid var(--subborder-color)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      backgroundColor: 'var(--card-header-bg)'
                    }}>
                      <Search size={13} style={{ opacity: 0.6, flexShrink: 0 }} />
                      <input
                        type="text"
                        autoFocus
                        value={delegacionBusqueda}
                        onChange={e => setDelegacionBusqueda(e.target.value)}
                        placeholder="Buscar delegación..."
                        style={{
                          width: '100%',
                          background: 'transparent',
                          border: 'none',
                          outline: 'none',
                          color: 'var(--text-color)',
                          fontSize: '0.75rem'
                        }}
                      />
                      {delegacionBusqueda && (
                        <button
                          type="button"
                          onClick={() => setDelegacionBusqueda('')}
                          style={{ background: 'transparent', border: 'none', color: 'var(--muted-text)', cursor: 'pointer', padding: 0 }}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    {/* Lista con Banderas Gráficas Reales */}
                    <div style={{ overflowY: 'auto', flex: 1, padding: '0.2rem' }}>
                      {delegacionesCeder.length === 0 ? (
                        <div style={{ padding: '0.75rem', textAlign: 'center', fontSize: '0.73rem', color: 'var(--muted-text)' }}>
                          No se encontraron delegaciones
                        </div>
                      ) : (
                        delegacionesCeder.map(p => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setDelegacionDropdownOpen(false);
                              setDelegacionBusqueda('');
                              handleEjecutarYield('delegado', p.nombre);
                            }}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.4rem 0.55rem',
                              border: 'none',
                              borderRadius: '4px',
                              backgroundColor: 'transparent',
                              color: 'var(--text-color)',
                              fontSize: '0.78rem',
                              fontWeight: '600',
                              cursor: 'pointer',
                              textAlign: 'left',
                              transition: 'background-color 0.15s ease'
                            }}
                            onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--card-hover, rgba(255,255,255,0.06))'}
                            onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                          >
                            <CountryFlag country={p} bandera={p.bandera} nombre={p.nombre} size="sm" />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {p.nombre}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <button
              onClick={() => {
                setModalYieldOpen(false);
                setDelegacionDropdownOpen(false);
                setDelegacionBusqueda('');
              }}
              style={{
                marginTop: '0.2rem',
                padding: '0.4rem',
                backgroundColor: 'transparent',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                borderRadius: '5px',
                cursor: 'pointer',
                fontSize: '0.78rem',
                fontWeight: '600'
              }}
            >
              {t('common.cancel', 'Cancelar')}
            </button>
          </div>
        </div>
      )}

      {/* Renderizado en Portal del Picture-in-Picture */}
      <FloatingPipTimer
        targetContainer={pipContainer}
        oradorActual={oradorActual}
        tipoDebate="GSL"
        segundosRestantes={segundosRestantes}
        tiempoInicial={tiempoInicial}
        corriendo={corriendo}
        onToggleTimer={handleStartPause}
        onSiguienteOrador={handleSiguienteOrador}
        onResetTimer={handleReset}
        onClosePip={closePip}
      />
    </div>
  );
};

export default CronometroPrincipal;
