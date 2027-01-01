import { prepararMotoresDocumentos } from '../utils/motoresDocumentos';
import React, { useCallback, useState, useRef, useEffect, useMemo, Suspense } from 'react';
import { Cloud } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { createPortal } from 'react-dom';
import { useSegundaVentana } from '../hooks/useSegundaVentana';
import { lazyWithRetry } from '../utils/lazyWithRetry';
// To drag onto the projector; the button there makes it full screen.
const crearPantallaSala = () => window.open('', 'openmun_room_screen',
  `popup,width=${Math.min(1280, window.screen.availWidth)},height=${Math.min(720, window.screen.availHeight)}`);

// Modales y Componentes Comunes (Lazy loaded para agilizar carga inicial)
const AccessibilityModal = lazyWithRetry(() => import('../components/modals/AccessibilityModal'), 'AccessibilityModal');
const LiveRoomModal = lazyWithRetry(() => import('../components/modals/LiveRoomModal'), 'LiveRoomModal');
const CloudSessionsModal = lazyWithRetry(() => import('../components/modals/CloudSessionsModal'), 'CloudSessionsModal');
const ExportSessionModal = lazyWithRetry(() => import('../components/modals/ExportSessionModal'), 'ExportSessionModal');
const CommandPaletteModal = lazyWithRetry(() => import('../components/modals/CommandPaletteModal'), 'CommandPaletteModal');
const QuickAddCountryModal = lazyWithRetry(() => import('../components/modals/QuickAddCountryModal'), 'QuickAddCountryModal');
const DocumentosModal = lazyWithRetry(() => import('../components/documentos/DocumentosModal'), 'DocumentosModal');
const AvisosModal = lazyWithRetry(() => import('../components/modals/AvisosModal'), 'AvisosModal');
const RoomScreen = lazyWithRetry(() => import('../components/room/RoomScreen'), 'RoomScreen');
const EditorCamara = lazyWithRetry(() => import('../components/camara/EditorCamara'), 'EditorCamara');
const PanelRapido = lazyWithRetry(() => import('../components/scoring/PanelRapido'), 'PanelRapido');
const WidgetSidebar = lazyWithRetry(() => import('../components/panels/WidgetSidebar'), 'WidgetSidebar');


import Campana from '../components/common/Campana';
import CrisisBanner from '../components/crisis/CrisisBanner';
import ConferenceBanner from '../components/common/ConferenceBanner';
import LibreWidgetBanner from '../components/common/LibreWidgetBanner';
import WidgetErrorBoundary from '../components/common/WidgetErrorBoundary';
import { useToast } from '../context/ToastContext';
import HomePage from '../components/pages/HomePage';

// Componentes modulares del Dashboard
import FullscreenMenu from '../components/dashboard/FullscreenMenu';
import DashboardNavbar from '../components/dashboard/DashboardNavbar';
import WidgetGridBoard from '../components/dashboard/WidgetGridBoard';

// Contextos
import { useSession } from '../context/SessionContext';
import { useLiveRoom } from '../context/LiveRoomContext';
import { useAccessibility } from '../context/AccessibilityContext';
import conferenceService from '../services/conferenceService';
import useResolucionesComite from '../hooks/useResolucionesComite';
import { comiteDeLaSala } from '../services/documentos';
import { LUAX_API_URL } from '../services/luaxAccess';

// Utilidades y Hooks personalizados
import { validateSessionJSON } from '../utils/sessionValidator';
import { useConfirmarSustitucion } from '../hooks/useConfirmarSustitucion';
import { TAB_CONFIG, getDashboardTabs, updateDocumentTitleForTab } from '../utils/dashboardTabs';
import { useFullscreen } from '../hooks/useFullscreen';
import { useGridLayout } from '../hooks/useGridLayout';
import { useGlobalHotkeys } from '../hooks/useGlobalHotkeys';
import { useDeshacer } from '../hooks/useDeshacer';
import { estaEnSala, mayoriasDe, sumaVotos } from '../utils/votacion';
import { EDITAR_CAMARA } from '../components/camara/abrirEditor';

