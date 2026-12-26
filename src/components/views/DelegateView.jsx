import SeleccionEnmienda from '../widgets/enmiendas/SeleccionEnmienda';
import i18n from '../../languages/index.js';
import React, { useState, useMemo, useEffect } from 'react';
import {
  Send,
  Mic,
  Clock,
  MessageSquare,
  FileText,
  Layers,
  Hand,
  HelpCircle,
  Vote,
  CheckCircle2,
  Lock,
  X,
  Check,
  AlertCircle,
  LogIn,
  FolderOpen,
  Search,
  Globe,
  RefreshCw,
  Megaphone,
  Copy,
  BookOpen,
  Filter,
  Edit3,
  Plus,
  FileMinus,
  FileSignature,
  CheckCheck,
  Trash2,
  Siren
} from 'lucide-react';
import TarjetaVotacion from '../live/TarjetaVotacion';
import TarjetaTurno from '../live/TarjetaTurno';
import FormularioMocion from '../live/FormularioMocion';
import FormularioPunto from '../live/FormularioPunto';
import MisSolicitudes from '../live/MisSolicitudes';
import RoomStatus from '../room/RoomStatus';
import CountryFlag from '../common/CountryFlag';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../../context/ConfirmContext';
import { getFlagEmoji } from '../../utils/flags';
import { filtrarDelegaciones } from '../../utils/paises';
import { haEmpezado } from '../../utils/estadoSala';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import ConferenceBanner from '../common/ConferenceBanner';
import MensajeriaComite from '../messaging/MensajeriaComite';
import MensajeriaConferencia from '../messaging/MensajeriaConferencia';
import { useAvisosIgnorados } from '../../utils/announcementHelpers';
import { useAvisos } from '../../services/avisos';
import conferenceService from '../../services/conferenceService';

import { enmiendaLista, parsearResolucion } from '../../utils/resolutionUtils';
import { LUAX_API_URL } from '../../services/luaxAccess';
import DocumentosComite from '../documentos/DocumentosComite';
import CrisisBanner from '../crisis/CrisisBanner';
import DelegateCrisisPanel from '../crisis/DelegateCrisisPanel';
import { useCrisis } from '../crisis/useCrisis';

// Parser inteligente de resolución para la vista de delegado (utiliza el motor unificado de resolutionUtils)
const parsearResolucionTexto = parsearResolucion;


