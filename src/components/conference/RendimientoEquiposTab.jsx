import React, { useState, useMemo, useEffect, useCallback, useReducer } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import {
  Users,
  Lock,
  Shield,
  Key,
  Trophy,
  Clock,
  FileText,
  FileSignature,
  CheckCircle,
  AlertCircle,
  Search,
  Download,
  Printer,
  ChevronDown,
  ChevronUp,
  School,
  RefreshCw,
  GraduationCap,
  LogOut,
  Crown
} from 'lucide-react';
import CountryFlag from '../common/CountryFlag';
import { normalizarDatosComite } from '../../utils/sessionValidator';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import AccesoFaculty from './AccesoFaculty';
import PersonalCodeSignIn from './PersonalCodeSignIn';
import conferenceService from '../../services/conferenceService';
import { luaxAccess } from '../../services/luaxAccess.js';

// Props for <Trans> texts with <strong>: names are escaped so a "<" or "&" in them stays plain text
const richText = {
  components: { strong: <strong /> },
  tOptions: { interpolation: { escapeValue: true } },
  shouldUnescape: true
};

// 'Sin Equipo Asignado' is the grouping key; only what is shown gets translated
const nombreVisible = (equipo, t) => equipo.esSinEquipo ? t('teams.performance.unassignedTeam') : equipo.nombre;

