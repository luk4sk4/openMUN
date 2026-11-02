import React, { useState, useMemo, useEffect } from 'react';
import {
  Radio,
  Send,
  Mic,
  Clock,
  MessageSquare,
  FileText,
  LogOut,
  CheckCircle,
  AlertTriangle,
  ShieldCheck,
  Layers,
  Sparkles,
  Inbox,
  PenTool,
  HelpCircle,
  Vote,
  Zap,
  CheckCircle2,
  Lock,
  X,
  Check,
  AlertCircle,
  Eye,
  EyeOff,
  Sun,
  Moon,
  Search,
  Globe,
  RefreshCw,
  UserCheck,
  UserX,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Megaphone,
  Bell,
  Copy,
  Download,
  BookOpen,
  Filter,
  Edit3,
  Plus,
  FilePlus,
  FileMinus,
  FileSignature,
  ArrowRight,
  CheckCheck,
  Trash2,
  Users,
  RotateCcw,
  Hourglass,
  BarChart2
} from 'lucide-react';
import CountryFlag from '../common/CountryFlag';
import { useTranslation } from 'react-i18next';
import { getFlagEmoji } from '../../utils/flags';
import { useP2P } from '../../context/P2PContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import OpenMunLogo from '../common/OpenMunLogo';
import LanguageSelector from '../common/LanguageSelector';
import ConferenceBanner from '../common/ConferenceBanner';
import MensajeriaComite from '../messaging/MensajeriaComite';
import MensajeriaConferencia from '../messaging/MensajeriaConferencia';
import { ignorarAviso, obtenerAvisosIgnorados, puedeBorrarAviso } from '../../utils/announcementHelpers';

import { parsearResolucion } from '../../utils/resolutionUtils';

// Parser inteligente de resolución para la vista de delegado (utiliza el motor unificado de resolutionUtils)
const parsearResolucionTexto = parsearResolucion;