const Dashboard = () => {
  const { t } = useTranslation();
  const fileInputRef = useRef(null);

  // Estados de navegación y UI
  // A reload mid-session keeps the chair on the same tab instead of the landing page.
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const saved = sessionStorage.getItem('openmun_active_tab');
      if (saved === 'LIBRE') return 'CRISIS'; // modular mode starts off after a reload
      return saved && TAB_CONFIG[saved] ? saved : 'HOME';
    } catch {
      return 'HOME';
    }
  });
  useEffect(() => {
    try { sessionStorage.setItem('openmun_active_tab', activeTab); } catch { /* storage unavailable */ }
  }, [activeTab]);
  useEffect(() => prepararMotoresDocumentos(), []);
  const [isModular, setIsModular] = useState(false);
  const toggleModulation = () => {
    setIsSidebarOpen(false);
    setFocusedWidgetId(null);
    setActiveTab(tab => tab === 'LIBRE' ? 'CRISIS' : tab === 'CRISIS' ? 'LIBRE' : tab);
    setIsModular(value => !value);
  };
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [showLibreBanner, setShowLibreBanner] = useState(true);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isQuickCountryOpen, setIsQuickCountryOpen] = useState(false);
  const [isDocumentosOpen, setIsDocumentosOpen] = useState(false);
  const [isAvisosModalOpen, setIsAvisosModalOpen] = useState(false);
  const [isPuntuarOpen, setIsPuntuarOpen] = useState(false);
  const [editorCamara, setEditorCamara] = useState(null);
  useEffect(() => {
    const abrir = e => setEditorCamara(e.detail || {});
    window.addEventListener(EDITAR_CAMARA, abrir);
    return () => window.removeEventListener(EDITAR_CAMARA, abrir);
  }, []);
  const togglePuntuar = useCallback(() => setIsPuntuarOpen(abierto => !abierto), []);
  const { addToast, removeToast } = useToast();
  const confirmarSustitucion = useConfirmarSustitucion();

  // Contextos globales
  const session = useSession();
  // El autoguardado está parado: se queda a la vista hasta que la Mesa elija en la ventana de la nube, que ya lo dice.
  const { cloudConflicto } = session;
  useEffect(() => {
    if (!cloudConflicto || isCloudModalOpen) return undefined;
    const id = addToast({
      id: 'nube-conflicto',
      type: 'warning',
      duration: 0,
      title: t('cloud.conflictTitle'),
      message: t('cloud.conflictMessage', { name: cloudConflicto }),
      action: { label: t('cloud.conflictChoose'), icon: <Cloud size={13} aria-hidden="true" />, dismissOnClick: false, onClick: () => setIsCloudModalOpen(true) }
    });
    return () => removeToast(id);
  }, [cloudConflicto, isCloudModalOpen, addToast, removeToast, t]);
  const { tipo: tipoCamara, ambas } = session.camara || {};
  const tabs = useMemo(() => getDashboardTabs(isModular, tipoCamara && { tipo: tipoCamara, ambas }), [isModular, tipoCamara, ambas]);
  // Al crear una cámara o una crisis se enseña, en cuanto existe su pestaña.
  const [estrenar, setEstrenar] = useState(null);
  useEffect(() => { if (estrenar && tabs.includes(estrenar)) { setActiveTab(estrenar); setEstrenar(null); } }, [estrenar, tabs]);
  // La pestaña de la cámara se va con ella (otra plantilla, un comité vacío).
  useEffect(() => { if (['CAMARA', 'PERSONAJES'].includes(activeTab) && !tabs.includes(activeTab)) setActiveTab('COMIENZO'); }, [activeTab, tabs]);
  const liveRoom = useLiveRoom();
  const {
    config,
    setConfig,
    isLight,
    toggleThemeMode,
    isAccessOpen,
    setIsAccessOpen
  } = useAccessibility();

  // Hook de pantalla completa
  const { isMaximized, toggleMaximize, fullscreenMode, setFullscreenMode } = useFullscreen();
  // Lo que se proyecta no lleva notas: al presentar, el panel se cierra y no vuelve solo.
  useEffect(() => { if (isMaximized || activeTab === 'HOME') setIsPuntuarOpen(false); }, [isMaximized, activeTab]);

  const { deshacer, rehacer } = useDeshacer();

  // Hook de atajos de teclado globales
  useGlobalHotkeys({
    onOpenCommandPalette: () => setIsCommandPaletteOpen(prev => !prev),
    onOpenQuickAddCountry: () => setIsQuickCountryOpen(prev => !prev),
    onSwitchTab: (tab) => setActiveTab(tab),
    onTogglePuntuar: activeTab === 'HOME' || isMaximized ? undefined : togglePuntuar,
    onUndo: deshacer,
    onRedo: rehacer,
    tabs
  });

  // Borradores de «Resoluciones» que la Mesa abre en el controlador de enmiendas
  const salaDocumentos = comiteDeLaSala(liveRoom.roomId);
  const resolucionesComite = useResolucionesComite({ listar: false });
  const abrirResolucionEnControlador = async (doc) => {
    if (!(await resolucionesComite.abrir(doc, { lanzar: true }))) return;
    setIsDocumentosOpen(false);
    setActiveTab('ENMIENDAS');
    addToast({ title: t('ui.amendmentsResolution'), message: t('amendmentsSync.opened', { v0: doc.titulo || doc.nombre }), type: 'success' });
  };

  const { aplicarEstadoExterno } = session;
  const { setStateReceiver } = liveRoom;
  useEffect(() => {
    if (!setStateReceiver) return undefined;
    setStateReceiver((state, meta) => aplicarEstadoExterno(state, meta));
    return () => setStateReceiver(null);
  }, [setStateReceiver, aplicarEstadoExterno]);

  // Hook de cuadrícula de widgets (Drag & Drop, Resize, Toggles, Dimensiones)
  const {
    boardRef,
    boardW,
    widgets,
    cellW,
    cellH,
    maxRowUsed,
    boardHeight,
    focusedWidgetId,
    setFocusedWidgetId,
    activeInteraction,
    handleStartDrag,
    handleStartResize,
    handleToggleWidget,
    handleActivateAll,
    handleDeactivateAll,
    handleResetDefault,
    handleApplyTemplate,
    removeWidget
  } = useGridLayout({ activeTab, config, setConfig });

  const pantallaSala = useSegundaVentana(crearPantallaSala, t('roomScreen.windowTitle'));
  const abrirPantallaSala = async () => {
    if (!(await pantallaSala.abrir())) addToast({ title: t('roomScreen.open'), message: t('roomScreen.blocked'), type: 'error' });
  };

  // Quorum summary shown in the context bar on every working tab.
  const quorum = React.useMemo(() => {
    const paises = session.paises || [];
    const enSala = paises.filter(estaEnSala);
    const { simple, dosTercios } = mayoriasDe(sumaVotos(enSala));
    return { present: enSala.length, total: paises.length, simple, twoThirds: dosTercios };
  }, [session.paises]);

  // Actualización dinámica del título del documento
  useEffect(() => {
    updateDocumentTitleForTab(activeTab);
  }, [activeTab, t]);

  // Un widget puede pedir otra pestaña (irAPestana, hooks/usePuntuarUi.js)
  useEffect(() => {
    const ir = e => { if (TAB_CONFIG[e.detail]) setActiveTab(e.detail); };
    window.addEventListener('openmun_ir_a_pestana', ir);
    return () => window.removeEventListener('openmun_ir_a_pestana', ir);
  }, []);

  // Verificar si hay navegación pendiente (ej. entrar como Mesa desde Conferencia)
  useEffect(() => {
    try {
      const pendingNav = localStorage.getItem('openmun_pending_nav_tab');
      if (pendingNav) {
        localStorage.removeItem('openmun_pending_nav_tab');
        if (TAB_CONFIG[pendingNav]) {
          setActiveTab(pendingNav === 'LIBRE' ? 'CRISIS' : pendingNav);
        }
      }
    } catch (e) {
      console.error('Error procesando navegación pendiente:', e);
    }
  }, []);

  // Manejador de importación de archivo JSON de sesión
  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const rawContent = event.target.result;
        const validation = validateSessionJSON(rawContent);

        if (!validation.valid) {
          if (validation.errorType === 'SYNTAX_ERROR') {
            addToast({
              type: 'error',
              title: t('toast.invalidJsonSyntaxTitle', 'Error de Sintaxis JSON'),
              message: `${t('toast.invalidJsonSyntaxDesc', 'El archivo no contiene un JSON válido o está corrupto.')} (${validation.message})`,
              duration: 5000
            });
          } else {
            addToast({
              type: 'error',
              title: t('toast.invalidSessionFormatTitle', 'Estructura de Sesión Inválida'),
              message: validation.message || t('toast.invalidSessionFormatDesc', 'El archivo no contiene una estructura reconocida de sesión de OpenMUN.'),
              duration: 5000
            });
          }
          return;
        }

        if (validation.data.puntuacion !== undefined && !await confirmarSustitucion(validation.data.puntuacion)) return;

        const ok = session.cargarSesionJSON(validation.data, (newConfig) => {
          if (newConfig) {
            setConfig(newConfig);
          }
        });

        if (ok) {
          const cfg = validation.data.config || validation.data.openmun_config || (validation.data.localStorageSnapshot && validation.data.localStorageSnapshot.openmun_config);
          if (cfg) {
            try {
              const parsedCfg = typeof cfg === 'string' ? JSON.parse(cfg) : cfg;
              setConfig(parsedCfg);
            } catch (err) {
              console.error('Error parseando config importada:', err);
            }
          }
          addToast({
            type: 'success',
            title: t('toast.sessionLoadedTitle', '¡Sesión Cargada con Éxito!'),
            message: t('toast.sessionLoadedDesc', 'Todos los datos de la sesión han sido procesados y restaurados correctamente.'),
            duration: 4000
          });
        } else {
          addToast({
            type: 'error',
            title: t('toast.importErrorTitle', 'Error al Importar Sesión'),
            message: t('ui.couldNotApplyTheSession'),
            duration: 5000
          });
        }
      } catch (err) {
        addToast({
          type: 'error',
          title: t('toast.importErrorTitle', 'Error al Leer Archivo'),
          message: err.message,
          duration: 5000
        });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Estilos del tema base
  const themeStyles = {
    backgroundColor: 'var(--bg-color)',
    color: 'var(--text-color)',
    fontFamily: 'var(--font-family)',
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    transition: 'background-color 0.25s ease, color 0.25s ease'
  };

  return (
    <div className={`chair-workspace${isMaximized ? '' : ' dashboard-shell'}${isModular ? '' : ' is-fixed'}${isPuntuarOpen ? ' con-puntuar' : ''}`} style={themeStyles}>
      {/* File Input Oculto para Cargar Sesión */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".json"
        onChange={handleFileUpload}
        style={{ display: 'none' }}
      />

      {/* Modales y Notificaciones. Los que se montan solo al abrirse no se descargan antes; los que se abren
          con el teclado están siempre: quien pulsa Ctrl+K escribe enseguida, y esas teclas son atajos fuera de ellos. */}
      <Suspense fallback={null}>
        <AccessibilityModal
          isOpen={isAccessOpen}
          onClose={() => setIsAccessOpen(false)}
          config={config}
          setConfig={setConfig}
        />
        <LiveRoomModal
          isOpen={liveRoom.isLiveModalOpen}
          onClose={liveRoom.closeLiveModal}
          initialTab={liveRoom.liveModalTab}
        />
        {isCloudModalOpen && <CloudSessionsModal
          isOpen
          onClose={() => setIsCloudModalOpen(false)}
        />}
        {isExportModalOpen && <ExportSessionModal
          isOpen
          onClose={() => setIsExportModalOpen(false)}
        />}
        <CommandPaletteModal
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          activeTab={activeTab}
          isModular={isModular}
          setActiveTab={setActiveTab}
          openLiveModal={liveRoom.openLiveModal}
          openRoomScreen={abrirPantallaSala}
          openExportModal={() => setIsExportModalOpen(true)}
          openAccessModal={() => setIsAccessOpen(true)}
          openQuickAddCountry={() => setIsQuickCountryOpen(true)}
          openAvisosModal={() => setIsAvisosModalOpen(true)}
          openPuntuar={() => { if (activeTab === 'HOME') setActiveTab('GSL'); if (!isMaximized) setTimeout(() => setIsPuntuarOpen(true)); }}
        />
        <AvisosModal
          isOpen={isAvisosModalOpen}
          onClose={() => setIsAvisosModalOpen(false)}
          isLight={isLight}
          currentRole="chair"
          currentComiteId={(typeof window !== 'undefined' ? localStorage.getItem('openmun_current_comite_id') : null) || liveRoom.roomId || null}
          currentComiteNombre={session.nombreComite}
          conferenciaId={(typeof window !== 'undefined' ? localStorage.getItem('openmun_current_conf_id') : null) || conferenceService.obtenerSesionActiva()?.id || null}
        />
        {isDocumentosOpen && <DocumentosModal
          isOpen
          onClose={() => setIsDocumentosOpen(false)}
          comiteId={salaDocumentos.comiteId}
          conferenciaId={salaDocumentos.conferenciaId}
          rol="chair"
          paises={session.paises || []}
          onAbrirEnControlador={abrirResolucionEnControlador}
          documentoEnControlador={resolucionesComite.documentoOrigen?.id || null}
        />}
        <QuickAddCountryModal
          isOpen={isQuickCountryOpen}
          onClose={() => setIsQuickCountryOpen(false)}
          activeTab={activeTab}
        />
        <WidgetSidebar
          isOpen={isModular && isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          currentLayout={widgets}
          activeTab={activeTab}
          onToggleWidget={handleToggleWidget}
          onActivateAll={handleActivateAll}
          onDeactivateAll={handleDeactivateAll}
          onResetDefault={handleResetDefault}
          onApplyTemplate={handleApplyTemplate}
        />
      </Suspense>

      {pantallaSala.ventana && createPortal(
        <Suspense fallback={null}><RoomScreen ventana={pantallaSala.ventana.win} /></Suspense>, pantallaSala.ventana.contenedor)}

      {editorCamara && <Suspense fallback={null}><EditorCamara {...editorCamara} onClose={destino => { setEditorCamara(null); setEstrenar(destino || null); }} /></Suspense>}

      {isPuntuarOpen && !isMaximized && activeTab !== 'HOME' && (
        <WidgetErrorBoundary widgetId="puntuar" widgetTitle={t('scoring.ui.panel')} isLight={isLight}>
          <Suspense fallback={null}><PanelRapido onClose={() => setIsPuntuarOpen(false)} /></Suspense>
        </WidgetErrorBoundary>
      )}

      {/* Menú flotante en pantalla completa */}
      {isMaximized && (
        <FullscreenMenu
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          tabs={tabs}
          toggleMaximize={toggleMaximize}
          fullscreenMode={fullscreenMode}
          setFullscreenMode={setFullscreenMode}
          isLight={isLight}
          nombreComite={session.nombreComite}
        />
      )}

      {/* Barra de Navegación y Subheader Superior */}
      {!isMaximized && (
        <>
          <DashboardNavbar
            nombreComite={session.nombreComite}
            agendaSesion={session.agendaSesion}
            quorum={quorum}
            tipoSesion={session.tipoSesion}
            cambiarTipoSesion={session.cambiarTipoSesion}
            isModular={isModular}
            toggleModulation={toggleModulation}
            isSidebarOpen={isSidebarOpen}
            setIsSidebarOpen={setIsSidebarOpen}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            tabs={tabs}
            isLight={isLight}
            toggleThemeMode={toggleThemeMode}
            toggleMaximize={toggleMaximize}
            fullscreenMode={fullscreenMode}
            setFullscreenMode={setFullscreenMode}
            setIsAccessOpen={setIsAccessOpen}
            openCommandPalette={() => setIsCommandPaletteOpen(true)}
            openQuickAddCountry={() => setIsQuickCountryOpen(true)}
            openAvisosModal={() => setIsAvisosModalOpen(true)}
            togglePuntuar={togglePuntuar}
            isPuntuarOpen={isPuntuarOpen}
            openDocumentosModal={LUAX_API_URL ? () => setIsDocumentosOpen(true) : undefined}
            openLiveModal={liveRoom.openLiveModal}
            openRoomScreen={abrirPantallaSala}
            chairInRoom={liveRoom.chairInRoom}
            connectedPeers={liveRoom.connectedPeers}
            speakingRequests={liveRoom.speakingRequests}
            enmiendasPropuestas={liveRoom.enmiendasPropuestas}
            roomSettings={liveRoom.roomSettings}
            roomId={liveRoom.roomId}
            unreadNotesCount={liveRoom.unreadNotesCount}
            sessionMenuOpen={sessionMenuOpen}
            setSessionMenuOpen={setSessionMenuOpen}
            fileInputRef={fileInputRef}
            setIsExportModalOpen={setIsExportModalOpen}
            isCloudModalOpen={isCloudModalOpen}
            setIsCloudModalOpen={setIsCloudModalOpen}
            borrarDatosLocales={session.borrarDatosLocales}
            addToast={addToast}
          />



          {/* Banner Permanente de Alerta de Crisis Activa */}
          <Campana />
          <CrisisBanner isLight={isLight} />

          {/* Avisos para esta Mesa (de Staff, Secretaría, la organización…), como en las demás pantallas */}
          {LUAX_API_URL && (
            <ConferenceBanner
              role="chair"
              comiteId={(typeof window !== 'undefined' ? localStorage.getItem('openmun_current_comite_id') : null) || liveRoom.roomId || null}
            />
          )}

          {/* Banner Informativo de pestaña libre */}
          {isModular && activeTab === 'LIBRE' && showLibreBanner && (
            <LibreWidgetBanner
              isLight={isLight}
              onClose={() => setShowLibreBanner(false)}
            />
          )}


        </>
      )}

      {/* Vista Principal (HOME o Cuadrícula de Widgets) */}
      {activeTab === 'HOME' ? (
        <main style={{ flex: 1, padding: '1rem', overflowY: 'auto' }}>
          <HomePage
            onNavigateToComienzo={() => setActiveTab('COMIENZO')}
            onNavigateToJoin={() => liveRoom.setViewMode && liveRoom.setViewMode('join')}
            isLight={isLight}
          />
        </main>
      ) : (
        <WidgetGridBoard
          activeTab={activeTab}
          fixedLayout={!isModular}
          boardRef={boardRef}
          boardW={boardW}
          boardHeight={boardHeight}
          maxRowUsed={maxRowUsed}
          cellW={cellW}
          cellH={cellH}
          widgets={widgets}
          isLight={isLight}
          isMaximized={isMaximized}
          fullscreenMode={fullscreenMode}
          setFullscreenMode={setFullscreenMode}
          toggleMaximize={toggleMaximize}
          activeInteraction={activeInteraction}
          focusedWidgetId={focusedWidgetId}
          setFocusedWidgetId={setFocusedWidgetId}
          handleStartDrag={handleStartDrag}
          handleStartResize={handleStartResize}
          removeWidget={removeWidget}
        />
      )}
    </div>
  );
};

export default Dashboard;