// Formatear segundos a texto legible
function formatTiempo(segundos = 0) {
  if (!segundos || segundos <= 0) return '0m 00s';
  const horas = Math.floor(segundos / 3600);
  const mins = Math.floor((segundos % 3600) / 60);
  const secs = Math.floor(segundos % 60);
  if (horas > 0) {
    return `${horas}h ${mins}m ${secs.toString().padStart(2, '0')}s`;
  }
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

// Helper para convertir datos a CSV descargable
function exportarCsvEquipos(equipos, confNombre, t, nombreEquipoPersonalizado = null) {
  const headers = [
    t('teams.performance.csvTeam'),
    t('history.delegation'),
    t('teams.performance.csvStudent'),
    t('header.committee'),
    t('teams.performance.csvAttendance'),
    t('teams.performance.csvTimeSeconds'),
    t('teams.performance.csvTimeReadable'),
    t('teams.performance.csvSpeeches'),
    t('teams.performance.csvMotionsProposed'),
    t('teams.performance.motionsApproved'),
    t('teams.performance.csvAmendmentsProposed'),
    t('teams.performance.amendmentsApproved')
  ];

  const filas = [];
  equipos.forEach(eq => {
    if (!eq) return;
    eq.miembros.forEach(m => {
      filas.push([
        `"${nombreVisible(eq, t).replace(/"/g, '""')}"`,
        `"${m.paisNombre.replace(/"/g, '""')}"`,
        `"${(m.delegado || '').replace(/"/g, '""')}"`,
        `"${m.comiteNombre.replace(/"/g, '""')}"`,
        `"${t(`sessionValues.${m.estatus}`, m.estatus)}"`,
        m.segHablados,
        `"${formatTiempo(m.segHablados)}"`,
        m.intervencionesCount,
        m.mocPresentadas,
        m.mocAprobadas,
        m.enmPresentadas,
        m.enmAprobadas
      ].join(';'));
    });
  });

  const contenidoCsv = '\uFEFF' + [headers.join(';'), ...filas].join('\r\n');
  const blob = new Blob([contenidoCsv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const nombreSanitizado = (confNombre || t('teams.performance.csvDefaultConference')).replace(/\s+/g, '_').toLowerCase();
  const fechaStr = new Date().toISOString().slice(0, 10);
  if (nombreEquipoPersonalizado) {
    const eqSanitizado = nombreEquipoPersonalizado.replace(/\s+/g, '_').toLowerCase();
    a.download = t('teams.performance.csvTeamFileName', { team: eqSanitizado, conference: nombreSanitizado, date: fechaStr });
  } else {
    a.download = t('teams.performance.csvAllFileName', { conference: nombreSanitizado, date: fechaStr });
  }
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Older versions kept faculty passwords and "signed in" marks in this browser; nothing reads them now.
function olvidarClavesLocales(confId) {
  try {
    for (const nombre of ['faculty_team_pins', 'faculty_pin', 'faculty_auth', 'equipos_role', 'equipos_team']) {
      localStorage.removeItem(`openmun_conf_${nombre}_${confId}`);
      sessionStorage.removeItem(`openmun_conf_${nombre}_${confId}`);
    }
  } catch { /* storage unavailable */ }
}

const RendimientoEquiposTab = ({
  conferencia,
  listaComites = [],
  isAdmin = false,
  isLight = false,
  onRefresh = null
}) => {
  const { t } = useTranslation();
  const confId = conferencia?.id ? String(conferencia.id).toLowerCase().trim() : '';

  // ── 0. DATOS DEL SERVIDOR ──
  // With the OpenMUN server the figures come from it (teams.performance): the organization sees
  // every delegation, and a faculty advisor's personal code opens its own team, with no PIN.
  const facultyProfile = Boolean(luaxAccess && confId && luaxAccess.facultySession(confId));
  const organization = Boolean(luaxAccess && confId && luaxAccess.hasOrganization(confId));
  const usesServer = facultyProfile || organization;
  const [serverTeams, setServerTeams] = useState(null);
  const [serverError, setServerError] = useState(null);
  const loadServerTeams = useCallback(async () => {
    if (!usesServer) return;
    try {
      setServerTeams(await luaxAccess.getTeamPerformance(confId));
      setServerError(null);
    } catch (error) {
      setServerError(error?.message || t('teams.loadError'));
    }
  }, [usesServer, confId, t]);
  useEffect(() => { loadServerTeams(); }, [loadServerTeams]);

  // A faculty's team is one group, however each delegation spelled it.
  const fuenteComites = useMemo(() => {
    if (!serverTeams) return listaComites;
    if (!facultyProfile || !serverTeams.equipo) return serverTeams.comites;
    return serverTeams.comites.map(comite => ({
      ...comite,
      datos_json: { ...comite.datos_json, paises: comite.datos_json.paises.map(pais => ({ ...pais, equipo: serverTeams.equipo })) }
    }));
  }, [serverTeams, listaComites, facultyProfile]);

  // ── 1. EXTRACCIÓN Y AGREGACIÓN DE DATOS DE RENDIMIENTO ──
  const datosEquipos = useMemo(() => {
    const mapaEquipos = new Map();

    fuenteComites.forEach(comite => {
      if (!comite) return;
      const cleanNom = comite.nombre || comite.id || t('header.committee');

      // Cargar datos normalizados del comité
      let rawData = comite.datos_json || {};
      if (typeof rawData === 'string') {
        try { rawData = JSON.parse(rawData); } catch { rawData = {}; }
      }
      if (!rawData.paises || !Array.isArray(rawData.paises) || rawData.paises.length === 0) {
        try {
          const local = localStorage.getItem(`openmun_comite_data_${comite.id}`);
          if (local) rawData = JSON.parse(local);
        } catch {}
      }

      const datosComite = normalizarDatosComite(rawData, cleanNom) || {};
      const paises = datosComite.paises || [];
      const intervenciones = datosComite.registroIntervenciones || [];
      const mociones = datosComite.historicoMociones?.length > 0 ? datosComite.historicoMociones : (datosComite.mociones || []);
      const enmiendas = datosComite.enmiendasSesion?.enmiendas || [];

      paises.forEach(p => {
        const pNombreNorm = (p.nombre || '').toLowerCase().trim();
        if (!pNombreNorm) return;

        // Estadísticas individuales en este comité
        const intervencionesPais = intervenciones.filter(i => {
          const n = (i.pais || i.orador || '').toLowerCase().trim();
          return n === pNombreNorm;
        });

        const segHablados = intervencionesPais.reduce((acc, curr) => {
          return acc + (curr.tiempoHabladoExacto || curr.tiempoHablado || 0);
        }, 0);

        const intervencionesCount = intervencionesPais.length;

        const mocPresentadas = mociones.filter(m => {
          return (m.proponente || '').toLowerCase().trim() === pNombreNorm;
        }).length;

        const mocAprobadas = mociones.filter(m => {
          const prop = (m.proponente || '').toLowerCase().trim();
          const st = (m.estado || '').toLowerCase().trim();
          return prop === pNombreNorm && (st === 'aprobada' || st === 'aprobado');
        }).length;

        const enmPresentadas = enmiendas.filter(e => {
          const prop = (e.paisProponente || e.proponente || '').toLowerCase().trim();
          return prop === pNombreNorm;
        }).length;

        const enmAprobadas = enmiendas.filter(e => {
          const prop = (e.paisProponente || e.proponente || '').toLowerCase().trim();
          const st = (e.estado || '').toLowerCase().trim();
          return prop === pNombreNorm && (st === 'aceptada' || st === 'aceptado' || st === 'aprobada' || st === 'aprobado');
        }).length;

        // Insignias individuales
        const insignias = [];
        if (segHablados >= 300) insignias.push(t('teams.performance.badgeSpeaker'));
        if (mocAprobadas >= 2) insignias.push(t('teams.performance.badgeMotions'));
        if (enmAprobadas >= 1) insignias.push(t('teams.performance.badgeDrafter'));
        if (p.estatus === 'Presente y Votando') insignias.push(t('teams.performance.badgeQuorum'));

        const miembro = {
          paisId: p.id,
          paisNombre: p.nombre,
          delegado: p.delegado || '',
          bandera: p.bandera,
          veto: p.veto,
          estatus: p.estatus || 'Ausente',
          comiteId: comite.id,
          comiteNombre: cleanNom,
          segHablados,
          intervencionesCount,
          mocPresentadas,
          mocAprobadas,
          enmPresentadas,
          enmAprobadas,
          insignias
        };

        const equipoKey = (p.equipo && p.equipo.trim()) ? p.equipo.trim() : 'Sin Equipo Asignado';

        if (!mapaEquipos.has(equipoKey)) {
          mapaEquipos.set(equipoKey, {
            nombre: equipoKey,
            esSinEquipo: equipoKey === 'Sin Equipo Asignado',
            miembros: [],
            totalSegundos: 0,
            totalIntervenciones: 0,
            totalMociones: 0,
            totalMocionesAprobadas: 0,
            totalEnmiendas: 0,
            totalEnmiendasAprobadas: 0,
            comitesSet: new Set(),
            asistencia: { presente: 0, presenteVotando: 0, ausente: 0 }
          });
        }

        const eqData = mapaEquipos.get(equipoKey);
        eqData.miembros.push(miembro);
        eqData.totalSegundos += segHablados;
        eqData.totalIntervenciones += intervencionesCount;
        eqData.totalMociones += mocPresentadas;
        eqData.totalMocionesAprobadas += mocAprobadas;
        eqData.totalEnmiendas += enmPresentadas;
        eqData.totalEnmiendasAprobadas += enmAprobadas;
        eqData.comitesSet.add(cleanNom);

        if (p.estatus === 'Presente y Votando') eqData.asistencia.presenteVotando++;
        else if (p.estatus === 'Presente') eqData.asistencia.presente++;
        else eqData.asistencia.ausente++;
      });
    });

    return Array.from(mapaEquipos.values()).map(eq => ({
      ...eq,
      totalComites: eq.comitesSet.size,
      tasaMociones: eq.totalMociones > 0 ? Math.round((eq.totalMocionesAprobadas / eq.totalMociones) * 100) : 0,
      tasaAsistencia: eq.miembros.length > 0
        ? Math.round(((eq.asistencia.presente + eq.asistencia.presenteVotando) / eq.miembros.length) * 100)
        : 0
    }));
  }, [fuenteComites, t]);

  // Lista única de nombres de equipos ordenados
  const nombresEquipos = useMemo(() => {
    return datosEquipos.filter(e => !e.esSinEquipo).map(e => e.nombre).sort((a, b) => a.localeCompare(b, 'es'));
  }, [datosEquipos]);

  // ── 2. QUIÉN MIRA ──
  // The server's sessions decide: the organization sees every team, a faculty advisor's code its own.
  const authRole = isAdmin || organization ? 'ORGANIZACION' : facultyProfile ? 'FACULTY' : null;
  const isAuthenticated = authRole !== null;
  const [previsualizando, setPrevisualizando] = useState(false); // the organization looking as a faculty
  const [, volverAPintar] = useReducer(n => n + 1, 0);
  useEffect(() => { olvidarClavesLocales(confId); }, [confId]);
  useEffect(() => {
    window.addEventListener('openmun_sesion_abierta', volverAPintar);
    window.addEventListener('openmun_sesion_revocada', volverAPintar);
    return () => {
      window.removeEventListener('openmun_sesion_abierta', volverAPintar);
      window.removeEventListener('openmun_sesion_revocada', volverAPintar);
    };
  }, []);

  // Equipo previsualizado cuando la Organización desea ver la vista Faculty
  const [previewTeam, setPreviewTeam] = useState(() => nombresEquipos[0] || '');

  // Sincronizar equipo inicial para previsualización si cambia la lista
  useEffect(() => {
    if (!previewTeam && nombresEquipos.length > 0) {
      setPreviewTeam(nombresEquipos[0]);
    }
  }, [nombresEquipos, previewTeam]);

  // ── ESTADOS DEL FORMULARIO DE ACCESO ──
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // ── ESTADOS DE FILTROS PARA VISTA ORGANIZACIÓN ──
  const [filtroEquipoOrg, setFiltroEquipoOrg] = useState('TODOS');
  const [busquedaOrg, setBusquedaOrg] = useState('');
  const [ordenOrg, setOrdenOrg] = useState('TIEMPO'); // 'TIEMPO' | 'MOCIONES' | 'ALFABETICO'
  const [equiposExpandidos, setEquiposExpandidos] = useState({});

  // ── ESTADOS DE FILTROS PARA VISTA FACULTY ──
  const [busquedaFaculty, setBusquedaFaculty] = useState('');
  const [filtroComiteFaculty, setFiltroComiteFaculty] = useState('TODOS');
  const [filtroAsistenciaFaculty, setFiltroAsistenciaFaculty] = useState('TODOS'); // 'TODOS' | 'PRESENTE' | 'AUSENTE'
  const [ordenFaculty, setOrdenFaculty] = useState('TIEMPO');

  // The window with each team's access; null closed, '' every team.
  const [accesoEquipo, setAccesoEquipo] = useState(null);

  // Refresco manual de datos
  const handleManualRefresh = async () => {
    if ((!onRefresh && !usesServer) || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await Promise.all([onRefresh?.(), loadServerTeams()]);
    } catch (e) {
      console.warn('Error al refrescar datos de comités:', e);
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  // Auto-refresco en segundo plano cada 20s cuando está autenticado
  useEffect(() => {
    if (!isAuthenticated || (!onRefresh && !usesServer)) return;
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        onRefresh?.();
        loadServerTeams();
      }
    }, 20000);
    return () => clearInterval(interval);
  }, [isAuthenticated, onRefresh, usesServer, loadServerTeams]);

  // ── PROCESAMIENTO DE AUTENTICACIÓN ──
  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    const pin = passwordInput.trim();
    if (!pin || isVerifying) return;
    setAuthError(null);
    setIsVerifying(true);
    try {
      await conferenceService.verificarAdmin(confId, pin);
      setPasswordInput('');
    } catch (error) {
      setAuthError(error?.status === 401 || error?.status === 400 ? t('teams.performance.organizationPinError') : mensajeErrorServidor(error, t));
    } finally {
      setIsVerifying(false);
    }
  };

  // The session ends on this device: the faculty's, or the organization's opened from here.
  const handleCerrarSesion = () => {
    if (authRole === 'FACULTY') luaxAccess.signOutFaculty(confId);
    else luaxAccess.lockOrganization(confId);
    setServerTeams(null);
    setPrevisualizando(false);
    volverAPintar();
  };

  // ── DATOS FILTRADOS: VISTA ORGANIZACIÓN (TODOS LOS EQUIPOS) ──
  const equiposFiltradosOrg = useMemo(() => {
    let resultado = datosEquipos;

    if (filtroEquipoOrg !== 'TODOS') {
      resultado = resultado.filter(e => e.nombre === filtroEquipoOrg);
    }

    if (busquedaOrg.trim()) {
      const q = busquedaOrg.toLowerCase().trim();
      resultado = resultado.filter(e => {
        const matchNombre = nombreVisible(e, t).toLowerCase().includes(q);
        const matchMiembros = e.miembros.some(m =>
          m.paisNombre.toLowerCase().includes(q) ||
          m.comiteNombre.toLowerCase().includes(q) ||
          (m.delegado && m.delegado.toLowerCase().includes(q))
        );
        return matchNombre || matchMiembros;
      });
    }

    return [...resultado].sort((a, b) => {
      if (a.esSinEquipo && !b.esSinEquipo) return 1;
      if (!a.esSinEquipo && b.esSinEquipo) return -1;
      if (ordenOrg === 'TIEMPO') return b.totalSegundos - a.totalSegundos;
      if (ordenOrg === 'MOCIONES') return b.totalMocionesAprobadas - a.totalMocionesAprobadas;
      if (ordenOrg === 'ALFABETICO') return a.nombre.localeCompare(b.nombre, 'es');
      return 0;
    });
  }, [datosEquipos, filtroEquipoOrg, busquedaOrg, ordenOrg, t]);

  // KPIs Globales de Toda la Conferencia (Organización)
  const kpisGlobales = useMemo(() => {
    const equiposReales = datosEquipos.filter(e => !e.esSinEquipo);
    const totalDelegaciones = datosEquipos.reduce((acc, e) => acc + e.miembros.length, 0);
    const totalSegundos = datosEquipos.reduce((acc, e) => acc + e.totalSegundos, 0);
    const totalMocionesAprobadas = datosEquipos.reduce((acc, e) => acc + e.totalMocionesAprobadas, 0);
    const totalMociones = datosEquipos.reduce((acc, e) => acc + e.totalMociones, 0);
    const equipoLider = [...equiposReales].sort((a, b) => b.totalSegundos - a.totalSegundos)[0] || null;

    return {
      totalEquipos: equiposReales.length,
      totalDelegaciones,
      totalSegundos,
      totalMocionesAprobadas,
      totalMociones,
      equipoLider
    };
  }, [datosEquipos]);

  // ── DATOS FILTRADOS: VISTA FACULTY ADVISOR (SOLO SU EQUIPO) ──
  const nombreEquipoActualFaculty = authRole === 'ORGANIZACION'
    ? (previewTeam || nombresEquipos[0] || '')
    : serverTeams?.equipo || '';

  const equipoActualFaculty = useMemo(() => {
    if (!nombreEquipoActualFaculty) return null;
    return datosEquipos.find(e => e.nombre.toLowerCase().trim() === nombreEquipoActualFaculty.toLowerCase().trim()) || null;
  }, [datosEquipos, nombreEquipoActualFaculty]);

  // Comités en los que participa este equipo
  const comitesEquipoFaculty = useMemo(() => {
    if (!equipoActualFaculty) return [];
    return Array.from(equipoActualFaculty.comitesSet || []).sort((a, b) => a.localeCompare(b, 'es'));
  }, [equipoActualFaculty]);

  // Miembros filtrados del equipo en Faculty View
  const miembrosFiltradosFaculty = useMemo(() => {
    if (!equipoActualFaculty) return [];
    let list = equipoActualFaculty.miembros || [];

    if (busquedaFaculty.trim()) {
      const q = busquedaFaculty.toLowerCase().trim();
      list = list.filter(m =>
        m.paisNombre.toLowerCase().includes(q) ||
        m.comiteNombre.toLowerCase().includes(q) ||
        (m.delegado && m.delegado.toLowerCase().includes(q))
      );
    }

    if (filtroComiteFaculty !== 'TODOS') {
      list = list.filter(m => m.comiteNombre === filtroComiteFaculty);
    }

    if (filtroAsistenciaFaculty !== 'TODOS') {
      if (filtroAsistenciaFaculty === 'PRESENTE') {
        list = list.filter(m => m.estatus === 'Presente' || m.estatus === 'Presente y Votando');
      } else if (filtroAsistenciaFaculty === 'AUSENTE') {
        list = list.filter(m => m.estatus === 'Ausente');
      }
    }

    return [...list].sort((a, b) => {
      if (ordenFaculty === 'TIEMPO') return b.segHablados - a.segHablados;
      if (ordenFaculty === 'MOCIONES') return b.mocAprobadas - a.mocAprobadas;
      if (ordenFaculty === 'ALFABETICO') return a.paisNombre.localeCompare(b.paisNombre, 'es');
      return 0;
    });
  }, [equipoActualFaculty, busquedaFaculty, filtroComiteFaculty, filtroAsistenciaFaculty, ordenFaculty]);

  const toggleExpandir = (nombreEq) => {
    setEquiposExpandidos(prev => ({
      ...prev,
      [nombreEq]: prev[nombreEq] === undefined ? false : !prev[nombreEq]
    }));
  };

  const expandirTodos = () => {
    const nuevo = {};
    datosEquipos.forEach(e => { nuevo[e.nombre] = true; });
    setEquiposExpandidos(nuevo);
  };

  const colapsarTodos = () => {
    const nuevo = {};
    datosEquipos.forEach(e => { nuevo[e.nombre] = false; });
    setEquiposExpandidos(nuevo);
  };

  // Colores y tokens OpenMUN Design System
  const bgCard = 'var(--panel-color)';
  const borderCol = 'var(--border-color)';
  const textMuted = 'var(--muted-text)';
  const headerBg = 'var(--card-header-bg)';
  const accentCol = 'var(--accent-color)';

  // ─────────────────────────────────────────────────────────────
  // PANTALLA DE ACCESO / AUTENTICACIÓN (CUANDO NO ESTÁ AUTENTICADO)
  // ─────────────────────────────────────────────────────────────
  if (!isAuthenticated) {
    return (
      <section className="faculty-signin" aria-labelledby="faculty-signin-title">
        <div>
          <h2 id="faculty-signin-title">{t('teams.performance.title')}</h2>
          <p className="perfiles-help">{t('faculty.signInSubtitle', { conference: conferencia?.nombre || t('teams.performance.theConference') })}</p>
        </div>
        <PersonalCodeSignIn divider={false} help={t('faculty.signInHelp')} />
        <details>
          <summary>{t('faculty.organizationSummary')}</summary>
          <form onSubmit={handleAuthSubmit}>
            <input
              className="perfiles-input"
              type="password"
              value={passwordInput}
              onChange={(e) => { setPasswordInput(e.target.value); setAuthError(null); }}
              placeholder={t('teams.performance.organizationPinLabel')}
              aria-label={t('teams.performance.organizationPinLabel')}
              autoComplete="off"
            />
            <button type="submit" className="perfiles-btn" disabled={isVerifying || !passwordInput.trim()}>
              {isVerifying ? t('ui.verifying') : t('profiles.signIn.submit')}
            </button>
          </form>
          {authError && <div className="perfiles-message perfiles-message-error" role="alert" style={{ marginTop: 8 }}><AlertCircle size={16} aria-hidden="true" /><span>{authError}</span></div>}
        </details>
      </section>
    );
  }

  const ventanaAcceso = accesoEquipo !== null && (
    <AccesoFaculty
      conferenceId={confId}
      conferenceName={conferencia?.nombre || 'OpenMUN'}
      teams={nombresEquipos}
      initialTeam={nombresEquipos.length > 6 ? accesoEquipo : ''}
      onClose={() => setAccesoEquipo(null)}
    />
  );

  // ─────────────────────────────────────────────────────────────
  // DETERMINAR VISTA ACTIVA: ORGANIZACIÓN O FACULTY
  // ─────────────────────────────────────────────────────────────
  const esVistaOrganizacion = authRole === 'ORGANIZACION' && !previsualizando;

  // ─────────────────────────────────────────────────────────────
  // VISTA 2: FACULTY ADVISOR (SOLO SU EQUIPO)
  // ─────────────────────────────────────────────────────────────
  if (!esVistaOrganizacion) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
        
        {/* Banner de Previsualización para Organización */}
        {authRole === 'ORGANIZACION' && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.75rem 1rem',
            backgroundColor: isLight ? 'rgba(99, 102, 241, 0.08)' : 'rgba(99, 102, 241, 0.15)',
            border: `1px solid ${borderCol}`,
            borderRadius: 'var(--border-radius, 6px)',
            fontSize: '0.84rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: accentCol, fontWeight: '700' }}>
              <Shield size={16} />
              <span><Trans t={t} i18nKey="teams.performance.previewBanner" values={{ team: nombreEquipoActualFaculty }} {...richText} /></span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              {nombresEquipos.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <span style={{ fontSize: '0.76rem', color: textMuted }}>{t('teams.performance.switchTeam')}</span>
                  <select
                    value={previewTeam}
                    onChange={(e) => setPreviewTeam(e.target.value)}
                    style={{
                      padding: '0.35rem 0.65rem',
                      fontSize: '0.8rem',
                      borderRadius: '6px',
                      border: `1px solid ${borderCol}`,
                      backgroundColor: bgCard,
                      color: 'var(--text-color)',
                      fontWeight: '700',
                      cursor: 'pointer'
                    }}
                  >
                    {nombresEquipos.map(n => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Botón para cambiar contraseña del equipo previsualizado */}
              <button
                onClick={() => {
                  setAccesoEquipo(nombreEquipoActualFaculty);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '6px',
                  border: '1px solid rgba(234, 179, 8, 0.4)',
                  backgroundColor: isLight ? 'rgba(234, 179, 8, 0.08)' : 'rgba(234, 179, 8, 0.15)',
                  color: isLight ? '#b45309' : '#fbbf24',
                  fontSize: '0.78rem',
                  fontWeight: '800',
                  cursor: 'pointer'
                }}
                title={t('faculty.manageFor', { team: nombreEquipoActualFaculty })}
              >
                <Key size={13} /> {t('faculty.access')}
              </button>

              <button
                onClick={() => setPrevisualizando(false)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '6px',
                  backgroundColor: '#6366f1',
                  color: '#ffffff',
                  border: 'none',
                  fontSize: '0.78rem',
                  fontWeight: '800',
                  cursor: 'pointer'
                }}
              >
                {t('teams.performance.backToOrganization')}
              </button>
            </div>
          </div>
        )}

        {/* Cabecera Principal del Faculty Advisor */}
        <div style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          padding: '1.25rem',
          backgroundColor: bgCard,
          border: `1px solid ${borderCol}`,
          borderRadius: 'var(--border-radius, 6px)',
          boxShadow: isLight ? '0 2px 5px rgba(0,0,0,0.03)' : 'none'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
              <div style={{
                padding: '0.4rem',
                borderRadius: 'var(--border-radius, 6px)',
                backgroundColor: 'rgba(16, 185, 129, 0.15)',
                color: '#10b981',
                display: 'flex'
              }}>
                <GraduationCap size={20} />
              </div>
              <span style={{
                fontSize: '0.72rem',
                fontWeight: '800',
                textTransform: 'uppercase',
                padding: '0.2rem 0.5rem',
                borderRadius: '6px',
                backgroundColor: isLight ? 'rgba(16, 185, 129, 0.1)' : 'rgba(16, 185, 129, 0.2)',
                color: '#10b981'
              }}>
                {t('teams.performance.facultyPanel')}
              </span>
            </div>

            <h2 style={{ fontSize: '1.45rem', fontWeight: '900', margin: '0 0 0.25rem 0', color: 'var(--text-color)' }}>
              {nombreEquipoActualFaculty || t('teams.performance.myTeam')}
            </h2>
            <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0 }}>
              <Trans t={t} i18nKey="teams.performance.facultySubtitle" values={{ team: nombreEquipoActualFaculty, conference: conferencia?.nombre || t('teams.performance.theConference') }} {...richText} />
            </p>
          </div>

          {/* Acciones de la Cabecera Faculty */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            {onRefresh && (
              <button
                onClick={handleManualRefresh}
                disabled={isRefreshing}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.55rem 0.85rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: `1px solid ${borderCol}`,
                  backgroundColor: headerBg,
                  color: 'var(--text-color)',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  cursor: isRefreshing ? 'wait' : 'pointer'
                }}
                title={t('teams.performance.refreshHelp')}
              >
                <RefreshCw size={14} style={{ animation: isRefreshing ? 'spin 1s linear infinite' : 'none' }} />
                {isRefreshing ? t('teams.performance.refreshing') : t('ui.refresh')}
              </button>
            )}

            {equipoActualFaculty && (
              <button
                onClick={() => exportarCsvEquipos([equipoActualFaculty], conferencia?.nombre, t, nombreEquipoActualFaculty)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.55rem 0.85rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: `1px solid ${borderCol}`,
                  backgroundColor: headerBg,
                  color: 'var(--text-color)',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
                title={t('teams.performance.exportTeamCsvHelp')}
              >
                <Download size={15} /> {t('teams.performance.exportTeamCsv')}
              </button>
            )}

            <button
              onClick={() => window.print()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.55rem 0.85rem',
                borderRadius: 'var(--border-radius, 6px)',
                border: `1px solid ${borderCol}`,
                backgroundColor: headerBg,
                color: 'var(--text-color)',
                fontSize: '0.82rem',
                fontWeight: '700',
                cursor: 'pointer'
              }}
              title={t('teams.performance.printTeamHelp')}
            >
              <Printer size={15} /> {t('teams.performance.print')}
            </button>

            {authRole === 'FACULTY' && (
              <button
                onClick={handleCerrarSesion}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.55rem 0.85rem',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  backgroundColor: isLight ? 'rgba(239, 68, 68, 0.08)' : 'rgba(239, 68, 68, 0.15)',
                  color: isLight ? '#dc2626' : '#f87171',
                  fontSize: '0.82rem',
                  fontWeight: '700',
                  cursor: 'pointer'
                }}
                title={t('teams.performance.signOutHelp')}
              >
                <LogOut size={14} /> {t('teams.performance.signOut')}
              </button>
            )}
          </div>
        </div>

        {/* Notificación de Confidencialidad y Privacidad Exclusiva */}
        <div style={{
          padding: '0.85rem 1.1rem',
          borderRadius: 'var(--border-radius, 6px)',
          backgroundColor: isLight ? 'rgba(16, 185, 129, 0.06)' : 'rgba(16, 185, 129, 0.12)',
          border: '1px solid rgba(16, 185, 129, 0.25)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          fontSize: '0.82rem',
          color: 'var(--text-color)'
        }}>
          <Lock size={16} color="#10b981" style={{ flexShrink: 0 }} />
          <span>
            <Trans t={t} i18nKey="teams.performance.privateViewNotice" values={{ team: nombreEquipoActualFaculty }} {...richText} />
          </span>
        </div>

        {serverError && (
          <div role="alert" style={{
            display: 'flex', alignItems: 'flex-start', gap: '0.5rem', padding: '0.75rem 1rem',
            border: '1px solid var(--danger-color)', backgroundColor: 'var(--danger-soft)',
            borderRadius: 'var(--border-radius, 6px)', color: 'var(--text-color)', fontSize: '0.84rem'
          }}>
            <AlertCircle size={16} aria-hidden="true" style={{ color: 'var(--danger-color)', flexShrink: 0, marginTop: 1 }} />
            <span>{t('teams.loadError')} {serverError}</span>
          </div>
        )}

        {facultyProfile && !serverTeams && !serverError ? (
          <p role="status" style={{ margin: 0, fontSize: '0.88rem', color: textMuted }}>{t('teams.loading')}</p>
        ) : !equipoActualFaculty ? (
          <div style={{
            padding: '3.5rem 1.5rem',
            textAlign: 'center',
            backgroundColor: bgCard,
            border: `1px solid ${borderCol}`,
            borderRadius: 'var(--border-radius, 6px)'
          }}>
            <School size={40} style={{ color: textMuted, margin: '0 auto 0.75rem auto' }} />
            <h3 style={{ fontSize: '1.15rem', fontWeight: '800', margin: '0 0 0.35rem 0', color: 'var(--text-color)' }}>
              {t('teams.performance.noTeamDelegations', { team: nombreEquipoActualFaculty })}
            </h3>
            <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0, maxWidth: '460px', marginLeft: 'auto', marginRight: 'auto' }}>
              {t('teams.noDelegations')}
            </p>
          </div>
        ) : (
          <>
            {/* ── BARRA DE KPIS EXCLUSIVOS DEL EQUIPO ── */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '0.85rem'
            }}>
              {/* KPI 1: Alumnos y Delegaciones */}
              <div style={{
                backgroundColor: bgCard,
                border: `1px solid ${borderCol}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '0.9rem 1.1rem',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#10b981', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
                  <span>{t('teams.performance.studentsDelegations')}</span>
                  <Users size={16} />
                </div>
                <div style={{ fontSize: '1.55rem', fontWeight: '900', color: 'var(--text-color)', marginTop: '0.2rem' }}>
                  {equipoActualFaculty.miembros.length}
                </div>
                <div style={{ fontSize: '0.74rem', color: textMuted }}>
                  {t('teams.performance.inActiveCommittees', { count: equipoActualFaculty.totalComites })}
                </div>
              </div>

              {/* KPI 2: Tiempo de Oratoria Acumulado */}
              <div style={{
                backgroundColor: bgCard,
                border: `1px solid ${borderCol}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '0.9rem 1.1rem',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#3b82f6', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
                  <span>{t('teams.performance.debateTime')}</span>
                  <Clock size={16} />
                </div>
                <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#3b82f6', marginTop: '0.2rem' }}>
                  {formatTiempo(equipoActualFaculty.totalSegundos)}
                </div>
                <div style={{ fontSize: '0.74rem', color: textMuted }}>
                  {t('teams.performance.speechesCount', { count: equipoActualFaculty.totalIntervenciones })}
                </div>
              </div>

              {/* KPI 3: Mociones del Equipo */}
              <div style={{
                backgroundColor: bgCard,
                border: `1px solid ${borderCol}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '0.9rem 1.1rem',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#8b5cf6', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
                  <span>{t('teams.performance.motionsApproved')}</span>
                  <FileText size={16} />
                </div>
                <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#8b5cf6', marginTop: '0.2rem' }}>
                  {equipoActualFaculty.totalMocionesAprobadas} <span style={{ fontSize: '0.88rem', fontWeight: '600', color: textMuted }}>/ {equipoActualFaculty.totalMociones}</span>
                </div>
                <div style={{ fontSize: '0.74rem', color: textMuted }}>
                  {t('teams.performance.successRate', { rate: equipoActualFaculty.tasaMociones })}
                </div>
              </div>

              {/* KPI 4: Enmiendas Redactadas */}
              <div style={{
                backgroundColor: bgCard,
                border: `1px solid ${borderCol}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '0.9rem 1.1rem',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#ec4899', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
                  <span>{t('teams.performance.amendmentsApproved')}</span>
                  <FileSignature size={16} />
                </div>
                <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#ec4899', marginTop: '0.2rem' }}>
                  {equipoActualFaculty.totalEnmiendasAprobadas} <span style={{ fontSize: '0.88rem', fontWeight: '600', color: textMuted }}>/ {equipoActualFaculty.totalEnmiendas}</span>
                </div>
                <div style={{ fontSize: '0.74rem', color: textMuted }}>
                  {t('teams.performance.draftedByStudents')}
                </div>
              </div>

              {/* KPI 5: Asistencia y Compromiso */}
              <div style={{
                backgroundColor: bgCard,
                border: `1px solid ${borderCol}`,
                borderRadius: 'var(--border-radius, 6px)',
                padding: '0.9rem 1.1rem',
                display: 'flex',
                flexDirection: 'column'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#06b6d4', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
                  <span>{t('teams.performance.overallAttendance')}</span>
                  <CheckCircle size={16} />
                </div>
                <div style={{ fontSize: '1.55rem', fontWeight: '900', color: '#06b6d4', marginTop: '0.2rem' }}>
                  {equipoActualFaculty.tasaAsistencia}%
                </div>
                <div style={{ fontSize: '0.74rem', color: textMuted }}>
                  {t('teams.performance.presentAbsent', { present: equipoActualFaculty.asistencia.presenteVotando + equipoActualFaculty.asistencia.presente, absent: equipoActualFaculty.asistencia.ausente })}
                </div>
              </div>
            </div>

            {/* ── CONTROLES Y FILTROS INTERNOS PARA EL EQUIPO ── */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              padding: '0.85rem 1rem',
              backgroundColor: bgCard,
              border: `1px solid ${borderCol}`,
              borderRadius: 'var(--border-radius, 6px)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: '1 1 320px', flexWrap: 'wrap' }}>
                {/* Buscador de Alumnos en el Equipo */}
                <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '180px' }}>
                  <Search size={14} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: textMuted }} />
                  <input
                    type="text"
                    placeholder={t('teams.performance.searchPlaceholder')}
                    value={busquedaFaculty}
                    onChange={(e) => setBusquedaFaculty(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.45rem 0.65rem 0.45rem 1.85rem',
                      fontSize: '0.82rem',
                      borderRadius: '6px',
                      border: `1px solid ${borderCol}`,
                      backgroundColor: headerBg,
                      color: 'var(--text-color)',
                      outline: 'none'
                    }}
                  />
                </div>

                {/* Filtro por Comité */}
                {comitesEquipoFaculty.length > 1 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: '700', color: textMuted }}>{t('ui.committee')}</span>
                    <select
                      value={filtroComiteFaculty}
                      onChange={(e) => setFiltroComiteFaculty(e.target.value)}
                      style={{
                        padding: '0.45rem 0.65rem',
                        fontSize: '0.82rem',
                        fontWeight: '600',
                        borderRadius: '6px',
                        border: `1px solid ${borderCol}`,
                        backgroundColor: headerBg,
                        color: 'var(--text-color)',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="TODOS">{t('common.all')} ({comitesEquipoFaculty.length})</option>
                      {comitesEquipoFaculty.map(c => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Filtro por Asistencia */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: '700', color: textMuted }}>{t('teams.performance.attendanceLabel')}</span>
                  <select
                    value={filtroAsistenciaFaculty}
                    onChange={(e) => setFiltroAsistenciaFaculty(e.target.value)}
                    style={{
                      padding: '0.45rem 0.65rem',
                      fontSize: '0.82rem',
                      fontWeight: '600',
                      borderRadius: '6px',
                      border: `1px solid ${borderCol}`,
                      backgroundColor: headerBg,
                      color: 'var(--text-color)',
                      cursor: 'pointer'
                    }}
                  >
                    <option value="TODOS">{t('teams.performance.allStudents')}</option>
                    <option value="PRESENTE">{t('teams.performance.onlyPresent')}</option>
                    <option value="AUSENTE">{t('teams.performance.onlyAbsent')}</option>
                  </select>
                </div>
              </div>

              {/* Ordenación */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: '700', color: textMuted }}>{t('teams.performance.sortLabel')}</span>
                <select
                  value={ordenFaculty}
                  onChange={(e) => setOrdenFaculty(e.target.value)}
                  style={{
                    padding: '0.45rem 0.65rem',
                    fontSize: '0.82rem',
                    borderRadius: '6px',
                    border: `1px solid ${borderCol}`,
                    backgroundColor: headerBg,
                    color: 'var(--text-color)',
                    cursor: 'pointer'
                  }}
                >
                  <option value="TIEMPO">{t('ui.speakingTime')}</option>
                  <option value="MOCIONES">{t('teams.performance.motionsApproved')}</option>
                  <option value="ALFABETICO">{t('teams.performance.alphabetical')}</option>
                </select>
              </div>
            </div>

            {/* ── TABLA DETALLADA DE ALUMNOS DEL EQUIPO ── */}
            <div style={{
              backgroundColor: bgCard,
              border: `1px solid ${borderCol}`,
              borderRadius: 'var(--border-radius, 6px)',
              overflow: 'hidden',
              boxShadow: isLight ? '0 2px 8px rgba(0,0,0,0.04)' : 'none'
            }}>
              <div style={{
                padding: '1rem 1.25rem',
                backgroundColor: headerBg,
                borderBottom: `1px solid ${borderCol}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: '800', margin: 0, color: 'var(--text-color)' }}>
                    {t('teams.performance.studentsAndDelegations', { total: miembrosFiltradosFaculty.length })}
                  </h3>
                </div>
                <span style={{ fontSize: '0.74rem', color: textMuted }}>
                  {t('teams.performance.liveNote')}
                </span>
              </div>

              {miembrosFiltradosFaculty.length === 0 ? (
                <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: textMuted, fontSize: '0.86rem' }}>
                  {t('teams.performance.noStudentsFound')}
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
                    <thead>
                      <tr style={{
                        backgroundColor: isLight ? '#f8fafc' : 'rgba(0,0,0,0.2)',
                        borderBottom: `1px solid ${borderCol}`,
                        color: textMuted,
                        fontSize: '0.72rem',
                        textTransform: 'uppercase'
                      }}>
                        <th style={{ padding: '0.7rem 0.95rem' }}>{t('teams.performance.delegationStudent')}</th>
                        <th style={{ padding: '0.7rem 0.95rem' }}>{t('header.committee')}</th>
                        <th style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>{t('countries.attendance')}</th>
                        <th style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>{t('ui.speakingTime')}</th>
                        <th style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>{t('ui.speeches2')}</th>
                        <th style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>{t('sidebar.categories.motions')}</th>
                        <th style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>{t('tabs.amendments')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {miembrosFiltradosFaculty.map((m, idx) => (
                        <tr
                          key={`${m.comiteId}_${m.paisId}`}
                          style={{
                            borderBottom: idx < miembrosFiltradosFaculty.length - 1 ? `1px solid ${borderCol}` : 'none',
                            backgroundColor: idx % 2 === 0 ? 'transparent' : (isLight ? 'rgba(0,0,0,0.015)' : 'rgba(255,255,255,0.015)')
                          }}
                        >
                          {/* Delegación & Alumno */}
                          <td style={{ padding: '0.7rem 0.95rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                              <CountryFlag bandera={m.bandera} nombre={m.paisNombre} size="sm" />
                              <div>
                                <div style={{ fontWeight: '700', color: 'var(--text-color)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                  <span>{m.paisNombre}</span>
                                  {m.veto && <Crown size={12} color="var(--warning-color)" aria-label={t('teams.performance.vetoPower')} />}
                                </div>
                                {m.delegado ? (
                                  <div style={{ fontSize: '0.76rem', color: '#10b981', fontWeight: '700' }}>
                                    {m.delegado}
                                  </div>
                                ) : (
                                  <div style={{ fontSize: '0.72rem', color: textMuted, fontStyle: 'italic' }}>
                                    {t('teams.performance.noDelegateName')}
                                  </div>
                                )}
                                {m.insignias.length > 0 && (
                                  <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.25rem', flexWrap: 'wrap' }}>
                                    {m.insignias.map(ins => (
                                      <span
                                        key={ins}
                                        style={{
                                          fontSize: '0.64rem',
                                          padding: '0.08rem 0.4rem',
                                          borderRadius: '4px',
                                          backgroundColor: isLight ? '#f1f5f9' : 'rgba(255,255,255,0.08)',
                                          color: textMuted,
                                          fontWeight: '700'
                                        }}
                                      >
                                        {ins}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Comité */}
                          <td style={{ padding: '0.7rem 0.95rem', color: 'var(--text-color)' }}>
                            <span style={{
                              fontSize: '0.76rem',
                              padding: '0.25rem 0.55rem',
                              borderRadius: '6px',
                              backgroundColor: isLight ? '#e0f2fe' : 'rgba(2, 132, 199, 0.15)',
                              color: isLight ? '#0369a1' : '#38bdf8',
                              fontWeight: '700'
                            }}>
                              {m.comiteNombre}
                            </span>
                          </td>

                          {/* Asistencia */}
                          <td style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>
                            <span style={{
                              fontSize: '0.72rem',
                              padding: '0.2rem 0.55rem',
                              borderRadius: '999px',
                              fontWeight: '700',
                              backgroundColor: m.estatus === 'Presente y Votando'
                                ? (isLight ? '#dbeafe' : 'rgba(59, 130, 246, 0.15)')
                                : (m.estatus === 'Presente'
                                  ? (isLight ? '#dcfce7' : 'rgba(34, 197, 94, 0.15)')
                                  : (isLight ? '#fee2e2' : 'rgba(239, 68, 68, 0.15)')),
                              color: m.estatus === 'Presente y Votando'
                                ? '#2563eb'
                                : (m.estatus === 'Presente' ? '#16a34a' : '#dc2626')
                            }}>
                              {t(`sessionValues.${m.estatus}`, m.estatus)}
                            </span>
                          </td>

                          {/* Tiempo Hablado */}
                          <td style={{ padding: '0.7rem 0.85rem', textAlign: 'center', fontWeight: '800', color: m.segHablados > 0 ? '#3b82f6' : textMuted }}>
                            {formatTiempo(m.segHablados)}
                          </td>

                          {/* Discursos */}
                          <td style={{ padding: '0.7rem 0.85rem', textAlign: 'center', fontWeight: '800' }}>
                            {m.intervencionesCount}
                          </td>

                          {/* Mociones */}
                          <td style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>
                            <span style={{ fontWeight: '800', color: m.mocAprobadas > 0 ? '#10b981' : 'inherit' }}>
                              {m.mocAprobadas}
                            </span>
                            <span style={{ fontSize: '0.72rem', color: textMuted }}> / {m.mocPresentadas}</span>
                          </td>

                          {/* Enmiendas */}
                          <td style={{ padding: '0.7rem 0.85rem', textAlign: 'center' }}>
                            <span style={{ fontWeight: '800', color: m.enmAprobadas > 0 ? '#8b5cf6' : 'inherit' }}>
                              {m.enmAprobadas}
                            </span>
                            <span style={{ fontSize: '0.72rem', color: textMuted }}> / {m.enmPresentadas}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
        {ventanaAcceso}
      </div>
    );
  }

  // ─────────────────────────────────────────────────────────────
  // VISTA 1: ORGANIZACIÓN (TODOS LOS EQUIPOS)
  // ─────────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', width: '100%' }}>
      
      {/* ── CABECERA Y ACCIONES ORGANIZACIÓN ── */}
      <div style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        padding: '1.25rem',
        backgroundColor: bgCard,
        border: `1px solid ${borderCol}`,
        borderRadius: 'var(--border-radius, 6px)',
        boxShadow: isLight ? '0 2px 5px rgba(0,0,0,0.03)' : 'none'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
            <div style={{
              padding: '0.4rem',
              borderRadius: 'var(--border-radius, 6px)',
              backgroundColor: 'rgba(99, 102, 241, 0.15)',
              color: '#6366f1',
              display: 'flex'
            }}>
              <Shield size={20} />
            </div>
            <span style={{
              fontSize: '0.72rem',
              fontWeight: '800',
              textTransform: 'uppercase',
              padding: '0.2rem 0.5rem',
              borderRadius: '6px',
              backgroundColor: isLight ? 'rgba(99, 102, 241, 0.1)' : 'rgba(99, 102, 241, 0.2)',
              color: '#6366f1'
            }}>
              {t('teams.performance.organizationPanel')}
            </span>
          </div>

          <h2 style={{ fontSize: '1.35rem', fontWeight: '800', fontVariantNumeric: 'tabular-nums', margin: '0 0 0.2rem 0', color: 'var(--text-color)' }}>
            {t('teams.performance.title')}
          </h2>
          <p style={{ fontSize: '0.85rem', color: textMuted, margin: 0 }}>
            <Trans t={t} i18nKey="teams.performance.organizationSubtitle" values={{ conference: conferencia?.nombre || t('teams.performance.theConference') }} {...richText} />
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {/* Botón para Simular / Conmutar a la Vista de Faculty */}
          {nombresEquipos.length > 0 && (
            <button
              onClick={() => {
                setPreviewTeam(nombresEquipos[0]);
                setPrevisualizando(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.55rem 0.85rem',
                borderRadius: 'var(--border-radius, 6px)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                backgroundColor: isLight ? 'rgba(16, 185, 129, 0.08)' : 'rgba(16, 185, 129, 0.15)',
                color: '#10b981',
                fontSize: '0.82rem',
                fontWeight: '800',
                cursor: 'pointer'
              }}
              title={t('teams.performance.previewFacultyHelp')}
            >
              <GraduationCap size={15} /> {t('teams.performance.previewFaculty')}
            </button>
          )}

          {/* Botón para Gestionar Contraseñas de Faculties */}
          <button
            onClick={() => {
              setAccesoEquipo('');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.45rem',
              padding: '0.55rem 0.85rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: '1px solid rgba(234, 179, 8, 0.45)',
              backgroundColor: isLight ? 'rgba(234, 179, 8, 0.08)' : 'rgba(234, 179, 8, 0.15)',
              color: isLight ? '#b45309' : '#fbbf24',
              fontSize: '0.82rem',
              fontWeight: '800',
              cursor: 'pointer'
            }}
            title={t('faculty.help')}
          >
            <Key size={15} /> {t('faculty.button')}
          </button>

          {onRefresh && (
            <button
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.55rem 0.85rem',
                borderRadius: 'var(--border-radius, 6px)',
                border: `1px solid ${borderCol}`,
                backgroundColor: headerBg,
                color: 'var(--text-color)',
                fontSize: '0.82rem',
                fontWeight: '700',
                cursor: isRefreshing ? 'wait' : 'pointer'
              }}
              title={t('teams.performance.refreshAllHelp')}
            >
              <RefreshCw size={14} style={{ animation: isRefreshing ? 'spin 1s linear infinite' : 'none' }} />
              {isRefreshing ? t('teams.performance.refreshing') : t('ui.refresh')}
            </button>
          )}

          <button
            onClick={() => exportarCsvEquipos(datosEquipos, conferencia?.nombre, t)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.55rem 0.85rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${borderCol}`,
              backgroundColor: headerBg,
              color: 'var(--text-color)',
              fontSize: '0.82rem',
              fontWeight: '700',
              cursor: 'pointer'
            }}
            title={t('teams.performance.exportAllCsvHelp')}
          >
            <Download size={15} /> {t('views.secretariat.exportCsv')}
          </button>

          <button
            onClick={() => window.print()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.55rem 0.85rem',
              borderRadius: 'var(--border-radius, 6px)',
              border: `1px solid ${borderCol}`,
              backgroundColor: headerBg,
              color: 'var(--text-color)',
              fontSize: '0.82rem',
              fontWeight: '700',
              cursor: 'pointer'
            }}
            title={t('teams.performance.printHelp')}
          >
            <Printer size={15} /> {t('teams.performance.print')}
          </button>

          {!isAdmin && (
            <button
              onClick={handleCerrarSesion}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.55rem 0.85rem',
                borderRadius: 'var(--border-radius, 6px)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                backgroundColor: isLight ? 'rgba(239, 68, 68, 0.08)' : 'rgba(239, 68, 68, 0.15)',
                color: isLight ? '#dc2626' : '#f87171',
                fontSize: '0.82rem',
                fontWeight: '700',
                cursor: 'pointer'
              }}
              title={t('teams.performance.lockHelp')}
            >
              <Lock size={14} /> {t('ui.lock')}
            </button>
          )}
        </div>
      </div>

      {/* ── BARRA DE KPIS GLOBALES DE LA CONFERENCIA ── */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
        gap: '0.85rem'
      }}>
        {/* KPI 1: Equipos Registrados */}
        <div style={{
          backgroundColor: bgCard,
          border: `1px solid ${borderCol}`,
          borderRadius: 'var(--border-radius, 6px)',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#10b981', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
            <span>{t('teams.performance.teamsSchools')}</span>
            <School size={16} />
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: '900', color: 'var(--text-color)', marginTop: '0.2rem' }}>
            {kpisGlobales.totalEquipos}
          </div>
          <div style={{ fontSize: '0.74rem', color: textMuted }}>
            {t('teams.performance.registeredDelegations', { count: kpisGlobales.totalDelegaciones })}
          </div>
        </div>

        {/* KPI 2: Tiempo Hablado Total */}
        <div style={{
          backgroundColor: bgCard,
          border: `1px solid ${borderCol}`,
          borderRadius: 'var(--border-radius, 6px)',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#3b82f6', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
            <span>{t('teams.performance.totalSpeakingTime')}</span>
            <Clock size={16} />
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: '900', color: '#3b82f6', marginTop: '0.2rem' }}>
            {formatTiempo(kpisGlobales.totalSegundos)}
          </div>
          <div style={{ fontSize: '0.74rem', color: textMuted }}>
            {t('teams.performance.inCommitteeDebates')}
          </div>
        </div>

        {/* KPI 3: Mociones Aprobadas */}
        <div style={{
          backgroundColor: bgCard,
          border: `1px solid ${borderCol}`,
          borderRadius: 'var(--border-radius, 6px)',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#8b5cf6', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
            <span>{t('teams.performance.motionsApproved')}</span>
            <FileText size={16} />
          </div>
          <div style={{ fontSize: '1.45rem', fontWeight: '900', color: '#8b5cf6', marginTop: '0.2rem' }}>
            {kpisGlobales.totalMocionesAprobadas} <span style={{ fontSize: '0.85rem', fontWeight: '600', color: textMuted }}>/ {kpisGlobales.totalMociones}</span>
          </div>
          <div style={{ fontSize: '0.74rem', color: textMuted }}>
            {t('teams.performance.approvalRate', { rate: kpisGlobales.totalMociones > 0 ? Math.round((kpisGlobales.totalMocionesAprobadas / kpisGlobales.totalMociones) * 100) : 0 })}
          </div>
        </div>

        {/* KPI 4: Equipo Líder */}
        <div style={{
          backgroundColor: bgCard,
          border: `1px solid ${borderCol}`,
          borderRadius: 'var(--border-radius, 6px)',
          padding: '0.9rem 1rem',
          display: 'flex',
          flexDirection: 'column'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', color: '#f59e0b', fontSize: '0.72rem', fontWeight: '800', textTransform: 'uppercase' }}>
            <span>{t('teams.performance.mostSpeakingTime')}</span>
            <Trophy size={16} />
          </div>
          <div style={{
            fontSize: '1.15rem',
            fontWeight: '900',
            color: 'var(--text-color)',
            marginTop: '0.3rem',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}>
            {kpisGlobales.equipoLider ? kpisGlobales.equipoLider.nombre : '—'}
          </div>
          <div style={{ fontSize: '0.74rem', color: textMuted }}>
            {kpisGlobales.equipoLider ? t('teams.performance.leaderTime', { time: formatTiempo(kpisGlobales.equipoLider.totalSegundos) }) : t('teams.performance.noActivity')}
          </div>
        </div>
      </div>

      {/* ── CONTROLES Y FILTROS ORGANIZACIÓN ── */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        padding: '0.85rem 1rem',
        backgroundColor: bgCard,
        border: `1px solid ${borderCol}`,
        borderRadius: 'var(--border-radius, 6px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: '1 1 320px', flexWrap: 'wrap' }}>
          {/* Selector de Equipo */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: '700', color: textMuted }}>{t('teams.performance.teamLabel')}</span>
            <select
              value={filtroEquipoOrg}
              onChange={(e) => setFiltroEquipoOrg(e.target.value)}
              style={{
                padding: '0.45rem 0.75rem',
                fontSize: '0.82rem',
                fontWeight: '600',
                borderRadius: '6px',
                border: `1px solid ${borderCol}`,
                backgroundColor: headerBg,
                color: 'var(--text-color)',
                cursor: 'pointer'
              }}
            >
              <option value="TODOS">{t('ui.allTeams')} ({datosEquipos.length})</option>
              {nombresEquipos.map(n => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>

          {/* Buscador */}
          <div style={{ position: 'relative', flex: '1 1 180px', minWidth: '160px' }}>
            <Search size={14} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: textMuted }} />
            <input
              type="text"
              placeholder={t('teams.performance.searchPlaceholder')}
              value={busquedaOrg}
              onChange={(e) => setBusquedaOrg(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.65rem 0.45rem 1.85rem',
                fontSize: '0.82rem',
                borderRadius: '6px',
                border: `1px solid ${borderCol}`,
                backgroundColor: headerBg,
                color: 'var(--text-color)',
                outline: 'none'
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          {/* Orden */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: '700', color: textMuted }}>{t('teams.performance.sortLabel')}</span>
            <select
              value={ordenOrg}
              onChange={(e) => setOrdenOrg(e.target.value)}
              style={{
                padding: '0.45rem 0.65rem',
                fontSize: '0.82rem',
                borderRadius: '6px',
                border: `1px solid ${borderCol}`,
                backgroundColor: headerBg,
                color: 'var(--text-color)',
                cursor: 'pointer'
              }}
            >
              <option value="TIEMPO">{t('ui.speakingTime')}</option>
              <option value="MOCIONES">{t('teams.performance.motionsApproved')}</option>
              <option value="ALFABETICO">{t('teams.performance.alphabetical')}</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: '0.3rem' }}>
            <button
              onClick={expandirTodos}
              style={{
                padding: '0.4rem 0.6rem',
                borderRadius: '6px',
                border: `1px solid ${borderCol}`,
                backgroundColor: headerBg,
                color: textMuted,
                fontSize: '0.74rem',
                cursor: 'pointer',
                fontWeight: '600'
              }}
            >
              {t('teams.performance.expandAll')}
            </button>
            <button
              onClick={colapsarTodos}
              style={{
                padding: '0.4rem 0.6rem',
                borderRadius: '6px',
                border: `1px solid ${borderCol}`,
                backgroundColor: headerBg,
                color: textMuted,
                fontSize: '0.74rem',
                cursor: 'pointer',
                fontWeight: '600'
              }}
            >
              {t('teams.performance.collapseAll')}
            </button>
          </div>
        </div>
      </div>

      {/* ── LISTADO DETALLADO DE TODOS LOS EQUIPOS (VISTA ORGANIZACIÓN) ── */}
      {equiposFiltradosOrg.length === 0 ? (
        <div style={{
          padding: '3rem 1.5rem',
          textAlign: 'center',
          backgroundColor: bgCard,
          border: `1px solid ${borderCol}`,
          borderRadius: 'var(--border-radius, 6px)'
        }}>
          <Users size={36} style={{ color: textMuted, margin: '0 auto 0.75rem auto' }} />
          <h3 style={{ fontSize: '1.1rem', fontWeight: '700', margin: '0 0 0.35rem 0', color: 'var(--text-color)' }}>
            {t('teams.performance.noTeamsFound')}
          </h3>
          <p style={{ fontSize: '0.84rem', color: textMuted, margin: 0, maxWidth: '420px', marginLeft: 'auto', marginRight: 'auto' }}>
            {busquedaOrg || filtroEquipoOrg !== 'TODOS'
              ? t('teams.performance.noTeamsFilterHint')
              : t('teams.performance.noTeamsAssignedHint')}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {equiposFiltradosOrg.map((equipo, index) => {
            const isExpandido = equiposExpandidos[equipo.nombre] !== false; // Abierto por defecto
            const rank = index + 1;

            return (
              <div
                key={equipo.nombre}
                style={{
                  backgroundColor: bgCard,
                  border: `1px solid ${equipo.esSinEquipo ? 'rgba(239, 68, 68, 0.25)' : borderCol}`,
                  borderRadius: 'var(--border-radius, 6px)',
                  overflow: 'hidden',
                  boxShadow: isLight ? '0 2px 8px rgba(0,0,0,0.04)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                {/* Cabecera del Equipo */}
                <div
                  style={{
                    padding: '1rem 1.25rem',
                    backgroundColor: equipo.esSinEquipo
                      ? (isLight ? '#fff1f2' : 'rgba(239, 68, 68, 0.08)')
                      : headerBg,
                    borderBottom: isExpandido ? `1px solid ${borderCol}` : 'none',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                    userSelect: 'none'
                  }}
                >
                  <div
                    onClick={() => toggleExpandir(equipo.nombre)}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 260px', cursor: 'pointer' }}
                  >
                    {!equipo.esSinEquipo && (
                      <div style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '50%',
                        backgroundColor: rank === 1 ? '#eab308' : (rank === 2 ? '#94a3b8' : (rank === 3 ? '#d97706' : 'rgba(99, 102, 241, 0.15)')),
                        color: rank <= 3 ? '#ffffff' : '#6366f1',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.78rem',
                        fontWeight: '900',
                        flexShrink: 0
                      }}>
                        {rank}
                      </div>
                    )}

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <h3 style={{
                          fontSize: '1.1rem',
                          fontWeight: '800',
                          margin: 0,
                          color: equipo.esSinEquipo ? '#ef4444' : 'var(--text-color)'
                        }}>
                          {nombreVisible(equipo, t)}
                        </h3>
                        <span style={{
                          fontSize: '0.72rem',
                          padding: '0.15rem 0.5rem',
                          borderRadius: '999px',
                          backgroundColor: isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
                          color: textMuted,
                          fontWeight: '700'
                        }}>
                          {t('teams.performance.delegationsCount', { count: equipo.miembros.length })}
                        </span>
                        <span style={{
                          fontSize: '0.72rem',
                          padding: '0.15rem 0.5rem',
                          borderRadius: '999px',
                          backgroundColor: isLight ? 'rgba(59, 130, 246, 0.1)' : 'rgba(59, 130, 246, 0.2)',
                          color: '#3b82f6',
                          fontWeight: '700'
                        }}>
                          {t('teams.performance.committeesCount', { count: equipo.totalComites })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Resumen de Métricas del Equipo y Acciones */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                      <span style={{ fontSize: '0.68rem', color: textMuted, textTransform: 'uppercase', fontWeight: '700' }}>
                        {t('ui.speakingTime')}
                      </span>
                      <span style={{ fontSize: '0.92rem', fontWeight: '800', color: '#3b82f6' }}>
                        {formatTiempo(equipo.totalSegundos)}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                      <span style={{ fontSize: '0.68rem', color: textMuted, textTransform: 'uppercase', fontWeight: '700' }}>
                        {t('sidebar.categories.motions')}
                      </span>
                      <span style={{ fontSize: '0.92rem', fontWeight: '800', color: '#10b981' }}>
                        {equipo.totalMocionesAprobadas} <span style={{ fontSize: '0.72rem', color: textMuted }}>/ {equipo.totalMociones}</span>
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                      <span style={{ fontSize: '0.68rem', color: textMuted, textTransform: 'uppercase', fontWeight: '700' }}>
                        {t('ui.speeches2')}
                      </span>
                      <span style={{ fontSize: '0.92rem', fontWeight: '800', color: '#8b5cf6' }}>
                        {equipo.totalIntervenciones}
                      </span>
                    </div>

                    {!equipo.esSinEquipo && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setAccesoEquipo(equipo.nombre);
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.35rem 0.65rem',
                            borderRadius: '6px',
                            border: '1px solid rgba(234, 179, 8, 0.4)',
                            backgroundColor: isLight ? 'rgba(234, 179, 8, 0.08)' : 'rgba(234, 179, 8, 0.15)',
                            color: isLight ? '#b45309' : '#fbbf24',
                            fontSize: '0.76rem',
                            fontWeight: '800',
                            cursor: 'pointer'
                          }}
                          title={t('faculty.manageFor', { team: equipo.nombre })}
                        >
                          <Key size={13} />
                          {t('faculty.access')}
                        </button>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPreviewTeam(equipo.nombre);
                            setPrevisualizando(true);
                          }}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.35rem 0.65rem',
                            borderRadius: '6px',
                            border: '1px solid rgba(16, 185, 129, 0.3)',
                            backgroundColor: isLight ? 'rgba(16, 185, 129, 0.08)' : 'rgba(16, 185, 129, 0.15)',
                            color: '#10b981',
                            fontSize: '0.76rem',
                            fontWeight: '800',
                            cursor: 'pointer'
                          }}
                          title={t('teams.performance.viewAsFacultyHelp')}
                        >
                          <GraduationCap size={13} /> {t('teams.performance.viewAsFaculty')}
                        </button>
                      </div>
                    )}

                    <div
                      onClick={() => toggleExpandir(equipo.nombre)}
                      style={{ color: textMuted, display: 'flex', alignItems: 'center', cursor: 'pointer', padding: '4px' }}
                    >
                      {isExpandido ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </div>
                </div>

                {/* Tabla de Miembros / Alumnos */}
                {isExpandido && (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                      <thead>
                        <tr style={{
                          backgroundColor: isLight ? '#f8fafc' : 'rgba(0,0,0,0.2)',
                          borderBottom: `1px solid ${borderCol}`,
                          color: textMuted,
                          fontSize: '0.72rem',
                          textTransform: 'uppercase'
                        }}>
                          <th style={{ padding: '0.6rem 0.85rem' }}>{t('teams.performance.delegationStudent')}</th>
                          <th style={{ padding: '0.6rem 0.85rem' }}>{t('header.committee')}</th>
                          <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>{t('countries.attendance')}</th>
                          <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>{t('ui.speakingTime')}</th>
                          <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>{t('ui.speeches2')}</th>
                          <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>{t('sidebar.categories.motions')}</th>
                          <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>{t('tabs.amendments')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {equipo.miembros.map((m, idx) => (
                          <tr
                            key={`${m.comiteId}_${m.paisId}`}
                            style={{
                              borderBottom: idx < equipo.miembros.length - 1 ? `1px solid ${borderCol}` : 'none',
                              backgroundColor: idx % 2 === 0 ? 'transparent' : (isLight ? 'rgba(0,0,0,0.015)' : 'rgba(255,255,255,0.015)')
                            }}
                          >
                            {/* Delegación & Alumno */}
                            <td style={{ padding: '0.6rem 0.85rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <CountryFlag bandera={m.bandera} nombre={m.paisNombre} size="sm" />
                                <div>
                                  <div style={{ fontWeight: '700', color: 'var(--text-color)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                    <span>{m.paisNombre}</span>
                                    {m.veto && <Crown size={12} color="var(--warning-color)" aria-label={t('teams.performance.vetoPower')} />}
                                  </div>
                                  {m.delegado && (
                                    <div style={{ fontSize: '0.72rem', color: textMuted }}>
                                      {m.delegado}
                                    </div>
                                  )}
                                  {m.insignias.length > 0 && (
                                    <div style={{ display: 'flex', gap: '0.25rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
                                      {m.insignias.map(ins => (
                                        <span
                                          key={ins}
                                          style={{
                                            fontSize: '0.62rem',
                                            padding: '0.05rem 0.35rem',
                                            borderRadius: '4px',
                                            backgroundColor: isLight ? '#f1f5f9' : 'rgba(255,255,255,0.06)',
                                            color: textMuted,
                                            fontWeight: '600'
                                          }}
                                        >
                                          {ins}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Comité */}
                            <td style={{ padding: '0.6rem 0.85rem', color: 'var(--text-color)' }}>
                              <span style={{
                                fontSize: '0.76rem',
                                padding: '0.2rem 0.45rem',
                                borderRadius: '6px',
                                backgroundColor: isLight ? '#e0f2fe' : 'rgba(2, 132, 199, 0.15)',
                                color: isLight ? '#0369a1' : '#38bdf8',
                                fontWeight: '700'
                              }}>
                                {m.comiteNombre}
                              </span>
                            </td>

                            {/* Asistencia */}
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                              <span style={{
                                fontSize: '0.72rem',
                                padding: '0.2rem 0.5rem',
                                borderRadius: '999px',
                                fontWeight: '700',
                                backgroundColor: m.estatus === 'Presente y Votando'
                                  ? (isLight ? '#dbeafe' : 'rgba(59, 130, 246, 0.15)')
                                  : (m.estatus === 'Presente'
                                    ? (isLight ? '#dcfce7' : 'rgba(34, 197, 94, 0.15)')
                                    : (isLight ? '#fee2e2' : 'rgba(239, 68, 68, 0.15)')),
                                color: m.estatus === 'Presente y Votando'
                                  ? '#2563eb'
                                  : (m.estatus === 'Presente' ? '#16a34a' : '#dc2626')
                              }}>
                                {t(`sessionValues.${m.estatus}`, m.estatus)}
                              </span>
                            </td>

                            {/* Tiempo Hablado */}
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center', fontWeight: '700', color: m.segHablados > 0 ? '#3b82f6' : textMuted }}>
                              {formatTiempo(m.segHablados)}
                            </td>

                            {/* Discursos */}
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center', fontWeight: '700' }}>
                              {m.intervencionesCount}
                            </td>

                            {/* Mociones */}
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                              <span style={{ fontWeight: '700', color: m.mocAprobadas > 0 ? '#10b981' : 'inherit' }}>
                                {m.mocAprobadas}
                              </span>
                              <span style={{ fontSize: '0.72rem', color: textMuted }}> / {m.mocPresentadas}</span>
                            </td>

                            {/* Enmiendas */}
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                              <span style={{ fontWeight: '700', color: m.enmAprobadas > 0 ? '#8b5cf6' : 'inherit' }}>
                                {m.enmAprobadas}
                              </span>
                              <span style={{ fontSize: '0.72rem', color: textMuted }}> / {m.enmPresentadas}</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {ventanaAcceso}
    </div>
  );
};

export default RendimientoEquiposTab;