const DelegateView = ({ isLight: propIsLight, onExit }) => {
  const { t } = useTranslation();
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);

  const {
    clientCountry,
    roomId,
    connectionStatus,
    notes,
    sendNote,
    requestSpeaking,
    remoteSessionState,
    roomSettings,
    castVote,
    submitAmendment,
    leaveRoom,
    selectCountry,
    resetCountrySelection,
    connectedPeers,
    requestFullSync,
    announcements = [],
    deleteAnnouncement
  } = useP2P();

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
  const [avisosExpanded, setAvisosExpanded] = useState(true);
  const [filtroCategoriaAviso, setFiltroCategoriaAviso] = useState('todos');
  const [destinatario, setDestinatario] = useState('CHAIR');
  const [textoNota, setTextoNota] = useState('');
  const [tipoNota, setTipoNota] = useState('general'); // 'general' | 'urgente' | 'pregunta'

  const [descartadosAnnouncements, setDescartadosAnnouncements] = useState(() => obtenerAvisosIgnorados());

  useEffect(() => {
    const handleIgnorado = (e) => {
      if (e.detail?.id) {
        setDescartadosAnnouncements(prev => [...new Set([...prev, String(e.detail.id)])]);
      }
    };
    const handleRestaurado = (e) => {
      if (e.detail?.id) {
        setDescartadosAnnouncements(prev => prev.filter(id => String(id) !== String(e.detail.id)));
      }
    };
    window.addEventListener('openmun_aviso_ignorado', handleIgnorado);
    window.addEventListener('openmun_aviso_restaurado', handleRestaurado);
    return () => {
      window.removeEventListener('openmun_aviso_ignorado', handleIgnorado);
      window.removeEventListener('openmun_aviso_restaurado', handleRestaurado);
    };
  }, []);

  const visibleAnnouncements = useMemo(() => {
    return (announcements || []).filter(ann => !descartadosAnnouncements.map(String).includes(String(ann.id)));
  }, [announcements, descartadosAnnouncements]);

  const handleIgnorarAnnouncement = (id) => {
    ignorarAviso(id);
    setDescartadosAnnouncements(prev => [...new Set([...prev, String(id)])]);
  };

  const getPriorityBadge = (priority) => {
    switch (priority) {
      case 'urgente':
        return { bg: 'rgba(161, 60, 50, 0.18)', border: 'rgba(161, 60, 50, 0.4)', text: '#A13C32', label: 'URGENTE' };
      case 'logistica':
        return { bg: 'color-mix(in srgb, var(--btn-bg) 18.0%, transparent)', border: 'color-mix(in srgb, var(--btn-bg) 40.0%, transparent)', text: 'var(--btn-bg)', label: 'LOGÍSTICA' };
      case 'receso':
        return { bg: 'rgba(96, 115, 77, 0.18)', border: 'rgba(96, 115, 77, 0.4)', text: '#60734D', label: 'RECESO' };
      case 'documento':
        return { bg: 'color-mix(in srgb, var(--accent-color) 18.0%, transparent)', border: 'color-mix(in srgb, var(--accent-color) 40.0%, transparent)', text: 'var(--accent-color)', label: 'DOCUMENTACIÓN' };
      case 'general':
      default:
        return { bg: 'rgba(157, 114, 54, 0.18)', border: 'rgba(157, 114, 54, 0.4)', text: '#9D7236', label: 'GENERAL' };
    }
  };

  // Estados para Mociones de Debate (alineado con PizarraMociones)
  const [pedirMocionOpen, setPedirMocionOpen] = useState(false);
  const [tipoMocion, setTipoMocion] = useState('Caucus Moderado');
  const [varianteConsultaMocion, setVarianteConsultaMocion] = useState('Estándar');
  const [posicionProponenteMocion, setPosicionProponenteMocion] = useState('Primero');
  const [temaMocion, setTemaMocion] = useState('');
  const [tiempoTotalMinMocion, setTiempoTotalMinMocion] = useState(10);
  const [tiempoOradorSegMocion, setTiempoOradorSegMocion] = useState(45);
  const [solicitudMocionHecha, setSolicitudMocionHecha] = useState(false);

  // Estados para Puntos Parlamentarios & POI
  const [pedirPuntoOpen, setPedirPuntoOpen] = useState(false);
  const [tipoPunto, setTipoPunto] = useState('Punto de Información (POI)');
  const [motivoPunto, setMotivoPunto] = useState('');
  const [solicitudPuntoHecha, setSolicitudPuntoHecha] = useState(false);

  const [solicitudGSLHecha, setSolicitudGSLHecha] = useState(false);
  const [solicitudCaucusHecha, setSolicitudCaucusHecha] = useState(false);
  const [subTabNotas, setSubTabNotas] = useState('BUZON'); // 'BUZON' | 'REDACTAR'
  const [miVotoEmitido, setMiVotoEmitido] = useState(null);

  // Estados de Enmiendas de Delegados y Visor de Resolución
  const [subTabEnmiendas, setSubTabEnmiendas] = useState('DOCUMENTO'); // 'DOCUMENTO' | 'ARTICULOS' | 'PROPONER' | 'HISTORIAL'
  const [busquedaDocEnmiendas, setBusquedaDocEnmiendas] = useState('');
  const [filtroEstadoEnmiendas, setFiltroEstadoEnmiendas] = useState('todos'); // 'todos' | 'pendiente' | 'aceptada' | 'rechazada'
  const [copiadoFeedback, setCopiadoFeedback] = useState(null);
  const [articuloExpandidoMap, setArticuloExpandidoMap] = useState({});

  const [tipoEnmiendaDel, setTipoEnmiendaDel] = useState('modificacion');
  const [artIdDel, setArtIdDel] = useState('');
  const [textoOriginalDel, setTextoOriginalDel] = useState('');
  const [textoPropuestoDel, setTextoPropuestoDel] = useState('');
  const [justificacionDel, setJustificacionDel] = useState('');
  const [enmiendaEnviadaFeedback, setEnmiendaEnviadaFeedback] = useState(false);
  const [misEnmiendasEnviadas, setMisEnmiendasEnviadas] = useState([]);

  // Si cambia el roomId de la sesión, limpiar estados y selecciones locales del delegado
  useEffect(() => {
    setMiVotoEmitido(null);
    setSolicitudGSLHecha(false);
    setSolicitudCaucusHecha(false);
    setSolicitudMocionHecha(false);
    setSolicitudPuntoHecha(false);
    setMisEnmiendasEnviadas([]);
  }, [roomId]);

  // Estado sincronizado desde el Chair
  const state = remoteSessionState || {};
  const settings = roomSettings || {};
  const oradoresCola = state.oradoresCola || [];
  const oradoresCaucus = state.oradoresCaucus || [];
  const votacionSesion = state.votacionSesion || {};

  // Resolución y Cláusulas estructuradas
  const resolucionData = state.enmiendasSesion || {};
  const rawArticulos = resolucionData.articulos || [];
  const rawTexto = resolucionData.textoResolucion || resolucionData.texto || '';
  const tituloResolucion = resolucionData.tituloProyecto || resolucionData.titulo || 'Proyecto de Resolución';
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

  const estaEnGSL = oradoresCola.some(o => (typeof o === 'string' ? o : o.nombre)?.toLowerCase() === clientCountry?.toLowerCase());
  const estaEnCaucus = oradoresCaucus.some(o => (typeof o === 'string' ? o : o.nombre)?.toLowerCase() === clientCountry?.toLowerCase());
  const paisesDisponibles = state.paises || [];

  const miPaisObj = useMemo(() => {
    if (!clientCountry) return null;
    return (paisesDisponibles || []).find(p => (typeof p === 'string' ? p : p.nombre)?.toLowerCase() === clientCountry.toLowerCase());
  }, [paisesDisponibles, clientCountry]);

  // Voto registrado en la sesión
  const miVotoRegistrado = useMemo(() => {
    const targetKey = miPaisObj?.id || clientCountry;
    return votacionSesion?.votos?.[targetKey] || (clientCountry ? votacionSesion?.votos?.[clientCountry] : null) || miVotoEmitido || null;
  }, [votacionSesion, miPaisObj, clientCountry, miVotoEmitido]);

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
    return listaPaisesNormalizada.filter(p => p.nombre.toLowerCase().includes(query));
  }, [listaPaisesNormalizada, busquedaPais]);

  const handleConfirmCountrySelection = async (countryName) => {
    const finalName = (countryName || paisPersonalizadoInput || paisSeleccionadoTemp || '').trim();
    if (!finalName) {
      setCountrySelectError('Por favor selecciona o introduce el nombre de tu país');
      return;
    }

    setIsSubmittingCountry(true);
    setCountrySelectError(null);
    try {
      const res = await selectCountry(finalName);
      if (!res.success) {
        setCountrySelectError(res.message || 'No se pudo seleccionar este país');
      }
    } catch (err) {
      setCountrySelectError(err.message || 'Error de conexión');
    } finally {
      setIsSubmittingCountry(false);
    }
  };

  // Manejador de Solicitud de Turno GSL
  const handlePedirGSL = () => {
    if (settings.speakerRequestMode === 'disabled') return;
    requestSpeaking('GSL', { country: clientCountry });
    setSolicitudGSLHecha(true);
    setTimeout(() => setSolicitudGSLHecha(false), 4000);
  };

  // Manejador de Solicitud de Turno Caucus
  const handlePedirCaucus = () => {
    if (settings.caucusRequestMode === 'disabled') return;
    requestSpeaking('CAUCUS', { country: clientCountry });
    setSolicitudCaucusHecha(true);
    setTimeout(() => setSolicitudCaucusHecha(false), 4000);
  };

  const presetsTotalMinMocion = [5, 10, 12, 15, 20];
  const presetsOradorSegMocion = [30, 45, 60, 90, 120];

  const esModeradoMocion = tipoMocion === 'Caucus Moderado';
  const esConsultaMocion = tipoMocion === 'Consulta General';
  const esNoModeradoMocion = tipoMocion === 'Caucus No Moderado';
  const esTourMocion = tipoMocion === 'Tour de Table';

  const intervencionesEstimadasMocion = useMemo(() => {
    if (!esModeradoMocion || !tiempoOradorSegMocion || tiempoOradorSegMocion <= 0) return 0;
    return Math.floor((Number(tiempoTotalMinMocion) * 60) / Number(tiempoOradorSegMocion));
  }, [esModeradoMocion, tiempoTotalMinMocion, tiempoOradorSegMocion]);

  const tiposMocionConfig = [
    {
      id: 'Caucus Moderado',
      nombre: 'Caucus Moderado',
      subtitulo: 'Oradores cronometrados por turnos',
      icon: Mic,
      color: 'var(--info-text)',
      activeBg: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
      activeBorder: 'var(--btn-bg)',
      textColor: 'var(--info-text)'
    },
    {
      id: 'Caucus No Moderado',
      nombre: 'Caucus No Moderado',
      subtitulo: 'Negociación y redacción libre',
      icon: Users,
      color: 'var(--purple-text)',
      activeBg: 'color-mix(in srgb, var(--accent-color) 15.0%, transparent)',
      activeBorder: 'var(--accent-color)',
      textColor: 'var(--purple-text)'
    },
    {
      id: 'Consulta General',
      nombre: 'Consulta General',
      subtitulo: 'Diálogo abierto o ping-pong temático',
      icon: MessageSquare,
      color: 'var(--success-text)',
      activeBg: 'rgba(96, 115, 77, 0.15)',
      activeBorder: '#60734D',
      textColor: 'var(--success-text)'
    },
    {
      id: 'Tour de Table',
      nombre: 'Tour de Table',
      subtitulo: 'Intervención de todas las delegaciones',
      icon: RotateCcw,
      color: 'var(--warning-text)',
      activeBg: 'rgba(157, 114, 54, 0.15)',
      activeBorder: '#9D7236',
      textColor: 'var(--warning-text)'
    }
  ];

  const handleEnviarMocion = (e) => {
    e.preventDefault();
    if (!settings.allowMotions) return;
    if (!clientCountry || !temaMocion.trim()) return;

    let totalSeg = Number(tiempoTotalMinMocion) * 60;
    let oradorSeg = Number(tiempoOradorSegMocion);
    if (tipoMocion === 'Caucus No Moderado' || tipoMocion === 'Consulta General') {
      oradorSeg = 0;
    } else if (tipoMocion === 'Tour de Table') {
      totalSeg = 0;
    }

    requestSpeaking('MOTION', {
      country: clientCountry,
      tipo: tipoMocion === 'Consulta General' ? `Consulta General (${varianteConsultaMocion})` : tipoMocion,
      varianteConsulta: tipoMocion === 'Consulta General' ? varianteConsultaMocion : '',
      posicionProponente: posicionProponenteMocion,
      tema: temaMocion.trim(),
      tiempoTotal: totalSeg,
      tiempoOrador: oradorSeg
    });
    setPedirMocionOpen(false);
    setTemaMocion('');
    setSolicitudMocionHecha(true);
    setTimeout(() => setSolicitudMocionHecha(false), 5000);
  };

  const handleEnviarPunto = (e) => {
    e.preventDefault();
    requestSpeaking('POINT', {
      country: clientCountry,
      tipo: tipoPunto,
      tema: motivoPunto.trim() || tipoPunto,
      urgente: true
    });
    setPedirPuntoOpen(false);
    setMotivoPunto('');
    setSolicitudPuntoHecha(true);
    setTimeout(() => setSolicitudPuntoHecha(false), 5000);
  };



  const handleEmitirVoto = (opcion) => {
    castVote(opcion);
    setMiVotoEmitido(opcion);
  };

  const handlePrepararEnmiendaDeArticulo = (art, tipo = 'modificacion') => {
    setTipoEnmiendaDel(tipo);
    if (art) {
      setArtIdDel(art.id);
      if (tipo === 'modificacion' || tipo === 'supresion') {
        setTextoOriginalDel(art.texto || '');
        setTextoPropuestoDel(tipo === 'modificacion' ? (art.texto || '') : '');
      } else {
        setTextoOriginalDel('');
        setTextoPropuestoDel('');
      }
    } else {
      setArtIdDel('');
      setTextoOriginalDel('');
      setTextoPropuestoDel('');
    }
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

  const handleEnviarEnmiendaDelegado = (e) => {
    e.preventDefault();
    if (!textoPropuestoDel.trim() && tipoEnmiendaDel !== 'supresion') return;

    const artObj = articulosDoc.find(a => a.id === artIdDel);
    const artNum = artObj ? (artObj.prefijo || `Artículo ${artObj.numero}`) : 'Nuevo Artículo';

    const nuevaPropuesta = {
      id: `prop_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      tipo: tipoEnmiendaDel,
      articuloId: artIdDel || null,
      articuloNumero: artNum,
      paisProponente: clientCountry || 'Delegación',
      textoOriginal: textoOriginalDel.trim(),
      textoPropuesto: textoPropuestoDel.trim(),
      justificacion: justificacionDel.trim(),
      timestamp: Date.now()
    };

    if (submitAmendment) {
      submitAmendment(nuevaPropuesta);
    }

    setMisEnmiendasEnviadas(prev => [nuevaPropuesta, ...prev]);
    setEnmiendaEnviadaFeedback(true);
    setTextoPropuestoDel('');
    setTextoOriginalDel('');
    setJustificacionDel('');
    setTimeout(() => setEnmiendaEnviadaFeedback(false), 5000);
  };

  // Filtrar notas que pertenecen a este país
  const misNotas = notes.filter(n =>
    n.from?.toLowerCase() === clientCountry?.toLowerCase() ||
    n.to?.toLowerCase() === clientCountry?.toLowerCase() ||
    n.to?.toUpperCase() === 'TODOS'
  );

  // Si aún no ha seleccionado su país / delegación oficial de la sesión
  if (!clientCountry) {
    return (
      <div style={{
        minHeight: '100vh',
        backgroundColor: 'var(--bg-color)',
        color: 'var(--text-color)',
        fontFamily: 'var(--font-family, Inter, system-ui, sans-serif)',
        display: 'flex',
        flexDirection: 'column'
      }}>
        <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />

        {/* Header Superior */}
        <header className="openmun-topbar" style={{
          padding: '0.85rem 1.5rem',
          backgroundColor: 'var(--header-bg)',
          borderBottom: '1px solid var(--subborder-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          position: 'sticky',
          top: 0,
          zIndex: 100
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
            <OpenMunLogo height={32} isLight={isLight} />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="openmun-topbar-title" style={{ fontWeight: '800', fontSize: '1.05rem', letterSpacing: '-0.01em' }}>
                  {state.comision || state.nombreComite || 'Sesión en Vivo'}
                </span>
                <span style={{
                  fontSize: '0.7rem',
                  fontWeight: '700',
                  backgroundColor: 'rgba(96, 115, 77, 0.15)',
                  color: 'var(--success-text)',
                  padding: '0.15rem 0.5rem',
                  borderRadius: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#60734D' }} />
                  Sala {roomId}
                </span>
              </div>
              <div className="openmun-desktop-only" style={{ fontSize: '0.75rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                Conectado como participante • Selección de Delegación Oficial
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
            <button
              className="openmun-topbar-btn"
              onClick={() => setIsAccessModalOpen(true)}
              style={{
                background: 'transparent',
                border: '1px solid var(--subborder-color)',
                borderRadius: '8px',
                color: 'var(--text-color)',
                padding: '0.45rem 0.75rem',
                fontSize: '0.78rem',
                fontWeight: '600',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                transition: 'all 0.15s ease'
              }}
              title={t('accessibility.title', "Accesibilidad y Tema")}
            >
              <Eye size={14} /> <span className="btn-text">{t('accessibility.title', 'Accesibilidad')}</span>
            </button>

            <button
              className="openmun-topbar-btn"
              onClick={toggleThemeMode}
              style={{
                background: 'transparent',
                border: '1px solid var(--subborder-color)',
                borderRadius: '8px',
                color: 'var(--text-color)',
                padding: '0.45rem 0.65rem',
                fontSize: '0.78rem',
                fontWeight: '600',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                transition: 'all 0.15s ease'
              }}
              title={isLight ? t('header.darkMode', "Cambiar a Modo Oscuro") : t('header.lightMode', "Cambiar a Modo Claro")}
            >
              {isLight ? <Moon size={14} /> : <Sun size={14} />}
            </button>

            <LanguageSelector showIcon={false} />

            <button
              className="openmun-topbar-btn"
              onClick={() => {
                if (confirm('¿Deseas desconectarte de la sala?')) {
                  leaveRoom();
                  if (onExit) onExit();
                }
              }}
              style={{
                background: 'transparent',
                border: '1px solid var(--subborder-color)',
                borderRadius: '8px',
                color: 'var(--muted-text)',
                padding: '0.45rem 0.75rem',
                fontSize: '0.78rem',
                fontWeight: '600',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem'
              }}
            >
              <LogOut size={14} /> <span className="btn-text">{t('common.exit', 'Salir')}</span>
            </button>
          </div>
        </header>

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
          <div style={{
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: '16px',
            padding: '1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem',
            boxShadow: '0 10px 30px rgba(0,0,0,0.1)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div style={{
                backgroundColor: 'rgba(96, 115, 77, 0.15)',
                color: 'var(--success-text)',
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
                <Globe size={14} /> Lista Oficial de la Sesión
              </div>
              <span style={{ fontSize: '0.8rem', color: 'var(--muted-text)' }}>
                {paisesFiltrados.length} delegaciones disponibles
              </span>
            </div>

            <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '800', letterSpacing: '-0.02em' }}>
              Selecciona tu Delegación
            </h2>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--muted-text)', lineHeight: '1.5' }}>
              Haz clic sobre tu delegación para identificarte en los debates, lista de oradores, votaciones telemáticas y mensajería oficial.
            </p>
          </div>

          {/* Mensaje de Error */}
          {countrySelectError && (
            <div style={{
              backgroundColor: 'rgba(161, 60, 50, 0.12)',
              border: '1px solid rgba(161, 60, 50, 0.35)',
              borderRadius: '12px',
              padding: '0.85rem 1.15rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              color: 'var(--danger-text)',
              fontSize: '0.85rem'
            }}>
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>{countrySelectError}</span>
            </div>
          )}

          {/* Si el Chair todavía no ha cargado los países de la sesión */}
          {listaPaisesNormalizada.length === 0 ? (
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
              boxShadow: '0 10px 30px rgba(0,0,0,0.08)'
            }}>
              <div style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                backgroundColor: 'rgba(157, 114, 54, 0.12)',
                color: 'var(--warning-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Clock size={28} />
              </div>
              <div style={{ maxWidth: '520px' }}>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: '800' }}>
                  Esperando lista oficial de delegaciones
                </h3>
                <p style={{ margin: '0.4rem 0 0 0', fontSize: '0.84rem', color: 'var(--muted-text)', lineHeight: '1.5' }}>
                  La Mesa Directiva (Chair) aún no ha cargado los países o están sincronizándose. Puedes sincronizar o escribir tu delegación abajo para entrar ya.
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
                  boxShadow: '0 4px 14px rgba(0,0,0,0.2)'
                }}
              >
                <RefreshCw size={14} /> Sincronizar Sesión
              </button>
            </div>
          ) : (
            <>
              {/* Barra de Búsqueda */}
              <div style={{ position: 'relative', width: '100%' }}>
                <input
                  type="text"
                  placeholder="Buscar tu país o delegación..."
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
                    <div
                      key={p.id || p.nombre}
                      className="openmun-country-card"
                      onClick={() => {
                        if (estaOcupado || isSubmittingCountry) return;
                        if (isSelected) {
                          handleConfirmCountrySelection(p.nombre);
                        } else {
                          setPaisSeleccionadoTemp(p.nombre);
                          setPaisPersonalizadoInput('');
                        }
                      }}
                      onDoubleClick={() => {
                        if (estaOcupado || isSubmittingCountry) return;
                        handleConfirmCountrySelection(p.nombre);
                      }}
                      style={{
                        backgroundColor: isSelected
                          ? 'rgba(96, 115, 77, 0.12)'
                          : (estaOcupado ? 'rgba(225, 220, 201, 0.015)' : 'var(--panel-color)'),
                        border: `1.5px solid ${
                          isSelected
                            ? '#60734D'
                            : (estaOcupado ? 'var(--subborder-color)' : 'var(--border-color)')
                        }`,
                        borderRadius: '12px',
                        padding: '0.85rem 0.95rem',
                        cursor: estaOcupado ? 'not-allowed' : 'pointer',
                        opacity: estaOcupado ? 0.45 : 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        transition: 'all 0.15s ease',
                        boxShadow: isSelected ? '0 0 16px rgba(96, 115, 77, 0.2)' : 'none'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
                        <CountryFlag bandera={p.bandera} nombre={p.nombre} size="md" />
                        <span style={{
                          fontWeight: isSelected ? '800' : '700',
                          fontSize: '0.88rem',
                          color: isSelected ? 'var(--success-text)' : 'var(--text-color)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}>
                          {p.nombre}
                        </span>
                      </div>

                      {estaOcupado ? (
                        <span style={{
                          fontSize: '0.65rem',
                          fontWeight: '800',
                          color: 'var(--danger-text)',
                          backgroundColor: 'rgba(161, 60, 50, 0.15)',
                          padding: '0.15rem 0.45rem',
                          borderRadius: '4px',
                          whiteSpace: 'nowrap'
                        }}>
                          Ocupado
                        </span>
                      ) : isSelected ? (
                        <CheckCircle2 size={18} color="var(--success-text)" style={{ flexShrink: 0 }} />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* Opción de país personalizado SIEMPRE DISPONIBLE */}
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
              {listaPaisesNormalizada.length === 0 ? 'O introduce el nombre de tu delegación directamente:' : '¿Tu delegación no aparece en la lista anterior?'}
            </div>
            <div style={{ display: 'flex', gap: '0.65rem' }}>
              <input
                type="text"
                placeholder="Escribe el nombre de tu delegación (ej: España, Francia, Santa Sede...)"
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

          {/* Botón de Confirmación Flotante */}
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
            boxShadow: '0 15px 35px rgba(0,0,0,0.45)',
            zIndex: 90
          }}>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                Delegación seleccionada:
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: '800', color: (paisSeleccionadoTemp || paisPersonalizadoInput) ? 'var(--success-text)' : 'var(--muted-text)', marginTop: '2px' }}>
                {paisSeleccionadoTemp || paisPersonalizadoInput || 'Ningún país seleccionado'}
              </div>
            </div>

            <button
              disabled={(!paisSeleccionadoTemp && !paisPersonalizadoInput.trim()) || isSubmittingCountry}
              onClick={() => handleConfirmCountrySelection(paisSeleccionadoTemp || paisPersonalizadoInput)}
              style={{
                backgroundColor: (!paisSeleccionadoTemp && !paisPersonalizadoInput.trim()) ? 'rgba(225, 220, 201, 0.05)' : 'var(--btn-bg)',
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
                boxShadow: (!paisSeleccionadoTemp && !paisPersonalizadoInput.trim()) ? 'none' : '0 4px 16px rgba(0,0,0,0.3)',
                transition: 'all 0.15s ease'
              }}
            >
              {isSubmittingCountry ? (
                <>
                  <RefreshCw size={16} className="animate-spin" /> Conectando...
                </>
              ) : (
                <>
                  <Check size={16} /> Entrar a la Sesión
                </>
              )}
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div style={{
      minHeight: '100vh',
      backgroundColor: 'var(--bg-color)',
      color: 'var(--text-color)',
      fontFamily: 'var(--font-family, Inter, system-ui, sans-serif)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />

      {/* ── Topbar del Delegado ── */}
      <header className="openmun-topbar" style={{
        padding: '0.75rem 1.25rem',
        backgroundColor: 'var(--header-bg)',
        borderBottom: '1px solid var(--subborder-color)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        position: 'sticky',
        top: 0,
        zIndex: 100
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
          <OpenMunLogo height={30} isLight={isLight} />
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'nowrap', minWidth: 0, overflow: 'hidden' }}>
              <CountryFlag nombre={clientCountry} size="sm" />
              <span className="openmun-topbar-title" style={{ fontWeight: '800', fontSize: '1rem', letterSpacing: '-0.01em' }}>
                {clientCountry || 'Delegación'}
              </span>
              <button
                className="openmun-topbar-btn"
                onClick={() => {
                  if (confirm('¿Deseas cambiar tu delegación asignada?')) {
                    resetCountrySelection();
                  }
                }}
                style={{
                  background: 'transparent',
                  border: '1px solid var(--subborder-color)',
                  borderRadius: '6px',
                  color: 'var(--muted-text)',
                  padding: '0.2rem 0.45rem',
                  fontSize: '0.7rem',
                  fontWeight: '700',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                  flexShrink: 0
                }}
                title="Cambiar de país asignado"
              >
                <RefreshCw size={11} /> <span className="btn-text">Cambiar</span>
              </button>
              <span style={{
                fontSize: '0.68rem',
                fontWeight: '700',
                backgroundColor: 'rgba(96, 115, 77, 0.15)',
                color: 'var(--success-text)',
                padding: '0.1rem 0.45rem',
                borderRadius: '4px',
                display: 'flex',
                alignItems: 'center',
                gap: '3px'
              }}>
                <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#60734D' }} />
                En Vivo ({roomId})
              </span>
            </div>
            <div className="openmun-desktop-only" style={{ fontSize: '0.74rem', color: 'var(--muted-text)' }}>
              {state.comision || 'Comité Conectado'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
          {/* Botón Accesibilidad y Tema */}
          <button
            className="openmun-topbar-btn"
            onClick={() => setIsAccessModalOpen(true)}
            style={{
              background: 'transparent',
              border: '1px solid var(--subborder-color)',
              borderRadius: '6px',
              color: 'var(--text-color)',
              padding: '0.35rem 0.65rem',
              fontSize: '0.75rem',
              fontWeight: '600',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              transition: 'all 0.15s ease'
            }}
            title={t('accessibility.title', "Accesibilidad y Tema")}
          >
            <Eye size={13} /> <span className="btn-text">{t('accessibility.title', 'Accesibilidad')}</span>
          </button>

          {/* Botón Rápido Modo Claro / Oscuro */}
          <button
            className="openmun-topbar-btn"
            onClick={toggleThemeMode}
            style={{
              background: 'transparent',
              border: '1px solid var(--subborder-color)',
              borderRadius: '6px',
              color: 'var(--text-color)',
              padding: '0.35rem 0.55rem',
              fontSize: '0.75rem',
              fontWeight: '600',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              transition: 'all 0.15s ease'
            }}
            title={isLight ? t('header.darkMode', "Cambiar a Modo Oscuro") : t('header.lightMode', "Cambiar a Modo Claro")}
          >
            {isLight ? <Moon size={13} /> : <Sun size={13} />}
          </button>

          <LanguageSelector showIcon={false} />

          {/* Botón Salir */}
          <button
            className="openmun-topbar-btn"
            onClick={() => {
              if (confirm('¿Deseas desconectarte de la sala?')) {
                leaveRoom();
                if (onExit) onExit();
              }
            }}
            style={{
              background: 'transparent',
              border: '1px solid var(--subborder-color)',
              borderRadius: '6px',
              color: 'var(--muted-text)',
              padding: '0.35rem 0.65rem',
              fontSize: '0.75rem',
              fontWeight: '600',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem'
            }}
          >
            <LogOut size={13} /> <span className="btn-text">{t('common.exit', 'Salir')}</span>
          </button>
        </div>
      </header>

      {/* Banner de Avisos Oficiales */}
      <ConferenceBanner isLight={isLight} role="delegate" comiteId={roomId} />

      {/* ── Subheader / Navegación ── */}
      <div className="openmun-nav-tabs-container" style={{
        borderBottom: '1px solid var(--subborder-color)',
        backgroundColor: 'var(--subnav-bg)',
        padding: '0.4rem 1.25rem',
        display: 'flex',
        justifyContent: 'center',
        width: '100%',
        boxSizing: 'border-box'
      }}>
        <div className="openmun-nav-tabs-list" style={{
          display: 'flex',
          gap: '0.5rem',
          maxWidth: '1300px',
          width: '100%',
          alignItems: 'center',
          overflowX: 'auto'
        }}>
        <button
          className="openmun-nav-tab-btn"
          onClick={() => setActiveTab('DEBATE')}
          style={{
            flex: 1,
            padding: '0.5rem',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: activeTab === 'DEBATE' ? 'var(--btn-bg)' : 'transparent',
            color: activeTab === 'DEBATE' ? 'var(--btn-text)' : 'var(--muted-text)',
            fontWeight: '700',
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem',
            transition: 'all 0.15s ease'
          }}
        >
          <Mic size={14} /> Debate en Vivo
        </button>

        <button
          className="openmun-nav-tab-btn"
          onClick={() => setActiveTab('ENMIENDAS')}
          style={{
            flex: 1,
            padding: '0.5rem',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: activeTab === 'ENMIENDAS' ? 'var(--btn-bg)' : 'transparent',
            color: activeTab === 'ENMIENDAS' ? 'var(--btn-text)' : 'var(--muted-text)',
            fontWeight: '700',
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem',
            transition: 'all 0.15s ease'
          }}
        >
          <FileText size={14} /> Enmiendas
        </button>

        <button
          className="openmun-nav-tab-btn"
          onClick={() => setActiveTab('NOTAS')}
          style={{
            flex: 1,
            padding: '0.5rem',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: activeTab === 'NOTAS' ? 'var(--btn-bg)' : 'transparent',
            color: activeTab === 'NOTAS' ? 'var(--btn-text)' : 'var(--muted-text)',
            fontWeight: '700',
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem',
            position: 'relative',
            transition: 'all 0.15s ease'
          }}
        >
          <MessageSquare size={14} /> Mensajes ({misNotas.length})
        </button>

        <button
          className="openmun-nav-tab-btn"
          onClick={() => setActiveTab('AVISOS')}
          style={{
            flex: 1,
            padding: '0.5rem',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: activeTab === 'AVISOS' ? 'var(--btn-bg)' : 'transparent',
            color: activeTab === 'AVISOS' ? 'var(--btn-text)' : 'var(--muted-text)',
            fontWeight: '700',
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.4rem',
            position: 'relative',
            transition: 'all 0.15s ease'
          }}
        >
          <Megaphone size={14} /> {t('views.staff.announcementsTab', 'Avisos')} ({visibleAnnouncements.length})
        </button>
        </div>
      </div>

      {/* ── Cuerpo Principal del Delegado ── */}
      <main className="openmun-main-content" style={{ padding: '1.25rem 1.5rem', flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: '1300px', margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
        {/* ── HOLDER PERMANENTE DE AVISOS IMPORTANTES (SECRETARÍA & STAFF) ── */}
        {visibleAnnouncements.length > 0 && activeTab !== 'AVISOS' && (
          <div style={{
            backgroundColor: 'var(--panel-color)',
            border: '1.5px solid rgba(157, 114, 54, 0.45)',
            borderRadius: '14px',
            overflow: 'hidden',
            boxShadow: '0 4px 20px rgba(157, 114, 54, 0.15)',
            animation: 'fadeIn 0.2s ease-out'
          }}>
            {/* Cabecera del Holder */}
            <div
              onClick={() => setAvisosExpanded(!avisosExpanded)}
              style={{
                backgroundColor: 'rgba(157, 114, 54, 0.12)',
                padding: '0.75rem 1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                cursor: 'pointer',
                userSelect: 'none'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <Megaphone size={17} color="var(--warning-text)" />
                <span style={{ fontSize: '0.86rem', fontWeight: '800', color: 'var(--text-color)' }}>
                  {t('views.announcements.holderTitle', 'Avisos Importantes de Secretaría & Staff')}
                </span>
                <span style={{
                  backgroundColor: '#9D7236',
                  color: '#000000',
                  fontSize: '0.68rem',
                  fontWeight: '900',
                  padding: '0.1rem 0.45rem',
                  borderRadius: '10px'
                }}>
                  {visibleAnnouncements.length} {visibleAnnouncements.length === 1 ? 'aviso' : 'avisos'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--muted-text)', fontSize: '0.74rem', fontWeight: '700' }}>
                <span>{avisosExpanded ? t('views.announcements.hide', 'Minimizar') : t('views.announcements.expand', 'Ver Detalle')}</span>
                {avisosExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </div>
            </div>

            {/* Contenido Desplegado */}
            {avisosExpanded && (
              <div style={{
                padding: '0.85rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.65rem',
                maxHeight: '300px',
                overflowY: 'auto'
              }}>
                {visibleAnnouncements.map((ann) => {
                  const badge = getPriorityBadge(ann.priority);
                  const esPropio = puedeBorrarAviso(ann, 'delegate');
                  return (
                    <div
                      key={ann.id}
                      style={{
                        backgroundColor: 'var(--card-header-bg)',
                        border: `1px solid ${badge.border}`,
                        borderLeft: `4px solid ${badge.text}`,
                        borderRadius: '10px',
                        padding: '0.8rem 0.95rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.35rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span style={{
                            fontSize: '0.65rem',
                            fontWeight: '800',
                            backgroundColor: badge.bg,
                            color: badge.text,
                            padding: '0.1rem 0.45rem',
                            borderRadius: '4px',
                            letterSpacing: '0.03em'
                          }}>
                            {badge.label}
                          </span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--muted-text)', fontWeight: '600' }}>
                            De: <strong style={{ color: 'var(--text-color)' }}>{ann.senderName || 'Staff'}</strong>
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ fontSize: '0.68rem', color: 'var(--muted-text)' }}>
                            {new Date(ann.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>

                          {esPropio && (
                            <button
                              onClick={() => {
                                if (window.confirm(t('avisos.deleteNoticeConfirm', '¿Seguro que deseas eliminar este aviso?'))) {
                                  deleteAnnouncement?.(ann.id);
                                }
                              }}
                              style={{
                                background: 'rgba(161, 60, 50, 0.12)',
                                border: '1px solid rgba(161, 60, 50, 0.4)',
                                color: 'var(--danger-text)',
                                fontSize: '0.72rem',
                                fontWeight: '800',
                                cursor: 'pointer',
                                padding: '0.2rem 0.55rem',
                                borderRadius: '5px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                transition: 'all 0.15s ease'
                              }}
                              title={t('avisos.deleteNoticeTooltip', 'Eliminar aviso para toda la sala')}
                            >
                              <Trash2 size={12} /> {t('avisos.deleteNotice', 'Eliminar')}
                            </button>
                          )}

                          <button
                            onClick={() => handleIgnorarAnnouncement(ann.id)}
                            style={{
                              background: 'transparent',
                              border: '1px solid var(--subborder-color)',
                              color: 'var(--muted-text)',
                              fontSize: '0.72rem',
                              fontWeight: '700',
                              cursor: 'pointer',
                              padding: '0.2rem 0.55rem',
                              borderRadius: '5px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              transition: 'all 0.15s ease'
                            }}
                            title={t('avisos.dismissTooltip', 'Descartar este aviso (ocultarlo de tu vista)')}
                          >
                            <EyeOff size={12} /> {t('avisos.dismiss', 'Descartar')}
                          </button>
                        </div>
                      </div>

                      <div style={{ fontSize: '0.9rem', fontWeight: '800', color: 'var(--text-color)' }}>
                        {ann.title}
                      </div>

                      {ann.text && (
                        <div style={{ fontSize: '0.8rem', color: 'var(--muted-text)', lineHeight: '1.4', whiteSpace: 'pre-wrap' }}>
                          {ann.text}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'DEBATE' && (
          <>
            {/* 1. Votación en Vivo si está activa y permitida */}
            {settings.allowLiveVoting && votacionSesion?.asunto && (
              <div style={{
                backgroundColor: 'color-mix(in srgb, var(--btn-bg) 8.0%, transparent)',
                border: '1.5px solid color-mix(in srgb, var(--btn-bg) 35.0%, transparent)',
                borderRadius: '12px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: '800', fontSize: '0.9rem', color: 'var(--info-text)' }}>
                    <Vote size={18} /> Votación Telemática en Vivo
                  </div>
                  {miVotoRegistrado && (
                    <span style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--success-text)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                      <Check size={13} /> Voto Emitido: {
                        miVotoRegistrado === 'favor' ? 'A Favor' :
                        miVotoRegistrado === 'contra' ? 'En Contra' :
                        miVotoRegistrado === 'abstencion' ? 'Abstención' :
                        miVotoRegistrado === 'pasar' ? 'Pase' : miVotoRegistrado
                      }
                    </span>
                  )}
                </div>

                <div style={{ fontSize: '0.88rem', fontWeight: '700' }}>
                  {votacionSesion.asunto}
                </div>

                {votacionSesion?.tipoVotacion === 'procedural' && (
                  <div style={{ fontSize: '0.72rem', color: 'var(--warning-text)', fontWeight: '600' }}>
                    ℹ️ Votación de procedimiento: No se permiten abstenciones.
                  </div>
                )}

                <div className="openmun-grid-4col" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem' }}>
                  <button
                    onClick={() => handleEmitirVoto('favor')}
                    style={{
                      backgroundColor: miVotoRegistrado === 'favor' ? '#60734D' : 'rgba(96, 115, 77, 0.15)',
                      color: miVotoRegistrado === 'favor' ? '#F4F0E4' : 'var(--success-text)',
                      border: '1px solid rgba(96, 115, 77, 0.4)',
                      borderRadius: '8px',
                      padding: '0.55rem 0.3rem',
                      fontWeight: '800',
                      fontSize: '0.78rem',
                      cursor: 'pointer'
                    }}
                  >
                    A Favor
                  </button>

                  <button
                    onClick={() => handleEmitirVoto('contra')}
                    style={{
                      backgroundColor: miVotoRegistrado === 'contra' ? '#A13C32' : 'rgba(161, 60, 50, 0.15)',
                      color: miVotoRegistrado === 'contra' ? '#F4F0E4' : 'var(--danger-text)',
                      border: '1px solid rgba(161, 60, 50, 0.4)',
                      borderRadius: '8px',
                      padding: '0.55rem 0.3rem',
                      fontWeight: '800',
                      fontSize: '0.78rem',
                      cursor: 'pointer'
                    }}
                  >
                    En Contra
                  </button>

                  <button
                    disabled={votacionSesion?.tipoVotacion === 'procedural'}
                    onClick={() => handleEmitirVoto('abstencion')}
                    style={{
                      backgroundColor: votacionSesion?.tipoVotacion === 'procedural'
                        ? 'rgba(225, 220, 201, 0.03)'
                        : (miVotoRegistrado === 'abstencion' ? '#9D7236' : 'rgba(157, 114, 54, 0.15)'),
                      color: votacionSesion?.tipoVotacion === 'procedural'
                        ? 'var(--muted-text)'
                        : (miVotoRegistrado === 'abstencion' ? '#F4F0E4' : '#9D7236'),
                      border: `1px solid ${votacionSesion?.tipoVotacion === 'procedural' ? 'var(--subborder-color)' : 'rgba(157, 114, 54, 0.4)'}`,
                      borderRadius: '8px',
                      padding: '0.55rem 0.3rem',
                      fontWeight: '800',
                      fontSize: '0.78rem',
                      cursor: votacionSesion?.tipoVotacion === 'procedural' ? 'not-allowed' : 'pointer',
                      opacity: votacionSesion?.tipoVotacion === 'procedural' ? 0.4 : 1
                    }}
                    title={votacionSesion?.tipoVotacion === 'procedural' ? 'No se permiten abstenciones en mociones o cuestiones de procedimiento' : ''}
                  >
                    Abstención
                  </button>

                  <button
                    onClick={() => handleEmitirVoto('pasar')}
                    style={{
                      backgroundColor: miVotoRegistrado === 'pasar' ? '#66533D' : 'rgba(107, 114, 128, 0.15)',
                      color: miVotoRegistrado === 'pasar' ? '#F4F0E4' : '#B6A58A',
                      border: '1px solid rgba(107, 114, 128, 0.4)',
                      borderRadius: '8px',
                      padding: '0.55rem 0.3rem',
                      fontWeight: '800',
                      fontSize: '0.78rem',
                      cursor: 'pointer'
                    }}
                  >
                    Pase
                  </button>
                </div>
              </div>
            )}

            {/* 2. Panel de Acciones de Orador (GSL y Caucus) adaptativo */}
            <div className="openmun-grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              {/* Botón / Estado GSL */}
              <div style={{
                backgroundColor: 'var(--panel-color)',
                border: '1px solid var(--border-color)',
                borderRadius: '12px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.75rem'
              }}>
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Zap size={16} color="var(--info-text)" /> Lista General (GSL)
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '3px' }}>
                    {settings.speakerRequestMode === 'direct'
                      ? 'Modo Directo: Ingreso inmediato'
                      : (settings.speakerRequestMode === 'approval'
                          ? 'Requiere validación de la Mesa'
                          : 'Solicitudes cerradas por la Mesa')}
                  </div>
                </div>

                {estaEnGSL ? (
                  <div style={{
                    backgroundColor: 'rgba(96, 115, 77, 0.12)',
                    border: '1px solid rgba(96, 115, 77, 0.3)',
                    color: 'var(--success-text)',
                    borderRadius: '8px',
                    padding: '0.5rem',
                    textAlign: 'center',
                    fontSize: '0.78rem',
                    fontWeight: '800',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem'
                  }}>
                    <CheckCircle size={14} /> ¡Ya estás en la lista GSL!
                  </div>
                ) : (
                  <button
                    disabled={settings.speakerRequestMode === 'disabled' || solicitudGSLHecha}
                    onClick={handlePedirGSL}
                    style={{
                      backgroundColor: settings.speakerRequestMode === 'disabled'
                        ? 'rgba(225, 220, 201, 0.05)'
                        : (solicitudGSLHecha ? '#60734D' : 'var(--btn-bg)'),
                      color: settings.speakerRequestMode === 'disabled' ? 'var(--muted-text)' : 'var(--btn-text)',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.6rem',
                      fontWeight: '800',
                      fontSize: '0.82rem',
                      cursor: settings.speakerRequestMode === 'disabled' ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.35rem',
                      boxShadow: settings.speakerRequestMode === 'disabled' ? 'none' : '0 4px 12px rgba(0,0,0,0.2)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {settings.speakerRequestMode === 'disabled' ? (
                      <><Lock size={14} /> Cerrado</>
                    ) : (
                      solicitudGSLHecha ? <><Check size={14} /> Solicitud Enviada</> : <><Mic size={14} /> Pedir Turno GSL</>
                    )}
                  </button>
                )}
              </div>

              {/* Botón / Estado Debate */}
              <div style={{
                backgroundColor: 'var(--panel-color)',
                border: '1px solid var(--border-color)',
                borderRadius: '12px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.75rem'
              }}>
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Clock size={16} color="var(--purple-text)" /> Debate
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '3px' }}>
                    {settings.caucusRequestMode === 'direct'
                      ? 'Modo Directo: Ingreso inmediato'
                      : (settings.caucusRequestMode === 'approval'
                          ? 'Requiere validación de la Mesa'
                          : 'Solicitudes cerradas')}
                  </div>
                </div>

                {estaEnCaucus ? (
                  <div style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent-color) 12.0%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--accent-color) 30.0%, transparent)',
                    color: 'var(--purple-text)',
                    borderRadius: '8px',
                    padding: '0.5rem',
                    textAlign: 'center',
                    fontSize: '0.78rem',
                    fontWeight: '800',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem'
                  }}>
                    <CheckCircle size={14} /> ¡En lista de Debate!
                  </div>
                ) : (
                  <button
                    disabled={settings.caucusRequestMode === 'disabled' || solicitudCaucusHecha}
                    onClick={handlePedirCaucus}
                    style={{
                      backgroundColor: settings.caucusRequestMode === 'disabled'
                        ? 'rgba(225, 220, 201, 0.05)'
                        : (solicitudCaucusHecha ? 'var(--accent-color)' : 'var(--btn-bg)'),
                      color: settings.caucusRequestMode === 'disabled' ? 'var(--muted-text)' : 'var(--btn-text)',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.6rem',
                      fontWeight: '800',
                      fontSize: '0.82rem',
                      cursor: settings.caucusRequestMode === 'disabled' ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.35rem',
                      boxShadow: settings.caucusRequestMode === 'disabled' ? 'none' : '0 4px 12px rgba(0,0,0,0.2)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {settings.caucusRequestMode === 'disabled' ? (
                      <><Lock size={14} /> Cerrado</>
                    ) : (
                      solicitudCaucusHecha ? <><Check size={14} /> Solicitud Enviada</> : <><Mic size={14} /> Pedir Turno de Debate</>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* 3. Panel Separado: Mociones de Debate y Puntos Parlamentarios */}
            <div className="openmun-grid-2col" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              {/* Card A: Mociones de Debate */}
              <div style={{
                backgroundColor: 'var(--panel-color)',
                border: '1px solid var(--border-color)',
                borderRadius: '12px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.75rem'
              }}>
                <div>
                  <div style={{ fontWeight: '800', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--info-text)' }}>
                    <FileText size={16} /> Moción de Debate
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '4px', lineHeight: '1.4' }}>
                    {settings.allowMotions
                      ? 'Propón Debate, Caucus No Moderado, Consulta o Tour de Table.'
                      : 'Mociones deshabilitadas por la Mesa.'}
                  </div>
                </div>

                <button
                  disabled={!settings.allowMotions}
                  onClick={() => setPedirMocionOpen(true)}
                  style={{
                    backgroundColor: settings.allowMotions ? 'var(--card-header-bg)' : 'rgba(225, 220, 201, 0.04)',
                    border: '1px solid var(--subborder-color)',
                    color: settings.allowMotions ? 'var(--text-color)' : 'var(--muted-text)',
                    borderRadius: '8px',
                    padding: '0.55rem 0.75rem',
                    fontWeight: '700',
                    fontSize: '0.8rem',
                    cursor: settings.allowMotions ? 'pointer' : 'not-allowed',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {settings.allowMotions ? (
                    solicitudMocionHecha ? (
                      <><Check size={14} style={{ color: 'var(--success-text)' }} /> Moción Transmitida</>
                    ) : (
                      <><Plus size={14} /> Proponer Moción</>
                    )
                  ) : (
                    <><Lock size={14} /> Bloqueado</>
                  )}
                </button>
              </div>

              {/* Card B: Puntos Parlamentarios & POI */}
              <div style={{
                backgroundColor: 'var(--panel-color)',
                border: '1px solid var(--border-color)',
                borderRadius: '12px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.75rem'
              }}>
                <div>
                  <div style={{ fontWeight: '800', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--warning-text)' }}>
                    <HelpCircle size={16} /> Puntos & POI
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '4px', lineHeight: '1.4' }}>
                    Punto de Información (POI), Privilegio personal, Orden o Duda de procedimiento.
                  </div>
                </div>

                <button
                  onClick={() => setPedirPuntoOpen(true)}
                  style={{
                    backgroundColor: 'rgba(157, 114, 54, 0.12)',
                    border: '1px solid rgba(157, 114, 54, 0.35)',
                    color: 'var(--warning-text)',
                    borderRadius: '8px',
                    padding: '0.55rem 0.75rem',
                    fontWeight: '800',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem'
                  }}
                >
                  <Sparkles size={14} /> Levantar Punto / POI
                </button>
              </div>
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
              boxShadow: '0 2px 10px rgba(0,0,0,0.06)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontSize: '0.95rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <FileSignature size={18} color="var(--info-text)" />
                    <span>{tituloResolucion}</span>
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span>{articulosDoc.length} cláusulas / artículos</span>
                    <span>•</span>
                    <span>{enmiendasGlobales.length} enmiendas en sesión</span>
                    <span>•</span>
                    <span style={{ color: 'var(--success-text)', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                      <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#60734D' }} />
                      Sincronizado en Vivo
                    </span>
                  </div>
                </div>

                {/* Acciones de Cabecera */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <button
                    onClick={() => handleCopiarTexto(
                      rawTexto || articulosDoc.map(a => `${a.prefijo ? a.prefijo + ' ' : ''}${a.texto}`).join('\n\n'),
                      'Resolución Completa'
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
                    title="Copiar texto completo de la resolución"
                  >
                    <Copy size={13} />
                    <span>Copiar Texto</span>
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
                    title="Recargar el estado más reciente de la resolución y enmiendas desde la Mesa"
                  >
                    <RefreshCw size={13} />
                    <span>Sincronizar</span>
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
                  <span>Ver Documento</span>
                  {articulosDoc.length > 0 && (
                    <span style={{
                      fontSize: '0.65rem',
                      padding: '0.05rem 0.35rem',
                      borderRadius: '10px',
                      backgroundColor: subTabEnmiendas === 'DOCUMENTO' ? 'rgba(0,0,0,0.2)' : 'rgba(225, 220, 201, 0.08)',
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
                  <span>Por Cláusulas</span>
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
                  <span>Redactar Enmienda</span>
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
                  <span>Historial ({misEnmiendasEnviadas.length})</span>
                </button>
              </div>
            </div>

            {/* Notificaciones de Feedback (Copiado / Enmienda enviada) */}
            {copiadoFeedback && (
              <div style={{
                backgroundColor: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
                border: '1px solid color-mix(in srgb, var(--btn-bg) 40.0%, transparent)',
                color: 'var(--info-text)',
                borderRadius: '8px',
                padding: '0.65rem 1rem',
                fontSize: '0.8rem',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                animation: 'scaleUp 0.2s ease'
              }}>
                <CheckCheck size={16} /> ¡{copiadoFeedback} copiado al portapapeles!
              </div>
            )}

            {enmiendaEnviadaFeedback && (
              <div style={{
                backgroundColor: 'rgba(96, 115, 77, 0.15)',
                border: '1px solid rgba(96, 115, 77, 0.4)',
                color: 'var(--success-text)',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                fontSize: '0.82rem',
                fontWeight: '700',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                animation: 'scaleUp 0.2s ease'
              }}>
                <CheckCircle2 size={16} /> ¡Propuesta de enmienda enviada a la Mesa Directiva para su revisión!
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
                    placeholder="Buscar palabras clave, artículos o términos en la resolución..."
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
                      Sin Documento de Resolución
                    </div>
                    <div style={{ fontSize: '0.8rem', maxWidth: '420px', lineHeight: 1.5 }}>
                      La Presidencia de la Mesa Directiva aún no ha transmitido el texto o borrador de resolución para este comité.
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
                        <RefreshCw size={13} /> Sincronizar
                      </button>
                      <button
                        onClick={() => handlePrepararEnmiendaDeArticulo(null, 'adicion')}
                        style={{
                          backgroundColor: 'rgba(96, 115, 77, 0.15)',
                          border: '1px solid rgba(96, 115, 77, 0.4)',
                          color: 'var(--success-text)',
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
                        <Plus size={13} /> Proponer Cláusula Inicial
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
                    boxShadow: '0 4px 20px rgba(0,0,0,0.1)'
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
                        NACIONES UNIDAS • DOCUMENTO DE TRABAJO OFICIAL
                      </div>
                      <div style={{ fontSize: '1.2rem', fontWeight: '900', color: 'var(--info-text)', lineHeight: 1.3 }}>
                        {tituloResolucion}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--muted-text)' }}>
                        Comité: <strong style={{ color: 'var(--text-color)' }}>{state.comision || state.nombreComite || 'Asamblea General'}</strong>
                      </div>
                    </div>

                    {/* Sección Preambular */}
                    {preambuloDoc && (
                      <div style={{
                        backgroundColor: 'color-mix(in srgb, var(--accent-color) 4.0%, transparent)',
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
                            color: 'var(--purple-text)',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em'
                          }}>
                            Cláusulas Preambulatorias
                          </span>
                          <button
                            onClick={() => handlePrepararEnmiendaDeArticulo(preambuloDoc, 'modificacion')}
                            style={{
                              backgroundColor: 'color-mix(in srgb, var(--accent-color) 15.0%, transparent)',
                              border: '1px solid color-mix(in srgb, var(--accent-color) 30.0%, transparent)',
                              color: 'var(--purple-text)',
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
                            <Edit3 size={11} /> Enmendar Preámbulo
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
                        color: 'var(--info-text)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}>
                        <span>Cláusulas Operativas ({articulosFiltradosDoc.length})</span>
                        <button
                          onClick={() => handlePrepararEnmiendaDeArticulo(null, 'adicion')}
                          style={{
                            backgroundColor: 'rgba(96, 115, 77, 0.12)',
                            border: '1px solid rgba(96, 115, 77, 0.3)',
                            color: 'var(--success-text)',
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
                          <Plus size={12} /> + Añadir Cláusula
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
                              border: `1px solid ${art.modificado || tieneEnmiendasAprobadas ? 'rgba(96, 115, 77, 0.4)' : 'var(--subborder-color)'}`,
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
                                  backgroundColor: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
                                  color: 'var(--info-text)',
                                  padding: '0.15rem 0.5rem',
                                  borderRadius: '4px'
                                }}>
                                  {art.prefijo || `Artículo ${art.numero}`}
                                </span>

                                {(art.modificado || tieneEnmiendasAprobadas) && (
                                  <span style={{
                                    fontSize: '0.65rem',
                                    fontWeight: '800',
                                    backgroundColor: 'rgba(96, 115, 77, 0.15)',
                                    color: 'var(--success-text)',
                                    padding: '0.1rem 0.4rem',
                                    borderRadius: '4px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}>
                                    <CheckCircle2 size={10} /> Enmendado
                                  </span>
                                )}

                                {tieneEnmiendasPendientes && (
                                  <span style={{
                                    fontSize: '0.65rem',
                                    fontWeight: '800',
                                    backgroundColor: 'rgba(157, 114, 54, 0.15)',
                                    color: 'var(--warning-text)',
                                    padding: '0.1rem 0.4rem',
                                    borderRadius: '4px'
                                  }}>
                                    Enmienda en debate
                                  </span>
                                )}
                              </div>

                              {/* Barra de Acciones Directas de la Cláusula */}
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                                <button
                                  onClick={() => handleCopiarTexto(`${art.prefijo ? art.prefijo + ' ' : ''}${art.texto}`, art.prefijo || 'Cláusula')}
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
                                  title="Copiar texto de esta cláusula"
                                >
                                  <Copy size={11} /> Copiar
                                </button>

                                <button
                                  onClick={() => handlePrepararEnmiendaDeArticulo(art, 'modificacion')}
                                  style={{
                                    backgroundColor: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
                                    border: '1px solid color-mix(in srgb, var(--btn-bg) 30.0%, transparent)',
                                    color: 'var(--info-text)',
                                    borderRadius: '4px',
                                    padding: '0.2rem 0.5rem',
                                    fontSize: '0.7rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.25rem'
                                  }}
                                  title="Proponer modificación sobre esta cláusula"
                                >
                                  <Edit3 size={11} /> Enmendar
                                </button>

                                <button
                                  onClick={() => handlePrepararEnmiendaDeArticulo(art, 'supresion')}
                                  style={{
                                    backgroundColor: 'rgba(161, 60, 50, 0.12)',
                                    border: '1px solid rgba(161, 60, 50, 0.3)',
                                    color: 'var(--danger-text)',
                                    borderRadius: '4px',
                                    padding: '0.2rem 0.45rem',
                                    fontSize: '0.7rem',
                                    fontWeight: '700',
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.2rem'
                                  }}
                                  title="Proponer supresión de esta cláusula"
                                >
                                  <FileMinus size={11} /> Suprimir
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
                    <span>Filtro de Cláusulas:</span>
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
                    <option value="todos">Todas las Cláusulas ({articulosOperativosDoc.length})</option>
                    <option value="modificadas">Solo Enmendadas</option>
                    <option value="con_enmiendas">Con Enmiendas en Sesión</option>
                  </select>

                  <button
                    onClick={() => handlePrepararEnmiendaDeArticulo(null, 'adicion')}
                    style={{
                      backgroundColor: 'rgba(96, 115, 77, 0.15)',
                      border: '1px solid rgba(96, 115, 77, 0.3)',
                      color: 'var(--success-text)',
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
                    <Plus size={13} /> Proponer Nueva Cláusula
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
                        boxShadow: '0 2px 8px rgba(0,0,0,0.06)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{
                            fontSize: '0.8rem',
                            fontWeight: '800',
                            color: 'var(--info-text)'
                          }}>
                            {art.prefijo || `Artículo ${art.numero}`}
                          </span>
                          {art.modificado && (
                            <span style={{
                              fontSize: '0.65rem',
                              fontWeight: '800',
                              backgroundColor: 'rgba(96, 115, 77, 0.15)',
                              color: 'var(--success-text)',
                              padding: '0.1rem 0.4rem',
                              borderRadius: '4px'
                            }}>
                              Modificado
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '0.3rem' }}>
                          <button
                            onClick={() => handlePrepararEnmiendaDeArticulo(art, 'modificacion')}
                            style={{
                              backgroundColor: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
                              border: '1px solid color-mix(in srgb, var(--btn-bg) 30.0%, transparent)',
                              color: 'var(--info-text)',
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
                            <Edit3 size={11} /> Modificar
                          </button>
                          <button
                            onClick={() => handlePrepararEnmiendaDeArticulo(art, 'supresion')}
                            style={{
                              backgroundColor: 'rgba(161, 60, 50, 0.12)',
                              border: '1px solid rgba(161, 60, 50, 0.3)',
                              color: 'var(--danger-text)',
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
                            <FileMinus size={11} /> Suprimir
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
                            Enmiendas registradas ({enmiendasArt.length})
                          </div>
                          {enmiendasArt.map(e => (
                            <div
                              key={e.id}
                              style={{
                                backgroundColor: 'var(--card-header-bg)',
                                border: `1px solid ${e.estado === 'aceptada' ? 'rgba(96, 115, 77, 0.4)' : e.estado === 'rechazada' ? 'rgba(161, 60, 50, 0.3)' : 'var(--subborder-color)'}`,
                                borderRadius: '6px',
                                padding: '0.5rem 0.65rem',
                                fontSize: '0.75rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.2rem'
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <span style={{ fontWeight: '800', color: 'var(--info-text)' }}>
                                  {e.tipo?.toUpperCase()} por {e.paisProponente}
                                </span>
                                <span style={{
                                  fontSize: '0.65rem',
                                  fontWeight: '800',
                                  padding: '0.1rem 0.35rem',
                                  borderRadius: '4px',
                                  backgroundColor: e.estado === 'aceptada' ? 'rgba(96, 115, 77, 0.2)' : e.estado === 'rechazada' ? 'rgba(161, 60, 50, 0.2)' : 'rgba(157, 114, 54, 0.2)',
                                  color: e.estado === 'aceptada' ? 'var(--success-text)' : e.estado === 'rechazada' ? 'var(--danger-text)' : 'var(--warning-text)'
                                }}>
                                  {e.estado?.toUpperCase() || 'EN DEBATE'}
                                </span>
                              </div>
                              {e.textoPropuesto && (
                                <div style={{ color: 'var(--success-text)', fontSize: '0.75rem' }}>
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
                boxShadow: '0 4px 20px rgba(0,0,0,0.12)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <Edit3 size={18} color="var(--info-text)" />
                    <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '800' }}>
                      Redactar Propuesta de Enmienda
                    </h3>
                  </div>
                  <span style={{
                    fontSize: '0.7rem',
                    fontWeight: '800',
                    backgroundColor: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
                    color: 'var(--info-text)',
                    padding: '0.2rem 0.5rem',
                    borderRadius: '5px'
                  }}>
                    Proponente: {clientCountry || 'Delegación'}
                  </span>
                </div>

                <div style={{ fontSize: '0.76rem', color: 'var(--muted-text)', lineHeight: 1.4 }}>
                  Formula tu propuesta de enmienda formal. Al enviarla, llegará de forma telemática e instantánea al panel de la Mesa Directiva para su evaluación parlamentaria.
                </div>

                {/* 1. Selector de Naturaleza de la Enmienda */}
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                    Tipo de Enmienda
                  </label>
                  <div
                    className="selector-tipo-enmienda-del"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                      gap: '0.45rem',
                      marginTop: '0.35rem',
                      width: '100%',
                      boxSizing: 'border-box'
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setTipoEnmiendaDel('modificacion')}
                      style={{
                        padding: '0.5rem 0.3rem',
                        borderRadius: '8px',
                        border: `1.5px solid ${tipoEnmiendaDel === 'modificacion' ? 'var(--btn-bg)' : 'var(--subborder-color)'}`,
                        backgroundColor: tipoEnmiendaDel === 'modificacion' ? 'color-mix(in srgb, var(--btn-bg) 20.0%, transparent)' : 'var(--card-header-bg)',
                        color: tipoEnmiendaDel === 'modificacion' ? 'var(--info-text)' : 'var(--text-color)',
                        fontWeight: '800',
                        fontSize: '0.76rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '2px',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%', textAlign: 'center' }}>➔ Modificación</span>
                      <span style={{ fontSize: '0.62rem', opacity: 0.8, fontWeight: '500', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%', textAlign: 'center' }}>Reemplazar texto</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTipoEnmiendaDel('adicion')}
                      style={{
                        padding: '0.5rem 0.3rem',
                        borderRadius: '8px',
                        border: `1.5px solid ${tipoEnmiendaDel === 'adicion' ? '#60734D' : 'var(--subborder-color)'}`,
                        backgroundColor: tipoEnmiendaDel === 'adicion' ? 'rgba(96, 115, 77, 0.2)' : 'var(--card-header-bg)',
                        color: tipoEnmiendaDel === 'adicion' ? 'var(--success-text)' : 'var(--text-color)',
                        fontWeight: '800',
                        fontSize: '0.76rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '2px',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%', textAlign: 'center' }}>+ Adición</span>
                      <span style={{ fontSize: '0.62rem', opacity: 0.8, fontWeight: '500', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%', textAlign: 'center' }}>Añadir nuevo texto</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTipoEnmiendaDel('supresion')}
                      style={{
                        padding: '0.5rem 0.3rem',
                        borderRadius: '8px',
                        border: `1.5px solid ${tipoEnmiendaDel === 'supresion' ? '#A13C32' : 'var(--subborder-color)'}`,
                        backgroundColor: tipoEnmiendaDel === 'supresion' ? 'rgba(161, 60, 50, 0.2)' : 'var(--card-header-bg)',
                        color: tipoEnmiendaDel === 'supresion' ? 'var(--danger-text)' : 'var(--text-color)',
                        fontWeight: '800',
                        fontSize: '0.76rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '2px',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        overflow: 'hidden',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%', textAlign: 'center' }}>- Supresión</span>
                      <span style={{ fontSize: '0.62rem', opacity: 0.8, fontWeight: '500', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%', textAlign: 'center' }}>Tachar / eliminar</span>
                    </button>
                  </div>
                </div>

                {/* 2. Selector de Artículo / Cláusula */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                      Cláusula a Enmendar
                    </label>
                    {artIdDel && (
                      <button
                        type="button"
                        onClick={() => {
                          const art = articulosDoc.find(a => a.id === artIdDel);
                          if (art) {
                            setTextoOriginalDel(art.texto);
                            if (tipoEnmiendaDel === 'modificacion') setTextoPropuestoDel(art.texto);
                          }
                        }}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--info-text)',
                          fontSize: '0.7rem',
                          fontWeight: '700',
                          cursor: 'pointer'
                        }}
                      >
                        Restablecer texto original
                      </button>
                    )}
                  </div>

                  <select
                    value={artIdDel}
                    onChange={e => {
                      const newId = e.target.value;
                      setArtIdDel(newId);
                      const art = articulosDoc.find(a => a.id === newId);
                      if (art) {
                        setTextoOriginalDel(art.texto);
                        if (tipoEnmiendaDel === 'modificacion') {
                          setTextoPropuestoDel(art.texto);
                        }
                      } else {
                        setTextoOriginalDel('');
                        setTextoPropuestoDel('');
                      }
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
                    <option value="">-- Añadir como Nueva Cláusula al Final / General --</option>
                    {articulosDoc.map(art => (
                      <option key={art.id} value={art.id}>
                        {art.prefijo || `Artículo ${art.numero}`} - {art.texto?.substring(0, 50)}...
                      </option>
                    ))}
                  </select>
                </div>

                {/* 3. Texto Original (para modificación o supresión) */}
                {(tipoEnmiendaDel === 'supresion' || tipoEnmiendaDel === 'modificacion') && (
                  <div>
                    <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--danger-text)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <FileMinus size={13} />
                      <span>{tipoEnmiendaDel === 'supresion' ? 'Texto a Suprimir' : 'Texto Original a Modificar'}</span>
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Fragmento o texto original que se propone sustituir o eliminar..."
                      value={textoOriginalDel}
                      onChange={e => setTextoOriginalDel(e.target.value)}
                      style={{
                        width: '100%',
                        marginTop: '0.35rem',
                        backgroundColor: 'rgba(161, 60, 50, 0.05)',
                        border: '1px solid rgba(161, 60, 50, 0.35)',
                        borderRadius: '8px',
                        padding: '0.65rem',
                        color: 'var(--text-color)',
                        fontSize: '0.82rem',
                        lineHeight: 1.4
                      }}
                    />
                  </div>
                )}

                {/* 4. Texto Propuesto (para modificación o adición) */}
                {(tipoEnmiendaDel === 'adicion' || tipoEnmiendaDel === 'modificacion') && (
                  <div>
                    <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--success-text)', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <FilePlus size={13} />
                      <span>Texto Propuesto / Nueva Redacción</span>
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Escribe la redacción propuesta..."
                      required
                      value={textoPropuestoDel}
                      onChange={e => setTextoPropuestoDel(e.target.value)}
                      style={{
                        width: '100%',
                        marginTop: '0.35rem',
                        backgroundColor: 'rgba(96, 115, 77, 0.05)',
                        border: '1px solid rgba(96, 115, 77, 0.35)',
                        borderRadius: '8px',
                        padding: '0.65rem',
                        color: 'var(--text-color)',
                        fontSize: '0.82rem',
                        lineHeight: 1.4
                      }}
                    />
                  </div>
                )}

                {/* 5. Previsualización Visual de Cambios (Diff Live Preview) */}
                {(textoOriginalDel.trim() || textoPropuestoDel.trim()) && (
                  <div style={{
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '8px',
                    padding: '0.85rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem'
                  }}>
                    <div style={{
                      fontSize: '0.7rem',
                      fontWeight: '800',
                      color: 'var(--muted-text)',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem'
                    }}>
                      <Sparkles size={12} color="var(--warning-text)" />
                      <span>Previsualización del Cambio en el Documento</span>
                    </div>

                    <div style={{ fontSize: '0.82rem', lineHeight: 1.5 }}>
                      {tipoEnmiendaDel === 'modificacion' && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                          {textoOriginalDel && (
                            <div style={{ textDecoration: 'line-through', color: 'var(--danger-text)', opacity: 0.85 }}>
                              {textoOriginalDel}
                            </div>
                          )}
                          {textoPropuestoDel && (
                            <div style={{ color: 'var(--success-text)', fontWeight: '700' }}>
                              {textoPropuestoDel}
                            </div>
                          )}
                        </div>
                      )}

                      {tipoEnmiendaDel === 'supresion' && (
                        <div style={{ textDecoration: 'line-through', color: 'var(--danger-text)' }}>
                          {textoOriginalDel || '(Texto a suprimir)'}
                        </div>
                      )}

                      {tipoEnmiendaDel === 'adicion' && (
                        <div style={{ color: 'var(--success-text)', fontWeight: '700' }}>
                          + {textoPropuestoDel || '(Nueva cláusula propuesta)'}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 6. Motivación / Justificación */}
                <div>
                  <label style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase' }}>
                    Motivación Diplomática / Justificación (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Fomenta la transferencia tecnológica y salvaguardas multilaterales"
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

                <button
                  type="submit"
                  disabled={!textoPropuestoDel.trim() && tipoEnmiendaDel !== 'supresion'}
                  style={{
                    backgroundColor: 'var(--btn-bg)',
                    color: 'var(--btn-text)',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.75rem',
                    fontWeight: '800',
                    fontSize: '0.85rem',
                    cursor: (!textoPropuestoDel.trim() && tipoEnmiendaDel !== 'supresion') ? 'not-allowed' : 'pointer',
                    opacity: (!textoPropuestoDel.trim() && tipoEnmiendaDel !== 'supresion') ? 0.5 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.45rem',
                    marginTop: '0.25rem',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.2)'
                  }}
                >
                  <Send size={15} /> Enviar Propuesta a la Mesa Directiva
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
                    <span>Tus Propuestas Enviadas ({misEnmiendasEnviadas.length})</span>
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
                        Limpiar historial propio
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
                      No has propuesto ninguna enmienda durante esta sesión todavía.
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
                            color: prop.tipo === 'supresion' ? 'var(--danger-text)' : prop.tipo === 'adicion' ? 'var(--success-text)' : 'var(--info-text)'
                          }}>
                            {prop.tipo?.toUpperCase()} · {prop.articuloNumero}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span style={{
                              fontSize: '0.65rem',
                              fontWeight: '700',
                              backgroundColor: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
                              color: 'var(--info-text)',
                              padding: '0.1rem 0.4rem',
                              borderRadius: '4px'
                            }}>
                              Enviada a la Mesa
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
                              title="Quitar de mi lista"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>

                        {prop.textoOriginal && (
                          <div style={{ fontSize: '0.75rem', textDecoration: 'line-through', color: 'var(--danger-text)' }}>
                            {prop.textoOriginal}
                          </div>
                        )}

                        {prop.textoPropuesto && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--success-text)', fontWeight: '700' }}>
                            + {prop.textoPropuesto}
                          </div>
                        )}

                        {prop.justificacion && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', fontStyle: 'italic' }}>
                            Motivo: {prop.justificacion}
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
                    Enmiendas Registradas en la Sesión ({enmiendasGlobales.length})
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
                      La Mesa Directiva no ha introducido enmiendas formales en debate todavía.
                    </div>
                  ) : (
                    enmiendasGlobales.map(e => (
                      <div
                        key={e.id}
                        style={{
                          backgroundColor: 'var(--panel-color)',
                          border: `1px solid ${e.estado === 'aceptada' ? 'rgba(96, 115, 77, 0.4)' : e.estado === 'rechazada' ? 'rgba(161, 60, 50, 0.3)' : 'var(--border-color)'}`,
                          borderRadius: '8px',
                          padding: '0.85rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.35rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span style={{ fontSize: '0.76rem', fontWeight: '800', color: 'var(--text-color)' }}>
                            {e.tipo?.toUpperCase()} sobre {e.articuloNumero || `Artículo`}
                          </span>
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: '800',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                            backgroundColor: e.estado === 'aceptada' ? 'rgba(96, 115, 77, 0.2)' : e.estado === 'rechazada' ? 'rgba(161, 60, 50, 0.2)' : 'rgba(157, 114, 54, 0.2)',
                            color: e.estado === 'aceptada' ? 'var(--success-text)' : e.estado === 'rechazada' ? 'var(--danger-text)' : 'var(--warning-text)'
                          }}>
                            {e.estado?.toUpperCase() || 'EN DEBATE'}
                          </span>
                        </div>

                        <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)' }}>
                          Proponente: <strong style={{ color: 'var(--info-text)' }}>{e.paisProponente || 'Delegación'}</strong>
                        </div>

                        {e.textoOriginal && (
                          <div style={{ fontSize: '0.75rem', textDecoration: 'line-through', color: 'var(--danger-text)' }}>
                            {e.textoOriginal}
                          </div>
                        )}

                        {e.textoPropuesto && (
                          <div style={{ fontSize: '0.78rem', color: 'var(--success-text)', fontWeight: '700' }}>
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
        {activeTab === 'AVISOS' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {/* Si existen avisos de sala local P2P prioritarios emitidos por Chair/Staff, se muestran al frente */}
            {visibleAnnouncements.length > 0 && (
              <div style={{
                backgroundColor: 'var(--panel-color)',
                border: '1px solid var(--border-color)',
                borderRadius: '14px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem',
                boxShadow: '0 4px 20px rgba(0,0,0,0.1)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Megaphone size={20} color="var(--warning-text)" />
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '800' }}>
                    {t('views.announcements.holderTitle', 'Avisos Inmediatos de Sala')} ({visibleAnnouncements.length})
                  </h3>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {visibleAnnouncements.map(ann => {
                    const badge = getPriorityBadge(ann.priority);
                    const esPropio = puedeBorrarAviso(ann, 'delegate');
                    return (
                      <div
                        key={ann.id}
                        style={{
                          backgroundColor: 'var(--card-header-bg)',
                          border: `1px solid ${badge.border}`,
                          borderLeft: `4px solid ${badge.text}`,
                          borderRadius: '12px',
                          padding: '1.1rem 1.25rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.55rem'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{
                              fontSize: '0.68rem',
                              fontWeight: '800',
                              backgroundColor: badge.bg,
                              color: badge.text,
                              padding: '0.15rem 0.5rem',
                              borderRadius: '6px',
                              letterSpacing: '0.04em'
                            }}>
                              {badge.label}
                            </span>
                            <span style={{ fontSize: '0.74rem', color: 'var(--muted-text)', fontWeight: '600' }}>
                              De: <strong style={{ color: 'var(--text-color)' }}>{ann.senderName || 'Staff'}</strong>
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span style={{ fontSize: '0.7rem', color: 'var(--muted-text)' }}>
                              {new Date(ann.timestamp || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>

                            {esPropio && (
                              <button
                                onClick={() => {
                                  if (window.confirm(t('avisos.deleteNoticeConfirm', '¿Seguro que deseas eliminar este aviso?'))) {
                                    deleteAnnouncement?.(ann.id);
                                  }
                                }}
                                style={{
                                  background: 'rgba(161, 60, 50, 0.12)',
                                  border: '1px solid rgba(161, 60, 50, 0.4)',
                                  color: 'var(--danger-text)',
                                  fontSize: '0.72rem',
                                  fontWeight: '800',
                                  cursor: 'pointer',
                                  padding: '0.2rem 0.55rem',
                                  borderRadius: '5px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  transition: 'all 0.15s ease'
                                }}
                                title={t('avisos.deleteNoticeTooltip', 'Eliminar aviso para toda la sala')}
                              >
                                <Trash2 size={12} /> {t('avisos.deleteNotice', 'Eliminar')}
                              </button>
                            )}

                            <button
                              onClick={() => handleIgnorarAnnouncement(ann.id)}
                              style={{
                                background: 'transparent',
                                border: '1px solid var(--subborder-color)',
                                color: 'var(--muted-text)',
                                fontSize: '0.72rem',
                                fontWeight: '700',
                                cursor: 'pointer',
                                padding: '0.2rem 0.55rem',
                                borderRadius: '5px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                transition: 'all 0.15s ease'
                              }}
                              title={t('avisos.dismissTooltip', 'Descartar este aviso (ocultarlo de tu vista)')}
                            >
                              <EyeOff size={12} /> {t('avisos.dismiss', 'Descartar')}
                            </button>
                          </div>
                        </div>

                        <div style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-color)' }}>
                          {ann.title}
                        </div>

                        {ann.text && (
                          <div style={{ fontSize: '0.86rem', color: 'var(--muted-text)', lineHeight: '1.45', whiteSpace: 'pre-wrap' }}>
                            {ann.text}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Canal Central de Avisos de la Conferencia */}
            <MensajeriaConferencia
              currentRole="delegate"
              currentComiteId={roomId}
              currentComiteNombre={state.comision || state.nombreComite || 'Comité'}
              readOnly={true}
              layout="split"
              showHeader={true}
            />
          </div>
        )}
      </main>

      {/* ── Modal para Proponer Moción de Debate (Estilo Pizarra de Mociones) ── */}
      {pedirMocionOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(6px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem'
        }}>
          <div className="openmun-modal-box" style={{
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '1.05rem 1.15rem',
            width: '490px',
            maxWidth: '96vw',
            maxHeight: '92vh',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.4)',
            boxSizing: 'border-box'
          }}>
            {/* Cabecera del Formulario */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Sparkles size={16} style={{ color: 'var(--info-text)' }} />
                <div>
                  <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: '800', letterSpacing: '-0.01em', color: 'var(--text-color)' }}>
                    Proponer Moción de Debate
                  </h4>
                  <span style={{ fontSize: '0.68rem', opacity: 0.6, fontWeight: '500' }}>
                    Formulación y transmisión a la Mesa Directiva
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setPedirMocionOpen(false)}
                style={{
                  background: 'var(--card-header-bg)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-color)',
                  borderRadius: '5px',
                  padding: '0.25rem',
                  cursor: 'pointer',
                  opacity: 0.8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'opacity 0.15s ease'
                }}
                title="Cerrar formulario"
              >
                <X size={15} />
              </button>
            </div>

            <form onSubmit={handleEnviarMocion} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {/* 1. Selector Visual de Modalidad de Debate (Grid 2x2) */}
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, display: 'block', marginBottom: '0.35rem' }}>
                  {t('motions.motionType', '1. Modalidad de Debate')}
                </label>
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, 1fr)',
                  gap: '0.45rem'
                }}>
                  {tiposMocionConfig.map(tItem => {
                    const IconComponent = tItem.icon;
                    const isSelected = tipoMocion === tItem.id;
                    return (
                      <button
                        key={tItem.id}
                        type="button"
                        onClick={() => {
                          setTipoMocion(tItem.id);
                          if (tItem.id === 'Caucus Moderado') {
                            setTiempoTotalMinMocion(10);
                            setTiempoOradorSegMocion(60);
                          } else if (tItem.id === 'Caucus No Moderado') {
                            setTiempoTotalMinMocion(15);
                          } else if (tItem.id === 'Consulta General') {
                            setTiempoTotalMinMocion(10);
                            setVarianteConsultaMocion('Estándar');
                          } else if (tItem.id === 'Tour de Table') {
                            setTiempoOradorSegMocion(45);
                          }
                        }}
                        style={{
                          padding: '0.55rem 0.65rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          cursor: 'pointer',
                          textAlign: 'left',
                          backgroundColor: isSelected ? tItem.activeBg : 'var(--card-header-bg, rgba(225, 220, 201, 0.03))',
                          border: isSelected ? `1.5px solid ${tItem.activeBorder}` : '1px solid var(--border-color, rgba(225, 220, 201, 0.1))',
                          borderRadius: '8px',
                          color: isSelected ? tItem.textColor : 'var(--text-color)',
                          boxShadow: isSelected ? `0 0 12px color-mix(in srgb, ${tItem.color} 18.82%, transparent)` : 'none',
                          transition: 'all 0.15s ease',
                          outline: 'none'
                        }}
                      >
                        <div style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '6px',
                          backgroundColor: isSelected ? tItem.color : 'rgba(225, 220, 201, 0.08)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: isSelected ? 'var(--btn-text)' : 'var(--muted-text, #B9AA8D)',
                          flexShrink: 0
                        }}>
                          <IconComponent size={14} />
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{
                            fontSize: '0.8rem',
                            fontWeight: isSelected ? '800' : '600',
                            color: isSelected ? tItem.textColor : 'var(--text-color)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}>
                            {tItem.nombre}
                          </div>
                        </div>
                        {isSelected && (
                          <div style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: tItem.color, flexShrink: 0 }} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. País Proponente (Fijo a la propia Delegación) */}
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.25rem' }}>
                  <span>{t('motions.proponent', '2. País Proponente *')}</span>
                </label>
                <div
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    backgroundColor: 'var(--card-header-bg, rgba(225, 220, 201, 0.04))',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-color)',
                    borderRadius: '7px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    boxSizing: 'border-box'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0, flex: 1 }}>
                    <CountryFlag bandera={miPaisObj?.bandera} nombre={clientCountry} size="sm" />
                    <span style={{ fontWeight: '700', fontSize: '0.85rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {clientCountry || 'Tu Delegación'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span style={{
                      fontSize: '0.67rem',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      backgroundColor: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
                      color: 'var(--info-text)',
                      border: '1px solid color-mix(in srgb, var(--btn-bg) 30.0%, transparent)',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.25rem'
                    }}>
                      <UserCheck size={11} /> Tu Delegación
                    </span>
                  </div>
                </div>
              </div>

              {/* 3. Tema / Propósito del Debate */}
              <div>
                <label style={{ fontSize: '0.7rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.05em', opacity: 0.7, display: 'block', marginBottom: '0.25rem' }}>
                  {t('motions.topic', '3. Tema / Propósito del Debate *')}
                </label>
                <input
                  type="text"
                  placeholder={t('motions.topicPlaceholder', 'Ej. Estrategias de cooperación económica...')}
                  value={temaMocion}
                  onChange={e => setTemaMocion(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '0.48rem 0.65rem',
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--border-color)',
                    color: 'var(--text-color)',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Opciones Específicas: Turno del Proponente en Caucus Moderado */}
              {esModeradoMocion && (
                <div style={{
                  backgroundColor: 'color-mix(in srgb, var(--btn-bg) 6.0%, transparent)',
                  border: '1px solid color-mix(in srgb, var(--btn-bg) 20.0%, transparent)',
                  borderRadius: '7px',
                  padding: '0.5rem 0.65rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem'
                }}>
                  <label style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--info-text)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <Mic size={12} /> {t('motions.speakerTurn', 'Turno de la delegación')} ({clientCountry || 'Proponente'}):
                  </label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      onClick={() => setPosicionProponenteMocion('Primero')}
                      style={{
                        flex: 1,
                        padding: '0.38rem 0.5rem',
                        backgroundColor: posicionProponenteMocion === 'Primero' ? 'var(--btn-bg)' : 'rgba(225, 220, 201, 0.05)',
                        color: posicionProponenteMocion === 'Primero' ? 'var(--btn-text)' : 'var(--text-color)',
                        border: posicionProponenteMocion === 'Primero' ? '1px solid var(--btn-bg)' : '1px solid rgba(225, 220, 201, 0.1)',
                        borderRadius: '5px',
                        fontSize: '0.74rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.35rem',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <Mic size={13} />
                      <span>{t('motions.speakFirst', 'Hablar Primero')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPosicionProponenteMocion('Ultimo')}
                      style={{
                        flex: 1,
                        padding: '0.38rem 0.5rem',
                        backgroundColor: posicionProponenteMocion === 'Ultimo' ? 'var(--btn-bg)' : 'rgba(225, 220, 201, 0.05)',
                        color: posicionProponenteMocion === 'Ultimo' ? 'var(--btn-text)' : 'var(--text-color)',
                        border: posicionProponenteMocion === 'Ultimo' ? '1px solid var(--btn-bg)' : '1px solid rgba(225, 220, 201, 0.1)',
                        borderRadius: '5px',
                        fontSize: '0.74rem',
                        fontWeight: '700',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.35rem',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <Hourglass size={13} />
                      <span>{t('motions.speakLast', 'Hablar Al Final')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Opciones Específicas: Modalidad de Consulta General */}
              {esConsultaMocion && (
                <div style={{
                  backgroundColor: 'rgba(96, 115, 77, 0.06)',
                  border: '1px solid rgba(96, 115, 77, 0.2)',
                  borderRadius: '7px',
                  padding: '0.5rem 0.65rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem'
                }}>
                  <label style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--success-text)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <MessageSquare size={12} /> {t('motions.consultationMode', 'Modalidad de Consulta:')}
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.35rem' }}>
                    {[
                      { id: 'Estándar', label: 'Estándar' },
                      { id: 'Cadena / Ping-Pong', label: 'Ping-Pong' },
                      { id: 'Moderada por el Proponente', label: 'Mod. País' }
                    ].map(v => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setVarianteConsultaMocion(v.id)}
                        style={{
                          padding: '0.35rem 0.4rem',
                          backgroundColor: varianteConsultaMocion === v.id ? '#60734D' : 'rgba(225, 220, 201, 0.05)',
                          color: varianteConsultaMocion === v.id ? '#000000' : 'var(--text-color)',
                          border: varianteConsultaMocion === v.id ? '1px solid #60734D' : '1px solid rgba(225, 220, 201, 0.1)',
                          borderRadius: '5px',
                          fontSize: '0.72rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          textAlign: 'center',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Configuración de Tiempos y Presets */}
              <div style={{ display: 'grid', gridTemplateColumns: (!esTourMocion && esModeradoMocion) ? '1fr 1fr' : '1fr', gap: '0.5rem' }}>
                {/* Tiempo Total (excepto Tour de Table) */}
                {!esTourMocion && (
                  <div style={{
                    backgroundColor: 'rgba(225, 220, 201, 0.02)',
                    border: '1px solid rgba(225, 220, 201, 0.08)',
                    borderRadius: '7px',
                    padding: '0.5rem 0.65rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: '0.7rem', fontWeight: '700', opacity: 0.8, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Clock size={12} style={{ color: 'var(--info-text)' }} /> {t('motions.totalDuration', 'Total')}
                      </label>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--info-text)', fontFamily: 'monospace' }}>
                        {tiempoTotalMinMocion}m
                      </span>
                    </div>

                    {/* Controles de Stepper */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <button
                        type="button"
                        onClick={() => setTiempoTotalMinMocion(prev => Math.max(1, Number(prev) - 1))}
                        style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '5px',
                          border: '1px solid rgba(225, 220, 201, 0.15)',
                          backgroundColor: 'rgba(225, 220, 201, 0.05)',
                          color: 'var(--text-color)',
                          fontSize: '0.9rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 0
                        }}
                      >
                        -
                      </button>

                      <input
                        type="number"
                        min="1"
                        max="90"
                        value={tiempoTotalMinMocion}
                        onChange={e => setTiempoTotalMinMocion(Math.max(1, Number(e.target.value)))}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          textAlign: 'center',
                          padding: '0.25rem 0.2rem',
                          backgroundColor: 'rgba(0, 0, 0, 0.4)',
                          border: '1px solid rgba(225, 220, 201, 0.12)',
                          color: 'var(--text-color)',
                          borderRadius: '5px',
                          fontSize: '0.82rem',
                          fontWeight: '700',
                          fontFamily: 'monospace'
                        }}
                      />

                      <button
                        type="button"
                        onClick={() => setTiempoTotalMinMocion(prev => Math.min(90, Number(prev) + 1))}
                        style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '5px',
                          border: '1px solid rgba(225, 220, 201, 0.15)',
                          backgroundColor: 'rgba(225, 220, 201, 0.05)',
                          color: 'var(--text-color)',
                          fontSize: '0.9rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 0
                        }}
                      >
                        +
                      </button>
                    </div>

                    {/* Presets Rápidos */}
                    <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'space-between' }}>
                      {presetsTotalMinMocion.map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setTiempoTotalMinMocion(p)}
                          style={{
                            flex: 1,
                            padding: '0.15rem 0',
                            fontSize: '0.67rem',
                            borderRadius: '4px',
                            border: Number(tiempoTotalMinMocion) === p ? '1px solid var(--btn-bg)' : '1px solid rgba(225, 220, 201, 0.08)',
                            backgroundColor: Number(tiempoTotalMinMocion) === p ? 'color-mix(in srgb, var(--btn-bg) 20.0%, transparent)' : 'rgba(225, 220, 201, 0.03)',
                            color: Number(tiempoTotalMinMocion) === p ? 'var(--info-text)' : 'inherit',
                            cursor: 'pointer',
                            fontWeight: '600',
                            textAlign: 'center'
                          }}
                        >
                          {p}m
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tiempo por Orador (para Caucus Moderado o Tour de Table) */}
                {(esModeradoMocion || esTourMocion) && (
                  <div style={{
                    backgroundColor: 'rgba(225, 220, 201, 0.02)',
                    border: '1px solid rgba(225, 220, 201, 0.08)',
                    borderRadius: '7px',
                    padding: '0.5rem 0.65rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: '0.7rem', fontWeight: '700', opacity: 0.8, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Mic size={12} style={{ color: 'var(--purple-text)' }} /> {t('motions.speakerDuration', 'Orador')}
                      </label>
                      <span style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--purple-text)', fontFamily: 'monospace' }}>
                        {tiempoOradorSegMocion}s
                      </span>
                    </div>

                    {/* Controles de Stepper */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <button
                        type="button"
                        onClick={() => setTiempoOradorSegMocion(prev => Math.max(10, Number(prev) - 5))}
                        style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '5px',
                          border: '1px solid rgba(225, 220, 201, 0.15)',
                          backgroundColor: 'rgba(225, 220, 201, 0.05)',
                          color: 'var(--text-color)',
                          fontSize: '0.9rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 0
                        }}
                      >
                        -
                      </button>

                      <input
                        type="number"
                        min="10"
                        max="300"
                        step="5"
                        value={tiempoOradorSegMocion}
                        onChange={e => setTiempoOradorSegMocion(Math.max(10, Number(e.target.value)))}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          textAlign: 'center',
                          padding: '0.25rem 0.2rem',
                          backgroundColor: 'rgba(0, 0, 0, 0.4)',
                          border: '1px solid rgba(225, 220, 201, 0.12)',
                          color: 'var(--text-color)',
                          borderRadius: '5px',
                          fontSize: '0.82rem',
                          fontWeight: '700',
                          fontFamily: 'monospace'
                        }}
                      />

                      <button
                        type="button"
                        onClick={() => setTiempoOradorSegMocion(prev => Math.min(300, Number(prev) + 5))}
                        style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '5px',
                          border: '1px solid rgba(225, 220, 201, 0.15)',
                          backgroundColor: 'rgba(225, 220, 201, 0.05)',
                          color: 'var(--text-color)',
                          fontSize: '0.9rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 0
                        }}
                      >
                        +
                      </button>
                    </div>

                    {/* Presets Rápidos */}
                    <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'space-between' }}>
                      {presetsOradorSegMocion.map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setTiempoOradorSegMocion(p)}
                          style={{
                            flex: 1,
                            padding: '0.15rem 0',
                            fontSize: '0.67rem',
                            borderRadius: '4px',
                            border: Number(tiempoOradorSegMocion) === p ? '1px solid var(--accent-color)' : '1px solid rgba(225, 220, 201, 0.08)',
                            backgroundColor: Number(tiempoOradorSegMocion) === p ? 'color-mix(in srgb, var(--accent-color) 20.0%, transparent)' : 'rgba(225, 220, 201, 0.03)',
                            color: Number(tiempoOradorSegMocion) === p ? 'var(--purple-text)' : 'inherit',
                            cursor: 'pointer',
                            fontWeight: '600',
                            textAlign: 'center'
                          }}
                        >
                          {p}s
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Banner de cálculo inteligente para Caucus Moderado */}
              {esModeradoMocion && intervencionesEstimadasMocion > 0 && (
                <div style={{
                  backgroundColor: 'color-mix(in srgb, var(--btn-bg) 8.0%, transparent)',
                  border: '1px dashed color-mix(in srgb, var(--btn-bg) 30.0%, transparent)',
                  borderRadius: '6px',
                  padding: '0.35rem 0.65rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.72rem',
                  color: 'var(--info-text)'
                }}>
                  <span><BarChart2 size={13} style={{ display: 'inline', marginRight: '0.35rem', verticalAlign: '-1px' }} />Capacidad estimada:</span>
                  <strong style={{ fontSize: '0.76rem', color: 'var(--info-text)' }}>
                    ~{intervencionesEstimadasMocion} {t('motions.estimatedInterventions', 'intervenciones')}
                  </strong>
                </div>
              )}

              {/* Botones de Envío / Cancelar */}
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.2rem' }}>
                <button
                  type="button"
                  onClick={() => setPedirMocionOpen(false)}
                  style={{
                    flex: 1,
                    padding: '0.5rem 0.75rem',
                    backgroundColor: 'rgba(225, 220, 201, 0.06)',
                    border: '1px solid rgba(225, 220, 201, 0.12)',
                    color: 'var(--text-color)',
                    borderRadius: '6px',
                    fontSize: '0.8rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'background 0.15s ease'
                  }}
                >
                  {t('common.cancel', 'Cancelar')}
                </button>

                <button
                  type="submit"
                  disabled={!clientCountry || !temaMocion.trim()}
                  style={{
                    flex: 2,
                    padding: '0.5rem 0.85rem',
                    background: (!clientCountry || !temaMocion.trim())
                      ? 'rgba(225, 220, 201, 0.1)'
                      : 'linear-gradient(135deg, var(--btn-bg) 0%, var(--btn-bg) 100%)',
                    color: !clientCountry || !temaMocion.trim() ? 'var(--on-solid)' : 'var(--btn-text)',
                    border: 'none',
                    borderRadius: '6px',
                    fontSize: '0.82rem',
                    fontWeight: '800',
                    letterSpacing: '0.02em',
                    cursor: (!clientCountry || !temaMocion.trim()) ? 'not-allowed' : 'pointer',
                    opacity: (!clientCountry || !temaMocion.trim()) ? 0.5 : 1,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.35rem',
                    boxShadow: (!clientCountry || !temaMocion.trim()) ? 'none' : '0 3px 10px color-mix(in srgb, var(--btn-bg) 35.0%, transparent)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Send size={14} /> Transmitir Moción a la Mesa
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal para Levantar Punto Parlamentario ── */}
      {pedirPuntoOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(6px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem'
        }}>
          <div className="openmun-modal-box" style={{
            backgroundColor: 'var(--panel-color)',
            border: '1px solid var(--border-color)',
            borderRadius: '14px',
            padding: '1.5rem',
            width: '460px',
            maxWidth: '95vw',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: '800', fontSize: '1.1rem', color: 'var(--warning-text)' }}>
                <HelpCircle size={18} /> Levantar Punto Parlamentario / POI
              </div>
              <button
                onClick={() => setPedirPuntoOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--muted-text)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleEnviarPunto} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--muted-text)' }}>Tipo de Punto o POI</label>
                <select
                  value={tipoPunto}
                  onChange={e => setTipoPunto(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: '0.35rem',
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '8px',
                    padding: '0.6rem',
                    color: 'var(--text-color)',
                    fontWeight: '700'
                  }}
                >
                  <option value="Punto de Información (POI)">Punto de Información (POI) - Pregunta al orador en curso</option>
                  <option value="Punto de Información a la Mesa">Punto de Información a la Mesa Directiva</option>
                  <option value="Punto de Privilegio Personal">Punto de Privilegio Personal (Sonido, visibilidad, malestar)</option>
                  <option value="Punto de Orden">Punto de Orden (Violación del reglamento)</option>
                  <option value="Punto de Duda Parlamentaria">Punto de Duda Parlamentaria (Cuestión de procedimiento)</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--muted-text)' }}>Motivo / Pregunta / Explicación a la Mesa</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Detalla tu pregunta (POI) o el motivo de tu punto a la Mesa Directiva..."
                  value={motivoPunto}
                  onChange={e => setMotivoPunto(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: '0.35rem',
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '8px',
                    padding: '0.6rem',
                    color: 'var(--text-color)',
                    fontSize: '0.82rem'
                  }}
                />
              </div>

              <button
                type="submit"
                style={{
                  backgroundColor: '#9D7236',
                  color: '#000000',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.65rem',
                  fontWeight: '800',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  marginTop: '0.5rem',
                  boxShadow: '0 4px 14px rgba(157, 114, 54, 0.3)'
                }}
              >
                Transmitir Punto / POI a la Presidencia
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default DelegateView;
