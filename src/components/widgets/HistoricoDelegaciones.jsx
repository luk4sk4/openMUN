import i18n from '../../languages/index.js';
import { normalizarSesionesDebate, sesionDelRegistro } from '../../utils/debateSessions';
import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Clock,
  FileText,
  CheckCircle,
  ArrowUpDown,
  Calendar,
  Layers,
  Mic,
  Flame,
  FileSignature,
  BarChart3,
  Vote,
  Table,
  Loader2,
  Users,
  NotebookPen,
  Plus
} from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { filtrarDelegaciones } from '../../utils/paises';
import { delegacionDe } from '../../../backend/luax/src/shared/puntuacion.mjs';
import { useToast } from '../../context/ToastContext';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { calculateSpeakerScoreStats, reunirNotasOradores } from '../../utils/speakerNotes';
import CountryFlag from '../common/CountryFlag';
import ConfirmModal from '../modals/ConfirmModal';
import GraficosParticipacion from '../dashboard/GraficosParticipacion';
import { exportCommitteeReportPdf } from '../../utils/committeeReportGenerator';
import { useTranslation } from 'react-i18next';
import VotacionesRegistradas from './VotacionesRegistradas';

// Helper para extraer la clave de fecha (YYYY-MM-DD) de cualquier entrada
const extraerClaveFecha = (item) => {
  if (!item) return null;
  if (item.fecha) {
    try {
      const d = new Date(item.fecha);
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    } catch {}
  }
  if (item.id && !isNaN(Number(item.id)) && Number(item.id) > 1000000000000) {
    try {
      const d = new Date(Number(item.id));
      if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    } catch {}
  }
  return null;
};

// Formatear fecha corta tipo "15 Ago" o "15/08"
const formatearFechaCorta = (fechaStr) => {
  try {
    const [year, month, day] = fechaStr.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    return d.toLocaleDateString(i18n.resolvedLanguage, { day: 'numeric', month: 'short' });
  } catch {
    return fechaStr;
  }
};

// Formatear segundos a formato legible "Xh Ym Zs" o "Xm Ys"
const formatTiempoLargo = (totalSeg) => {
  if (!totalSeg || totalSeg <= 0) return '0 min 00 s';
  const horas = Math.floor(totalSeg / 3600);
  const mins = Math.floor((totalSeg % 3600) / 60);
  const secs = totalSeg % 60;
  if (horas > 0) {
    return `${horas} h ${mins} min ${secs.toString().padStart(2, '0')} s`;
  }
  return `${mins} min ${secs.toString().padStart(2, '0')} s`;
};

// Formatear tiempo compacto "Xm Ys"
const formatTiempoCompacto = (totalSeg) => {
  if (!totalSeg || totalSeg <= 0) return '0m 00s';
  const mins = Math.floor(totalSeg / 60);
  const secs = totalSeg % 60;
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
};

const SIN_AJUSTES = Object.freeze({});