const DelegateView = ({ isLight: propIsLight, onExit }) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);

  const {
    clientCountry,
    roomId,
    connectionStatus,
    unreadNotesCount,
    requestSpeaking,
    misSolicitudes,
    retirarSolicitud,
    remoteSessionState,
    roomSettings,
    castVote,
    submitAmendment,
    leaveRoom,
    selectCountry,
    resetCountrySelection,
    connectedPeers,
    requestFullSync,
    volverAEntrar,
    error: errorConexion
  } = useLiveRoom();
  // Sin sala: la vuelta automática falló (sesión caducada, PIN de la sala…) o se cortó la sesión.
  // Se mira antes que la delegación: la guardada en este navegador no significa que esté en la sala.
  const fueraDeLaSala = connectionStatus === 'error' || (connectionStatus === 'disconnected' && Boolean(errorConexion));
  const enSesion = Boolean(clientCountry) && !fueraDeLaSala;

  // Estados para Selección de País / Delegación inicial
  const [busquedaPais, setBusquedaPais] = useState('');
  const [paisSeleccionadoTemp, setPaisSeleccionadoTemp] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('openmun_last_country');
      if (saved && saved !== 'null' && saved !== 'undefined') return saved.trim();
    }
    return '';
  });
  const [paisPersonalizadoInput, setPaisPersonalizadoInput] = useState('');
  const [isSubmittingCountry, setIsSubmittingCountry] = useState(false);
  const [countrySelectError, setCountrySelectError] = useState(null);

  const [activeTab, setActiveTab] = useState('DEBATE'); // 'DEBATE' | 'NOTAS' | 'ENMIENDAS' | 'AVISOS'

  // Avisos de la conferencia para esta delegación: la misma lista que la pestaña Avisos (sin sondeos).
  const confIdAvisos = String(conferenceService.obtenerSesionActiva()?.id || localStorage.getItem('openmun_current_conf_id') || '').toLowerCase() || null;
  const comiteIdAvisos = roomId ? String(roomId).toLowerCase() : null;
  const { avisos: avisosConferencia } = useAvisos({ conferenciaId: confIdAvisos, comiteId: comiteIdAvisos, rol: 'delegate' });
  const avisosIgnorados = useAvisosIgnorados();
  const avisosPendientes = avisosConferencia.filter(a => !avisosIgnorados.includes(String(a.id))).length;

  const [pedirMocionOpen, setPedirMocionOpen] = useState(false);
  const [pedirPuntoOpen, setPedirPuntoOpen] = useState(false);

  // Estados de Enmiendas de Delegados y Visor de Resolución
  const [subTabEnmiendas, setSubTabEnmiendas] = useState('DOCUMENTO'); // 'DOCUMENTO' | 'ARTICULOS' | 'PROPONER' | 'HISTORIAL'
  const [busquedaDocEnmiendas, setBusquedaDocEnmiendas] = useState('');
  const [filtroEstadoEnmiendas, setFiltroEstadoEnmiendas] = useState('todos'); // 'todos' | 'pendiente' | 'aceptada' | 'rechazada'
  const [copiadoFeedback, setCopiadoFeedback] = useState(null);

  const [artIdDel, setArtIdDel] = useState(null);
  const [borradorDel, setBorradorDel] = useState(null);
  const [justificacionDel, setJustificacionDel] = useState('');
  const [enmiendaEnviadaFeedback, setEnmiendaEnviadaFeedback] = useState(false);
  const [misEnmiendasEnviadas, setMisEnmiendasEnviadas] = useState([]);

  // Si cambia el roomId de la sesión, limpiar estados y selecciones locales del delegado
  useEffect(() => {
    setMisEnmiendasEnviadas([]);
  }, [roomId]);

  // Estado sincronizado desde el Chair
  const state = remoteSessionState || {};
  const settings = roomSettings || {};
  const oradoresCola = state.oradoresCola || [];
  const oradoresCaucus = state.oradoresCaucus || [];

  // Resolución y Cláusulas estructuradas
  const resolucionData = state.enmiendasSesion || {};
  const rawArticulos = resolucionData.articulos || [];
  const rawTexto = resolucionData.textoResolucion || resolucionData.texto || '';
  const tituloResolucion = resolucionData.tituloProyecto || resolucionData.titulo || i18n.t('ui.draftResolution');
  const enmiendasGlobales = resolucionData.enmiendas || [];

  const articulosDoc = useMemo(() => {
    if (Array.isArray(rawArticulos) && rawArticulos.length > 0) return rawArticulos;
    if (rawTexto && rawTexto.trim()) {
      return parsearResolucionTexto(rawTexto);
    }
    return [];
  }, [rawArticulos, rawTexto]);

  const preambuloDoc = useMemo(() => {
    return articulosDoc.find(a => a.esPreambulo);
  }, [articulosDoc]);

  const articulosOperativosDoc = useMemo(() => {
    return articulosDoc.filter(a => !a.esPreambulo);
  }, [articulosDoc]);

  const articulosFiltradosDoc = useMemo(() => {
    if (!busquedaDocEnmiendas.trim()) return articulosOperativosDoc;
    const query = busquedaDocEnmiendas.toLowerCase().trim();
    return articulosOperativosDoc.filter(a => 
      (a.prefijo && a.prefijo.toLowerCase().includes(query)) ||
      (a.texto && a.texto.toLowerCase().includes(query))
    );
  }, [articulosOperativosDoc, busquedaDocEnmiendas]);

  const paisesDisponibles = state.paises || [];

  const miPaisObj = useMemo(() => {
    if (!clientCountry) return null;
    return (paisesDisponibles || []).find(p => (typeof p === 'string' ? p : p.nombre)?.toLowerCase() === clientCountry.toLowerCase());
  }, [paisesDisponibles, clientCountry]);

  // Países ocupados por otros peers conectados
  const paisesOcupadosSet = useMemo(() => {
    const set = new Set();
    (connectedPeers || []).forEach(peer => {
      if (peer.country && peer.role === 'delegate') {
        set.add(peer.country.toLowerCase().trim());
      }
    });
    return set;
  }, [connectedPeers]);

  // Lista normalizada de países QUE EXISTEN EN ESA SESIÓN (sin fallback ficticio)
  const listaPaisesNormalizada = useMemo(() => {
    if (!Array.isArray(paisesDisponibles) || paisesDisponibles.length === 0) {
      return [];
    }

    return paisesDisponibles.map((p, idx) => {
      if (typeof p === 'string') {
        return { id: `p-${idx}`, nombre: p, bandera: getFlagEmoji(null, p) };
      }
      return {
        id: p.id || `p-${idx}`,
        nombre: p.nombre || p.name || 'Delegación',
        bandera: p.bandera || getFlagEmoji(p.bandera, p.nombre)
      };
    });
  }, [paisesDisponibles]);

  const paisesFiltrados = useMemo(() => {
    if (!busquedaPais.trim()) return listaPaisesNormalizada;
    const query = busquedaPais.toLowerCase().trim();
    return filtrarDelegaciones(listaPaisesNormalizada, query);
  }, [listaPaisesNormalizada, busquedaPais]);

  const handleConfirmCountrySelection = async (countryName) => {
    const finalName = (countryName || paisPersonalizadoInput || paisSeleccionadoTemp || '').trim();
    if (!finalName) {
      setCountrySelectError(t('ui.pleaseSelectOrEnterYourCountrySName'));
      return;
    }

    setIsSubmittingCountry(true);
    setCountrySelectError(null);
    try {
      const res = await selectCountry(finalName);
      if (!res.success) {
        setCountrySelectError(res.message || t('ui.couldNotSelectThisCountry'));
      }
    } catch (err) {
      setCountrySelectError(err.message || t('ui.connectionError'));
    } finally {
      setIsSubmittingCountry(false);
    }
  };

  const articuloEnmienda = artIdDel === null
    ? articulosDoc[0]
    : articulosDoc.find(a => a.id === artIdDel);
  const enmiendaDelLista = enmiendaLista(articuloEnmienda, borradorDel);

  const handlePrepararEnmiendaDeArticulo = (art, tipo = 'modificacion') => {
    setArtIdDel(art?.id ?? '');
    const texto = art?.texto?.replace(/\r\n?/g, '\n');
    setBorradorDel(tipo === 'supresion' && texto
      ? { articuloId: art.id, tipo, rangoTexto: { texto, inicio: 0, fin: texto.length }, textoOriginal: texto }
      : null);
    setSubTabEnmiendas('PROPONER');
  };

  const handleCopiarTexto = (texto, label = 'Texto') => {
    if (!texto) return;
    try {
      navigator.clipboard.writeText(texto);
      setCopiadoFeedback(label);
      setTimeout(() => setCopiadoFeedback(null), 2500);
    } catch (err) {
      console.warn('Error al copiar al portapapeles:', err);
    }
  };

  const handleEliminarPropuestaEnviada = (propId) => {
    setMisEnmiendasEnviadas(prev => prev.filter(p => p.id !== propId));
  };

  const handleEnviarEnmiendaDelegado = async (e) => {
    e.preventDefault();
    if (!enmiendaDelLista) return;

    const artObj = articuloEnmienda;
    const artNum = artObj ? (artObj.prefijo || t('ui.article3', { v0: artObj.numero })) : i18n.t('ui.newArticle2');

    const nuevaPropuesta = {
      id: `prop_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      ...borradorDel,
      articuloId: artObj?.id ?? null,
      articuloNumero: artNum,
      paisProponente: clientCountry || 'Delegación',
      justificacion: justificacionDel.trim(),
      timestamp: Date.now()
    };

    // Solo se marca «Enviada a la Mesa» cuando el servidor la recibió; si no, el borrador sigue aquí.
    if (!submitAmendment || !await submitAmendment(nuevaPropuesta)) return;

    setMisEnmiendasEnviadas(prev => [nuevaPropuesta, ...prev]);
    setEnmiendaEnviadaFeedback(true);
    setBorradorDel(null);
    setJustificacionDel('');
    setTimeout(() => setEnmiendaEnviadaFeedback(false), 5000);
  };

  // The crisis tab appears once the room has crisis events for this delegation.
  const crisis = useCrisis();
  const crisisSinResponder = crisis.events.filter(event => event.status === 'activo' && !crisis.received.includes(event.id)).length;

  const delegateTabs = [
    { id: 'DEBATE', label: t('views.delegate.debateTab', 'Debate en Vivo'), icon: Mic },
    { id: 'ENMIENDAS', label: t('views.delegate.amendments', 'Enmiendas'), icon: FileText },
    { id: 'NOTAS', label: t('views.delegate.notesTab', 'Mensajes'), icon: MessageSquare, badge: activeTab === 'NOTAS' ? 0 : unreadNotesCount },
    { id: 'AVISOS', label: t('views.staff.announcementsTab', 'Avisos'), icon: Megaphone, badge: avisosPendientes },
    ...(crisis.events.length ? [{ id: 'CRISIS', label: t('crisisRoom.delegate.tab'), icon: Siren, badge: crisisSinResponder }] : []),
    ...(LUAX_API_URL ? [{ id: 'DOCUMENTOS', label: t('documents.tab'), icon: FolderOpen }] : [])
  ];

  const delegateNavbar = (
    <ConsoleNavbar
      title={t('views.delegate.title', 'Panel de Delegación')}
      roleBadge={fueraDeLaSala ? t('connection.notConnectedBadge') : clientCountry ? <><CountryFlag nombre={clientCountry} size="sm" />{clientCountry}</> : t('views.join.selectCountry', 'Selección de Delegación')}
      nombreComite={state.comision || state.nombreComite}
      agendaSesion={state.agendaSesion}
      roomId={roomId}
      connectedPeersCount={connectedPeers.length}
      activeTab={enSesion ? activeTab : undefined}
      setActiveTab={setActiveTab}
      tabs={enSesion ? delegateTabs : []}
      isLight={isLight}
      toggleThemeMode={toggleThemeMode}
      setIsAccessOpen={setIsAccessModalOpen}
      sidebarActions={enSesion && (
        <button type="button" onClick={async () => {
          const ok = await confirm({
            title: t('views.delegate.changeCountry', 'Cambiar delegación'),
            message: t('views.delegate.confirmChangeCountry', '¿Deseas cambiar tu delegación asignada?'),
            confirmText: t('common.confirm', 'Aceptar'),
            cancelText: t('common.cancel', 'Cancelar'),
            type: 'warning'
          });
          if (ok) resetCountrySelection();
        }} title={t('views.delegate.changeCountry', 'Cambiar delegación')}>
          <RefreshCw size={16} /><span>{t('views.delegate.changeCountry', 'Cambiar delegación')}</span>
        </button>
      )}
      onExit={() => { leaveRoom(); onExit?.(); }}
      exitConfirmMessage={t('views.delegate.confirmExit', '¿Deseas desconectarte de la sala?')}
    >
      {enSesion && <RoomStatus state={state} pais={clientCountry} />}
    </ConsoleNavbar>
  );

  // Sin sala, o si aún no ha elegido su delegación
  if (!enSesion) {
    return (
      <div className="dashboard-shell" style={{
        minHeight: '100vh',
        backgroundColor: 'var(--bg-color)',
        color: 'var(--text-color)',
        fontFamily: 'var(--font-family, Inter, system-ui, sans-serif)',
        display: 'flex',
        flexDirection: 'column'
      }}>
        <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />

        {delegateNavbar}

        {/* Banner de Avisos Oficiales */}
        <ConferenceBanner isLight={isLight} role="delegate" comiteId={roomId} />

        {/* Cuerpo Principal de Selección */}
        <main className="openmun-main-content openmun-selection-main" style={{
          padding: '1.5rem 1.25rem 11rem 1.25rem',
          maxWidth: '1300px',
          margin: '0 auto',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.25rem',
          flex: 1,
          boxSizing: 'border-box'
        }}>
          {/* Banner de Bienvenida y Comité */}
          {!fueraDeLaSala && (
          <div style={{
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: '16px',
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{
                backgroundColor: 'var(--success-soft)',
                color: 'var(--success-color)',
                borderRadius: '8px',
                padding: '0.35rem 0.75rem',
                fontSize: '0.75rem',
                fontWeight: '800',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                letterSpacing: '0.04em',
                textTransform: 'uppercase'
              }}>
                <Globe size={14} /> {t('ui.officialSessionList')}
              </div>
              <span style={{ fontSize: '0.8rem', color: 'var(--muted-text)' }}>
                {paisesFiltrados.length} {t('ui.delegationsAvailable')}
              </span>
            </div>

            <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '800', letterSpacing: '-0.02em' }}>
              {t('views.join.selectCountry')}
            </h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--muted-text)', lineHeight: '1.5' }}>
              {t('ui.clickYourDelegationToIdentifyYourselfInDebatesTheSpeakers')}
            </p>
          </div>
          )}

          {/* Mensaje de Error */}
          {countrySelectError && (
            <div style={{
              backgroundColor: 'var(--danger-soft)',
              border: '1px solid var(--danger-color)',
              borderRadius: '12px',
              padding: '0.85rem 1.15rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              color: 'var(--danger-color)',
              fontSize: '0.85rem'
            }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>{countrySelectError}</span>
            </div>
          )}

          {/* Fuera de la sala: se dice por qué y cómo volver, en vez de esperar una lista que no llegará */}
          {fueraDeLaSala ? (
            <div role="alert" style={{
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--border-radius, 6px)',
              padding: '1.5rem 1.25rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '0.85rem'
            }}>
              <AlertCircle size={26} aria-hidden="true" style={{ color: 'var(--danger-color)' }} />
              <div style={{ maxWidth: '520px' }}>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800' }}>{t('connection.notInRoomTitle')}</h3>
                <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.84rem', color: 'var(--muted-text)', lineHeight: 1.5 }}>
                  {errorConexion || t('connection.rejoinFailed')}
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.6rem' }}>
                <button
                  type="button"
                  onClick={volverAEntrar}
                  style={{
                    backgroundColor: 'var(--btn-bg)',
                    color: 'var(--btn-text)',
                    border: '1px solid transparent',
                    borderRadius: 'var(--border-radius, 6px)',
                    minHeight: '44px',
                    padding: '0.55rem 1.15rem',
                    fontSize: '0.82rem',
                    fontWeight: '800',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                >
                  <RefreshCw size={14} aria-hidden="true" /> {t('connection.retry')}
                </button>
                <button
                  type="button"
                  onClick={() => leaveRoom()}
                  style={{
                    backgroundColor: 'transparent',
                    color: 'var(--text-color)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--border-radius, 6px)',
                    minHeight: '44px',
                    padding: '0.55rem 1.15rem',
                    fontSize: '0.82rem',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.45rem'
                  }}
                >
                  <LogIn size={14} aria-hidden="true" /> {t('connection.enterAgainWithCode')}
                </button>
              </div>
            </div>
          ) : listaPaisesNormalizada.length === 0 ? (
            /* Si el Chair todavía no ha cargado los países de la sesión */
            <div style={{
              backgroundColor: 'var(--panel-color)',
              border: '1.5px dashed var(--subborder-color)',
              borderRadius: '16px',
              padding: '2.25rem 1.25rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: '1rem',
            }}>
              <div style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                backgroundColor: 'var(--warning-soft)',
                color: 'var(--warning-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Clock size={28} />
              </div>
              <div style={{ maxWidth: '520px' }}>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800' }}>
                  {t('ui.waitingForTheOfficialDelegationList')}
                </h3>
                <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.84rem', color: 'var(--muted-text)', lineHeight: '1.5' }}>
                  {t('ui.theChairHasNotLoadedTheCountriesYetOrThey')}
                </p>
              </div>
              <button
                onClick={requestFullSync}
                style={{
                  backgroundColor: 'var(--btn-bg)',
                  color: 'var(--btn-text)',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '0.55rem 1.15rem',
                  fontSize: '0.82rem',
                  fontWeight: '800',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                }}
              >
                <RefreshCw size={14} /> {t('ui.syncSession')}
              </button>
            </div>
          ) : (
            <>
              {/* Barra de Búsqueda */}
              <div style={{ position: 'relative', width: '100%' }}>
                <input
                  type="text"
                  placeholder={t('ui.searchForYourCountryOrDelegation')}
                  value={busquedaPais}
                  onChange={e => setBusquedaPais(e.target.value)}
                  style={{
                    width: '100%',
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '10px',
                    padding: '0.75rem 1rem 0.75rem 2.4rem',
                    color: 'var(--text-color)',
                    fontWeight: '600',
                    fontSize: '0.9rem'
                  }}
                />
                <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--muted-text)' }} />
                {busquedaPais && (
                  <button
                    onClick={() => setBusquedaPais('')}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      color: 'var(--muted-text)',
                      cursor: 'pointer'
                    }}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {/* Grid de Países */}
              <div className="openmun-countries-selection-grid" style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                gap: '0.75rem'
              }}>
                {paisesFiltrados.map((p) => {
                  const estaOcupado = paisesOcupadosSet.has(p.nombre.toLowerCase().trim());
                  const isSelected = paisSeleccionadoTemp === p.nombre;

                  return (
                    <button
                      type="button"
                      key={p.id || p.nombre}
                      className="openmun-country-card"
                      disabled={estaOcupado}
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (isSubmittingCountry) return;
                        if (isSelected) {
                          handleConfirmCountrySelection(p.nombre);
                        } else {
                          setPaisSeleccionadoTemp(p.nombre);
                          setPaisPersonalizadoInput('');
                        }
                      }}
                      style={{
                        backgroundColor: isSelected ? 'var(--success-soft)' : 'var(--panel-color)',
                        border: `1px solid ${
                          isSelected
                            ? 'var(--success-color)'
                            : (estaOcupado ? 'var(--subborder-color)' : 'var(--border-color)')
                        }`,
                        borderRadius: 'var(--border-radius, 6px)',
                        minHeight: '44px',
                        width: '100%',
                        color: 'inherit',
                        font: 'inherit',
                        textAlign: 'left',
                        padding: '0.85rem 0.95rem',
                        cursor: estaOcupado ? 'not-allowed' : 'pointer',
                        opacity: estaOcupado ? 0.45 : 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        transition: 'background-color 0.15s ease, border-color 0.15s ease'
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                        <CountryFlag bandera={p.bandera} nombre={p.nombre} size="md" />
                        <span style={{
                          fontWeight: isSelected ? '800' : '700',
                          fontSize: '0.88rem',
                          color: isSelected ? 'var(--success-color)' : 'var(--text-color)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}>
                          {p.nombre}
                        </span>
                      </span>

                      {estaOcupado ? (
                        <span style={{
                          fontSize: '0.65rem',
                          fontWeight: '800',
                          color: 'var(--danger-color)',
                          backgroundColor: 'var(--danger-soft)',
                          padding: '0.15rem 0.45rem',
                          borderRadius: '4px',
                          whiteSpace: 'nowrap'
                        }}>
                          {t('ui.occupied')}
                        </span>
                      ) : isSelected ? (
                        <CheckCircle2 size={18} color="var(--success-color)" aria-hidden="true" style={{ flexShrink: 0 }} />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Delegación escrita a mano: solo sin servidor; con él, la delegación tiene que estar en la
              lista del comité y el servidor rechaza cualquier otra. */}
          {!LUAX_API_URL && !fueraDeLaSala && (
          <div style={{
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: '14px',
            padding: '1.15rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem'
          }}>
            <div style={{ fontSize: '0.82rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              {listaPaisesNormalizada.length === 0 ? t('ui.orEnterYourDelegationSNameDirectly') : t('ui.isYourDelegationMissingFromTheListAbove')}
            </div>
            <div style={{ display: 'flex', gap: '0.65rem' }}>
              <input
                type="text"
                placeholder={t('ui.enterYourDelegationSNameEGSpainFranceHoly')}
                value={paisPersonalizadoInput}
                onChange={e => {
                  setPaisPersonalizadoInput(e.target.value);
                  if (e.target.value) setPaisSeleccionadoTemp('');
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && (paisPersonalizadoInput.trim() || paisSeleccionadoTemp)) {
                    handleConfirmCountrySelection(paisPersonalizadoInput.trim() || paisSeleccionadoTemp);
                  }
                }}
                style={{
                  flex: 1,
                  backgroundColor: 'var(--card-header-bg)',
                  border: '1px solid var(--subborder-color)',
                  borderRadius: '10px',
                  padding: '0.7rem 1rem',
                  color: 'var(--text-color)',
                  fontWeight: '600',
                  fontSize: '0.88rem'
                }}
              />
            </div>
          </div>
          )}

          {/* Botón de Confirmación Flotante */}
          {!fueraDeLaSala && (
          <div className="openmun-bottom-floating-bar" style={{
            position: 'sticky',
            bottom: '16px',
            backgroundColor: 'var(--panel-color)',
            border: '1.5px solid var(--subborder-color)',
            borderRadius: '14px',
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            zIndex: 90
          }}>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                {t('ui.selectedDelegation')}
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: '800', color: (paisSeleccionadoTemp || paisPersonalizadoInput) ? 'var(--success-color)' : 'var(--muted-text)', marginTop: '2px' }}>
                {paisSeleccionadoTemp || paisPersonalizadoInput || t('ui.noCountrySelected')}
              </div>
            </div>

            <button
              disabled={(!paisSeleccionadoTemp && !paisPersonalizadoInput.trim()) || isSubmittingCountry}
              onClick={() => handleConfirmCountrySelection(paisSeleccionadoTemp || paisPersonalizadoInput)}
              style={{
                backgroundColor: (!paisSeleccionadoTemp && !paisPersonalizadoInput.trim()) ? 'var(--subborder-color)' : 'var(--btn-bg)',
                color: (!paisSeleccionadoTemp && !paisPersonalizadoInput.trim()) ? 'var(--muted-text)' : 'var(--btn-text)',
                border: 'none',
                borderRadius: '10px',
                padding: '0.75rem 1.5rem',
                fontWeight: '800',
                fontSize: '0.9rem',
                cursor: (!paisSeleccionadoTemp && !paisPersonalizadoInput.trim()) || isSubmittingCountry ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                transition: 'all 0.15s ease'
              }}
            >
              {isSubmittingCountry ? (
                <>
                  <RefreshCw size={16} className="animate-spin" /> {t('ui.connecting')}
                </>
              ) : (
                <>
                  <Check size={16} /> {t('ui.enterSession')}
                </>
              )}
            </button>
          </div>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="dashboard-shell" style={{
      minHeight: '100vh',
      backgroundColor: 'var(--bg-color)',
      color: 'var(--text-color)',
      fontFamily: 'var(--font-family, Inter, system-ui, sans-serif)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />

      {delegateNavbar}

      <ConferenceBanner isLight={isLight} role="delegate" comiteId={roomId} />
      <CrisisBanner />

      {/* ── Cuerpo Principal del Delegado ── */}
      <main className="openmun-main-content" style={{ padding: '1.25rem 1.5rem', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '1300px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
        {activeTab === 'DEBATE' && (
          <>
            {/* 1. La votación mientras está abierta y, al cerrarse, su resultado */}
            <TarjetaVotacion state={state} pais={miPaisObj} puedeVotar={settings.allowLiveVoting !== false} votar={castVote} />

            <MisSolicitudes />

            {/* 2. Pedir la palabra en cada lista */}
            <div className="openmun-grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <TarjetaTurno titulo={t('ui.generalSpeakersListGsl')} icon={Mic} ajuste={settings.speakerRequestMode} cola={oradoresCola} pais={clientCountry} hablando={haEmpezado(state.relojDebateState, 'GSL', oradoresCola[0])}
                solicitud={misSolicitudes.find(s => s.speechType === 'GSL')} onPedir={() => requestSpeaking('GSL', { country: clientCountry })} onRetirar={retirarSolicitud} />
              <TarjetaTurno titulo={t('flow.caucusCardTitle', 'Caucus moderado')} icon={Clock} ajuste={settings.caucusRequestMode} cola={oradoresCaucus} pais={clientCountry} hablando={haEmpezado(state.relojDebateState, 'CAUCUS', oradoresCaucus[0])}
                solicitud={misSolicitudes.find(s => s.speechType === 'CAUCUS')} onPedir={() => requestSpeaking('CAUCUS', { country: clientCountry })} onRetirar={retirarSolicitud} />
            </div>

            {/* 3. Mociones y puntos parlamentarios */}
            <div className="openmun-grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <section className="live-turn" aria-label={t('ui.debateMotion')}>
                <div>
                  <h3 className="live-section-title"><FileText size={16} aria-hidden="true" />{t('ui.debateMotion')}</h3>
                  <p className="live-help">{settings.allowMotions ? t('ui.proposeADebateUnmoderatedCaucusConsultationOrRoundRobin') : t('ui.motionsDisabledByTheChair')}</p>
                </div>
                <button type="button" className="live-btn live-turn-ask" disabled={!settings.allowMotions} onClick={() => setPedirMocionOpen(true)}>
                  {settings.allowMotions ? <><Plus size={16} aria-hidden="true" />{t('views.delegate.raiseMotion')}</> : <><Lock size={16} aria-hidden="true" />{t('ui.blocked')}</>}
                </button>
              </section>
              <section className="live-turn" aria-label={t('ui.pointsPoi')}>
                <div>
                  <h3 className="live-section-title"><HelpCircle size={16} aria-hidden="true" />{t('ui.pointsPoi')}</h3>
                  <p className="live-help">{t('ui.pointOfInformationPoiPersonalPrivilegeOrderOrParliamentaryInquiry')}</p>
                </div>
                <button type="button" className="live-btn live-turn-ask" onClick={() => setPedirPuntoOpen(true)}>
                  <Hand size={16} aria-hidden="true" />{t('ui.raisePointPoi')}
                </button>
              </section>
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════ */}
        {/* PESTAÑA: PAJES / NOTAS                                  */}
        {/* ═══════════════════════════════════════════════════════ */}
        {/* PESTAÑA: MENSAJERÍA & NOTAS AL COMITÉ                   */}
        {/* ═══════════════════════════════════════════════════════ */}
        {activeTab === 'NOTAS' && (
          <MensajeriaComite
            currentRole="delegate"
            clientCountry={clientCountry}
            paises={paisesDisponibles}
            currentComiteId={roomId}
            currentComiteNombre={state.comision || state.nombreComite || 'Comité'}
            layout="split"
            showHeader={false}
          />
        )}

        {/* ── PESTAÑA DE ENMIENDAS Y RESOLUCIONES ── */}
        {activeTab === 'ENMIENDAS' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Barra superior de contextualización y sincronización */}
            <div style={{
              backgroundColor: 'var(--panel-color)',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              padding: '0.85rem 1.1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.95rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <FileSignature size={18} color="var(--info-color)" />
                    <span>{tituloResolucion}</span>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span>{articulosDoc.length} {t('ui.clausesArticles')}</span>
                    <span>•</span>
                    <span>{enmiendasGlobales.length} {t('ui.amendmentsInSession')}</span>
                    <span>•</span>
                    <span style={{ color: 'var(--success-color)', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: 'var(--success-color)' }} />
                      {t('ui.syncedLive')}
                    </span>
                  </div>
                </div>

                {/* Acciones de Cabecera */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <button
                    onClick={() => handleCopiarTexto(
                      rawTexto || articulosDoc.map(a => `${a.prefijo ? a.prefijo + ' ' : ''}${a.texto}`).join('\n\n'),
                      i18n.t('ui.fullResolution')
                    )}
                    disabled={articulosDoc.length === 0}
                    style={{
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      color: 'var(--text-color)',
                      borderRadius: '7px',
                      padding: '0.4rem 0.65rem',
                      fontSize: '0.74rem',
                      fontWeight: '700',
                      cursor: articulosDoc.length === 0 ? 'not-allowed' : 'pointer',
                      opacity: articulosDoc.length === 0 ? 0.5 : 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      transition: 'all 0.15s ease'
                    }}
                    title={t('ui.copyFullResolutionText')}
                  >
                    <Copy size={13} />
                    <span>{t('ui.copyText')}</span>
                  </button>

                  <button
                    onClick={requestFullSync}
                    style={{
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      color: 'var(--text-color)',
                      borderRadius: '7px',
                      padding: '0.4rem 0.65rem',
                      fontSize: '0.74rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      transition: 'all 0.15s ease'
                    }}
                    title={t('ui.reloadTheLatestResolutionAndAmendmentStateFromTheChair')}
                  >
                    <RefreshCw size={13} />
                    <span>{t('conferences.sync')}</span>
                  </button>
                </div>
              </div>

              {/* Sub-navegación interna de Enmiendas */}
              <div style={{
                display: 'flex',
                gap: '0.35rem',
                backgroundColor: 'var(--card-header-bg)',
                padding: '0.25rem',
                borderRadius: '8px',
                border: '1px solid var(--subborder-color)',
                overflowX: 'auto'
              }}>
                <button
                  type="button"
                  onClick={() => setSubTabEnmiendas('DOCUMENTO')}
                  style={{
                    flex: 1,
                    minWidth: '130px',
                    padding: '0.45rem 0.6rem',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: subTabEnmiendas === 'DOCUMENTO' ? 'var(--btn-bg)' : 'transparent',
                    color: subTabEnmiendas === 'DOCUMENTO' ? 'var(--btn-text)' : 'var(--muted-text)',
                    fontWeight: '700',
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <BookOpen size={13} />
                  <span>{t('ui.viewDocument')}</span>
                  {articulosDoc.length > 0 && (
                    <span style={{
                      fontSize: '0.65rem',
                      padding: '0.05rem 0.35rem',
                      borderRadius: '10px',
                      backgroundColor: 'var(--subborder-color)',
                      fontWeight: '800'
                    }}>
                      {articulosDoc.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setSubTabEnmiendas('ARTICULOS')}
                  style={{
                    flex: 1,
                    minWidth: '120px',
                    padding: '0.45rem 0.6rem',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: subTabEnmiendas === 'ARTICULOS' ? 'var(--btn-bg)' : 'transparent',
                    color: subTabEnmiendas === 'ARTICULOS' ? 'var(--btn-text)' : 'var(--muted-text)',
                    fontWeight: '700',
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Layers size={13} />
                  <span>{t('ui.byClause')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSubTabEnmiendas('PROPONER')}
                  style={{
                    flex: 1,
                    minWidth: '130px',
                    padding: '0.45rem 0.6rem',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: subTabEnmiendas === 'PROPONER' ? 'var(--btn-bg)' : 'transparent',
                    color: subTabEnmiendas === 'PROPONER' ? 'var(--btn-text)' : 'var(--muted-text)',
                    fontWeight: '700',
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Edit3 size={13} />
                  <span>{t('ui.draftAmendment')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSubTabEnmiendas('HISTORIAL')}
                  style={{
                    flex: 1,
                    minWidth: '130px',
                    padding: '0.45rem 0.6rem',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: subTabEnmiendas === 'HISTORIAL' ? 'var(--btn-bg)' : 'transparent',
                    color: subTabEnmiendas === 'HISTORIAL' ? 'var(--btn-text)' : 'var(--muted-text)',
                    fontWeight: '700',
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Clock size={13} />
                  <span>{t('ui.history')}{misEnmiendasEnviadas.length})</span>
                </button>
              </div>
            </div>

            {/* Notificaciones de Feedback (Copiado / Enmienda enviada) */}
            {copiadoFeedback && (
              <div style={{
                backgroundColor: 'var(--info-soft)',
                border: '1px solid var(--info-color)',
                color: 'var(--info-color)',
                borderRadius: '8px',
                padding: '0.65rem 1rem',
                fontSize: '0.8rem',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                animation: 'scaleUp 0.2s ease'
              }}>
                <CheckCheck size={16} /> {t('ui.copiedItem', { item: copiadoFeedback })}
              </div>
            )}

            {enmiendaEnviadaFeedback && (
              <div style={{
                backgroundColor: 'var(--success-soft)',
                border: '1px solid var(--success-color)',
                color: 'var(--success-color)',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                fontSize: '0.82rem',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                animation: 'scaleUp 0.2s ease'
              }}>
                <CheckCircle2 size={16} /> {t('ui.amendmentProposalSentToTheChairForReview')}
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* SUB-TAB 1: VISTA DOCUMENTO COMPLETO (LECTOR DE RESOLUCIÓN)      */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {subTabEnmiendas === 'DOCUMENTO' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {/* Buscador dentro del documento */}
                <div style={{ position: 'relative', width: '100%' }}>
                  <input
                    type="text"
                    placeholder={t('ui.searchKeywordsArticlesOrTermsInTheResolution')}
                    value={busquedaDocEnmiendas}
                    onChange={e => setBusquedaDocEnmiendas(e.target.value)}
                    style={{
                      width: '100%',
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: '8px',
                      padding: '0.6rem 0.85rem 0.6rem 2.2rem',
                      color: 'var(--text-color)',
                      fontSize: '0.82rem',
                      fontWeight: '500'
                    }}
                  />
                  <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--muted-text)' }} />
                  {busquedaDocEnmiendas && (
                    <button
                      onClick={() => setBusquedaDocEnmiendas('')}
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'transparent',
                        border: 'none',
                        color: 'var(--muted-text)',
                        cursor: 'pointer'
                      }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Hoja Formal de Resolución Diplomatica */}
                {articulosDoc.length === 0 ? (
                  <div style={{
                    padding: '3.5rem 1.5rem',
                    textAlign: 'center',
                    backgroundColor: 'var(--panel-color)',
                    borderRadius: '12px',
                    border: '1px dashed var(--subborder-color)',
                    color: 'var(--muted-text)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.75rem'
                  }}>
                    <FileText size={36} style={{ opacity: 0.3 }} />
                    <div style={{ fontWeight: '800', fontSize: '1rem', color: 'var(--text-color)' }}>
                      {t('ui.noResolutionDocument')}
                    </div>
                    <div style={{ fontSize: '0.8rem', maxWidth: '420px', lineHeight: 1.5 }}>
                      {t('ui.theChairHasNotTransmittedTheResolutionTextOrDraft')}
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                      <button
                        onClick={requestFullSync}
                        style={{
                          backgroundColor: 'var(--btn-bg)',
                          color: 'var(--btn-text)',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '0.45rem 0.9rem',
                          fontSize: '0.78rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        <RefreshCw size={13} /> {t('conferences.sync')}
                      </button>
                      <button
                        onClick={() => handlePrepararEnmiendaDeArticulo(null, 'adicion')}
                        style={{
                          backgroundColor: 'var(--success-soft)',
                          border: '1px solid var(--success-color)',
                          color: 'var(--success-color)',
                          borderRadius: '6px',
                          padding: '0.45rem 0.9rem',
                          fontSize: '0.78rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem'
                        }}
                      >
                        <Plus size={13} /> {t('ui.proposeInitialClause')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{
                    backgroundColor: 'var(--panel-color)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '12px',
                    padding: '1.5rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '1.25rem',
                  }}>
                    {/* Membrete Oficial */}
                    <div style={{
                      borderBottom: '2px solid var(--subborder-color)',
                      paddingBottom: '1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem'
                    }}>
                      <div style={{
                        fontSize: '0.7rem',
                        fontWeight: '800',
                        color: 'var(--muted-text)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.08em'
                      }}>
                        {t('ui.unitedNationsOfficialWorkingPaper')}
                      </div>
                      <div style={{ fontSize: '1.2rem', fontWeight: '900', color: 'var(--info-color)', lineHeight: 1.3 }}>
                        {tituloResolucion}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--muted-text)' }}>
                        {t('ui.committee')} <strong style={{ color: 'var(--text-color)' }}>{state.comision || state.nombreComite || t('agenda.templateGA')}</strong>
                      </div>
                    </div>

                    {/* Sección Preambular */}
                    {preambuloDoc && (
                      <div style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderLeft: '3px solid var(--accent-color)',
                        borderRadius: '0 8px 8px 0',
                        padding: '1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem'
                      }}>
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between'
                        }}>
                          <span style={{
                            fontSize: '0.72rem',
                            fontWeight: '800',
                            color: 'var(--accent-color)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em'
                          }}>
                            {t('ui.preambulatoryClauses')}
                          </span>
                          <button
                            onClick={() => handlePrepararEnmiendaDeArticulo(preambuloDoc, 'modificacion')}
                            style={{
                              backgroundColor: 'var(--accent-soft)',
                              border: '1px solid var(--accent-color)',
                              color: 'var(--accent-color)',
                              borderRadius: '5px',
                              padding: '0.2rem 0.5rem',
                              fontSize: '0.68rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.25rem'
                            }}
                          >
                            <Edit3 size={11} /> {t('ui.amendPreamble')}
                          </button>
                        </div>
                        <div style={{
                          fontSize: '0.84rem',
                          lineHeight: 1.65,
                          fontStyle: 'italic',
                          color: 'var(--text-color)',
                          whiteSpace: 'pre-wrap'
                        }}>
                          {preambuloDoc.texto}
                        </div>
                      </div>
                    )}

                    {/* Sección Cláusulas Operativas */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      <div style={{
                        fontSize: '0.74rem',
                        fontWeight: '800',
                        color: 'var(--info-color)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}>
                        <span>{t('ui.operativeClauses')}{articulosFiltradosDoc.length})</span>
                        <button
                          onClick={() => handlePrepararEnmiendaDeArticulo(null, 'adicion')}
                          style={{
                            backgroundColor: 'var(--success-soft)',
                            border: '1px solid var(--success-color)',
                            color: 'var(--success-color)',
                            borderRadius: '5px',
                            padding: '0.25rem 0.55rem',
                            fontSize: '0.7rem',
                            fontWeight: '700',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.25rem'
                          }}
                        >
                          <Plus size={12} /> {t('ui.addClause')}
                        </button>
                      </div>

                      {articulosFiltradosDoc.map(art => {
                        const enmiendasEsteArt = enmiendasGlobales.filter(e => e.articuloId === art.id);
                        const tieneEnmiendasAprobadas = enmiendasEsteArt.some(e => e.estado === 'aceptada' || e.estado === 'aprobada');
                        const tieneEnmiendasPendientes = enmiendasEsteArt.some(e => !e.estado || e.estado === 'pendiente');

                        return (
                          <div
                            key={art.id}
                            style={{
                              backgroundColor: 'var(--card-header-bg)',
                              border: `1px solid ${art.modificado || tieneEnmiendasAprobadas ? 'var(--success-color)' : 'var(--subborder-color)'}`,
                              borderRadius: '8px',
                              padding: '0.9rem',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.5rem',
                              position: 'relative',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            {/* Cabecera de la Cláusula */}
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                <span style={{
                                  fontSize: '0.75rem',
                                  fontWeight: '800',
                                  backgroundColor: 'var(--info-soft)',
                                  color: 'var(--info-color)',
                                  padding: '0.15rem 0.5rem',
                                  borderRadius: '4px'
                                }}>
                                  {art.prefijo || t('ui.article3', { v0: art.numero })}
                                </span>

                                {(art.modificado || tieneEnmiendasAprobadas) && (
                                  <span style={{
                                    fontSize: '0.65rem',
                                    fontWeight: '800',
                                    backgroundColor: 'var(--success-soft)',
                                    color: 'var(--success-color)',
                                    padding: '0.1rem 0.4rem',
                                    borderRadius: '4px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}>
                                    <CheckCircle2 size={10} /> {t('ui.amended')}
                                  </span>
                                )}

                                {tieneEnmiendasPendientes && (
                                  <span style={{
                                    fontSize: '0.65rem',
                                    fontWeight: '800',
                                    backgroundColor: 'var(--warning-soft)',
                                    color: 'var(--warning-color)',
                                    padding: '0.1rem 0.4rem',
                                    borderRadius: '4px'
                                  }}>
                                    {t('ui.amendmentUnderDebate')}
                                  </span>
                                )}
                              </div>

                              {/* Barra de Acciones Directas de la Cláusula */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                <button
                                  onClick={() => handleCopiarTexto(`${art.prefijo ? art.prefijo + ' ' : ''}${art.texto}`, art.prefijo || i18n.t('ui.clause'))}
                                  style={{
                                    background: 'transparent',
                                    border: '1px solid var(--subborder-color)',
                                    color: 'var(--muted-text)',
                                    borderRadius: '4px',
                                    padding: '0.2rem 0.45rem',
                                    fontSize: '0.68rem',
                                    fontWeight: '600',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.2rem'
                                  }}
                                  title={t('ui.copyThisClauseSText')}
                                >
                                  <Copy size={11} /> {t('ui.copy')}
                                </button>

                                <button
                                  onClick={() => handlePrepararEnmiendaDeArticulo(art, 'modificacion')}
                                  style={{
                                    backgroundColor: 'var(--info-soft)',
                                    border: '1px solid var(--info-color)',
                                    color: 'var(--info-color)',
                                    borderRadius: '4px',
                                    padding: '0.2rem 0.5rem',
                                    fontSize: '0.7rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.25rem'
                                  }}
                                  title={t('ui.proposeAModificationToThisClause')}
                                >
                                  <Edit3 size={11} /> {t('ui.amend')}
                                </button>

                                <button
                                  onClick={() => handlePrepararEnmiendaDeArticulo(art, 'supresion')}
                                  style={{
                                    backgroundColor: 'var(--danger-soft)',
                                    border: '1px solid var(--danger-color)',
                                    color: 'var(--danger-color)',
                                    borderRadius: '4px',
                                    padding: '0.2rem 0.45rem',
                                    fontSize: '0.7rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.2rem'
                                  }}
                                  title={t('ui.proposeDeletingThisClause')}
                                >
                                  <FileMinus size={11} /> {t('ui.delete')}
                                </button>
                              </div>
                            </div>

                            {/* Contenido de la Cláusula */}
                            <div style={{
                              fontSize: '0.85rem',
                              lineHeight: 1.6,
                              color: 'var(--text-color)',
                              whiteSpace: 'pre-wrap',
                              userSelect: 'text'
                            }}>
                              {art.texto}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* SUB-TAB 2: VISTA POR CLÁUSULAS (DESGLOSE EN TARJETAS)           */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {subTabEnmiendas === 'ARTICULOS' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                  backgroundColor: 'var(--card-header-bg)',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '8px',
                  border: '1px solid var(--subborder-color)'
                }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Filter size={13} color="var(--muted-text)" />
                    <span>{t('ui.clauseFilter')}</span>
                  </div>

                  <select
                    value={filtroEstadoEnmiendas}
                    onChange={e => setFiltroEstadoEnmiendas(e.target.value)}
                    style={{
                      backgroundColor: 'var(--panel-color)',
                      border: '1px solid var(--subborder-color)',
                      color: 'var(--text-color)',
                      borderRadius: '6px',
                      padding: '0.25rem 0.5rem',
                      fontSize: '0.74rem',
                      fontWeight: '600'
                    }}
                  >
                    <option value="todos">{t('ui.allClauses')}{articulosOperativosDoc.length})</option>
                    <option value="modificadas">{t('ui.amendedOnly')}</option>
                    <option value="con_enmiendas">{t('ui.withAmendmentsInSession')}</option>
                  </select>

                  <button
                    onClick={() => handlePrepararEnmiendaDeArticulo(null, 'adicion')}
                    style={{
                      backgroundColor: 'var(--success-soft)',
                      border: '1px solid var(--success-color)',
                      color: 'var(--success-color)',
                      borderRadius: '6px',
                      padding: '0.3rem 0.65rem',
                      fontSize: '0.74rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.25rem'
                    }}
                  >
                    <Plus size={13} /> {t('ui.proposeNewClause')}
                  </button>
                </div>

                {articulosOperativosDoc.map(art => {
                  const enmiendasArt = enmiendasGlobales.filter(e => e.articuloId === art.id);
                  if (filtroEstadoEnmiendas === 'modificadas' && !art.modificado) return null;
                  if (filtroEstadoEnmiendas === 'con_enmiendas' && enmiendasArt.length === 0) return null;

                  return (
                    <div
                      key={art.id}
                      style={{
                        backgroundColor: 'var(--panel-color)',
                        border: '1px solid var(--border-color)',
                        borderRadius: '10px',
                        padding: '1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.65rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{
                            fontSize: '0.8rem',
                            fontWeight: '800',
                            color: 'var(--info-color)'
                          }}>
                            {art.prefijo || t('ui.article3', { v0: art.numero })}
                          </span>
                          {art.modificado && (
                            <span style={{
                              fontSize: '0.65rem',
                              fontWeight: '800',
                              backgroundColor: 'var(--success-soft)',
                              color: 'var(--success-color)',
                              padding: '0.1rem 0.4rem',
                              borderRadius: '4px'
                            }}>
                              {t('ui.modified2')}
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '0.3rem' }}>
                          <button
                            onClick={() => handlePrepararEnmiendaDeArticulo(art, 'modificacion')}
                            style={{
                              backgroundColor: 'var(--info-soft)',
                              border: '1px solid var(--info-color)',
                              color: 'var(--info-color)',
                              borderRadius: '5px',
                              padding: '0.25rem 0.55rem',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.25rem'
                            }}
                          >
                            <Edit3 size={11} /> {t('ui.modify')}
                          </button>
                          <button
                            onClick={() => handlePrepararEnmiendaDeArticulo(art, 'supresion')}
                            style={{
                              backgroundColor: 'var(--danger-soft)',
                              border: '1px solid var(--danger-color)',
                              color: 'var(--danger-color)',
                              borderRadius: '5px',
                              padding: '0.25rem 0.55rem',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.25rem'
                            }}
                          >
                            <FileMinus size={11} /> {t('ui.delete')}
                          </button>
                        </div>
                      </div>

                      <div style={{
                        fontSize: '0.85rem',
                        lineHeight: 1.5,
                        backgroundColor: 'var(--card-header-bg)',
                        padding: '0.75rem',
                        borderRadius: '6px',
                        border: '1px solid var(--subborder-color)'
                      }}>
                        {art.texto}
                      </div>

                      {/* Enmiendas de la sesión asociadas a este artículo */}
                      {enmiendasArt.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.2rem' }}>
                          <div style={{ fontSize: '0.7rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                            {t('ui.registeredAmendments')}{enmiendasArt.length})
                          </div>
                          {enmiendasArt.map(e => (
                            <div
                              key={e.id}
                              style={{
                                backgroundColor: 'var(--card-header-bg)',
                                border: `1px solid ${e.estado === 'aceptada' ? 'var(--success-color)' : e.estado === 'rechazada' ? 'var(--danger-soft)' : 'var(--subborder-color)'}`,
                                borderRadius: '6px',
                                padding: '0.5rem 0.65rem',
                                fontSize: '0.75rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.2rem'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <span style={{ fontWeight: '800', color: 'var(--info-color)' }}>
                                  {e.tipo?.toUpperCase()} {t('ui.by')} {e.paisProponente}
                                </span>
                                <span style={{
                                  fontSize: '0.65rem',
                                  fontWeight: '800',
                                  padding: '0.1rem 0.35rem',
                                  borderRadius: '4px',
                                  backgroundColor: e.estado === 'aceptada' ? 'var(--success-soft)' : e.estado === 'rechazada' ? 'var(--danger-soft)' : 'var(--warning-soft)',
                                  color: e.estado === 'aceptada' ? 'var(--success-color)' : e.estado === 'rechazada' ? 'var(--danger-color)' : 'var(--warning-color)'
                                }}>
                                  {e.estado?.toUpperCase() || t('ui.inDebate')}
                                </span>
                              </div>
                              {e.textoPropuesto && (
                                <div style={{ color: 'var(--success-color)', fontSize: '0.75rem' }}>
                                  + {e.textoPropuesto}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* SUB-TAB 3: REDACTAR Y PROPONER ENMIENDA (COMPOSER CON DIFF)     */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {subTabEnmiendas === 'PROPONER' && (
              <form onSubmit={handleEnviarEnmiendaDelegado} style={{
                backgroundColor: 'var(--panel-color)',
                border: '1px solid var(--border-color)',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <Edit3 size={18} color="var(--info-color)" />
                    <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '800' }}>
                      {t('ui.draftAmendmentProposal')}
                    </h3>
                  </div>
                  <span style={{
                    fontSize: '0.7rem',
                    fontWeight: '800',
                    backgroundColor: 'var(--info-soft)',
                    color: 'var(--info-color)',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '5px'
                  }}>
                    {t('ui.proponent')} {clientCountry || t('history.delegation')}
                  </span>
                </div>

                <div style={{ fontSize: '0.76rem', color: 'var(--muted-text)', lineHeight: 1.4 }}>
                  {t('ui.writeYourFormalAmendmentProposalItWillBeSentInstantly')}
                </div>

                <div>
                  <label htmlFor="delegado-clausula-enmienda" style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--muted-text)' }}>
                    {t('ui.clauseToAmend')}
                  </label>
                  <select
                    id="delegado-clausula-enmienda"
                    value={articuloEnmienda?.id ?? ''}
                    onChange={e => {
                      setArtIdDel(e.target.value);
                      setBorradorDel(null);
                    }}
                    style={{
                      width: '100%',
                      marginTop: '0.35rem',
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: '8px',
                      padding: '0.65rem',
                      color: 'var(--text-color)',
                      fontSize: '0.82rem',
                      fontWeight: '600'
                    }}
                  >
                    <option value="">{t('ui.addAsNewClauseAtTheEndGeneral')}</option>
                    {articulosDoc.map(art => (
                      <option key={art.id} value={art.id}>
                        {art.prefijo || t('ui.article3', { v0: art.numero })} - {art.texto?.substring(0, 50)}...
                      </option>
                    ))}
                  </select>
                </div>

                <SeleccionEnmienda
                  key={articuloEnmienda?.id ?? ''}
                  articulo={articuloEnmienda}
                  borrador={borradorDel}
                  onChange={setBorradorDel}
                />

                {/* 6. Motivación / Justificación */}
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                    {t('ui.diplomaticMotivationJustificationOptional')}
                  </label>
                  <input
                    type="text"
                    placeholder={t('ui.eGPromotesTechnologyTransferAndMultilateralSafeguards')}
                    value={justificacionDel}
                    onChange={e => setJustificacionDel(e.target.value)}
                    style={{
                      width: '100%',
                      marginTop: '0.35rem',
                      backgroundColor: 'var(--card-header-bg)',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: '8px',
                      padding: '0.6rem 0.75rem',
                      color: 'var(--text-color)',
                      fontSize: '0.82rem'
                    }}
                  />
                </div>

                {!enmiendaDelLista && <p className="live-help" role="status">{t('ui.missingAmendment')}</p>}
                <button
                  type="submit"
                  disabled={!enmiendaDelLista}
                  style={{
                    backgroundColor: 'var(--btn-bg)',
                    color: 'var(--btn-text)',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.75rem',
                    fontWeight: '800',
                    fontSize: '0.85rem',
                    cursor: (!enmiendaDelLista) ? 'not-allowed' : 'pointer',
                    opacity: (!enmiendaDelLista) ? 0.5 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    marginTop: '0.25rem',
                  }}
                >
                  <Send size={15} /> {t('ui.sendProposalToTheChair')}
                </button>
              </form>
            )}

            {/* ═══════════════════════════════════════════════════════════════ */}
            {/* SUB-TAB 4: HISTORIAL DE PROPUESTAS Y ENMIENDAS DE LA SESIÓN     */}
            {/* ═══════════════════════════════════════════════════════════════ */}
            {subTabEnmiendas === 'HISTORIAL' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* 1. Propuestas de este Delegado */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span>{t('ui.yourSubmittedProposals')}{misEnmiendasEnviadas.length})</span>
                    {misEnmiendasEnviadas.length > 0 && (
                      <button
                        onClick={() => setMisEnmiendasEnviadas([])}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--muted-text)',
                          fontSize: '0.68rem',
                          cursor: 'pointer'
                        }}
                      >
                        {t('ui.clearMyHistory')}
                      </button>
                    )}
                  </div>

                  {misEnmiendasEnviadas.length === 0 ? (
                    <div style={{
                      padding: '1.75rem 1rem',
                      textAlign: 'center',
                      backgroundColor: 'var(--panel-color)',
                      borderRadius: '8px',
                      border: '1px dashed var(--subborder-color)',
                      color: 'var(--muted-text)',
                      fontSize: '0.78rem'
                    }}>
                      {t('ui.youHaveNotProposedAnyAmendmentsDuringThisSessionYet')}
                    </div>
                  ) : (
                    misEnmiendasEnviadas.map(prop => (
                      <div
                        key={prop.id}
                        style={{
                          backgroundColor: 'var(--panel-color)',
                          border: '1px solid var(--border-color)',
                          borderRadius: '8px',
                          padding: '0.85rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.4rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{
                            fontSize: '0.75rem',
                            fontWeight: '800',
                            color: prop.tipo === 'supresion' ? 'var(--danger-color)' : prop.tipo === 'adicion' ? 'var(--success-color)' : 'var(--info-color)'
                          }}>
                            {prop.tipo?.toUpperCase()} · {prop.articuloNumero}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span style={{
                              fontSize: '0.65rem',
                              fontWeight: '700',
                              backgroundColor: 'var(--info-soft)',
                              color: 'var(--info-color)',
                              padding: '0.1rem 0.4rem',
                              borderRadius: '4px'
                            }}>
                              {t('ui.sentToTheChair')}
                            </span>
                            <button
                              onClick={() => handleEliminarPropuestaEnviada(prop.id)}
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: 'var(--muted-text)',
                                cursor: 'pointer',
                                padding: '2px'
                              }}
                              title={t('ui.removeFromMyList')}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        {prop.textoOriginal && (
                          <div style={{ fontSize: '0.75rem', textDecoration: 'line-through', color: 'var(--danger-color)' }}>
                            {prop.textoOriginal}
                          </div>
                        )}

                        {prop.textoPropuesto && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--success-color)', fontWeight: '700' }}>
                            + {prop.textoPropuesto}
                          </div>
                        )}

                        {prop.justificacion && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', fontStyle: 'italic' }}>
                            {t('ui.reason')} {prop.justificacion}
                          </div>
                        )}

                        <div style={{ fontSize: '0.65rem', color: 'var(--muted-text)' }}>
                          {new Date(prop.timestamp || Date.now()).toLocaleTimeString()}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* 2. Enmiendas Oficiales de la Sesión */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                    {t('ui.amendmentsRegisteredInTheSession')}{enmiendasGlobales.length})
                  </div>

                  {enmiendasGlobales.length === 0 ? (
                    <div style={{
                      padding: '1.75rem 1rem',
                      textAlign: 'center',
                      backgroundColor: 'var(--panel-color)',
                      borderRadius: '8px',
                      border: '1px dashed var(--subborder-color)',
                      color: 'var(--muted-text)',
                      fontSize: '0.78rem'
                    }}>
                      {t('ui.theChairHasNotIntroducedAnyFormalAmendmentsForDebate')}
                    </div>
                  ) : (
                    enmiendasGlobales.map(e => (
                      <div
                        key={e.id}
                        style={{
                          backgroundColor: 'var(--panel-color)',
                          border: `1px solid ${e.estado === 'aceptada' ? 'var(--success-color)' : e.estado === 'rechazada' ? 'var(--danger-soft)' : 'var(--border-color)'}`,
                          borderRadius: '8px',
                          padding: '0.85rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.35rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '0.76rem', fontWeight: '800', color: 'var(--text-color)' }}>
                            {e.tipo?.toUpperCase()} {t('ui.on')} {e.articuloNumero || t('ui.article4')}
                          </span>
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: '800',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                            backgroundColor: e.estado === 'aceptada' ? 'var(--success-soft)' : e.estado === 'rechazada' ? 'var(--danger-soft)' : 'var(--warning-soft)',
                            color: e.estado === 'aceptada' ? 'var(--success-color)' : e.estado === 'rechazada' ? 'var(--danger-color)' : 'var(--warning-color)'
                          }}>
                            {e.estado?.toUpperCase() || t('ui.inDebate')}
                          </span>
                        </div>

                        <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>
                          {t('ui.proponent')} <strong style={{ color: 'var(--info-color)' }}>{e.paisProponente || t('history.delegation')}</strong>
                        </div>

                        {e.textoOriginal && (
                          <div style={{ fontSize: '0.75rem', textDecoration: 'line-through', color: 'var(--danger-color)' }}>
                            {e.textoOriginal}
                          </div>
                        )}

                        {e.textoPropuesto && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--success-color)', fontWeight: '700' }}>
                            + {e.textoPropuesto}
                          </div>
                        )}

                        {e.justificacion && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', fontStyle: 'italic' }}>
                            {e.justificacion}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════
            PESTAÑA DEDICADA: AVISOS IMPORTANTES (SALA & CONFERENCIA)
           ══════════════════════════════════════════════════════════════ */}
        {/* Guía de estudio, documento de posición propio y resoluciones del comité */}
        {activeTab === 'DOCUMENTOS' && (
          <DocumentosComite
            comiteId={(localStorage.getItem('openmun_current_comite_id') || roomId || '').toLowerCase()}
            conferenciaId={localStorage.getItem('openmun_current_conf_id')}
            rol="delegate"
            pais={clientCountry || null}
          />
        )}

        {activeTab === 'CRISIS' && (
          <section aria-labelledby="crisis-delegate-head" style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxWidth: '780px', width: '100%', margin: '0 auto' }}>
            <h2 id="crisis-delegate-head" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 650 }}>{t('crisisRoom.delegate.title')}</h2>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--muted-text)' }}>{t('crisisRoom.delegate.intro')}</p>
            <DelegateCrisisPanel />
          </section>
        )}

        {activeTab === 'AVISOS' && (
          <MensajeriaConferencia
            currentRole="delegate"
            conferenciaId={confIdAvisos}
            currentComiteId={comiteIdAvisos}
            currentComiteNombre={state.comision || state.nombreComite || null}
            readOnly={true}
            layout="split"
            showHeader={true}
          />
        )}
      </main>

      <FormularioMocion abierta={pedirMocionOpen} onCerrar={() => setPedirMocionOpen(false)} pais={clientCountry} onPedir={requestSpeaking} />
      <FormularioPunto abierta={pedirPuntoOpen} onCerrar={() => setPedirPuntoOpen(false)} pais={clientCountry} onPedir={requestSpeaking} />
    </div>
  );
};

export default DelegateView;
