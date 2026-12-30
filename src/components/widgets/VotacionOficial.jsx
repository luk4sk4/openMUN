import React, { useState, useMemo } from 'react';
import { mayoriasDe, soloObserva, votosDe } from '../../utils/votacion';
import {
  Crown,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ArrowUpDown,
  Search,
  ShieldAlert,
  ListChecks,
  Check,
  X,
  Minus,
  Info,
  HelpCircle,
  Scale,
  ArrowRight
} from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { filtrarDelegaciones } from '../../utils/paises';
import { ListaDerechos } from './VotosConDerechos';
import CountryFlag from '../common/CountryFlag';
import { useTranslation } from 'react-i18next';
import { useVotacion } from '../../hooks/useVotacion';
import { BotonVotacion, MayoriasCamara, PaseDeLista, ReglasVotacion } from './ControlVotacion';

const VotacionOficial = () => {
  const { t } = useTranslation();
  const { votacionSesion, registrarVotoPais, configurarVotacion, siguienteTemaAgenda, camara } = useSession();
  const votacion = useVotacion();
  const { paises, votantes, votos, resultado, textoRequerido, tipoVotacion, tipoMayoria, aplicarVeto, hayVeto,
    enTurno } = votacion;
  const modoRollCall = Boolean(enTurno);

  const [busqueda, setBusqueda] = useState('');
  const [criterioOrden, setCriterioOrden] = useState('alphabetical_asc'); // 'alphabetical_asc' | 'alphabetical_desc' | 'vote_status' | 'p5_veto' | 'roll_call'

  const asunto = votacionSesion?.asunto ?? t('ui.draftResolutionMotion');
  const totalAsistentes = resultado.asistentes;
  // Umbrales de cada mayoría con la gente que hay ahora en la sala
  const { simple: reqSimpleQuorum, dosTercios: reqDosTerciosQuorum } = mayoriasDe(totalAsistentes);
  const { favor, contra, abstencion, emitidos: votosEmitidos, requeridos, finalizada, pendientes: votosPendientes, vetada: vetoEjercido, vetos: paisesConVetoEfectuado } = resultado;

  let estadoVotacion = 'SIN_VOTOS';
  let mensajeDictamen = t('voting.noVotesYet', 'Sin votaciones registradas aún.');

  if (resultado.decidida) {
    estadoVotacion = resultado.aprobada ? 'APROBADA' : 'REPROBADA';
    mensajeDictamen = t(resultado.aprobada ? 'voting.approvedByChair' : 'voting.rejectedByChair', { favor, contra, abstencion });
  } else if (votosEmitidos === 0 && totalAsistentes === 0) {
    estadoVotacion = 'SIN_VOTOS';
    mensajeDictamen = t('voting.noDelegationsYet', 'Sin delegaciones registradas ni votaciones aún.');
  } else if (votosEmitidos === 0) {
    estadoVotacion = 'SIN_VOTOS';
    mensajeDictamen = `${t('voting.noVotesRegistered', 'No se han registrado votos todavía.')} ${requeridos ? t('counts.votesToPass', { count: requeridos }) : ''}`;
  } else if (vetoEjercido) {
    estadoVotacion = 'VETADA';
    const nombresVeto = paisesConVetoEfectuado.map(p => p.nombre).join(', ');
    mensajeDictamen = `${t('voting.vetoedBy', 'REPROBADA POR VETO (Veto ejercido por:')} ${nombresVeto})`;
  } else if (finalizada) {
    if (resultado.superada) {
      estadoVotacion = 'APROBADA';
      mensajeDictamen = `${t('voting.passedExclamation', '¡APROBADA!')} (${favor} ${t('voting.inFavor', 'A Favor')} vs ${contra} ${t('voting.against', 'En Contra')}${abstencion > 0 ? `, ${t('counts.abstentions', { count: abstencion })}` : ''})`;
    } else {
      estadoVotacion = 'REPROBADA';
      mensajeDictamen = `${t('voting.rejectedLabel', 'REPROBADA')} (${favor} ${t('voting.inFavor', 'A Favor')} vs ${contra} ${t('voting.against', 'En Contra')} — ${t('voting.requires', 'Requiere')}: ${textoRequerido})`;
    }
  } else {
    estadoVotacion = 'EN_PROCESO';
    const votosFaltantes = Math.max(0, requeridos - favor);
    mensajeDictamen = `${t('voting.inProgress', 'Votación en proceso...')} (${favor}/${requeridos} ${t('voting.needed', 'necesarios')}, ${t('voting.missing', 'faltan')} ${votosFaltantes} ${t('voting.inFavor', 'a favor')})`;
  }

  // Lista de Países procesada para vista principal
  const listaPaisesProcesada = useMemo(() => {
    const result = [...filtrarDelegaciones(paises, busqueda)];

    result.sort((a, b) => {
      if (criterioOrden === 'alphabetical_asc') return a.nombre.localeCompare(b.nombre, 'es');
      if (criterioOrden === 'alphabetical_desc') return b.nombre.localeCompare(a.nombre, 'es');
      if (criterioOrden === 'vote_status') {
        const orderMap = { favor: 1, contra: 2, abstencion: 3, undefined: 4 };
        return (orderMap[votos[a.id]] || 4) - (orderMap[votos[b.id]] || 4);
      }
      if (criterioOrden === 'p5_veto') {
        if (a.veto === b.veto) return a.nombre.localeCompare(b.nombre, 'es');
        return a.veto ? -1 : 1;
      }
      if (criterioOrden === 'roll_call') {
        const statusMap = { 'Presente y Votando': 1, 'Presente': 2, 'Ausente': 3 };
        return (statusMap[a.estatus] || 4) - (statusMap[b.estatus] || 4);
      }
      return 0;
    });

    return result;
  }, [paises, busqueda, criterioOrden, votos]);

  return (
    <div style={{
      padding: '0.65rem 0.75rem',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      boxSizing: 'border-box',
      backgroundColor: 'var(--panel-color)',
      color: 'var(--text-color)',
      fontFamily: 'var(--font-family)',
      borderRadius: 'var(--border-radius)',
      border: 'none',
      gap: '0.4rem',
      fontSize: '0.85rem'
    }}>
      {/* ── Header: Asunto y Selectores de Configuración (Consolidados en 2 Filas) ── */}
      <div style={{
        backgroundColor: 'var(--card-header-bg)',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--border-radius)',
        padding: '0.45rem 0.65rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.4rem'
      }}>
        {/* Fila 1: Asunto del Proyecto/Moción + Toggle Veto P5 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1, minWidth: 0 }}>
            <input
              type="text"
              value={asunto}
              onChange={e => configurarVotacion({ asunto: e.target.value })}
              placeholder={t('voting.subjectPlaceholder', 'Asunto o Título del Proyecto de Resolución / Moción...')}
              style={{
                width: '100%',
                backgroundColor: 'var(--input-bg, transparent)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--border-radius)',
                color: 'var(--text-color)',
                fontFamily: 'var(--font-family)',
                fontWeight: '700',
                fontSize: '0.82rem',
                outline: 'none',
                padding: '0.22rem 0.5rem',
                transition: 'border-color 0.15s ease'
              }}
            />
          </div>

          {/* Veto P5: solo si puede contar (sustantiva y alguien con veto en la sala) */}
          {hayVeto && <button
            type="button"
            aria-pressed={aplicarVeto}
            onClick={() => configurarVotacion({ aplicarVeto: !aplicarVeto })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.25rem 0.6rem',
              borderRadius: 'var(--border-radius)',
              border: `1px solid ${aplicarVeto ? 'var(--warning-color)' : 'var(--border-color)'}`,
              backgroundColor: aplicarVeto ? 'var(--warning-soft)' : 'var(--input-bg, var(--panel-color))',
              color: aplicarVeto ? 'var(--warning-color)' : 'var(--muted-text)',
              fontSize: '0.73rem',
              fontWeight: '700',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              transition: 'all 0.15s ease',
              flexShrink: 0
            }}
            title={t('ui.enableDisableP5VetoEvaluation')}
          >
            <Crown size={12} color={aplicarVeto ? 'var(--warning-color)' : 'currentColor'} />
            <span>{t('voting.vetoP5', 'Veto P5')}: {aplicarVeto ? t('common.activeOn', 'ON') : t('common.inactiveOff', 'OFF')}</span>
          </button>}
        </div>

        {/* Fila 2: Tipo de Votación + Selector de Mayoría Compacto */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.73rem' }}>
          {/* Votación Procedimental vs Sustantiva */}
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            backgroundColor: 'var(--input-bg, var(--panel-color))',
            padding: '2px',
            borderRadius: 'var(--border-radius)',
            border: '1px solid var(--border-color)'
          }}>
            <button
              type="button"
              aria-pressed={tipoVotacion === 'procedural'}
              onClick={() => configurarVotacion({ tipoVotacion: 'procedural' })}
              style={{
                padding: '0.22rem 0.55rem',
                fontSize: '0.72rem',
                fontWeight: tipoVotacion === 'procedural' ? '750' : '600',
                borderRadius: 'calc(var(--border-radius) - 2px)',
                border: `1px solid ${tipoVotacion === 'procedural' ? 'var(--accent-color)' : 'transparent'}`,
                backgroundColor: tipoVotacion === 'procedural' ? 'var(--accent-soft)' : 'transparent',
                color: tipoVotacion === 'procedural' ? 'var(--accent-color)' : 'var(--muted-text)',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.proceduralVoteAbstentionProhibited')}
            >
              {t('voting.proceduralShort', 'Procedimental')}
            </button>
            <button
              type="button"
              aria-pressed={tipoVotacion === 'substantive'}
              onClick={() => configurarVotacion({ tipoVotacion: 'substantive' })}
              style={{
                padding: '0.22rem 0.55rem',
                fontSize: '0.72rem',
                fontWeight: tipoVotacion === 'substantive' ? '750' : '600',
                borderRadius: 'calc(var(--border-radius) - 2px)',
                border: `1px solid ${tipoVotacion === 'substantive' ? 'var(--accent-color)' : 'transparent'}`,
                backgroundColor: tipoVotacion === 'substantive' ? 'var(--accent-soft)' : 'transparent',
                color: tipoVotacion === 'substantive' ? 'var(--accent-color)' : 'var(--muted-text)',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.substantiveVoteAbstentionAllowed')}
            >
              {t('voting.substantiveShort', 'Sustantiva')}
            </button>
          </div>

          {/* Selector de Mayoría en Pastillas Compactas: las de la cámara, si es un parlamento */}
          {camara?.mayorias.length ? <MayoriasCamara camara={camara} sesion={votacionSesion} /> : <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            backgroundColor: 'var(--input-bg, var(--panel-color))',
            padding: '2px',
            borderRadius: 'var(--border-radius)',
            border: '1px solid var(--border-color)'
          }}>
            <button
              type="button"
              aria-pressed={tipoMayoria === 'simple'}
              onClick={() => configurarVotacion({ tipoMayoria: 'simple' })}
              style={{
                padding: '0.22rem 0.55rem',
                borderRadius: 'calc(var(--border-radius) - 2px)',
                border: `1px solid ${tipoMayoria === 'simple' ? 'var(--accent-color)' : 'transparent'}`,
                backgroundColor: tipoMayoria === 'simple' ? 'var(--accent-soft)' : 'transparent',
                color: tipoMayoria === 'simple' ? 'var(--accent-color)' : 'var(--muted-text)',
                cursor: 'pointer',
                fontSize: '0.72rem',
                fontWeight: tipoMayoria === 'simple' ? '750' : '600',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.simpleMajority501RequiresVotes', { v0: reqSimpleQuorum })}
            >
              {t('voting.simpleShort', 'Simple')} ({reqSimpleQuorum})
            </button>
            <button
              type="button"
              aria-pressed={tipoMayoria === '2/3'}
              onClick={() => configurarVotacion({ tipoMayoria: '2/3' })}
              style={{
                padding: '0.22rem 0.55rem',
                borderRadius: 'calc(var(--border-radius) - 2px)',
                border: `1px solid ${tipoMayoria === '2/3' ? 'var(--accent-color)' : 'transparent'}`,
                backgroundColor: tipoMayoria === '2/3' ? 'var(--accent-soft)' : 'transparent',
                color: tipoMayoria === '2/3' ? 'var(--accent-color)' : 'var(--muted-text)',
                cursor: 'pointer',
                fontSize: '0.72rem',
                fontWeight: tipoMayoria === '2/3' ? '750' : '600',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.qualifiedMajority23RequiresVotes', { v0: reqDosTerciosQuorum })}
            >
              {t('voting.twoThirdsShort', '2/3')} ({reqDosTerciosQuorum})
            </button>
            <button
              type="button"
              aria-pressed={tipoMayoria === 'consensus'}
              onClick={() => configurarVotacion({ tipoMayoria: 'consensus' })}
              style={{
                padding: '0.22rem 0.55rem',
                borderRadius: 'calc(var(--border-radius) - 2px)',
                border: `1px solid ${tipoMayoria === 'consensus' ? 'var(--accent-color)' : 'transparent'}`,
                backgroundColor: tipoMayoria === 'consensus' ? 'var(--accent-soft)' : 'transparent',
                color: tipoMayoria === 'consensus' ? 'var(--accent-color)' : 'var(--muted-text)',
                cursor: 'pointer',
                fontSize: '0.72rem',
                fontWeight: tipoMayoria === 'consensus' ? '750' : '600',
                transition: 'all 0.15s ease'
              }}
              title={t('ui.consensus100Requires0VotesAgainst')}
            >
              {t('voting.consensusShort', 'Consenso')}
            </button>
          </div>}
        </div>

        {/* Fila 3: la última palabra de la Mesa y el mínimo de votos */}
        <ReglasVotacion votacion={votacion} />
      </div>

      {/* ── Banner de Estado del Dictamen & Acciones de Votación ── */}
      <div style={{
        padding: '0.45rem 0.7rem',
        borderRadius: 'var(--border-radius)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        backgroundColor: estadoVotacion === 'APROBADA' ? 'var(--success-soft)' :
          (estadoVotacion === 'VETADA' || estadoVotacion === 'REPROBADA') ? 'var(--danger-soft)' :
            estadoVotacion === 'EN_PROCESO' ? 'var(--info-soft)' : 'var(--card-header-bg)',
        border: `1px solid ${estadoVotacion === 'APROBADA' ? 'var(--success-color)' :
          (estadoVotacion === 'VETADA' || estadoVotacion === 'REPROBADA') ? 'var(--danger-color)' :
            estadoVotacion === 'EN_PROCESO' ? 'var(--info-color)' : 'var(--border-color)'
        }`,
        gap: '0.5rem',
        transition: 'all 0.2s ease'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: '180px', flex: '1 1 auto' }}>
          {estadoVotacion === 'APROBADA' && <CheckCircle2 size={16} color="var(--success-color)" style={{ flexShrink: 0 }} />}
          {estadoVotacion === 'VETADA' && <ShieldAlert size={16} color="var(--danger-color)" style={{ flexShrink: 0 }} />}
          {estadoVotacion === 'REPROBADA' && <XCircle size={16} color="var(--danger-color)" style={{ flexShrink: 0 }} />}
          {estadoVotacion === 'EN_PROCESO' && <Info size={16} color="var(--info-color)" style={{ flexShrink: 0 }} />}
          {estadoVotacion === 'SIN_VOTOS' && <HelpCircle size={16} style={{ color: 'var(--muted-text)', opacity: 0.8, flexShrink: 0 }} />}

          <div style={{ minWidth: 0 }}>
            <div style={{
              fontWeight: '750',
              fontSize: '0.82rem',
              color: estadoVotacion === 'APROBADA' ? 'var(--success-color)' :
                (estadoVotacion === 'VETADA' || estadoVotacion === 'REPROBADA') ? 'var(--danger-color)' :
                  estadoVotacion === 'EN_PROCESO' ? 'var(--info-color)' : 'var(--text-color)',
              lineHeight: 1.25
            }}>
              {mensajeDictamen}
            </div>
            <div style={{ fontSize: '0.68rem', color: 'var(--muted-text)', marginTop: '2px' }}>
              {t('voting.target', 'Meta')}: <strong style={{ color: 'var(--text-color)', fontVariantNumeric: 'tabular-nums' }}>{textoRequerido}</strong> | {t('voting.castVotes', 'Emitidos')}: <strong style={{ color: 'var(--text-color)', fontVariantNumeric: 'tabular-nums' }}>{votosEmitidos}/{totalAsistentes}</strong>
            </div>
          </div>
        </div>

        {/* Acciones principales de votación */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flexWrap: 'wrap' }}>
          {finalizada && (
            <button
              type="button"
              onClick={votacion.siguienteTema}
              title={siguienteTemaAgenda
                ? `${t('voting.goToNextTopicTitle', 'Avanzar automáticamente al siguiente punto de agenda')}: ${siguienteTemaAgenda.titulo}`
                : t('voting.goToNextTopicTitle', 'Avanzar automáticamente al siguiente punto de agenda')}
              style={{
                padding: '0.35rem 0.75rem',
                backgroundColor: 'var(--input-bg, var(--panel-color))',
                border: '1px solid var(--border-color)',
                color: 'var(--text-color)',
                borderRadius: 'var(--border-radius)',
                fontWeight: '750',
                fontSize: '0.74rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                transition: 'all 0.15s ease'
              }}
            >
              <span>{t('voting.goToNextTopic', 'Ir a siguiente tema')}</span>
              <ArrowRight size={12} />
            </button>
          )}
          <BotonVotacion votacion={votacion} />
          <button
            type="button"
            aria-pressed={modoRollCall}
            onClick={modoRollCall ? votacion.dejarPase : votacion.empezarPase}
            disabled={!totalAsistentes}
            style={{
              padding: '0.35rem 0.75rem',
              backgroundColor: modoRollCall ? 'var(--accent-soft)' : 'var(--input-bg, var(--panel-color))',
              border: `1px solid ${modoRollCall ? 'var(--accent-color)' : 'var(--border-color)'}`,
              color: modoRollCall ? 'var(--accent-color)' : 'var(--text-color)',
              borderRadius: 'var(--border-radius)',
              fontWeight: '650',
              fontSize: '0.74rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem'
            }}
          >
            <ListChecks size={13} />
            <span>{modoRollCall ? t('voting.exitRollCall') : t('voting.startRollCall')}</span>
          </button>
          <button
            type="button"
            onClick={votacion.reiniciar}
            style={{
              padding: '0.35rem 0.65rem',
              backgroundColor: 'var(--input-bg, var(--panel-color))',
              border: '1px solid var(--border-color)',
              color: 'var(--text-color)',
              borderRadius: 'var(--border-radius)',
              fontSize: '0.74rem',
              fontWeight: '600',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              transition: 'all 0.15s ease'
            }}
            title={t('voting.resetVotingTitle')}
          >
            <RotateCcw size={12} />
            <span>{t('common.reset', 'Reiniciar')}</span>
          </button>
        </div>
      </div>

      {/* ── Pase de lista: se llama a las delegaciones una a una ── */}
      <PaseDeLista votacion={votacion} />

      <ListaDerechos
        paises={paises}
        sesion={votacionSesion}
        votacionTerminada={finalizada && !modoRollCall}
      />

      {/* ── Contadores Compactos (Una Sola Fila Esbelta) ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '0.35rem',
        textAlign: 'center'
      }}>
        <div style={{
          backgroundColor: 'var(--card-header-bg)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius)',
          padding: '0.25rem 0.35rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.65rem', color: 'var(--muted-text)', fontWeight: '750' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--success-color)' }} />
            <span>{t('voting.inFavor', 'A FAVOR')}</span>
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-color)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
            {favor} <span style={{ fontSize: '0.65rem', fontWeight: '600', color: 'var(--muted-text)' }}>({totalAsistentes > 0 ? Math.round((favor / totalAsistentes) * 100) : 0}%)</span>
          </div>
        </div>

        <div style={{
          backgroundColor: 'var(--card-header-bg)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius)',
          padding: '0.25rem 0.35rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.65rem', color: 'var(--muted-text)', fontWeight: '750' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--danger-color)' }} />
            <span>{t('voting.against', 'EN CONTRA')}</span>
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-color)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
            {contra} <span style={{ fontSize: '0.65rem', fontWeight: '600', color: 'var(--muted-text)' }}>({totalAsistentes > 0 ? Math.round((contra / totalAsistentes) * 100) : 0}%)</span>
          </div>
        </div>

        <div style={{
          backgroundColor: 'var(--card-header-bg)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius)',
          padding: '0.25rem 0.35rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.65rem', color: 'var(--muted-text)', fontWeight: '750' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--warning-color)' }} />
            <span>{t('voting.abstention', 'ABSTENCIÓN')}</span>
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-color)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
            {abstencion} <span style={{ fontSize: '0.65rem', fontWeight: '600', color: 'var(--muted-text)' }}>({totalAsistentes > 0 ? Math.round((abstencion / totalAsistentes) * 100) : 0}%)</span>
          </div>
        </div>

        <div style={{
          backgroundColor: 'var(--card-header-bg)',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius)',
          padding: '0.25rem 0.35rem',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.65rem', color: 'var(--muted-text)', fontWeight: '750' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--info-color)' }} />
            <span>{t('voting.pending', 'PENDIENTES')}</span>
          </div>
          <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--text-color)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>
            {votosPendientes} <span style={{ fontSize: '0.65rem', fontWeight: '600', color: 'var(--muted-text)' }}>{t('voting.uncast', '(Sin emitir)')}</span>
          </div>
        </div>
      </div>

      {/* Barra visual de progreso fina */}
      <div style={{
        height: '4px',
        width: '100%',
        backgroundColor: 'var(--subborder-color)',
        borderRadius: '9999px',
        overflow: 'hidden',
        display: 'flex'
      }}>
        {totalAsistentes > 0 && (
          <>
            <div style={{ width: `${(favor / totalAsistentes) * 100}%`, backgroundColor: 'var(--success-color)', transition: 'width 0.3s ease' }} title={`A Favor: ${favor}`} />
            <div style={{ width: `${(contra / totalAsistentes) * 100}%`, backgroundColor: 'var(--danger-color)', transition: 'width 0.3s ease' }} title={`En Contra: ${contra}`} />
            {abstencion > 0 && (
              <div style={{ width: `${(abstencion / totalAsistentes) * 100}%`, backgroundColor: 'var(--warning-color)', transition: 'width 0.3s ease' }} title={t('ui.abstention', { v0: abstencion })} />
            )}
          </>
        )}
      </div>

      {/* ── Buscador y Ordenamiento ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', alignItems: 'center' }}>
        <div style={{
          flex: '1 1 180px',
          display: 'flex',
          alignItems: 'center',
          backgroundColor: 'var(--input-bg, var(--panel-color))',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--border-radius)',
          padding: '0.2rem 0.45rem',
          gap: '0.35rem'
        }}>
          <Search size={13} style={{ color: 'var(--muted-text)', opacity: 0.7 }} />
          <input
            type="text"
            placeholder={t('countries.searchPlaceholder', 'Buscar delegación por nombre...')}
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-color)',
              fontFamily: 'var(--font-family)',
              outline: 'none',
              fontSize: '0.78rem',
              width: '100%'
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
          <ArrowUpDown size={13} style={{ color: 'var(--muted-text)', opacity: 0.8 }} />
          <select
            value={criterioOrden}
            onChange={e => setCriterioOrden(e.target.value)}
            style={{
              padding: '0.25rem 0.4rem',
              backgroundColor: 'var(--input-bg, var(--panel-color))',
              border: '1px solid var(--border-color)',
              color: 'var(--text-color)',
              fontFamily: 'var(--font-family)',
              borderRadius: 'var(--border-radius)',
              fontSize: '0.74rem',
              outline: 'none'
            }}
          >
            <option value="alphabetical_asc">{t('common.sortAZ', 'Orden A - Z')}</option>
            <option value="alphabetical_desc">{t('common.sortZA', 'Orden Z - A')}</option>
            <option value="vote_status">{t('voting.sortByVote', 'Por Estado de Voto')}</option>
            <option value="p5_veto">{t('voting.sortP5First', 'Veto P5 Primero')}</option>
            <option value="roll_call">{t('voting.sortByStatus', 'Por Estatus de Asistencia')}</option>
          </select>
        </div>
      </div>

      {/* ── Lista de Países con VOTOS CLAROS Y DESTACADOS ── */}
      <div className="vote-list" style={{
        flex: 1,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.25rem',
        paddingRight: '2px'
      }}>
        {listaPaisesProcesada.map(p => {
          const votoActual = votos[p.id];
          const tieneDerechos = Boolean(votacionSesion?.derechos?.[p.id]);
          const esFavorPuro = votoActual === 'favor' && !tieneDerechos;
          const esFavorDerechos = votoActual === 'favor' && tieneDerechos;
          const esAbstencion = votoActual === 'abstencion';
          const esContraDerechos = votoActual === 'contra' && tieneDerechos;
          const esContraPuro = votoActual === 'contra' && !tieneDerechos;
          const esAusente = p.estatus === 'Ausente';
          const observa = !esAusente && soloObserva(p, votacionSesion);
          const esPresenteYVotando = p.estatus === 'Presente y Votando';
          const deshabilitarAbstencion = tipoVotacion === 'procedural' || esPresenteYVotando;

          return (
            <div
              key={p.id}
              className="vote-row"
              style={{
                padding: '0.35rem 0.6rem',
                backgroundColor: esAusente ? 'transparent' : (
                  votoActual === 'favor' ? 'var(--success-soft)' :
                    votoActual === 'contra' ? 'var(--danger-soft)' :
                      votoActual === 'abstencion' ? 'var(--warning-soft)' : 'var(--input-bg, var(--panel-color))'
                ),
                border: `1px solid ${
                  votoActual === 'favor' ? 'var(--success-color)' :
                    votoActual === 'contra' ? 'var(--danger-color)' :
                      votoActual === 'abstencion' ? 'var(--warning-color)' : 'var(--subborder-color)'
                }`,
                borderRadius: 'var(--border-radius)',
                opacity: esAusente ? 0.35 : 1,
                transition: 'background-color 0.15s ease, border-color 0.15s ease'
              }}
            >
              {/* Información de la Delegación */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
                <CountryFlag bandera={p.bandera} nombre={p.nombre} size="md" />

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: '700', fontSize: '0.85rem', color: 'var(--text-color)' }}>
                    {p.nombre}
                  </span>
                  {p.veto && (
                    <Crown size={14} color="var(--warning-color)" fill="var(--warning-color)" title={t('ui.permanentMemberWithVetoPowerP5')} />
                  )}
                  {votosDe(p) > 1 && <span className="attendance-votes">{t('counts.votes', { count: votosDe(p) })}</span>}
                  <span style={{
                    fontSize: '0.65rem',
                    fontWeight: '600',
                    color: esAusente ? 'var(--danger-color)' : (esPresenteYVotando ? 'var(--info-color)' : 'var(--success-color)'),
                    backgroundColor: esAusente ? 'var(--danger-soft)' : (esPresenteYVotando ? 'var(--info-soft)' : 'var(--success-soft)'),
                    padding: '0.1rem 0.35rem',
                    borderRadius: '4px'
                  }}>
                    {t(`sessionValues.${p.estatus}`, p.estatus)}
                  </span>
                  {tieneDerechos && (
                    <span style={{
                      fontSize: '0.65rem',
                      fontWeight: '700',
                      color: 'var(--accent-color)',
                      backgroundColor: 'var(--accent-soft)',
                      border: '1px solid var(--accent-color)',
                      padding: '0.1rem 0.35rem',
                      borderRadius: '4px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.2rem'
                    }} title={t('voting.rightsExplanation')}>
                      <Scale size={10} />
                      {t('voting.withRights', 'c/ Derechos')}
                    </span>
                  )}
                </div>
              </div>

              {/* Indicador de Voto Actual y Grupo Unificado de Botones */}
              {observa ? (
                <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', fontWeight: '600' }}>{t('voting.observerNoVote')}</span>
              ) : esAusente ? (
                <span style={{ fontSize: '0.72rem', color: 'var(--danger-color)', fontStyle: 'italic', fontWeight: '600' }}>{t('countries.absent', 'Ausente')}</span>
              ) : (
                <div className="vote-row-actions">
                  {/* Control Segmentado de Voto Directo: A FAVOR / A FAVOR CON DERECHOS / ABSTENCIÓN / EN CONTRA CON DERECHOS / EN CONTRA */}
                  <div
                    role="group"
                    aria-label={t('voting.voteOf', { v0: p.nombre })}
                    className="vote-buttons"
                  >
                    {/* 1. Botón A FAVOR */}
                    <button
                      type="button"
                      aria-pressed={esFavorPuro}
                      onClick={() => registrarVotoPais(p.id, esFavorPuro ? null : 'favor')}
                      style={{
                        padding: '0.22rem 0.55rem',
                        fontSize: '0.72rem',
                        fontWeight: esFavorPuro ? '750' : '600',
                        borderRadius: 'calc(var(--border-radius) - 2px)',
                        border: `1px solid ${esFavorPuro ? 'var(--success-color)' : 'transparent'}`,
                        backgroundColor: esFavorPuro ? 'var(--success-soft)' : 'transparent',
                        color: 'var(--success-color)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        transition: 'all 0.15s ease'
                      }}
                      title={t('ui.voteInFavorClickAgainToDeselect')}
                    >
                      <Check size={12} />
                      <span>{t('voting.inFavor', 'A Favor')}</span>
                    </button>

                    {/* 2. Botón A FAVOR CON DERECHOS */}
                    <button
                      type="button"
                      aria-pressed={esFavorDerechos}
                      onClick={() => registrarVotoPais(p.id, esFavorDerechos ? null : 'favor_derechos')}
                      style={{
                        padding: '0.22rem 0.55rem',
                        fontSize: '0.72rem',
                        fontWeight: esFavorDerechos ? '750' : '600',
                        borderRadius: 'calc(var(--border-radius) - 2px)',
                        border: `1px solid ${esFavorDerechos ? 'var(--success-color)' : 'transparent'}`,
                        backgroundColor: esFavorDerechos ? 'var(--success-soft)' : 'transparent',
                        color: 'var(--success-color)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        transition: 'all 0.15s ease'
                      }}
                      title={t('voting.inFavorWithRights', 'A favor con derechos')}
                    >
                      <Scale size={11} />
                      <span className="vote-rights-label">{t('voting.inFavorWithRightsShort')}</span>
                    </button>

                    {/* 3. Botón ABSTENCIÓN */}
                    <button
                      type="button"
                      aria-pressed={esAbstencion}
                      disabled={deshabilitarAbstencion}
                      onClick={() => !deshabilitarAbstencion && registrarVotoPais(p.id, esAbstencion ? null : 'abstencion')}
                      style={{
                        padding: '0.22rem 0.55rem',
                        fontSize: '0.72rem',
                        fontWeight: esAbstencion ? '750' : '600',
                        borderRadius: 'calc(var(--border-radius) - 2px)',
                        border: `1px solid ${esAbstencion ? 'var(--warning-color)' : 'transparent'}`,
                        backgroundColor: esAbstencion ? 'var(--warning-soft)' : 'transparent',
                        color: deshabilitarAbstencion ? 'var(--muted-text)' : 'var(--warning-color)',
                        cursor: deshabilitarAbstencion ? 'not-allowed' : 'pointer',
                        opacity: deshabilitarAbstencion ? 0.35 : 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        transition: 'all 0.15s ease'
                      }}
                      title={esPresenteYVotando ? t('ui.presentAndVotingCannotAbstain2') : t('voting.abstention')}
                    >
                      <Minus size={11} />
                      <span>{t('voting.abstentionShort', 'Abst.')}</span>
                    </button>

                    {/* 4. Botón EN CONTRA CON DERECHOS */}
                    <button
                      type="button"
                      aria-pressed={esContraDerechos}
                      onClick={() => registrarVotoPais(p.id, esContraDerechos ? null : 'contra_derechos')}
                      style={{
                        padding: '0.22rem 0.55rem',
                        fontSize: '0.72rem',
                        fontWeight: esContraDerechos ? '750' : '600',
                        borderRadius: 'calc(var(--border-radius) - 2px)',
                        border: `1px solid ${esContraDerechos ? 'var(--danger-color)' : 'transparent'}`,
                        backgroundColor: esContraDerechos ? 'var(--danger-soft)' : 'transparent',
                        color: 'var(--danger-color)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        transition: 'all 0.15s ease'
                      }}
                      title={t('voting.againstWithRights', 'En contra con derechos')}
                    >
                      <Scale size={11} />
                      <span className="vote-rights-label">{t('voting.againstWithRightsShort')}</span>
                    </button>

                    {/* 5. Botón EN CONTRA */}
                    <button
                      type="button"
                      aria-pressed={esContraPuro}
                      onClick={() => registrarVotoPais(p.id, esContraPuro ? null : 'contra')}
                      style={{
                        padding: '0.22rem 0.55rem',
                        fontSize: '0.72rem',
                        fontWeight: esContraPuro ? '750' : '600',
                        borderRadius: 'calc(var(--border-radius) - 2px)',
                        border: `1px solid ${esContraPuro ? 'var(--danger-color)' : 'transparent'}`,
                        backgroundColor: esContraPuro ? 'var(--danger-soft)' : 'transparent',
                        color: 'var(--danger-color)',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        transition: 'all 0.15s ease'
                      }}
                      title={t('ui.voteAgainstClickAgainToDeselect')}
                    >
                      <X size={12} />
                      <span>{t('voting.against', 'En Contra')}</span>
                    </button>
                  </div>

                  {/* Limpiar voto */}
                  {votoActual && (
                    <button
                      type="button"
                      onClick={() => registrarVotoPais(p.id, null)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--muted-text)',
                        cursor: 'pointer',
                        padding: '4px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        opacity: 0.7,
                        transition: 'opacity 0.15s ease'
                      }}
                      title={t('ui.clearVote')}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default VotacionOficial;
