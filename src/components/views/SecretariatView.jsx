import React, { Suspense, useEffect, useState } from 'react';
import {
  BarChart3, Building2, Calendar, ClipboardCheck, Clock, Dices, Download, FileText, Flame, FolderOpen, Globe, LayoutDashboard,
  Map, MessageSquare, Mic, Sliders, UserPlus, Users, Vote, X, Zap
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { getCurrentSpeaker } from '../../utils/speakerNotes';
import { LUAX_API_URL } from '../../services/luaxAccess';
import { useAvisos } from '../../services/avisos';
import { useGlobalHotkeys } from '../../hooks/useGlobalHotkeys';
import { usePantallaEncendida } from '../../hooks/usePantallaEncendida';
import BotonDeshacer from '../dashboard/BotonDeshacer';
import RelojEnCurso from '../dashboard/RelojEnCurso';
import { useDeshacer } from '../../hooks/useDeshacer';
import { useAvisosIgnorados } from '../../utils/announcementHelpers';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { useSession } from '../../context/SessionContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import conferenceService from '../../services/conferenceService';
import EmptyState from '../common/EmptyState';
import SecretariatDebateTimer from '../common/SecretariatDebateTimer';
import Campana from '../common/Campana';
import ConferenceBanner from '../common/ConferenceBanner';
import WidgetErrorBoundary from '../common/WidgetErrorBoundary';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import RequestsPanel from '../live/RequestsPanel';
import ConnectedPeersPanel from '../live/ConnectedPeersPanel';
import MensajeriaComite from '../messaging/MensajeriaComite';
import MensajeriaConferencia from '../messaging/MensajeriaConferencia';
import AccessibilityModal from '../modals/AccessibilityModal';
import SecretariatSettingsModal from '../modals/SecretariatSettingsModal';
import DocumentosComite from '../documentos/DocumentosComite';
import MatrizPaises from '../widgets/MatrizPaises';
import HistoricoDelegaciones from '../widgets/HistoricoDelegaciones';
import EstablecerAgenda from '../widgets/EstablecerAgenda';
import ImportarPaises from '../widgets/ImportarPaises';
import GestorCrisis from '../widgets/GestorCrisis';
import VotacionOficial from '../widgets/VotacionOficial';
import MapaVotacion from '../widgets/MapaVotacion';
import AnadirPaises from '../widgets/AnadirPaises';
import PizarraMociones from '../widgets/PizarraMociones';
import SelectorAleatorio from '../widgets/SelectorAleatorio';
import ColaOradores from './ColaOradores';
import './SecretariatView.css';

const PanelRapido = lazyWithRetry(() => import('../scoring/PanelRapido'), 'PanelRapido');
const VistaPuntuacion = lazyWithRetry(() => import('../scoring/VistaPuntuacion'), 'VistaPuntuacion');

// Selector de las partes de una pestaña.
const Partes = ({ etiqueta, partes, actual, alElegir, className = '' }) => (
  <div className={`secretariat-inbox-tabs ${className}`} role="group" aria-label={etiqueta}>
    {partes.map(({ id, label, icon: Icon, count }) => (
      <button key={id} type="button" aria-pressed={actual === id} onClick={() => alElegir(id)}>
        <Icon size={15} aria-hidden="true" />{label}{count > 0 && <b className="dashboard-unread">{count}</b>}
      </button>
    ))}
  </div>
);

// «Mesa privada»: la pantalla de los chairs mientras la principal se proyecta. En otra pestaña de este
// navegador va con la principal, con sala o sin ella (services/canalLocal.js); en otro dispositivo entra en
// la sala con su contraseña o su perfil (rol `secretariat` en el servidor).
export default function SecretariatView({ isLight: propIsLight, onExit }) {
  const { t } = useTranslation();
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight ?? contextIsLight;
  const session = useSession();
  const { paises, oradoresCola, oradoresCaucus, caucusActivo, agendaSesion, tipoSesion, cambiarTipoSesion, aplicarEstadoExterno } = session;
  const {
    role, roomId, notes, unreadNotesCount, connectedPeers, connectionStatus, leaveRoom, roomSettings, updateRoomSettings, speakingRequests = [],
    enmiendasPropuestas = [], kick, setStateReceiver, setViewMode, esPestanaDeMesa
  } = useLiveRoom();

  const enSala = ['connected', 'reconnecting'].includes(connectionStatus);
  const rol = role === 'chair' ? 'chair' : 'secretariat'; // con qué sesión habla con el servidor
  const [pestana, setPestana] = useState('DEBATE');
  const [anadiendo, setAnadiendo] = useState(false);
  const [parteDebate, setParteDebate] = useState('ORADORES'); // en un móvil no caben las colas y puntuar a la vez
  const [parteSolicitudes, setParteSolicitudes] = useState('SOLICITUDES');
  const [parteMensajes, setParteMensajes] = useState('NOTAS');
  const [parteVotacion, setParteVotacion] = useState('OFICIAL');
  const [parteComite, setParteComite] = useState('MATRIZ');
  const [accesoAbierto, setAccesoAbierto] = useState(false);
  const [ajustesAbiertos, setAjustesAbiertos] = useState(false);
  const [volverAbierto, setVolverAbierto] = useState(false);

  usePantallaEncendida();

  // Cada estado del comité que manda el servidor se aplica a lo que muestra esta pestaña.
  useEffect(() => {
    setStateReceiver((estado, meta) => aplicarEstadoExterno(estado, meta));
    return () => setStateReceiver(null);
  }, [setStateReceiver, aplicarEstadoExterno]);

  // Las piezas de puntuar piden pestañas de la principal (irAPestana): aquí son estas.
  useEffect(() => {
    const ir = (e) => {
      if (e.detail === 'INFO') setPestana('PUNTUACION');
      if (e.detail === 'COMIENZO') { setPestana('COMITE'); setParteComite('MATRIZ'); }
    };
    window.addEventListener('openmun_ir_a_pestana', ir);
    return () => window.removeEventListener('openmun_ir_a_pestana', ir);
  }, []);

  // ── La conferencia, si la hay ──
  const confActiva = conferenceService.obtenerSesionActiva();
  const confId = confActiva?.id || localStorage.getItem('openmun_current_conf_id') || null;
  const comiteId = (localStorage.getItem('openmun_current_comite_id') || roomId || '').toLowerCase() || null;
  const nombreComite = session.nombreComite || t('ui.liveCommittee');
  const [comites, setComites] = useState([]);
  useEffect(() => {
    if (!confActiva?.id || !enSala) return;
    conferenceService.obtenerResumen(confActiva.id).then((res) => { if (Array.isArray(res?.comites)) setComites(res.comites); }).catch(() => {});
  }, [confActiva?.id, enSala]);
  const { avisos } = useAvisos({ conferenciaId: enSala ? confId?.toLowerCase() || null : null, comiteId, rol });
  const ignorados = useAvisosIgnorados();
  const avisosPendientes = avisos.filter(a => !ignorados.includes(String(a.id))).length;

  // ── Lo que está pasando ──
  const orador = getCurrentSpeaker(oradoresCola, oradoresCaucus, caucusActivo);
  const solicitudes = speakingRequests.length + enmiendasPropuestas.length;
  // Los turnos se aprueban en su propia cola; el resto (puntos, mociones, enmiendas), en Solicitudes.
  const fueraDeLasColas = speakingRequests.filter(r => !['GSL', 'CAUCUS'].includes(r.speechType)).length + enmiendasPropuestas.length;

  // Sin sala no hay solicitudes ni documentos; Mensajes explica cómo tenerlos.
  const pestanas = [
    { id: 'DEBATE', label: t('views.secretariat.tabDebate'), icon: Clock },
    { id: 'PUNTUACION', label: t('scoring.ui.title'), icon: ClipboardCheck },
    ...(enSala ? [{ id: 'SOLICITUDES', label: t('views.secretariat.tabRequests'), icon: Zap, badge: solicitudes }] : []),
    { id: 'MENSAJES', label: t('mesaPrivada.messages'), icon: MessageSquare, badge: enSala ? unreadNotesCount + avisosPendientes : 0 },
    { id: 'VOTACION', label: t('views.secretariat.tabVoting'), icon: Vote },
    { id: 'COMITE', label: t('views.secretariat.tabManagement'), icon: BarChart3 }
  ];
  const deSala = ['SOLICITUDES', 'DOCUMENTOS'];
  const activa = !enSala && deSala.includes(pestana) ? 'DEBATE' : pestana;

  // Los mismos atajos que la pestaña principal.
  const { deshacer, rehacer } = useDeshacer();
  useGlobalHotkeys({
    onUndo: deshacer,
    onRedo: rehacer,
    tabs: pestanas.map(p => p.id),
    onSwitchTab: tab => setPestana(tab === 'VOTING' ? 'VOTACION' : tab),
    onTogglePuntuar: () => { setPestana('DEBATE'); setParteDebate('PUNTUAR'); },
    onOpenQuickAddCountry: () => { setPestana('DEBATE'); setParteDebate('ORADORES'); setAnadiendo(true); }
  });

  // ── Salir ──
  const irA = (destino) => {
    setVolverAbierto(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    url.searchParams.delete('local');
    // Esta pestaña es la propia Mesa: cerrarla o pasar al panel no saca a nadie de la sala.
    if (destino === 'cerrar') {
      window.close();
      destino = 'panel'; // el navegador no deja cerrar una pestaña que no abrió la página
    }
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
    if (!esPestanaDeMesa) leaveRoom();
    if (destino === 'conferencia') {
      window.dispatchEvent(new CustomEvent('openmun_navigate_view', { detail: { view: 'conference', confId, mode: 'explore' } }));
      setViewMode('conference');
    } else if (esPestanaDeMesa || !onExit) setViewMode('chair');
    else onExit();
  };
  const salidas = [
    ...(confId && !esPestanaDeMesa ? [{ label: t('views.secretariat.backToConference'), icon: Building2, onClick: () => irA('conferencia') }] : []),
    { label: t('views.secretariat.backToDashboard'), icon: LayoutDashboard, onClick: () => irA('panel') },
    ...(esPestanaDeMesa ? [{ label: t('views.secretariat.closeTab'), icon: X, onClick: () => irA('cerrar') }] : [])
  ];

  const exportarNotas = () => {
    const celda = valor => `"${String(valor ?? '').replace(/"/g, '""')}"`;
    const filas = notes.map(n => [n.id, new Date(n.timestamp || Date.now()).toLocaleTimeString(), n.from, n.fromRole, n.to, n.type, n.text].map(celda).join(','));
    const url = URL.createObjectURL(new Blob([['ID,Fecha,De,Rol,Para,Tipo,Mensaje', ...filas].join('\n')], { type: 'text/csv;charset=utf-8;' }));
    Object.assign(document.createElement('a'), { href: url, download: `registro_notas_${roomId || 'openmun'}_${Date.now()}.csv` }).click();
    URL.revokeObjectURL(url);
  };
  const accion = (Icon, texto, alPulsar, count = 0) => (
    <button type="button" onClick={alPulsar}><Icon size={16} aria-hidden="true" /><span>{texto}</span>{count > 0 && <b className="dashboard-unread">{count}</b>}</button>
  );

  const widget = contenido => <div className="mesa-widget"><WidgetErrorBoundary>{contenido}</WidgetErrorBoundary></div>;

  return (
    <div className="dashboard-shell secretariat-shell">
      <AccessibilityModal isOpen={accesoAbierto} onClose={() => setAccesoAbierto(false)} />
      <SecretariatSettingsModal isOpen={ajustesAbiertos} onClose={() => setAjustesAbiertos(false)} roomSettings={roomSettings} updateRoomSettings={updateRoomSettings} />

      <ConsoleNavbar
        deshacer={<BotonDeshacer />}
        reloj={<RelojEnCurso onIr={() => setPestana('DEBATE')} />}
        title={t('views.secretariat.consoleTitle')}
        roleBadge={t('views.secretariat.badge')}
        roomId={enSala ? roomId : t('liveRoom.local')}
        liveRoom={enSala}
        connectedPeersCount={enSala ? connectedPeers.length : undefined}
        nombreComite={nombreComite}
        agendaSesion={agendaSesion}
        tipoSesion={tipoSesion || 'formal'}
        cambiarTipoSesion={cambiarTipoSesion}
        activeTab={activa}
        setActiveTab={setPestana}
        tabs={pestanas}
        isLight={isLight}
        toggleThemeMode={toggleThemeMode}
        setIsAccessOpen={setAccesoAbierto}
        onBack={() => setVolverAbierto(v => !v)}
        hasBackDropdown
        backDropdownOpen={volverAbierto}
        setBackDropdownOpen={setVolverAbierto}
        backOptions={salidas}
        sidebarActions={<>
          {accion(Flame, t('views.secretariat.tabCrisis'), () => setPestana('CRISIS'))}
          {enSala && LUAX_API_URL && accion(FolderOpen, t('documents.tab'), () => setPestana('DOCUMENTOS'))}
          {enSala && accion(Sliders, t('views.secretariat.settingsPermissions'), () => setAjustesAbiertos(true))}
          {enSala && accion(Download, t('views.secretariat.exportCsv'), exportarNotas)}
        </>}
        onExit={() => irA(confId && !esPestanaDeMesa ? 'conferencia' : 'panel')}
        exitConfirmMessage={esPestanaDeMesa ? undefined : t('views.secretariat.confirmExit')}
      />

      <Campana />
      {enSala && <ConferenceBanner isLight={isLight} role={rol} comiteId={comiteId} comiteNombre={nombreComite} comites={comites} />}

      <main className="openmun-main-content mesa-contenido">
        {activa === 'DEBATE' && (
          <div className="mesa-debate" data-parte={parteDebate}>
            <SecretariatDebateTimer oradorActual={orador} caucusActivo={caucusActivo} oradoresGSL={oradoresCola} oradoresCaucus={oradoresCaucus} />
            <Partes className="mesa-debate-partes" etiqueta={t('views.secretariat.tabDebate')} actual={parteDebate} alElegir={setParteDebate} partes={[
              { id: 'ORADORES', label: t('mesaPrivada.speakers'), icon: Mic, count: solicitudes },
              { id: 'PUNTUAR', label: t('scoring.ui.panel'), icon: ClipboardCheck }
            ]} />
            <div className="mesa-debate-principal">
              <div className="mesa-acciones">
                <button type="button" className="live-btn" aria-expanded={anadiendo} onClick={() => setAnadiendo(v => !v)}>
                  {anadiendo ? <X size={15} aria-hidden="true" /> : <UserPlus size={15} aria-hidden="true" />}{t(anadiendo ? 'mesaPrivada.closeAdd' : 'mesaPrivada.addCountries')}
                </button>
                {fueraDeLasColas > 0 && (
                  <button type="button" className="live-btn" onClick={() => { setPestana('SOLICITUDES'); setParteSolicitudes('SOLICITUDES'); }}>
                    <Zap size={15} aria-hidden="true" />{t('mesaPrivada.otherRequests', { count: fueraDeLasColas })}
                  </button>
                )}
              </div>
              {anadiendo && widget(<AnadirPaises />)}
              <div className="mesa-colas">
                <ColaOradores tipo="GSL" titulo={t('mesaPrivada.generalList')} vacia={t('ui.gslListEmpty')} oradores={oradoresCola} enTurno={!caucusActivo?.activo}
                  alReordenar={session.reordenarOradoresGSL} alMover={session.moverOrador} alQuitar={session.removerOrador} textoQuitar={t('ui.removeFromList')} />
                <ColaOradores tipo="CAUCUS" titulo={t('mesaPrivada.caucus')} vacia={t('ui.noCaucusSpeakers')} oradores={oradoresCaucus} enTurno={Boolean(caucusActivo?.activo)}
                  detalle={caucusActivo?.activo ? [t('agenda.active'), caucusActivo.tema].filter(Boolean).join(' · ') : t('ui.inactive')}
                  alReordenar={session.reordenarOradoresDebate} alMover={session.moverOradorCaucus} alQuitar={session.removerOradorCaucus} textoQuitar={t('ui.removeFromCaucus')} />
              </div>
            </div>
            <Suspense fallback={null}><PanelRapido fijo /></Suspense>
          </div>
        )}

        {activa === 'PUNTUACION' && <Suspense fallback={null}><VistaPuntuacion /></Suspense>}

        {activa === 'SOLICITUDES' && (
          <>
            <Partes etiqueta={t('views.secretariat.tabRequests')} actual={parteSolicitudes} alElegir={setParteSolicitudes} partes={[
              { id: 'SOLICITUDES', label: t('views.secretariat.speakingRequestsTab'), icon: Zap, count: solicitudes },
              { id: 'CONEXIONES', label: t('views.secretariat.connections'), icon: Users, count: connectedPeers.length }
            ]} />
            {parteSolicitudes === 'SOLICITUDES' && <div className="mesa-estrecho"><RequestsPanel /></div>}
            {parteSolicitudes === 'CONEXIONES' && <div className="mesa-estrecho"><ConnectedPeersPanel peers={connectedPeers} onKick={kick} /></div>}
          </>
        )}

        {activa === 'MENSAJES' && !enSala && (
          <EmptyState icon={MessageSquare} title={t('mesaPrivada.messagesOffline')} description={t('mesaPrivada.messagesOfflineHelp')} />
        )}
        {activa === 'MENSAJES' && enSala && (
          <>
            <Partes etiqueta={t('mesaPrivada.messages')} actual={parteMensajes} alElegir={setParteMensajes} partes={[
              { id: 'NOTAS', label: t('mesaPrivada.committeeMessages'), icon: MessageSquare, count: unreadNotesCount },
              { id: 'AVISOS', label: t('mesaPrivada.conferenceMessages'), icon: Globe, count: avisosPendientes }
            ]} />
            {parteMensajes === 'NOTAS' && (
              <MensajeriaComite currentRole={rol} currentComiteId={comiteId} currentComiteNombre={nombreComite} paises={paises} layout="split" showHeader={false} />
            )}
            {parteMensajes === 'AVISOS' && (
              <MensajeriaConferencia currentRole={rol} conferenciaId={confId} currentComiteId={comiteId} currentComiteNombre={nombreComite} comites={comites} layout="split" showHeader={false} />
            )}
          </>
        )}

        {activa === 'VOTACION' && (
          <>
            <Partes etiqueta={t('views.secretariat.tabVoting')} actual={parteVotacion} alElegir={setParteVotacion} partes={[
              { id: 'OFICIAL', label: t('mesaPrivada.rollCall'), icon: Vote }, { id: 'MAPA', label: t('mesaPrivada.votingMap'), icon: Map }
            ]} />
            {widget(parteVotacion === 'OFICIAL' ? <VotacionOficial /> : <MapaVotacion />)}
          </>
        )}

        {activa === 'COMITE' && (
          <>
            <Partes etiqueta={t('views.secretariat.tabManagement')} actual={parteComite} alElegir={setParteComite} partes={[
              { id: 'MATRIZ', label: t('mesaPrivada.attendance'), icon: Globe },
              { id: 'AGENDA', label: t('mesaPrivada.agenda'), icon: Calendar },
              { id: 'MOCIONES', label: t('sidebar.widgets.pizarra_mociones.title'), icon: FileText },
              { id: 'HISTORICO', label: t('ui.delegationHistory'), icon: BarChart3 },
              { id: 'IMPORTAR', label: t('sidebar.widgets.importar_paises.title'), icon: Users },
              { id: 'RULETA', label: t('ui.rouletteSelector'), icon: Dices }
            ]} />
            {widget({ MATRIZ: <MatrizPaises />, AGENDA: <EstablecerAgenda />, MOCIONES: <PizarraMociones />, HISTORICO: <HistoricoDelegaciones />,
              IMPORTAR: <ImportarPaises />, RULETA: <SelectorAleatorio /> }[parteComite])}
          </>
        )}

        {activa === 'CRISIS' && <div className="mesa-widget mesa-crisis"><GestorCrisis /></div>}
        {activa === 'DOCUMENTOS' && <div className="mesa-estrecho"><DocumentosComite comiteId={comiteId || ''} conferenciaId={confId} rol={rol} paises={paises || []} /></div>}
      </main>
    </div>
  );
}
