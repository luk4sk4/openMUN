import { sessionStore as localStorage } from '../utils/sessionStorage';
import React, { useState, useRef, useEffect, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PanelLeftClose,
  PanelLeftOpen,
  Megaphone,
  LayoutGrid,
  Sliders,
  Sun,
  Moon
} from 'lucide-react';
import { lazyWithRetry } from '../utils/lazyWithRetry';

// Modales y Componentes Comunes (Lazy loaded para agilizar carga inicial)
const AccessibilityModal = lazyWithRetry(() => import('../components/modals/AccessibilityModal'), 'AccessibilityModal');
const LiveSessionModal = lazyWithRetry(() => import('../components/modals/LiveSessionModal'), 'LiveSessionModal');
const DriveSessionsModal = lazyWithRetry(() => import('../components/modals/DriveSessionsModal'), 'DriveSessionsModal');
const CloudSessionsModal = lazyWithRetry(() => import('../components/modals/CloudSessionsModal'), 'CloudSessionsModal');
const ExportSessionModal = lazyWithRetry(() => import('../components/modals/ExportSessionModal'), 'ExportSessionModal');
const CommandPaletteModal = lazyWithRetry(() => import('../components/modals/CommandPaletteModal'), 'CommandPaletteModal');
const QuickAddCountryModal = lazyWithRetry(() => import('../components/modals/QuickAddCountryModal'), 'QuickAddCountryModal');
const AvisosModal = lazyWithRetry(() => import('../components/modals/AvisosModal'), 'AvisosModal');
const WidgetSidebar = lazyWithRetry(() => import('../components/panels/WidgetSidebar'), 'WidgetSidebar');

import PermanentCrisisBanner from '../components/common/PermanentCrisisBanner';
import LibreWidgetBanner from '../components/common/LibreWidgetBanner';
import OpenMunLogo from '../components/common/OpenMunLogo';
import LanguageSelector from '../components/common/LanguageSelector';
import { useToast } from '../context/ToastContext';
import HomePage from '../components/pages/HomePage';

// Componentes modulares del Dashboard
import FullscreenMenu from '../components/dashboard/FullscreenMenu';
import DashboardNavbar from '../components/dashboard/DashboardNavbar';
import DashboardSubheader from '../components/dashboard/DashboardSubheader';
import WidgetGridBoard from '../components/dashboard/WidgetGridBoard';

// Contextos
import { useSession } from '../context/SessionContext';
import { useP2P } from '../context/P2PContext';
import { useAccessibility } from '../context/AccessibilityContext';
import conferenceService from '../services/conferenceService';

// Utilidades y Hooks personalizados
import { validateSessionJSON } from '../utils/sessionValidator';
import { TAB_CONFIG, DASHBOARD_TABS, updateDocumentTitleForTab } from '../utils/dashboardTabs';
import { useFullscreen } from '../hooks/useFullscreen';
import { useDashboardP2P } from '../hooks/useDashboardP2P';
import { useGridLayout } from '../hooks/useGridLayout';
import { useGlobalHotkeys } from '../hooks/useGlobalHotkeys';