const HistoricoDelegaciones = () => {
  const { t } = useTranslation();
  const { 
    paises, 
    mociones = [], 
    historicoMociones = [], 
    historicoVotaciones = [],
    registroIntervenciones = [],
    enmiendasSesion,
    comiteConfig,
    agendaSesion,
    votacionSesion,
    notasOradores = [],
    puntuacion,
    puntuador,
    ajustesHistorico,
    ajustarHistorico,
    iniciarSesionDebate
  } = useSession();
  const { addToast } = useToast();

  let p2pNotes = [];
  try {
    const liveRoom = useLiveRoom();
    if (liveRoom?.notes) p2pNotes = liveRoom.notes;
  } catch {
    p2pNotes = [];
  }

  const [busqueda, setBusqueda] = useState('');
  const [columnaOrden, setColumnaOrden] = useState('tiempoHablado'); // 'nombre' | 'discursos' | 'mociones' | 'aprobadas' | 'enmiendas' | 'enmiendasAprobadas' | 'tiempoHablado' | 'preguntas' | 'notaMedia'
  const [ordenAsc, setOrdenAsc] = useState(false);
  const [diaSeleccionado, setDiaSeleccionado] = useState('TODOS'); // 'TODOS' | 'YYYY-MM-DD'
  const [sesionSeleccionada, setSesionSeleccionada] = useState('TODAS');
  const [filtroEquipo, setFiltroEquipo] = useState('TODOS');
  const [vistaModo, setVistaModo] = useState('tabla'); // 'tabla' | 'graficos' | 'votaciones'
  const [exportandoPdf, setExportandoPdf] = useState(false);
  const [confirmarNuevaSesion, setConfirmarNuevaSesion] = useState(false);
  const [paisNotasAbierto, setPaisNotasAbierto] = useState(null); // nombre del país cuyas notas se ven

  // Correcciones a mano por país y por día (o global): del comité, las comparten todas las Mesas.
  const { discursosExtra: discursosExtras = SIN_AJUSTES, preguntasExtra: preguntasExtras = SIN_AJUSTES, tiempoExtra = SIN_AJUSTES } = ajustesHistorico;

  // Consolidar todas las notas de oradores provenientes de useLiveRoom, SessionContext y localStorage
  const todasLasNotas = useMemo(() => reunirNotasOradores(p2pNotes, notasOradores), [p2pNotes, notasOradores]);

  const listaMocionesFuente = (historicoMociones && historicoMociones.length > 0) ? historicoMociones : mociones;
  const listaEnmiendasFuente = useMemo(() => enmiendasSesion?.enmiendas || [], [enmiendasSesion]);

  const sesionesDebate = useMemo(() => normalizarSesionesDebate(agendaSesion?.sesionesDebate), [agendaSesion?.sesionesDebate]);
  const sesionesDisponibles = useMemo(() => {
    const registros = [...registroIntervenciones, ...listaMocionesFuente, ...listaEnmiendasFuente, ...todasLasNotas];
    const delDia = registros.filter(item => diaSeleccionado === 'TODOS' || extraerClaveFecha(item) === diaSeleccionado);
    const ids = new Set(delDia.map(item => sesionDelRegistro(item, sesionesDebate)));
    sesionesDebate.forEach(inicio => {
      if (diaSeleccionado === 'TODOS' || extraerClaveFecha({ fecha: inicio }) === diaSeleccionado) ids.add(inicio);
    });
    return [...ids].sort((a, b) => a === 'SIN_SESION' ? -1 : b === 'SIN_SESION' ? 1 : a - b);
  }, [registroIntervenciones, listaMocionesFuente, listaEnmiendasFuente, todasLasNotas, sesionesDebate, diaSeleccionado]);
  useEffect(() => {
    if (sesionSeleccionada !== 'TODAS' && !sesionesDisponibles.some(id => String(id) === sesionSeleccionada)) {
      setSesionSeleccionada('TODAS');
    }
  }, [sesionesDisponibles, sesionSeleccionada]);

  // 1. Detectar y ordenar cronológicamente todos los días registrados en el MUN
  const diasDisponibles = useMemo(() => {
    const fechasSet = new Set();
    const hoyStr = new Date().toISOString().slice(0, 10);
    fechasSet.add(hoyStr);
    sesionesDebate.forEach(inicio => fechasSet.add(extraerClaveFecha({ fecha: inicio })));

    registroIntervenciones.forEach(item => {
      const f = extraerClaveFecha(item);
      if (f) fechasSet.add(f);
    });

    listaMocionesFuente.forEach(item => {
      const f = extraerClaveFecha(item);
      if (f) fechasSet.add(f);
    });

    listaEnmiendasFuente.forEach(item => {
      const f = extraerClaveFecha(item);
      if (f) fechasSet.add(f);
    });

    todasLasNotas.forEach(item => {
      const f = extraerClaveFecha(item);
      if (f) fechasSet.add(f);
    });

    const fechasOrdenadas = Array.from(fechasSet).sort();

    return fechasOrdenadas.map((fStr, index) => ({
      key: fStr,
      numeroDia: index + 1,
      esHoy: fStr === hoyStr,
      labelCorta: t('ui.day', { v0: index + 1, v1: formatearFechaCorta(fStr) }),
      labelCompleta: t('ui.day2', { v0: index + 1, v1: formatearFechaCorta(fStr) })
    }));
  }, [registroIntervenciones, listaMocionesFuente, listaEnmiendasFuente, todasLasNotas, sesionesDebate, t]);

  // Helpers para ajustes manuales
  const getAdjustmentKey = (paisId) => sesionSeleccionada === 'TODAS'
    ? `${diaSeleccionado}_${paisId}`
    : `${diaSeleccionado}_sesion_${sesionSeleccionada}_${paisId}`;

  const handleIncrementarDiscurso = (paisId) => ajustarHistorico('discursosExtra', getAdjustmentKey(paisId), 1);

  const handleDecrementarDiscurso = (paisId) => {
    const del = datosPaises.find(d => d.id === paisId);
    if (del && del.totalDiscursos <= 0) return;
    ajustarHistorico('discursosExtra', getAdjustmentKey(paisId), -1);
  };

  // Los POI son ticks de la puntuación: los comparten todas las Mesas y cuentan para la nota. Lo que se
  // corrige de otro día o sesión (un tick es de ahora) es un ajuste del Histórico, que no puntúa.
  const enElFiltro = item => (diaSeleccionado === 'TODOS' || extraerClaveFecha(item) === diaSeleccionado) &&
    (sesionSeleccionada === 'TODAS' || String(sesionDelRegistro(item, sesionesDebate)) === sesionSeleccionada);
  const marcasPoi = useMemo(() => Object.entries(puntuacion?.marcas || {}).filter(([, m]) => m.t === 'poi' && !m.x)
    .map(([id, m]) => ({ id, d: m.d, fecha: m.h })).sort((a, b) => a.fecha - b.fecha), [puntuacion]);
  const soloAjuste = enElFiltro({ fecha: Date.now() }) ? '' : `. ${t('scoring.ui.adjustOnly')}`;
  // true: hecho o rechazado con su motivo. false: aquí no se puntúa.
  const comoTick = (resultado) => {
    if (resultado.motivo === 'permiso') return false;
    if (!resultado.ok) addToast({ type: 'error', title: t('scoring.ui.notSaved'), message: t('scoring.errors.' + resultado.motivo) });
    return true;
  };

  const handleIncrementarPregunta = (pais) => {
    if (enElFiltro({ fecha: Date.now() }) && comoTick(puntuador.puntuarMarca(delegacionDe(pais), 'poi'))) return;
    ajustarHistorico('preguntasExtra', getAdjustmentKey(pais.id), 1);
  };

  const handleDecrementarPregunta = (pais) => {
    const ultima = marcasPoi.findLast(m => m.d === delegacionDe(pais) && enElFiltro(m));
    if (ultima && comoTick(puntuador.quitarMarca(ultima.id))) return;
    ajustarHistorico('preguntasExtra', getAdjustmentKey(pais.id), -1);
  };

  const handleAjustarTiempo = (paisId, deltaSeg) => ajustarHistorico('tiempoExtra', getAdjustmentKey(paisId), deltaSeg);

  // 2. Filtrar intervenciones, mociones, enmiendas y notas según el día y sesión seleccionados
  const intervencionesFiltradas = useMemo(() => {
    return registroIntervenciones.filter(i =>
      (diaSeleccionado === 'TODOS' || extraerClaveFecha(i) === diaSeleccionado) &&
      (sesionSeleccionada === 'TODAS' || String(sesionDelRegistro(i, sesionesDebate)) === sesionSeleccionada));
  }, [registroIntervenciones, diaSeleccionado, sesionSeleccionada, sesionesDebate]);

  const mocionesFiltradas = useMemo(() => {
    return listaMocionesFuente.filter(m =>
      (diaSeleccionado === 'TODOS' || extraerClaveFecha(m) === diaSeleccionado) &&
      (sesionSeleccionada === 'TODAS' || String(sesionDelRegistro(m, sesionesDebate)) === sesionSeleccionada));
  }, [listaMocionesFuente, diaSeleccionado, sesionSeleccionada, sesionesDebate]);

  const enmiendasFiltradas = useMemo(() => {
    return listaEnmiendasFuente.filter(e =>
      (diaSeleccionado === 'TODOS' || extraerClaveFecha(e) === diaSeleccionado) &&
      (sesionSeleccionada === 'TODAS' || String(sesionDelRegistro(e, sesionesDebate)) === sesionSeleccionada));
  }, [listaEnmiendasFuente, diaSeleccionado, sesionSeleccionada, sesionesDebate]);

  const votacionesFiltradas = useMemo(() => {
    return historicoVotaciones.filter(v =>
      (diaSeleccionado === 'TODOS' || extraerClaveFecha(v) === diaSeleccionado) &&
      (sesionSeleccionada === 'TODAS' || String(sesionDelRegistro(v, sesionesDebate)) === sesionSeleccionada));
  }, [historicoVotaciones, diaSeleccionado, sesionSeleccionada, sesionesDebate]);

  const notasFiltradas = useMemo(() => {
    return todasLasNotas.filter(n =>
      (diaSeleccionado === 'TODOS' || extraerClaveFecha(n) === diaSeleccionado) &&
      (sesionSeleccionada === 'TODAS' || String(sesionDelRegistro(n, sesionesDebate)) === sesionSeleccionada));
  }, [todasLasNotas, diaSeleccionado, sesionSeleccionada, sesionesDebate]);

  // 3. Calcular métricas para cada país
  const datosPaises = useMemo(() => {
    return paises.map(p => {
      const nombreNorm = p.nombre.toLowerCase().trim();

      // Mociones en el filtro activo
      const mocPresentadas = mocionesFiltradas.filter(m => m.proponente?.toLowerCase().trim() === nombreNorm).length;
      const mocAprobadas = mocionesFiltradas.filter(m => 
        m.proponente?.toLowerCase().trim() === nombreNorm && 
        (m.estado === 'Aprobada' || m.estado === 'Aprobado')
      ).length;

      // Enmiendas en el filtro activo
      const enmPresentadas = enmiendasFiltradas.filter(e => 
        (e.paisProponente || e.proponente || '').toLowerCase().trim() === nombreNorm
      ).length;
      const enmAprobadas = enmiendasFiltradas.filter(e => {
        const pProp = (e.paisProponente || e.proponente || '').toLowerCase().trim();
        const st = (e.estado || '').toLowerCase().trim();
        return pProp === nombreNorm && (st === 'aceptada' || st === 'aceptado' || st === 'aprobada' || st === 'aprobado');
      }).length;

      // Intervenciones en el filtro activo
      const intervencionesPais = intervencionesFiltradas.filter(i => {
        const pNombre = (i.pais || i.orador || '').toLowerCase().trim();
        return pNombre === nombreNorm;
      });

      const segBase = intervencionesPais.reduce((acc, curr) => acc + (curr.tiempoHabladoExacto || curr.tiempoHablado || 0), 0);
      const segAjuste = tiempoExtra[getAdjustmentKey(p.id)] || 0;
      const segHablados = Math.max(0, segBase + segAjuste);

      // Cómputo global histórico de tiempo
      const todasIntervencionesPais = registroIntervenciones.filter(i => {
        const pNombre = (i.pais || i.orador || '').toLowerCase().trim();
        return pNombre === nombreNorm;
      });
      const segGlobalBase = todasIntervencionesPais.reduce((acc, curr) => acc + (curr.tiempoHabladoExacto || curr.tiempoHablado || 0), 0);
      const segGlobalHablados = Math.max(0, segGlobalBase + (tiempoExtra[`TODOS_${p.id}`] || 0));

      // Discursos / Intervenciones
      const discursosBase = intervencionesPais.length || (Number.isFinite(Number(p.discursos)) ? Number(p.discursos) : 0);
      const discursosManuales = discursosExtras[getAdjustmentKey(p.id)] || 0;
      const totalDiscursos = Math.max(0, discursosBase + discursosManuales);

      const discursosGlobalBase = todasIntervencionesPais.length || (Number.isFinite(Number(p.discursos)) ? Number(p.discursos) : 0);
      const totalDiscursosGlobal = Math.max(0, discursosGlobalBase + (discursosExtras[`TODOS_${p.id}`] || 0));

      // Preguntas / POIs: ticks de la puntuación más los ajustes a mano
      const suyas = marcasPoi.filter(m => m.d === delegacionDe(p));
      const totalPreguntas = suyas.filter(enElFiltro).length + Math.max(0, preguntasExtras[getAdjustmentKey(p.id)] || 0);
      const totalPreguntasGlobal = suyas.length + Math.max(0, preguntasExtras[`TODOS_${p.id}`] || 0);

      // Media de notas otorgadas por los Chairs
      const statsNotas = calculateSpeakerScoreStats(notasFiltradas, p.nombre);
      const mediaNotas = statsNotas.average;
      const cantidadNotas = statsNotas.count;

      // Todas las notas (numéricas y de texto) sobre el país, las más recientes primero
      const notasPais = notasFiltradas
        .filter(n => n.pais.toLowerCase().trim() === nombreNorm)
        .sort((a, b) => b.timestamp - a.timestamp);

      const statsNotasGlobal = diaSeleccionado !== 'TODOS' ? calculateSpeakerScoreStats(todasLasNotas, p.nombre) : null;
      const mediaNotasGlobal = statsNotasGlobal?.average ?? null;

      const minutosExactos = (segHablados / 60).toFixed(1);

      return {
        ...p,
        mocPresentadas,
        mocAprobadas,
        enmPresentadas,
        enmAprobadas,
        segHablados,
        segGlobalHablados,
        minutosExactos,
        totalDiscursos,
        totalDiscursosGlobal,
        discursos: totalDiscursos,
        totalPreguntas,
        totalPreguntasGlobal,
        intervencionesCount: totalDiscursos,
        tiempoHabladoTotal: segHablados,
        cantidadIntervenciones: totalDiscursos,
        preguntasRealizadas: totalPreguntas,
        mocionesPropuestas: mocPresentadas,
        mocionesAprobadas: mocAprobadas,
        mediaNotas,
        mediaNotasGlobal,
        cantidadNotas,
        notasPais
      };
    });
  }, [paises, intervencionesFiltradas, mocionesFiltradas, enmiendasFiltradas, registroIntervenciones, tiempoExtra, preguntasExtras, marcasPoi, discursosExtras, notasFiltradas, todasLasNotas, diaSeleccionado, sesionSeleccionada]);

  const notasDelPaisAbierto = paisNotasAbierto !== null
    ? (datosPaises.find(p => p.nombre === paisNotasAbierto)?.notasPais || [])
    : null;

  // Cómputo global de todo el comité para las métricas de cabecera
  const estadisticasGenerales = useMemo(() => {
    const totalSegundos = datosPaises.reduce((acc, p) => acc + p.segHablados, 0);
    const totalMinutos = (totalSegundos / 60).toFixed(1);
    const totalIntervenciones = datosPaises.reduce((acc, p) => acc + p.intervencionesCount, 0);
    const totalDiscursos = totalIntervenciones;
    const totalMociones = mocionesFiltradas.length;
    const totalMocionesAprobadas = mocionesFiltradas.filter(m => m.estado === 'Aprobada' || m.estado === 'Aprobado').length;

    const totalEnmiendas = enmiendasFiltradas.length;
    const totalEnmiendasAprobadas = enmiendasFiltradas.filter(e => {
      const st = (e.estado || '').toLowerCase().trim();
      return st === 'aceptada' || st === 'aceptado' || st === 'aprobada' || st === 'aprobado';
    }).length;

    const paisesConNota = datosPaises.filter(p => p.mediaNotas !== null);
    const mediaGeneralNotas = paisesConNota.length > 0
      ? (paisesConNota.reduce((acc, p) => acc + p.mediaNotas, 0) / paisesConNota.length).toFixed(1)
      : null;

    const paisLider = [...datosPaises].sort((a, b) => b.segHablados - a.segHablados)[0];

    return {
      totalSegundos,
      totalMinutos,
      totalIntervenciones,
      totalDiscursos,
      mediaGeneralNotas,
      totalMociones,
      totalMocionesAprobadas,
      tasaAprobacion: totalMociones > 0 ? Math.round((totalMocionesAprobadas / totalMociones) * 100) : 0,
      totalEnmiendas,
      totalEnmiendasAprobadas,
      tasaAprobacionEnmiendas: totalEnmiendas > 0 ? Math.round((totalEnmiendasAprobadas / totalEnmiendas) * 100) : 0,
      paisLider: paisLider && paisLider.segHablados > 0 ? paisLider : null
    };
  }, [datosPaises, mocionesFiltradas, enmiendasFiltradas]);

  // Lista de equipos presentes en este comité
  const listaEquipos = useMemo(() => {
    const s = new Set();
    paises.forEach(p => {
      if (p.equipo && p.equipo.trim()) s.add(p.equipo.trim());
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'es'));
  }, [paises]);

  // Filtrar por búsqueda y equipo
  const paisesFiltrados = useMemo(() => {
    return filtrarDelegaciones(datosPaises, busqueda, p => [p.equipo]).filter(p => {
      if (filtroEquipo !== 'TODOS') {
        if ((p.equipo || '').trim() !== filtroEquipo) return false;
      }

      return true;
    });
  }, [datosPaises, busqueda, filtroEquipo]);

  // Ordenar
  const paisesOrdenados = useMemo(() => {
    return [...paisesFiltrados].sort((a, b) => {
      let valA = a.nombre;
      let valB = b.nombre;

      if (columnaOrden === 'discursos') {
        valA = a.totalDiscursos;
        valB = b.totalDiscursos;
      } else if (columnaOrden === 'notaMedia') {
        valA = a.mediaNotas !== null ? a.mediaNotas : (ordenAsc ? 999 : -1);
        valB = b.mediaNotas !== null ? b.mediaNotas : (ordenAsc ? 999 : -1);
      } else if (columnaOrden === 'mociones') {
        valA = a.mocPresentadas;
        valB = b.mocPresentadas;
      } else if (columnaOrden === 'aprobadas') {
        valA = a.mocAprobadas;
        valB = b.mocAprobadas;
      } else if (columnaOrden === 'enmiendas') {
        valA = a.enmPresentadas;
        valB = b.enmPresentadas;
      } else if (columnaOrden === 'enmiendasAprobadas') {
        valA = a.enmAprobadas;
        valB = b.enmAprobadas;
      } else if (columnaOrden === 'tiempoHablado') {
        valA = a.segHablados;
        valB = b.segHablados;
      } else if (columnaOrden === 'preguntas') {
        valA = a.totalPreguntas;
        valB = b.totalPreguntas;
      }

      if (valA < valB) return ordenAsc ? -1 : 1;
      if (valA > valB) return ordenAsc ? 1 : -1;
      return 0;
    });
  }, [paisesFiltrados, columnaOrden, ordenAsc]);

  const cambiarOrden = (col) => {
    if (columnaOrden === col) {
      setOrdenAsc(!ordenAsc);
    } else {
      setColumnaOrden(col);
      setOrdenAsc(false);
    }
  };

  const handleExportarPdf = async () => {
    try {
      setExportandoPdf(true);
      const delegacionesParaReporte = datosPaises.map(d => ({
        id: d.id,
        nombre: d.nombre,
        equipo: d.equipo,
        bandera: d.bandera,
        estatus: d.estatus,
        veto: d.veto,
        tiempoHabladoTotal: d.segHablados,
        cantidadIntervenciones: d.totalDiscursos,
        discursos: d.totalDiscursos,
        preguntasRealizadas: d.totalPreguntas,
        mocionesPropuestas: d.mocPresentadas,
        mocionesAprobadas: d.mocAprobadas,
        mediaNotas: d.mediaNotas
      }));

      await exportCommitteeReportPdf({
        nombreComite: comiteConfig?.nombre || i18n.t('ui.generalCommittee'),
        agendaSesion,
        paises,
        estadisticasDelegaciones: delegacionesParaReporte,
        registroIntervenciones: intervencionesFiltradas,
        mociones: mocionesFiltradas,
        votaciones: votacionesFiltradas,
        enmiendasSesion: { ...enmiendasSesion, enmiendas: enmiendasFiltradas },
        votacionSesion
      });
    } catch (err) {
      console.error('Error exportando reporte PDF:', err);
    } finally {
      setExportandoPdf(false);
    }
  };

  return (
    <div style={{
      padding: '1rem',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      boxSizing: 'border-box',
      backgroundColor: 'var(--panel-color)',
      color: 'var(--text-color)',
      fontFamily: 'var(--font-family)',
      gap: '0.75rem',
      overflow: 'hidden'
    }}>
      {/* ─── CABECERA SUPERIOR: TÍTULO, SELECTOR DE VISTA, EXPORTACIÓN Y BUSCADOR ─── */}
      <div style={{ 
        display: 'flex', 
        flexWrap: 'wrap', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        gap: '0.6rem',
        borderBottom: '1px solid var(--subborder-color)', 
        paddingBottom: '0.6rem' 
      }}>
        {/* Título */}
        <div>
          <div style={{ fontWeight: '650', fontSize: '0.95rem', letterSpacing: '0.01em', color: 'var(--text-color)' }}>
            {t('history.titleUpper', 'Histórico de delegaciones')}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '-1px' }}>
            {t('history.subtitle', 'Métricas de oratoria, intervenciones y mociones')}
          </div>
        </div>

        {/* Acciones: Alternar Vista + Exportar PDF + Buscador */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* Alternador de Vista (Tabla / Gráficos) */}
          <div 
            role="tablist"
            aria-label={t('ui.historyView')}
            style={{
              display: 'flex',
              backgroundColor: 'var(--input-bg)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius)',
              padding: '2px'
            }}
          >
            <button
              role="tab"
              aria-selected={vistaModo === 'tabla'}
              onClick={() => setVistaModo('tabla')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.25rem 0.6rem',
                fontSize: '0.74rem',
                fontWeight: vistaModo === 'tabla' ? '650' : '500',
                border: vistaModo === 'tabla' ? '1px solid var(--accent-color)' : '1px solid transparent',
                borderRadius: 'calc(var(--border-radius) - 2px)',
                backgroundColor: vistaModo === 'tabla' ? 'var(--accent-soft)' : 'transparent',
                color: vistaModo === 'tabla' ? 'var(--accent-color)' : 'var(--muted-text)',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <Table size={13} />
              <span>{t('history.table', 'Tabla')}</span>
            </button>
            <button
              role="tab"
              aria-selected={vistaModo === 'graficos'}
              onClick={() => setVistaModo('graficos')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.25rem 0.6rem',
                fontSize: '0.74rem',
                fontWeight: vistaModo === 'graficos' ? '650' : '500',
                border: vistaModo === 'graficos' ? '1px solid var(--accent-color)' : '1px solid transparent',
                borderRadius: 'calc(var(--border-radius) - 2px)',
                backgroundColor: vistaModo === 'graficos' ? 'var(--accent-soft)' : 'transparent',
                color: vistaModo === 'graficos' ? 'var(--accent-color)' : 'var(--muted-text)',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <BarChart3 size={13} />
              <span>{t('history.charts', 'Gráficos')}</span>
            </button>
            <button
              role="tab"
              aria-selected={vistaModo === 'votaciones'}
              onClick={() => setVistaModo('votaciones')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.25rem 0.6rem',
                fontSize: '0.74rem',
                fontWeight: vistaModo === 'votaciones' ? '650' : '500',
                border: vistaModo === 'votaciones' ? '1px solid var(--accent-color)' : '1px solid transparent',
                borderRadius: 'calc(var(--border-radius) - 2px)',
                backgroundColor: vistaModo === 'votaciones' ? 'var(--accent-soft)' : 'transparent',
                color: vistaModo === 'votaciones' ? 'var(--accent-color)' : 'var(--muted-text)',
                cursor: 'pointer',
                transition: 'all 0.15s ease'
              }}
            >
              <Vote size={13} />
              <span>{t('voting.log')}</span>
            </button>
          </div>

          {/* Botón Descargar Acta Oficial PDF */}
          <button
            onClick={handleExportarPdf}
            disabled={exportandoPdf}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.3rem 0.65rem',
              backgroundColor: 'var(--input-bg)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-color)',
              borderRadius: 'var(--border-radius)',
              fontSize: '0.74rem',
              fontWeight: '600',
              cursor: exportandoPdf ? 'not-allowed' : 'pointer',
              opacity: exportandoPdf ? 0.6 : 1,
              transition: 'all 0.15s ease'
            }}
            title={t('ui.generateAndDownloadOfficialSessionMinutesAsPdf')}
          >
            {exportandoPdf ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} style={{ color: 'var(--accent-color)' }} />}
            <span>{t('ui.minutesPdf')}</span>
          </button>

          {/* Buscador */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            backgroundColor: 'var(--input-bg)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius)',
            padding: '0.28rem 0.6rem',
            gap: '0.4rem',
            maxWidth: '180px'
          }}>
            <Search size={13} style={{ color: 'var(--muted-text)', opacity: 0.8 }} />
            <input
              type="text"
              placeholder={t('history.searchPlaceholder', 'Buscar país...')}
              value={busqueda}
              onChange={e => setBusqueda(e.target.value)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-color)',
                outline: 'none',
                fontSize: '0.74rem',
                width: '100%',
                fontFamily: 'inherit'
              }}
            />
          </div>
          {/* Selector de Equipo */}
          {listaEquipos.length > 0 && (
            <select
              value={filtroEquipo}
              onChange={e => setFiltroEquipo(e.target.value)}
              style={{
                backgroundColor: 'var(--input-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--border-radius, 6px)',
                padding: '0.28rem 0.5rem',
                color: 'var(--text-color)',
                fontSize: '0.72rem',
                outline: 'none',
                cursor: 'pointer'
              }}
              title={t('ui.filterByTeam', 'Filtrar por Equipo')}
            >
              <option value="TODOS">{t('ui.allTeams', 'Todos los equipos')} ({listaEquipos.length})</option>
              {listaEquipos.map(eq => (
                <option key={eq} value={eq}>{eq}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* ─── FILTRO POR DÍAS (PILLS INTERACTIVAS) ─── */}
      <div className="mobile-wrap" style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.4rem',
        overflowX: 'auto',
        paddingBottom: '0.2rem',
        scrollbarWidth: 'thin'
      }}>
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: '0.35rem', 
          fontSize: '0.72rem', 
          color: 'var(--muted-text)', 
          fontWeight: '600',
          marginRight: '0.2rem',
          whiteSpace: 'nowrap'
        }}>
          <Calendar size={13} style={{ color: 'var(--accent-color)' }} />
          <span>{t('history.filterByDay', 'FILTRAR POR DÍA:')}</span>
        </div>

        {/* Opción Global: Todos los Días */}
        <button
          aria-pressed={diaSeleccionado === 'TODOS'}
          onClick={() => { setDiaSeleccionado('TODOS'); setSesionSeleccionada('TODAS'); }}
          style={{
            padding: '0.3rem 0.65rem',
            borderRadius: 'var(--border-radius)',
            border: diaSeleccionado === 'TODOS' ? '1px solid var(--accent-color)' : '1px solid var(--border-color)',
            backgroundColor: diaSeleccionado === 'TODOS' ? 'var(--accent-soft)' : 'var(--card-header-bg)',
            color: diaSeleccionado === 'TODOS' ? 'var(--accent-color)' : 'var(--text-color)',
            fontSize: '0.72rem',
            fontWeight: diaSeleccionado === 'TODOS' ? '650' : '500',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            whiteSpace: 'nowrap',
            transition: 'all 0.15s ease'
          }}
        >
          <Layers size={12} />
          <span>{t('history.allDays', 'Todos los días (Global)')}</span>
        </button>

        {/* Botones para cada día detectado */}
        {diasDisponibles.map(dia => {
          const isSelected = diaSeleccionado === dia.key;
          return (
            <button
              key={dia.key}
              aria-pressed={isSelected}
              onClick={() => { setDiaSeleccionado(dia.key); setSesionSeleccionada('TODAS'); }}
              style={{
                padding: '0.3rem 0.65rem',
                borderRadius: 'var(--border-radius)',
                border: isSelected ? '1px solid var(--accent-color)' : '1px solid var(--border-color)',
                backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--card-header-bg)',
                color: isSelected ? 'var(--accent-color)' : 'var(--text-color)',
                fontSize: '0.72rem',
                fontWeight: isSelected ? '650' : '500',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease'
              }}
            >
              <Calendar size={12} />
              <span>{dia.labelCorta}</span>
              {dia.esHoy && (
                <span style={{
                  fontSize: '0.58rem',
                  padding: '1px 4px',
                  backgroundColor: 'var(--success-soft)',
                  border: '1px solid var(--success-color)',
                  borderRadius: '3px',
                  color: 'var(--success-color)',
                  fontWeight: '700'
                }}>
                  {t('history.today', 'HOY')}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ─── CONTENIDO: VISTA GRÁFICOS O VISTA TABLA + KPIs ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
        <label style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center', fontSize: '0.75rem' }}>
          <Layers size={13} />
          {t('history.filterBySession', 'FILTRAR POR SESIÓN:')}
          <select value={sesionSeleccionada} onChange={e => setSesionSeleccionada(e.target.value)} style={{
            padding: '0.3rem', borderRadius: '6px', border: '1px solid var(--border-color)',
            background: 'var(--input-bg)', color: 'var(--text-color)', minWidth: 0
          }}>
            <option value="TODAS">{t('history.allSessions', 'Todas las sesiones')}</option>
            {sesionesDisponibles.map(inicio => <option key={inicio} value={inicio}>
              {inicio === 'SIN_SESION' ? t('history.unassignedSession', 'Sin sesión (registros anteriores)')
                : `${t('history.sessionNumber', 'Sesión {{number}}', { number: sesionesDebate.indexOf(inicio) + 1 })} · ${new Date(inicio).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
            </option>)}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setConfirmarNuevaSesion(true)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.3rem 0.65rem',
            backgroundColor: 'var(--input-bg)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-color)',
            borderRadius: 'var(--border-radius)',
            fontSize: '0.74rem',
            fontWeight: '600',
            cursor: 'pointer'
          }}
        >
          <Plus size={13} aria-hidden="true" />
          <span>{t('history.newSession')}</span>
        </button>
      </div>
      {vistaModo === 'votaciones' ? (
        <div style={{ flex: 1, overflowY: 'auto', paddingRight: '4px' }}>
          <VotacionesRegistradas votaciones={votacionesFiltradas} />
        </div>
      ) : vistaModo === 'graficos' ? (
        <div style={{ flex: 1, overflowY: 'auto', paddingRight: '4px' }}>
          <GraficosParticipacion
            paises={paises}
            estadisticasDelegaciones={datosPaises}
            mociones={mocionesFiltradas}
            registroIntervenciones={intervencionesFiltradas}
          />
        </div>
      ) : (
        <>
          {/* ─── BARRA DE RESUMEN KPI (CÓMPUTO TOTAL DE MINUTOS HABLADOS) ─── */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: '0.5rem'
          }}>
            {/* KPI 1: Cómputo Total de Minutos Hablados */}
            <div style={{
              backgroundColor: 'var(--card-header-bg)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius)',
              padding: '0.55rem 0.75rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--muted-text)', fontSize: '0.66rem', fontWeight: '650', letterSpacing: '0.04em' }}>
                <span>{t('history.totalTime', 'CÓMPUTO TOTAL TIEMPO')}</span>
                <Clock size={13} style={{ color: 'var(--accent-color)' }} />
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: '650', color: 'var(--text-color)', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                {estadisticasGenerales.totalMinutos} <span style={{ fontSize: '0.72rem', fontWeight: '500', color: 'var(--muted-text)' }}>min</span>
              </div>
              <div style={{ fontSize: '0.64rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                ≈ {formatTiempoLargo(estadisticasGenerales.totalSegundos)}
              </div>
            </div>

            {/* KPI 2: Discursos e Intervenciones */}
            <div style={{
              backgroundColor: 'var(--card-header-bg)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius)',
              padding: '0.55rem 0.75rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--muted-text)', fontSize: '0.66rem', fontWeight: '650', letterSpacing: '0.04em' }}>
                <span>{t('history.speechesColShort', 'DISCURSOS')}</span>
                <Mic size={13} style={{ color: 'var(--info-color)' }} />
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: '650', color: 'var(--text-color)', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                {estadisticasGenerales.totalDiscursos}
              </div>
              <div style={{ fontSize: '0.64rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                {estadisticasGenerales.mediaGeneralNotas !== null ? `${t('history.avgScoreColShort', 'NOTA MEDIA')}: ${estadisticasGenerales.mediaGeneralNotas}/10` : t('history.speechesRecorded', 'Oratorias registradas')}
              </div>
            </div>

            {/* KPI 3: Mociones Aprobadas */}
            <div style={{
              backgroundColor: 'var(--card-header-bg)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius)',
              padding: '0.55rem 0.75rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--muted-text)', fontSize: '0.66rem', fontWeight: '650', letterSpacing: '0.04em' }}>
                <span>{t('history.motionsPassed', 'MOCIONES APROBADAS')}</span>
                <CheckCircle size={13} style={{ color: 'var(--success-color)' }} />
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: '650', color: 'var(--text-color)', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                {estadisticasGenerales.totalMocionesAprobadas} <span style={{ fontSize: '0.72rem', fontWeight: '500', color: 'var(--muted-text)' }}>/ {estadisticasGenerales.totalMociones}</span>
              </div>
              <div style={{ fontSize: '0.64rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                {estadisticasGenerales.tasaAprobacion}% {t('history.approvalRate', 'de aprobación')}
              </div>
            </div>

            {/* KPI 4: Enmiendas Aprobadas */}
            <div style={{
              backgroundColor: 'var(--card-header-bg)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius)',
              padding: '0.55rem 0.75rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--muted-text)', fontSize: '0.66rem', fontWeight: '650', letterSpacing: '0.04em' }}>
                <span>{t('history.amendmentsPassed', 'ENMIENDAS APROBADAS')}</span>
                <FileSignature size={13} style={{ color: 'var(--info-color)' }} />
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: '650', color: 'var(--text-color)', marginTop: '2px', fontVariantNumeric: 'tabular-nums' }}>
                {estadisticasGenerales.totalEnmiendasAprobadas} <span style={{ fontSize: '0.72rem', fontWeight: '500', color: 'var(--muted-text)' }}>/ {estadisticasGenerales.totalEnmiendas}</span>
              </div>
              <div style={{ fontSize: '0.64rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                {estadisticasGenerales.tasaAprobacionEnmiendas}% {t('history.approvalRate', 'de aprobación')}
              </div>
            </div>

            {/* KPI 5: Delegación Más Activa */}
            <div style={{
              backgroundColor: 'var(--card-header-bg)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius)',
              padding: '0.55rem 0.75rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: 'var(--muted-text)', fontSize: '0.66rem', fontWeight: '650', letterSpacing: '0.04em' }}>
                <span>{t('history.leaderDelegation', 'DELEGACIÓN LÍDER')}</span>
                <Flame size={13} style={{ color: 'var(--warning-color)' }} />
              </div>
              {estadisticasGenerales.paisLider ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '3px' }}>
                  <CountryFlag bandera={estadisticasGenerales.paisLider.bandera} nombre={estadisticasGenerales.paisLider.nombre} size="xs" />
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '0.82rem', fontWeight: '650', color: 'var(--text-color)' }}>
                    {estadisticasGenerales.paisLider.nombre}
                  </div>
                </div>
              ) : (
                <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                  {t('history.noInterventions', 'Sin intervenciones')}
                </div>
              )}
              <div style={{ fontSize: '0.64rem', color: 'var(--muted-text)', marginTop: '1px', fontVariantNumeric: 'tabular-nums' }}>
                {estadisticasGenerales.paisLider ? `${estadisticasGenerales.paisLider.minutosExactos} ${t('history.minSpoken', 'min hablados')}` : t('history.registerSpeakers', 'Registra oradores')}
              </div>
            </div>
          </div>

          {/* ─── TABLA DEL HISTÓRICO ─── */}
          <div style={{ 
            flex: 1, 
            overflowY: 'auto', 
            overflowX: 'auto',
            border: '1px solid var(--border-color)', 
            borderRadius: 'var(--border-radius)',
            backgroundColor: 'transparent',
            scrollbarWidth: 'thin'
          }}>
            <table style={{ width: '100%', minWidth: '780px', borderCollapse: 'collapse', fontSize: '0.76rem', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--card-header-bg)', borderBottom: '1px solid var(--border-color)', position: 'sticky', top: 0, zIndex: 2 }}>
                  <th onClick={() => cambiarOrden('nombre')} style={{ width: '16%', padding: '0.45rem 0.5rem', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'nombre' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <span>{t('history.country', 'PAÍS')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'nombre' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th onClick={() => cambiarOrden('discursos')} title={t('history.speechesTooltip', 'Discursos e intervenciones en tribuna')} style={{ width: '10%', padding: '0.45rem 0.25rem', textAlign: 'center', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'discursos' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                      <span style={{ whiteSpace: 'nowrap' }}>{t('history.speechesColShort', 'DISCURSOS')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'discursos' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th onClick={() => cambiarOrden('mociones')} title={t('history.motionsPresented', 'Mociones presentadas')} style={{ width: '7%', padding: '0.45rem 0.25rem', textAlign: 'center', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'mociones' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                      <span style={{ whiteSpace: 'nowrap' }}>{t('history.motionsPresentedShort', 'MOC. PRES.')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'mociones' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th onClick={() => cambiarOrden('aprobadas')} title={t('history.motionsPassedCol', 'Mociones aprobadas')} style={{ width: '7%', padding: '0.45rem 0.25rem', textAlign: 'center', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'aprobadas' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                      <span style={{ whiteSpace: 'nowrap' }}>{t('history.motionsPassedShort', 'MOC. APR.')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'aprobadas' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th onClick={() => cambiarOrden('enmiendas')} title={t('history.amendmentsPresented', 'Enmiendas propuestas')} style={{ width: '7%', padding: '0.45rem 0.25rem', textAlign: 'center', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'enmiendas' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                      <span style={{ whiteSpace: 'nowrap' }}>{t('history.amendmentsPresentedShort', 'ENM. PROP.')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'enmiendas' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th onClick={() => cambiarOrden('enmiendasAprobadas')} title={t('history.amendmentsPassedCol', 'Enmiendas aprobadas')} style={{ width: '7%', padding: '0.45rem 0.25rem', textAlign: 'center', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'enmiendasAprobadas' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                      <span style={{ whiteSpace: 'nowrap' }}>{t('history.amendmentsPassedShort', 'ENM. APR.')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'enmiendasAprobadas' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th onClick={() => cambiarOrden('tiempoHablado')} title={t('history.speakingTimeCol', 'Tiempo hablado')} style={{ width: '17%', padding: '0.45rem 0.35rem', textAlign: 'center', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'tiempoHablado' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                      <span style={{ whiteSpace: 'nowrap' }}>{t('history.speakingTimeCol', 'TIEMPO HABLADO')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'tiempoHablado' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th onClick={() => cambiarOrden('preguntas')} title={t('history.questionsCol', 'Preguntas / POIs')} style={{ width: '10%', padding: '0.45rem 0.25rem', textAlign: 'center', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'preguntas' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                      <span style={{ whiteSpace: 'nowrap' }}>{t('history.questionsColShort', 'PREG. / POIs')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'preguntas' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th onClick={() => cambiarOrden('notaMedia')} title={t('history.avgScoreTooltip', 'Nota media otorgada por la Mesa de Presidencia')} style={{ width: '9%', padding: '0.45rem 0.25rem', textAlign: 'center', cursor: 'pointer', userSelect: 'none', color: columnaOrden === 'notaMedia' ? 'var(--accent-color)' : 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                      <span style={{ whiteSpace: 'nowrap' }}>{t('history.avgScoreColShort', 'NOTA MEDIA')}</span>
                      <ArrowUpDown size={10} style={{ opacity: columnaOrden === 'notaMedia' ? 1 : 0.4, flexShrink: 0 }} />
                    </div>
                  </th>
                  <th title={t('history.quotaCol', '% Cuota de participación')} style={{ width: '9%', padding: '0.45rem 0.35rem', textAlign: 'center', userSelect: 'none', color: 'var(--muted-text)', fontWeight: '650', letterSpacing: '0.02em', fontSize: '0.72rem' }}>
                    <span style={{ whiteSpace: 'nowrap' }}>{t('history.quotaCol', '% CUOTA')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {paisesOrdenados.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--muted-text)' }}>
                      {t('history.noMatchingDelegations', 'No hay delegaciones que coincidan con los filtros aplicados.')}
                    </td>
                  </tr>
                ) : (
                  paisesOrdenados.map((p) => {
                    const totalComiteSeg = estadisticasGenerales.totalSegundos;
                    const porcentajeCuota = totalComiteSeg > 0 ? Math.round((p.segHablados / totalComiteSeg) * 100) : 0;

                    return (
                      <tr 
                        key={p.id} 
                        style={{
                          borderBottom: '1px solid var(--subborder-color)',
                          transition: 'background-color 0.15s ease'
                        }}
                        onMouseEnter={e => e.currentTarget.style.backgroundColor = 'var(--card-hover)'}
                        onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
                      >
                        {/* País */}
                        <td style={{ padding: '0.35rem 0.5rem', fontWeight: '600' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                            <CountryFlag bandera={p.bandera} nombre={p.nombre} size="sm" />
                            <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                              <span style={{ fontSize: '0.78rem', color: 'var(--text-color)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {p.nombre}
                              </span>
                              {p.equipo && (
                                <span style={{
                                  fontSize: '0.66rem',
                                  color: 'var(--accent-color)',
                                  fontWeight: '600',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.2rem',
                                  marginTop: '1px'
                                }}>
                                  <Users size={10} /> {p.equipo}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Discursos Dados */}
                        <td style={{ padding: '0.35rem 0.25rem', textAlign: 'center' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
                              <button
                                onClick={() => handleDecrementarDiscurso(p.id)}
                                style={{
                                  background: 'var(--input-bg)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--muted-text)',
                                  width: '17px',
                                  height: '17px',
                                  borderRadius: '3px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.72rem',
                                  lineHeight: 1,
                                  transition: 'all 0.15s ease'
                                }}
                                title={t('history.subtractSpeech', 'Restar 1 discurso')}
                                aria-label={t('history.subtractSpeech', 'Restar 1 discurso')}
                              >
                                -
                              </button>
                              <span style={{ fontWeight: '600', minWidth: '16px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', fontSize: '0.78rem', color: p.totalDiscursos > 0 ? 'var(--text-color)' : 'var(--muted-text)' }}>
                                {p.totalDiscursos}
                              </span>
                              <button
                                onClick={() => handleIncrementarDiscurso(p.id)}
                                style={{
                                  background: 'var(--input-bg)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--accent-color)',
                                  width: '17px',
                                  height: '17px',
                                  borderRadius: '3px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.72rem',
                                  lineHeight: 1,
                                  fontWeight: '700',
                                  transition: 'all 0.15s ease'
                                }}
                                title={t('history.addSpeech', 'Sumar 1 discurso')}
                                aria-label={t('history.addSpeech', 'Sumar 1 discurso')}
                              >
                                +
                              </button>
                            </div>
                            {diaSeleccionado !== 'TODOS' && (
                              <span style={{ fontSize: '0.6rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                                {t('history.totalMUN', 'Total MUN')}: {p.totalDiscursosGlobal}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Mociones Presentadas */}
                        <td style={{ padding: '0.35rem 0.25rem', textAlign: 'center', fontWeight: '600', fontVariantNumeric: 'tabular-nums', color: p.mocPresentadas > 0 ? 'var(--text-color)' : 'var(--muted-text)' }}>
                          {p.mocPresentadas}
                        </td>

                        {/* Mociones Aprobadas */}
                        <td style={{ padding: '0.35rem 0.25rem', textAlign: 'center', fontWeight: '600', fontVariantNumeric: 'tabular-nums', color: p.mocAprobadas > 0 ? 'var(--success-color)' : 'var(--muted-text)' }}>
                          {p.mocAprobadas}
                        </td>

                        {/* Enmiendas Propuestas */}
                        <td style={{ padding: '0.35rem 0.25rem', textAlign: 'center', fontWeight: '600', fontVariantNumeric: 'tabular-nums', color: p.enmPresentadas > 0 ? 'var(--text-color)' : 'var(--muted-text)' }}>
                          {p.enmPresentadas}
                        </td>

                        {/* Enmiendas Aprobadas */}
                        <td style={{ padding: '0.35rem 0.25rem', textAlign: 'center', fontWeight: '600', fontVariantNumeric: 'tabular-nums', color: p.enmAprobadas > 0 ? 'var(--success-color)' : 'var(--muted-text)' }}>
                          {p.enmAprobadas}
                        </td>

                        {/* Tiempo Hablado (Cómputo de minutos y ajuste manual) */}
                        <td style={{ padding: '0.35rem 0.35rem', textAlign: 'center' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
                              <button
                                onClick={() => handleAjustarTiempo(p.id, -60)}
                                style={{
                                  background: 'var(--input-bg)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--muted-text)',
                                  padding: '1px 3px',
                                  fontSize: '0.62rem',
                                  borderRadius: '3px',
                                  cursor: 'pointer',
                                  lineHeight: '1.2',
                                  transition: 'all 0.15s ease'
                                }}
                                title={t('ui.subtract1Minute2')}
                                aria-label={t('ui.subtract1Minute2')}
                              >
                                -1m
                              </button>

                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '52px' }}>
                                <span style={{ 
                                  fontWeight: '650', 
                                  color: p.segHablados > 0 ? 'var(--text-color)' : 'var(--muted-text)', 
                                  fontSize: '0.78rem',
                                  fontVariantNumeric: 'tabular-nums'
                                }}>
                                  {formatTiempoCompacto(p.segHablados)}
                                </span>
                                <span style={{ fontSize: '0.62rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                                  ({p.minutosExactos} min)
                                </span>
                              </div>

                              <button
                                onClick={() => handleAjustarTiempo(p.id, 60)}
                                style={{
                                  background: 'var(--input-bg)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--accent-color)',
                                  padding: '1px 3px',
                                  fontSize: '0.62rem',
                                  borderRadius: '3px',
                                  cursor: 'pointer',
                                  fontWeight: '600',
                                  lineHeight: '1.2',
                                  transition: 'all 0.15s ease'
                                }}
                                title={t('ui.add1Minute')}
                                aria-label={t('ui.add1Minute')}
                              >
                                +1m
                              </button>
                            </div>

                            {/* Si se filtra un día específico, mostrar el acumulado global de todos los días */}
                            {diaSeleccionado !== 'TODOS' && (
                              <span style={{ fontSize: '0.6rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                                {t('history.totalMUN', 'Total MUN')}: {formatTiempoCompacto(p.segGlobalHablados)}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Preguntas Realizadas / POIs */}
                        <td style={{ padding: '0.35rem 0.25rem', textAlign: 'center' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.25rem' }}>
                              <button
                                onClick={() => handleDecrementarPregunta(p)}
                                style={{
                                  background: 'var(--input-bg)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--muted-text)',
                                  width: '17px',
                                  height: '17px',
                                  borderRadius: '3px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.72rem',
                                  lineHeight: 1,
                                  transition: 'all 0.15s ease'
                                }}
                                title={t('ui.subtract1Question') + soloAjuste}
                                aria-label={t('ui.subtract1Question')}
                              >
                                -
                              </button>
                              <span style={{ fontWeight: '600', minWidth: '16px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', fontSize: '0.76rem', color: p.totalPreguntas > 0 ? 'var(--text-color)' : 'var(--muted-text)' }}>
                                {p.totalPreguntas}
                              </span>
                              <button
                                onClick={() => handleIncrementarPregunta(p)}
                                style={{
                                  background: 'var(--input-bg)',
                                  border: '1px solid var(--border-color)',
                                  color: 'var(--accent-color)',
                                  width: '17px',
                                  height: '17px',
                                  borderRadius: '3px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  fontSize: '0.72rem',
                                  lineHeight: 1,
                                  fontWeight: '700',
                                  transition: 'all 0.15s ease'
                                }}
                                title={t('ui.add1QuestionAsked') + soloAjuste}
                                aria-label={t('ui.add1QuestionAsked')}
                              >
                                +
                              </button>
                            </div>
                            {diaSeleccionado !== 'TODOS' && (
                              <span style={{ fontSize: '0.6rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                                {t('history.totalMUN', 'Total MUN')}: {p.totalPreguntasGlobal}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Nota Media (Evaluación de Chairs): pulsando se ven todas las notas sobre el país */}
                        <td style={{ padding: '0.35rem 0.25rem', textAlign: 'center' }}>
                          <button
                            type="button"
                            className="historico-notas-btn"
                            disabled={p.notasPais.length === 0}
                            onClick={() => setPaisNotasAbierto(p.nombre)}
                            aria-label={p.notasPais.length > 0 ? t('history.viewNotesFor', { count: p.notasPais.length, country: p.nombre }) : undefined}
                            title={p.notasPais.length > 0 ? t('history.viewNotesFor', { count: p.notasPais.length, country: p.nombre }) : undefined}
                            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1px', width: '100%', background: 'transparent', border: '1px solid transparent', borderRadius: 'var(--border-radius, 6px)', padding: '2px 0', color: 'inherit', font: 'inherit', cursor: p.notasPais.length > 0 ? 'pointer' : 'default' }}
                          >
                            {p.mediaNotas !== null ? (
                              <>
                                <span style={{
                                  fontWeight: '700',
                                  fontSize: '0.82rem',
                                  fontVariantNumeric: 'tabular-nums',
                                  color: p.mediaNotas >= 8 
                                    ? 'var(--success-color)' 
                                    : p.mediaNotas >= 5 
                                      ? 'var(--accent-color)' 
                                      : 'var(--danger-color)'
                                }}>
                                  {p.mediaNotas.toFixed(1)}
                                </span>
                                <span style={{ fontSize: '0.6rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums', textDecoration: 'underline', textUnderlineOffset: '2px' }}>
                                  {p.cantidadNotas} {p.cantidadNotas === 1 ? t('history.noteSingular', 'nota') : t('history.notesPlural', 'notas')}
                                </span>
                                {diaSeleccionado !== 'TODOS' && p.mediaNotasGlobal !== null && (
                                  <span style={{ fontSize: '0.58rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums', opacity: 0.85 }}>
                                    {t('history.totalMUN', 'Total MUN')}: {p.mediaNotasGlobal.toFixed(1)}
                                  </span>
                                )}
                              </>
                            ) : p.notasPais.length > 0 ? (
                              <span style={{ fontSize: '0.66rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums', textDecoration: 'underline', textUnderlineOffset: '2px' }}>
                                {p.notasPais.length} {p.notasPais.length === 1 ? t('history.noteSingular', 'nota') : t('history.notesPlural', 'notas')}
                              </span>
                            ) : (
                              <span style={{
                                fontSize: '0.74rem',
                                color: 'var(--muted-text)',
                                fontStyle: 'italic',
                                opacity: 0.7
                              }}>
                                -
                              </span>
                            )}
                          </button>
                        </td>

                        {/* Cuota de participación (%) */}
                        <td style={{ padding: '0.35rem 0.35rem', textAlign: 'center' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', justifyContent: 'center' }}>
                            <div style={{
                              width: '32px',
                              height: '5px',
                              backgroundColor: 'var(--subborder-color)',
                              borderRadius: '3px',
                              overflow: 'hidden',
                              flexShrink: 0
                            }}>
                              <div style={{
                                width: `${Math.min(100, porcentajeCuota)}%`,
                                height: '100%',
                                backgroundColor: 'var(--accent-color)',
                                borderRadius: '3px',
                                transition: 'width 0.3s ease'
                              }} />
                            </div>
                            <span style={{ fontSize: '0.7rem', fontWeight: '600', minWidth: '24px', textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: 'var(--muted-text)' }}>
                              {porcentajeCuota}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ConfirmModal
        isOpen={confirmarNuevaSesion}
        icon={Layers}
        title={t('history.startSessionTitle', { number: sesionesDebate.length + 1 })}
        message={t('history.startSessionMessage', { number: sesionesDebate.length + 1 })}
        confirmText={t('history.startSessionConfirm')}
        onClose={() => setConfirmarNuevaSesion(false)}
        onConfirm={() => {
          setConfirmarNuevaSesion(false);
          iniciarSesionDebate();
          addToast({ type: 'success', title: t('history.sessionStarted', { number: sesionesDebate.length + 1 }) });
        }}
      />
      <ConfirmModal
        isOpen={notasDelPaisAbierto !== null}
        isAlert
        icon={NotebookPen}
        title={t('history.notesAbout', { country: paisNotasAbierto })}
        message={notasDelPaisAbierto && (
          <ul style={{ listStyle: 'none', margin: '0.5rem 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: 'min(60vh, 420px)', overflowY: 'auto' }}>
            {notasDelPaisAbierto.map(nota => (
              <li key={nota.id} style={{ border: '1px solid var(--subborder-color)', borderRadius: 'var(--border-radius, 6px)', padding: '0.5rem 0.65rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                  {nota.nota !== null && (
                    <strong style={{ fontSize: '0.85rem', color: 'var(--text-color)', fontVariantNumeric: 'tabular-nums' }}>{nota.nota}/10</strong>
                  )}
                  <span style={{ fontSize: '0.7rem', color: 'var(--muted-text)' }}>
                    {[nota.modalidad, nota.tema, new Date(nota.timestamp).toLocaleString(i18n.resolvedLanguage, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }), nota.autor].filter(Boolean).join(' · ')}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: '0.8rem', color: nota.texto ? 'var(--text-color)' : 'var(--muted-text)', fontStyle: nota.texto ? 'normal' : 'italic', whiteSpace: 'pre-wrap', wordBreak: 'break-word', lineHeight: 1.45 }}>
                  {nota.texto || t('history.scoreOnly', 'Solo nota numérica')}
                </p>
              </li>
            ))}
          </ul>
        )}
        confirmText={t('common.close', 'Cerrar')}
        onConfirm={() => setPaisNotasAbierto(null)}
        onClose={() => setPaisNotasAbierto(null)}
      />
    </div>
  );
};

export default HistoricoDelegaciones;
