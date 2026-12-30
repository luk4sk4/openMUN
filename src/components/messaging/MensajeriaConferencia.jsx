import i18n from '../../languages/index.js';
import React, { useState, useEffect, useMemo } from 'react';
import {
  Globe,
  Send,
  AlertCircle,
  AlertTriangle,
  Info,
  Users,
  Trash2,
  Search,
  CheckCircle2,
  RefreshCw,
  Bell,
  EyeOff,
  RotateCcw,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../context/ConfirmContext';
import conferenceService from '../../services/conferenceService';
import { useAvisos } from '../../services/avisos';
import {
  obtenerGruposDestino,
  obtenerEtiquetaDestino,
  obtenerEtiquetaEmisor,
  desglosarDestino,
  esRolOrganizacion,
  formatearMensajeAviso,
  formatearFechaAviso,
  useAvisosIgnorados,
  ignorarAviso,
  restaurarAvisoIgnorado,
  registrarAvisoPropio,
  puedeBorrarAviso
} from '../../utils/announcementHelpers';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import { playChimeAlert } from '../../utils/audioAlerts';

/**
 * Metadata visual para tipos de avisos de conferencia (siempre con texto, no solo color)
 */
export const AVISO_TIPOS_CONFIG = {
  info: {
    id: 'info',
    get label() { return i18n.t('ui.generalInformation'); },
    get shortLabel() { return i18n.t('ui.info2'); },
    icon: Info,
    color: 'var(--accent-color)',
    border: 'var(--accent-color)',
    bg: 'var(--accent-soft)',
    get badgeText() { return i18n.t('ui.information2'); }
  },
  alerta: {
    id: 'alerta',
    get label() { return i18n.t('ui.alertAttention'); },
    get shortLabel() { return i18n.t('ui.alert'); },
    icon: AlertTriangle,
    color: 'var(--warning-color)',
    border: 'var(--warning-color)',
    bg: 'var(--warning-soft)',
    get badgeText() { return i18n.t('ui.alert2'); }
  },
  urgente: {
    id: 'urgente',
    get label() { return i18n.t('ui.urgentCritical'); },
    get shortLabel() { return i18n.t('ui.urgent4'); },
    icon: AlertCircle,
    color: 'var(--danger-color)',
    border: 'var(--danger-color)',
    bg: 'var(--danger-soft)',
    get badgeText() { return i18n.t('ui.urgent5'); }
  },
  logistica: {
    id: 'logistica',
    get label() { return i18n.t('ui.conferenceLogistics'); },
    get shortLabel() { return i18n.t('ui.logistics3'); },
    icon: Users,
    color: 'var(--info-color)',
    border: 'var(--info-color)',
    bg: 'var(--info-soft)',
    get badgeText() { return i18n.t('ui.logistics4'); }
  }
};

// Roles que escriben desde un comité (solo a su comité o a toda la conferencia).
const ROLES_DE_COMITE = ['chair', 'mesa', 'secretariat', 'staff'];
const ROLES_EMISORES = [...ROLES_DE_COMITE, 'staff_global', 'secretaria', 'organizacion', 'admin'];

const leerLocal = (...claves) => {
  if (typeof window === 'undefined') return null;
  for (const clave of claves) {
    const valor = localStorage.getItem(clave);
    if (valor) return valor;
  }
  return null;
};

/**
 * El único componente de avisos: redactor (para quien puede enviar) y tablón con los avisos que el
 * servidor manda a esta persona. La lista sale de useAvisos (una sola carga, al día por la conexión).
 */
const MensajeriaConferencia = ({
  currentRole: propRole = 'chair',
  conferenciaId: propConfId,
  currentComiteId: propComiteId,
  currentComiteNombre: propComiteNombre,
  comites: propComites = [],
  todos = false, // también los avisos retirados (historial de la organización)
  layout: propLayout = 'auto', // 'auto' | 'split' | 'tabs'
  readOnly = false,
  showHeader = true,
  maxHeight = 'auto',
  onAvisoEmitido
}) => {
  const { t } = useTranslation();
  const confirm = useConfirm();

  const cleanConfId = useMemo(() => {
    const id = propConfId || conferenceService.obtenerSesionActiva()?.id || leerLocal('openmun_current_conf_id');
    return id ? String(id).trim().toLowerCase() : null;
  }, [propConfId]);

  // Si la vista pasa el comité (aunque sea null, p. ej. Staff de toda la conferencia), manda ella.
  const effectiveComiteId = useMemo(() => {
    const id = propComiteId !== undefined ? propComiteId : leerLocal('openmun_current_comite_id', 'openmun_last_room_id');
    return id && String(id).toLowerCase() !== 'todos' ? String(id).trim().toLowerCase() : null;
  }, [propComiteId]);

  const effectiveComiteNombre = useMemo(() => {
    if (propComiteNombre) return propComiteNombre;
    return propComiteId !== undefined ? null : leerLocal('openmun_current_comite_nombre', 'openmun_p2p_room_name');
  }, [propComiteNombre, propComiteId]);

  const esOrganizacion = esRolOrganizacion(propRole);
  // Comité desde el que se escribe; la organización y el Staff de toda la conferencia no tienen.
  const comiteEmisor = !esOrganizacion && ROLES_DE_COMITE.includes(propRole) ? effectiveComiteId : null;

  // Comités de la conferencia (para nombres y destinos)
  const [comitesCargados, setComitesCargados] = useState([]);
  const tieneComitesProp = Array.isArray(propComites) && propComites.length > 0;
  useEffect(() => {
    if (tieneComitesProp || !cleanConfId) return;
    let vivo = true;
    conferenceService.obtenerResumen(cleanConfId).then(res => {
      if (vivo && Array.isArray(res?.comites)) setComitesCargados(res.comites);
    }).catch(() => {});
    return () => { vivo = false; };
  }, [cleanConfId, tieneComitesProp]);
  const listaComites = tieneComitesProp ? propComites : comitesCargados;

  // La sesión del rol de esta pantalla pide, firma y retira los avisos (no otra de la misma pestaña).
  const rolSesion = esOrganizacion ? null : propRole;
  const { avisos, cargando, error: errorAvisos, recargar } = useAvisos({ conferenciaId: cleanConfId, comiteId: effectiveComiteId, todos, rol: rolSesion });
  const descartados = useAvisosIgnorados();
  const [mostrarIgnorados, setMostrarIgnorados] = useState(false);

  // Redactor
  const gruposDestino = useMemo(() => obtenerGruposDestino(listaComites, comiteEmisor), [listaComites, comiteEmisor]);
  const destinoPorDefecto = comiteEmisor || 'GLOBAL';
  const [tabMovil, setTabMovil] = useState('TABLON'); // 'TABLON' | 'EMITIR'
  // En el móvil, como las notas del comité (MensajeriaComite): primero lo recibido, y redactar en su pestaña.
  const [enMovil, setEnMovil] = useState(() => window.innerWidth <= 768);
  useEffect(() => {
    const alCambiar = () => setEnMovil(window.innerWidth <= 768);
    window.addEventListener('resize', alCambiar);
    return () => window.removeEventListener('resize', alCambiar);
  }, []);
  const layout = enMovil ? 'tabs' : propLayout;
  const [destino, setDestino] = useState(destinoPorDefecto);
  const [tipo, setTipo] = useState('info');
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [feedback, setFeedback] = useState(null);

  // Si cambia el comité de quien escribe, el destino elegido puede dejar de estar en la lista.
  useEffect(() => {
    const valido = gruposDestino.some(g => g.options.some(o => o.value === destino));
    if (!valido) setDestino(destinoPorDefecto);
  }, [gruposDestino, destino, destinoPorDefecto]);

  // Filtros del tablón
  const [filtroPrioridad, setFiltroPrioridad] = useState('TODAS'); // 'TODAS' | 'urgente' | 'alerta' | 'info' | 'logistica'
  const [filtroDestino, setFiltroDestino] = useState('TODOS'); // 'TODOS' | 'MI_SALA' | 'SOLO_STAFF'
  const [busqueda, setBusqueda] = useState('');

  const emisorLabel = useMemo(() => {
    const rol = obtenerEtiquetaEmisor(propRole === 'mesa' ? 'chair' : propRole);
    if (!comiteEmisor) return rol;
    const nombre = effectiveComiteNombre || listaComites.find(c => String(c.id).toLowerCase() === comiteEmisor)?.nombre || comiteEmisor;
    return `${rol} · ${nombre}`;
  }, [propRole, comiteEmisor, effectiveComiteNombre, listaComites]);

  // El servidor ya solo manda los avisos que esta persona puede leer: aquí solo se ordena la vista.
  const avisosFiltrados = useMemo(() => {
    const ignorados = new Set(descartados);
    return avisos.filter(av => {
      if (!av || String(av.conferencia_id).toLowerCase() !== cleanConfId) return false;
      if (ignorados.has(String(av.id)) !== mostrarIgnorados) return false;
      if (filtroPrioridad !== 'TODAS' && (av.tipo || 'info') !== filtroPrioridad) return false;

      const dest = String(av.comite_id || '').toUpperCase();
      if (filtroDestino === 'MI_SALA' && effectiveComiteId) {
        if (desglosarDestino(av.comite_id).comite !== effectiveComiteId) return false;
      } else if (filtroDestino === 'SOLO_STAFF') {
        if (!dest.includes('STAFF')) return false;
      }

      if (busqueda.trim()) {
        const q = busqueda.toLowerCase().trim();
        const matchMsg = (av.mensaje || '').toLowerCase().includes(q);
        const matchEmisor = obtenerEtiquetaEmisor(av.emisor).toLowerCase().includes(q);
        if (!matchMsg && !matchEmisor) return false;
      }
      return true;
    });
  }, [avisos, cleanConfId, descartados, mostrarIgnorados, filtroPrioridad, filtroDestino, busqueda, effectiveComiteId]);

  const totalIgnorados = useMemo(() => {
    const ignorados = new Set(descartados);
    return avisos.filter(av => av && ignorados.has(String(av.id))).length;
  }, [avisos, descartados]);

  const handleEmitirAviso = async (e) => {
    if (e) e.preventDefault();
    if (!mensaje.trim() || enviando || !cleanConfId) return;

    setEnviando(true);
    setFeedback(null);
    try {
      const resAviso = await conferenceService.crearAviso(cleanConfId, {
        comite_id: destino === 'GLOBAL' ? null : destino,
        tipo,
        mensaje: mensaje.trim()
      }, effectiveComiteId || null, rolSesion);
      const nuevoAviso = resAviso?.aviso || null;
      const nuevoId = nuevoAviso?.id ?? resAviso?.id;
      if (nuevoId) registrarAvisoPropio(nuevoId);
      // El servidor también lo empuja por la conexión; la lista compartida no lo duplica.
      if (nuevoAviso?.id) window.dispatchEvent(new CustomEvent('openmun_nuevo_aviso', { detail: nuevoAviso }));

      try { playChimeAlert(0.4); } catch { /* sin audio */ }
      setMensaje('');
      setFeedback(t('ui.announcementSuccessfullyIssuedAndRecordedInTheConference'));
      setTimeout(() => setFeedback(null), 3000);
      if (typeof onAvisoEmitido === 'function') onAvisoEmitido(nuevoAviso);
      if (layout === 'tabs') setTabMovil('TABLON');
    } catch (err) {
      confirm.alert(t('ui.errorIssuingConferenceAnnouncement') + mensajeErrorServidor(err, t));
    } finally {
      setEnviando(false);
    }
  };

  // Retirar un aviso para todos (organización, quien lo envió o la Mesa del comité al que iba)
  const handleBorrarAviso = async (aviso) => {
    const ok = await confirm({
      title: t('avisos.deleteNoticeTitle'),
      message: t('avisos.deleteNoticeConfirm'),
      confirmText: t('avisos.deleteNotice'),
      cancelText: t('common.cancel'),
      type: 'danger'
    });
    if (!ok) return;
    try {
      await conferenceService.desactivarAviso(aviso.id, cleanConfId, effectiveComiteId || null, rolSesion);
      // La Mesa no siempre recibe el aviso de retirada (p. ej. si iba al Staff de su comité).
      window.dispatchEvent(new CustomEvent('openmun_aviso_desactivado', { detail: { id: aviso.id, conferencia_id: aviso.conferencia_id } }));
    } catch (err) {
      confirm.alert(t('avisos.deleteNoticeError') + mensajeErrorServidor(err, t));
    }
  };

  const puedeEmitir = !readOnly && ROLES_EMISORES.includes(propRole);
  const etiquetaCampo = { fontSize: '0.73rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase', letterSpacing: '0.03em' };
  const estiloCampo = {
    width: '100%',
    marginTop: '0.35rem',
    backgroundColor: 'var(--input-bg)',
    border: '1px solid var(--border-color)',
    borderRadius: 'var(--border-radius, 6px)',
    color: 'var(--text-color)',
    fontSize: '0.85rem',
    boxSizing: 'border-box'
  };
  const botonPestana = (activo) => ({
    flex: 1,
    padding: '0.55rem',
    borderRadius: 'var(--border-radius, 6px)',
    border: `1px solid ${activo ? 'var(--accent-color)' : 'var(--subborder-color)'}`,
    backgroundColor: activo ? 'var(--accent-soft)' : 'transparent',
    color: activo ? 'var(--accent-color)' : 'var(--muted-text)',
    fontWeight: '700',
    fontSize: '0.82rem',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '0.4rem'
  });
  const botonFiltro = (activo, bordeInactivo = 'var(--subborder-color)') => ({
    backgroundColor: activo ? 'var(--accent-soft)' : 'transparent',
    color: activo ? 'var(--accent-color)' : 'var(--muted-text)',
    border: `1px solid ${activo ? 'var(--accent-color)' : bordeInactivo}`,
    borderRadius: 'var(--border-radius, 6px)',
    padding: '0.28rem 0.55rem',
    fontSize: '0.72rem',
    fontWeight: '700',
    cursor: 'pointer',
    whiteSpace: 'nowrap'
  });
  const botonAccion = {
    background: 'transparent',
    border: '1px solid var(--subborder-color)',
    color: 'var(--muted-text)',
    fontSize: '0.72rem',
    fontWeight: '700',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px',
    padding: '0.2rem 0.5rem',
    borderRadius: 'var(--border-radius, 6px)'
  };

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '1rem',
      width: '100%',
      maxHeight,
      boxSizing: 'border-box'
    }}>
      {showHeader && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          paddingBottom: '0.5rem',
          borderBottom: '1px solid var(--subborder-color)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{
              width: '36px',
              height: '36px',
              borderRadius: 'var(--border-radius, 6px)',
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent-color)'
            }}>
              <Bell size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800' }}>
                {t('avisos.sectionTitle')}
              </h3>
              <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                {t('avisos.sectionSubtitle')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={recargar}
            disabled={cargando}
            style={{
              ...botonAccion,
              color: 'var(--text-color)',
              padding: '0.4rem 0.65rem',
              fontSize: '0.75rem',
              cursor: cargando ? 'not-allowed' : 'pointer'
            }}
            title={t('ui.refreshConferenceAnnouncements')}
          >
            <RefreshCw size={13} className={cargando ? 'animate-spin' : ''} />
            {t('avisos.refresh')}
          </button>
        </div>
      )}

      {puedeEmitir && layout === 'tabs' && (
        <div role="tablist" style={{ display: 'flex', gap: '0.4rem' }}>
          <button type="button" role="tab" aria-selected={tabMovil === 'TABLON'} onClick={() => setTabMovil('TABLON')} style={botonPestana(tabMovil === 'TABLON')}>
            <Bell size={15} /> {t('avisos.boardCount', { v0: avisosFiltrados.length })}
          </button>
          <button type="button" role="tab" aria-selected={tabMovil === 'EMITIR'} onClick={() => setTabMovil('EMITIR')} style={botonPestana(tabMovil === 'EMITIR')}>
            <Send size={15} /> {t('ui.issueAnnouncement')}
          </button>
        </div>
      )}

      <div
        className={puedeEmitir && layout !== 'tabs' ? 'openmun-grid-2col' : undefined}
        style={{
          display: 'grid',
          gridTemplateColumns: !puedeEmitir || layout === 'tabs' ? 'minmax(0, 1fr)' : 'minmax(0, 400px) minmax(0, 1fr)',
          gap: '1.25rem',
          alignItems: 'start'
        }}
      >
        {/* ── REDACTOR ── */}
        {puedeEmitir && (layout !== 'tabs' || tabMovil === 'EMITIR') && (
          <div style={{
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius, 6px)',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Send size={17} color="var(--accent-color)" />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800' }}>
                {t('ui.issueOfficialAnnouncement')}
              </h4>
            </div>

            <form onSubmit={handleEmitirAviso} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <div style={etiquetaCampo}>{t('ui.senderSignatory')}</div>
                <div style={{ marginTop: '0.3rem', fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-color)' }}>
                  {emisorLabel}
                </div>
              </div>

              <div>
                <label htmlFor="conference-notice-target" style={etiquetaCampo}>
                  {t('messaging.recipient')}
                </label>
                <select
                  id="conference-notice-target"
                  value={destino}
                  onChange={e => setDestino(e.target.value)}
                  style={{ ...estiloCampo, padding: '0.6rem 0.75rem', fontWeight: '700', cursor: 'pointer' }}
                >
                  {gruposDestino.map(grupo => (
                    <optgroup key={grupo.label} label={grupo.label}>
                      {grupo.options.map(op => (
                        <option key={op.value} value={op.value}>{op.label}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div>
                <div style={etiquetaCampo}>{t('ui.priorityCategory')}</div>
                <div role="group" aria-label={t('ui.priorityCategory')} style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.4rem', marginTop: '0.35rem' }}>
                  {Object.values(AVISO_TIPOS_CONFIG).map(tCfg => {
                    const isSelected = tipo === tCfg.id;
                    const Icon = tCfg.icon;
                    return (
                      <button
                        key={tCfg.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setTipo(tCfg.id)}
                        style={{
                          backgroundColor: isSelected ? tCfg.bg : 'var(--card-header-bg)',
                          border: `1px solid ${isSelected ? tCfg.color : 'var(--subborder-color)'}`,
                          borderRadius: 'var(--border-radius, 6px)',
                          padding: '0.5rem 0.4rem',
                          color: isSelected ? tCfg.color : 'var(--muted-text)',
                          fontWeight: isSelected ? '800' : '600',
                          fontSize: '0.75rem',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        <Icon size={14} aria-hidden="true" />
                        <span>{tCfg.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="conference-notice-text" style={etiquetaCampo}>
                  {t('ui.announcementContent')}
                </label>
                <textarea
                  id="conference-notice-text"
                  rows={4}
                  placeholder={t('ui.writeTheDirectiveLogisticalInstructionOrOfficialAnnouncement')}
                  value={mensaje}
                  onChange={e => setMensaje(e.target.value)}
                  style={{ ...estiloCampo, padding: '0.65rem 0.8rem', resize: 'vertical', fontFamily: 'inherit', lineHeight: '1.4' }}
                />
              </div>

              <button
                type="submit"
                disabled={!mensaje.trim() || enviando || !cleanConfId}
                style={{
                  backgroundColor: 'var(--btn-bg)',
                  color: 'var(--btn-text)',
                  border: 'none',
                  borderRadius: 'var(--border-radius, 6px)',
                  padding: '0.75rem',
                  fontWeight: '800',
                  fontSize: '0.88rem',
                  cursor: mensaje.trim() && !enviando && cleanConfId ? 'pointer' : 'not-allowed',
                  opacity: mensaje.trim() && !enviando && cleanConfId ? 1 : 0.45,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem'
                }}
              >
                <Send size={15} /> {enviando ? t('ui.transmittingToConference') : t('ui.sendOfficialAnnouncement')}
              </button>

              {!cleanConfId && (
                <div style={{ fontSize: '0.72rem', color: 'var(--warning-color)', textAlign: 'center' }}>
                  {t('ui.noActiveConferenceLinkedStartOrJoinAConferenceTo')}
                </div>
              )}

              {feedback && (
                <div role="status" style={{
                  fontSize: '0.78rem',
                  fontWeight: '700',
                  color: 'var(--success-color)',
                  textAlign: 'center',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.35rem'
                }}>
                  <CheckCircle2 size={14} /> {feedback}
                </div>
              )}
            </form>
          </div>
        )}

        {/* ── TABLÓN ── */}
        {(layout !== 'tabs' || tabMovil === 'TABLON') && (
          <div style={{
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius, 6px)',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
            minWidth: 0
          }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800' }}>
                  {t('avisos.boardCount', { v0: avisosFiltrados.length })}
                </h4>

                <div role="group" aria-label={t('messaging.recipient')} style={{ display: 'flex', gap: '3px', backgroundColor: 'var(--card-header-bg)', padding: '2px', borderRadius: 'var(--border-radius, 6px)' }}>
                  {[
                    { id: 'TODOS', label: t('sidebar.categories.all') },
                    ...(effectiveComiteId ? [{ id: 'MI_SALA', label: t('ui.myRoom') }] : []),
                    { id: 'SOLO_STAFF', label: t('conferences.issuerStaff') }
                  ].map(f => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={filtroDestino === f.id}
                      onClick={() => setFiltroDestino(f.id)}
                      style={botonFiltro(filtroDestino === f.id, 'transparent')}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{
                  flex: 1,
                  minWidth: '150px',
                  display: 'flex',
                  alignItems: 'center',
                  backgroundColor: 'var(--input-bg)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--border-radius, 6px)',
                  padding: '0 0.55rem'
                }}>
                  <Search size={13} color="var(--muted-text)" aria-hidden="true" />
                  <input
                    type="text"
                    aria-label={t('ui.searchAnnouncements')}
                    placeholder={t('ui.searchAnnouncements')}
                    value={busqueda}
                    onChange={e => setBusqueda(e.target.value)}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--text-color)',
                      padding: '0.45rem 0.5rem',
                      fontSize: '0.78rem',
                      outline: 'none'
                    }}
                  />
                  {busqueda && (
                    <button
                      type="button"
                      onClick={() => setBusqueda('')}
                      aria-label={t('avisos.clearSearch')}
                      style={{ background: 'transparent', border: 'none', color: 'var(--muted-text)', cursor: 'pointer', fontSize: '0.75rem' }}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '0.3rem', overflowX: 'auto', paddingBottom: '2px' }}>
                  {[
                    { id: 'TODAS', label: t('avisos.filterAll') },
                    { id: 'urgente', label: t('ui.urgent2') },
                    { id: 'alerta', label: t('ui.alerts') },
                    { id: 'info', label: t('ui.info') },
                    { id: 'logistica', label: t('ui.logistics2') }
                  ].map(tFilter => (
                    <button
                      key={tFilter.id}
                      type="button"
                      aria-pressed={filtroPrioridad === tFilter.id}
                      onClick={() => setFiltroPrioridad(tFilter.id)}
                      style={botonFiltro(filtroPrioridad === tFilter.id)}
                    >
                      {tFilter.label}
                    </button>
                  ))}

                  {totalIgnorados > 0 && (
                    <button
                      type="button"
                      aria-pressed={mostrarIgnorados}
                      onClick={() => setMostrarIgnorados(prev => !prev)}
                      style={{ ...botonFiltro(mostrarIgnorados), display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                      title={mostrarIgnorados ? t('ui.backToActiveAnnouncements') : t('ui.viewIgnoredAnnouncements')}
                    >
                      <EyeOff size={11} aria-hidden="true" />
                      {mostrarIgnorados ? t('ui.backToActive') : t('avisos.ignoredCount', { v0: totalIgnorados })}
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
              maxHeight: '480px',
              overflowY: 'auto',
              paddingRight: '4px'
            }}>
              {errorAvisos && (
                <div role="alert" style={{
                  display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem',
                  padding: '0.75rem 0.9rem',
                  backgroundColor: 'var(--danger-soft)',
                  border: '1px solid var(--danger-color)',
                  borderRadius: 'var(--border-radius, 6px)',
                  fontSize: '0.82rem'
                }}>
                  <AlertCircle size={16} color="var(--danger-color)" aria-hidden="true" style={{ flexShrink: 0 }} />
                  <span style={{ flex: '1 1 200px' }}>{t('avisos.loadFailed')} {mensajeErrorServidor(errorAvisos, t)}</span>
                  <button
                    type="button"
                    onClick={recargar}
                    disabled={cargando}
                    style={{ ...botonAccion, color: 'var(--text-color)', minHeight: '36px', padding: '0.4rem 0.75rem' }}
                  >
                    <RefreshCw size={13} aria-hidden="true" /> {t('connection.retry')}
                  </button>
                </div>
              )}
              {avisosFiltrados.length === 0 && !errorAvisos ? (
                <div style={{
                  padding: '3rem 1.5rem',
                  textAlign: 'center',
                  backgroundColor: 'var(--card-header-bg)',
                  borderRadius: 'var(--border-radius, 6px)',
                  border: '1px dashed var(--subborder-color)',
                  color: 'var(--muted-text)'
                }}>
                  <Globe size={32} style={{ opacity: 0.35, marginBottom: '0.5rem' }} aria-hidden="true" />
                  <div style={{ fontWeight: '700', fontSize: '0.9rem' }}>
                    {mostrarIgnorados
                      ? t('ui.youHaveNoIgnoredAnnouncements')
                      : (busqueda ? t('ui.noAnnouncementsMatchTheseCriteria') : t('ui.noActiveConferenceAnnouncements'))}
                  </div>
                  <div style={{ fontSize: '0.76rem', marginTop: '3px' }}>
                    {mostrarIgnorados
                      ? t('ui.announcementsYouIgnoreWillAppearHereIfYouWantTo')
                      : (cleanConfId ? t('avisos.noticesAppearHere') : t('ui.connectToAnActiveConferenceToReceiveAnnouncementsFromThe'))}
                  </div>
                </div>
              ) : (
                avisosFiltrados.map(aviso => {
                  const tCfg = AVISO_TIPOS_CONFIG[aviso.tipo] || AVISO_TIPOS_CONFIG.info;
                  const targetInfo = obtenerEtiquetaDestino(aviso.comite_id, listaComites);
                  const IconDest = targetInfo.icon || Globe;
                  const retirado = aviso.activo === false;
                  const puedeRetirar = !retirado && puedeBorrarAviso(aviso, propRole, effectiveComiteId);

                  return (
                    <div
                      key={aviso.id}
                      style={{
                        backgroundColor: 'var(--card-header-bg)',
                        border: '1px solid var(--subborder-color)',
                        borderLeft: `3px solid ${tCfg.color}`,
                        borderRadius: 'var(--border-radius, 6px)',
                        padding: '0.9rem 1.1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.45rem',
                        opacity: retirado ? 0.7 : 1
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.45rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <span style={{
                            fontSize: '0.65rem',
                            fontWeight: '800',
                            padding: '0.1rem 0.45rem',
                            borderRadius: '4px',
                            backgroundColor: tCfg.bg,
                            color: tCfg.color,
                            border: `1px solid ${tCfg.border}`
                          }}>
                            {tCfg.badgeText}
                          </span>

                          <span style={{ fontSize: '0.82rem', fontWeight: '800', color: 'var(--text-color)' }}>
                            {obtenerEtiquetaEmisor(aviso.emisor)}
                          </span>

                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: '700',
                            padding: '0.1rem 0.45rem',
                            borderRadius: '4px',
                            backgroundColor: targetInfo.badgeBg,
                            color: targetInfo.badgeColor,
                            border: `1px solid ${targetInfo.badgeBorder}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}>
                            <IconDest size={11} aria-hidden="true" /> {t('ui.to')} {targetInfo.label}
                          </span>

                          {retirado && (
                            <span style={{
                              fontSize: '0.65rem',
                              fontWeight: '800',
                              padding: '0.1rem 0.45rem',
                              borderRadius: '4px',
                              border: '1px solid var(--border-color)',
                              color: 'var(--muted-text)'
                            }}>
                              {t('avisos.withdrawn')}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--muted-text)', fontVariantNumeric: 'tabular-nums' }}>
                            <time dateTime={aviso.creado_en || undefined}>{formatearFechaAviso(aviso.creado_en)}</time>
                          </span>

                          {mostrarIgnorados ? (
                            <button
                              type="button"
                              onClick={() => restaurarAvisoIgnorado(aviso.id)}
                              style={{ ...botonAccion, color: 'var(--accent-color)' }}
                              title={t('avisos.restoreNotice')}
                            >
                              <RotateCcw size={12} aria-hidden="true" /> {t('avisos.restore')}
                            </button>
                          ) : (
                            <>
                              {puedeRetirar && (
                                <button
                                  type="button"
                                  onClick={() => handleBorrarAviso(aviso)}
                                  style={{ ...botonAccion, color: 'var(--danger-color)', fontWeight: '800' }}
                                  title={t('avisos.deleteNoticeTooltip')}
                                >
                                  <Trash2 size={12} aria-hidden="true" /> {t('avisos.deleteNotice')}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => ignorarAviso(aviso.id)}
                                style={botonAccion}
                                title={t('avisos.dismissTooltip')}
                              >
                                <EyeOff size={12} aria-hidden="true" /> {t('avisos.dismiss')}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div style={{
                        fontSize: '0.87rem',
                        color: 'var(--text-color)',
                        lineHeight: '1.45',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word'
                      }}>
                        {formatearMensajeAviso(aviso.mensaje, null, listaComites)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default MensajeriaConferencia;