const Dashboard = () => {
  const { t } = useTranslation();
  const fileInputRef = useRef(null);

  // Estados de navegación y UI
  const [activeTab, setActiveTab] = useState('HOME');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [isNavCollapsed, setIsNavCollapsed] = useState(() => {
    try {
      return localStorage.getItem('openmun_nav_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [showLibreBanner, setShowLibreBanner] = useState(true);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [isDriveModalOpen, setIsDriveModalOpen] = useState(false);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isQuickCountryOpen, setIsQuickCountryOpen] = useState(false);
  const [isAvisosModalOpen, setIsAvisosModalOpen] = useState(false);
  const { addToast } = useToast();

  // Contextos globales
  const session = useSession();
  const p2p = useP2P();
  const {
    config,
    setConfig,
    isLight,
    toggleThemeMode,
    isAccessOpen,
    setIsAccessOpen
  } = useAccessibility();

  const toggleNavCollapsed = () => {
    setIsNavCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('openmun_nav_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Hook de atajos de teclado globales
  useGlobalHotkeys({
    onOpenCommandPalette: () => setIsCommandPaletteOpen(prev => !prev),
    onOpenQuickAddCountry: () => setIsQuickCountryOpen(prev => !prev),
    onSwitchTab: tab => setActiveTab(tab),
    activeTab
  });

  // Hook de pantalla completa
  const { isMaximized, toggleMaximize } = useFullscreen();

  // Hook de sincronización y handlers P2P
  useDashboardP2P({ session, p2p });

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

  // Actualización dinámica del título del documento
  useEffect(() => {
    updateDocumentTitleForTab(activeTab);
  }, [activeTab]);

  // Verificar si hay navegación pendiente (ej. entrar como Mesa desde Conferencia)
  useEffect(() => {
    try {
      const pendingNav = localStorage.getItem('openmun_pending_nav_tab');
      if (pendingNav) {
        localStorage.removeItem('openmun_pending_nav_tab');
        if (TAB_CONFIG[pendingNav]) {
          setActiveTab(pendingNav);
        }
      }
    } catch (e) {
      console.error('Error procesando navegación pendiente:', e);
    }
  }, []);

  // Manejador de importación de archivo JSON de sesión
  const handleFileUpload = e => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = event => {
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

        const ok = session.cargarSesionJSON(validation.data, newConfig => {
          if (newConfig) {
            setConfig(newConfig);
          }
        });

        if (ok) {
          const cfg =
            validation.data.config ||
            validation.data.openmun_config ||
            (validation.data.localStorageSnapshot && validation.data.localStorageSnapshot.openmun_config);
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
            message: 'No se pudo aplicar la sesión.',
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

  return (
    <div className="tactile-shell">
      {/* File Input Oculto para Cargar Sesión */}
      <input
        type="file"
        ref={fileInputRef}
        accept=".json"
        onChange={handleFileUpload}
        style={{ display: 'none' }}
      />

      {/* Modales y Notificaciones */}
      <Suspense fallback={null}>
        <AccessibilityModal
          isOpen={isAccessOpen}
          onClose={() => setIsAccessOpen(false)}
          config={config}
          setConfig={setConfig}
        />
        <LiveSessionModal
          isOpen={p2p.isLiveModalOpen}
          onClose={p2p.closeLiveModal}
          isLight={isLight}
        />
        <DriveSessionsModal
          isOpen={isDriveModalOpen}
          onClose={() => setIsDriveModalOpen(false)}
        />
        <CloudSessionsModal
          isOpen={isCloudModalOpen}
          onClose={() => setIsCloudModalOpen(false)}
        />
        <ExportSessionModal
          isOpen={isExportModalOpen}
          onClose={() => setIsExportModalOpen(false)}
        />
        <CommandPaletteModal
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          openLiveModal={p2p.openLiveModal}
          openExportModal={() => setIsExportModalOpen(true)}
          openAccessModal={() => setIsAccessOpen(true)}
          openQuickAddCountry={() => setIsQuickCountryOpen(true)}
          openAvisosModal={() => setIsAvisosModalOpen(true)}
        />
        <AvisosModal
          isOpen={isAvisosModalOpen}
          onClose={() => setIsAvisosModalOpen(false)}
          isLight={isLight}
          currentRole="chair"
          currentComiteId={
            (typeof window !== 'undefined' ? localStorage.getItem('openmun_current_comite_id') : null) ||
            p2p.roomId ||
            null
          }
          currentComiteNombre={session.nombreComite}
          conferenciaId={
            (typeof window !== 'undefined' ? localStorage.getItem('openmun_current_conf_id') : null) ||
            conferenceService.obtenerSesionActiva()?.id ||
            null
          }
        />
        <QuickAddCountryModal
          isOpen={isQuickCountryOpen}
          onClose={() => setIsQuickCountryOpen(false)}
          activeTab={activeTab}
        />
        <WidgetSidebar
          isOpen={isSidebarOpen}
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

      {/* ── SIDEBAR IZQUIERDO COMPRIMIBLE (Sobre el Ground, oculto en Modo Proyector) ── */}
      {!isMaximized && (
        <aside
          className="tactile-sidebar openmun-desktop-only"
          style={{
            width: isNavCollapsed ? '60px' : '220px',
            minHeight: '100vh',
            padding: '0.55rem 0.55rem 0.75rem 0.55rem',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between'
          }}
        >
          {/* Parte Superior: Marca + Fases de Sesión */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {/* Cabecera del Sidebar: Logo OpenMUN + Botón Plegar/Desplegar */}
            <div
              style={{
                height: '42px',
                padding: isNavCollapsed ? '0' : '0 0.35rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: isNavCollapsed ? 'center' : 'space-between',
                gap: '0.4rem'
              }}
            >
              {!isNavCollapsed && (
                <div
                  onClick={() => setActiveTab('HOME')}
                  style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', minWidth: 0 }}
                  title={t('header.homeTooltip', 'OpenMUN - Ir a Inicio')}
                >
                  <OpenMunLogo height={26} isLight={isLight} showText={true} />
                </div>
              )}

              <button
                type="button"
                onClick={toggleNavCollapsed}
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--ink-10)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
                title={isNavCollapsed ? 'Expandir navegación lateral' : 'Comprimir navegación lateral'}
              >
                {isNavCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              </button>
            </div>

            {/* Grupo SESIÓN */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {!isNavCollapsed && (
                <div
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: 'var(--ink-9)',
                    padding: '0.2rem 0.65rem 0.35rem 0.65rem'
                  }}
                >
                  {t('sidebar.sessionGroup', 'Sesión')}
                </div>
              )}

              {DASHBOARD_TABS.map(tab => {
                const TabIcon = TAB_CONFIG[tab]?.Icon;
                const label = t(TAB_CONFIG[tab]?.labelKey, TAB_CONFIG[tab]?.label || tab);
                const isActiva = activeTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`tactile-sidebar-item ${isActiva ? 'is-active' : ''}`}
                    style={{
                      justifyContent: isNavCollapsed ? 'center' : 'flex-start',
                      padding: isNavCollapsed ? '0' : '0 0.65rem'
                    }}
                    title={label}
                  >
                    {TabIcon && (
                      <TabIcon
                        size={15}
                        style={{
                          flexShrink: 0,
                          color: isActiva ? 'var(--btn-bg)' : 'currentColor'
                        }}
                      />
                    )}
                    {!isNavCollapsed && <span>{label}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Parte Inferior: Herramientas + Idioma + Tema */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ height: '0.5px', backgroundColor: 'var(--hairline)', margin: '0.2rem 0.35rem' }} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
              {!isNavCollapsed && (
                <div
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                    color: 'var(--ink-9)',
                    padding: '0.1rem 0.65rem 0.3rem 0.65rem'
                  }}
                >
                  {t('sidebar.toolsGroup', 'Herramientas')}
                </div>
              )}

              {/* Mensajería & Avisos */}
              <button
                type="button"
                onClick={() => setIsAvisosModalOpen(true)}
                className="tactile-sidebar-item"
                style={{
                  justifyContent: isNavCollapsed ? 'center' : 'flex-start',
                  padding: isNavCollapsed ? '0' : '0 0.65rem'
                }}
                title={t('avisos.navTitle', 'Centro de Mensajería & Avisos')}
              >
                <Megaphone size={15} style={{ flexShrink: 0 }} />
                {!isNavCollapsed && <span style={{ flex: 1 }}>{t('header.announcements', 'Mensajería')}</span>}
                {p2p.unreadNotesCount > 0 && (
                  <span
                    className="tabular-nums"
                    style={{
                      backgroundColor: '#ef4444',
                      color: '#ffffff',
                      borderRadius: '9999px',
                      fontSize: '0.65rem',
                      fontWeight: 600,
                      padding: '0 5px',
                      height: '16px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}
                  >
                    {p2p.unreadNotesCount}
                  </span>
                )}
              </button>

              {/* Catálogo de Módulos (Widgets) */}
              <button
                type="button"
                onClick={() => setIsSidebarOpen(prev => !prev)}
                className={`tactile-sidebar-item ${isSidebarOpen ? 'is-active' : ''}`}
                style={{
                  justifyContent: isNavCollapsed ? 'center' : 'flex-start',
                  padding: isNavCollapsed ? '0' : '0 0.65rem'
                }}
                title={t('header.widgetsTooltip', 'Catálogo y Gestor de Módulos')}
              >
                <LayoutGrid size={15} style={{ flexShrink: 0 }} />
                {!isNavCollapsed && (
                  <>
                    <span style={{ flex: 1 }}>{t('header.widgets', 'Widgets')}</span>
                    {activeTab !== 'HOME' && (
                      <span
                        className="tabular-nums"
                        style={{
                          fontSize: '0.68rem',
                          color: 'var(--ink-9)',
                          backgroundColor: 'var(--surface-well)',
                          padding: '1px 6px',
                          borderRadius: '9999px'
                        }}
                      >
                        {widgets.length}
                      </span>
                    )}
                  </>
                )}
              </button>

              {/* Ajustes y Accesibilidad */}
              <button
                type="button"
                onClick={() => setIsAccessOpen(true)}
                className="tactile-sidebar-item"
                style={{
                  justifyContent: isNavCollapsed ? 'center' : 'flex-start',
                  padding: isNavCollapsed ? '0' : '0 0.65rem'
                }}
                title={t('accessibility.title', 'Ajustes de Apariencia y Accesibilidad')}
              >
                <Sliders size={15} style={{ flexShrink: 0 }} />
                {!isNavCollapsed && <span>{t('sidebar.settings', 'Ajustes')}</span>}
              </button>
            </div>

            {/* Pie del Sidebar: Selector de Idioma + Conmutador Rápido de Tema */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: isNavCollapsed ? 'center' : 'space-between',
                gap: '0.35rem',
                padding: isNavCollapsed ? '0' : '0.2rem 0.25rem 0 0.25rem'
              }}
            >
              {!isNavCollapsed && (
                <div style={{ flex: 1, minWidth: 0 }}>
                  <LanguageSelector showIcon={false} />
                </div>
              )}
              <button
                type="button"
                onClick={toggleThemeMode}
                className="tactile-btn-secondary"
                style={{ width: '30px', height: '30px', padding: 0, flexShrink: 0 }}
                title={isLight ? t('header.darkMode', 'Modo Oscuro') : t('header.lightMode', 'Modo Claro')}
              >
                {isLight ? <Moon size={14} /> : <Sun size={14} />}
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* ── PANEL PRINCIPAL DE TRABAJO (Flotante sobre el Ground) ── */}
      <div
        className="tactile-workspace-panel"
        style={isMaximized ? { margin: 0, borderRadius: 0, boxShadow: 'none' } : undefined}
      >
        {/* Cabecera de Retransmisión en Modo Proyector / Pantalla Completa */}
        {isMaximized && (
          <FullscreenMenu
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            tabs={DASHBOARD_TABS}
            toggleMaximize={toggleMaximize}
            isLight={isLight}
            toggleThemeMode={toggleThemeMode}
            nombreComite={session.nombreComite}
            agendaSesion={session.agendaSesion}
            tipoSesion={session.tipoSesion}
            paises={session.paises}
          />
        )}

        {/* Cabecera Contextual y Barra de Pestañas Móvil (cuando no está en Modo Proyector) */}
        {!isMaximized && (
          <>
            <DashboardNavbar
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              isLight={isLight}
              toggleMaximize={toggleMaximize}
              openCommandPalette={() => setIsCommandPaletteOpen(true)}
              isEditMode={isEditMode}
              setIsEditMode={setIsEditMode}
              nombreComite={session.nombreComite}
              agendaSesion={session.agendaSesion}
              openLiveModal={p2p.openLiveModal}
              connectionStatus={p2p.connectionStatus}
              connectedPeers={p2p.connectedPeers}
              speakingRequests={p2p.speakingRequests}
              roomSettings={p2p.roomSettings}
              roomId={p2p.roomId}
              sessionMenuOpen={sessionMenuOpen}
              setSessionMenuOpen={setSessionMenuOpen}
              isDriveLinked={session.isDriveLinked}
              driveSyncStatus={session.driveSyncStatus}
              driveUser={session.driveUser}
              driveFileName={session.driveFileName}
              fileInputRef={fileInputRef}
              setIsExportModalOpen={setIsExportModalOpen}
              setIsDriveModalOpen={setIsDriveModalOpen}
              isCloudModalOpen={isCloudModalOpen}
              setIsCloudModalOpen={setIsCloudModalOpen}
              conectarGoogleDrive={session.conectarGoogleDrive}
              desconectarGoogleDrive={session.desconectarGoogleDrive}
              sincronizarDriveManual={session.sincronizarDriveManual}
              borrarDatosLocales={session.borrarDatosLocales}
              addToast={addToast}
            />

            {/* Barra de Pestañas para Móviles (<= 768px) */}
            <div
              className="openmun-mobile-only openmun-nav-tabs-container"
              style={{
                borderBottom: '0.5px solid var(--hairline)',
                backgroundColor: 'var(--surface-panel)',
                padding: '0.35rem 0.75rem'
              }}
            >
              <div className="openmun-nav-tabs-list" style={{ display: 'flex', gap: '4px' }}>
                {DASHBOARD_TABS.map(tab => {
                  const TabIcon = TAB_CONFIG[tab]?.Icon;
                  const label = t(TAB_CONFIG[tab]?.labelKey, TAB_CONFIG[tab]?.label || tab);
                  const isActiva = activeTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setActiveTab(tab)}
                      className="openmun-nav-tab-btn"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        height: '30px',
                        padding: '0 0.65rem',
                        borderRadius: '6px',
                        border: 'none',
                        backgroundColor: isActiva ? 'var(--btn-bg)' : 'transparent',
                        color: isActiva ? '#ffffff' : 'var(--ink-10)',
                        fontWeight: isActiva ? 600 : 500,
                        fontSize: '0.76rem'
                      }}
                    >
                      {TabIcon && <TabIcon size={13} />}
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Banner Permanente de Alerta de Crisis Activa */}
            <PermanentCrisisBanner isLight={isLight} />

            {/* Banner Informativo de pestaña libre */}
            {activeTab === 'LIBRE' && showLibreBanner && (
              <LibreWidgetBanner isLight={isLight} onClose={() => setShowLibreBanner(false)} />
            )}

            {/* Subheader Estructural de Fase + Franja de Quórum (Fuera de HOME) */}
            {activeTab !== 'HOME' && (
              <DashboardSubheader
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                paises={session.paises}
                nombreComite={session.nombreComite}
                agendaSesion={session.agendaSesion}
                tipoSesion={session.tipoSesion}
                cambiarTipoSesion={session.cambiarTipoSesion}
                isLight={isLight}
                openQuickAddCountry={() => setIsQuickCountryOpen(true)}
                openWidgetCatalog={() => setIsSidebarOpen(true)}
              />
            )}
          </>
        )}

        {/* En Modo Proyector: mantener visible el banner de crisis si está activo */}
        {isMaximized && <PermanentCrisisBanner isLight={isLight} />}

        {/* Vista Principal (HOME o Lienzo Modular de Fase) */}
        {activeTab === 'HOME' ? (
          <main style={{ flex: 1, padding: '1rem 1.25rem', overflowY: 'auto' }}>
            <HomePage
              onNavigateToComienzo={() => setActiveTab('COMIENZO')}
              onNavigateToJoin={() => p2p.setViewMode && p2p.setViewMode('join')}
              isLight={isLight}
            />
          </main>
        ) : (
          <WidgetGridBoard
            boardRef={boardRef}
            boardW={boardW}
            boardHeight={boardHeight}
            maxRowUsed={maxRowUsed}
            cellW={cellW}
            cellH={cellH}
            widgets={widgets}
            isLight={isLight}
            isEditMode={!isMaximized && isEditMode}
            isSidebarOpen={!isMaximized && isSidebarOpen}
            handleResetDefault={handleResetDefault}
            setIsSidebarOpen={setIsSidebarOpen}
            activeInteraction={activeInteraction}
            focusedWidgetId={focusedWidgetId}
            setFocusedWidgetId={setFocusedWidgetId}
            handleStartDrag={handleStartDrag}
            handleStartResize={handleStartResize}
            removeWidget={removeWidget}
          />
        )}
      </div>
    </div>
  );
};

export default Dashboard;
