import React from 'react';
import { Maximize2, Search, Lock, Unlock, Landmark, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import SessionMenuDropdown from './SessionMenuDropdown';
import { TAB_CONFIG } from '../../utils/dashboardTabs';

const DashboardNavbar = ({
  activeTab,
  setActiveTab,
  isLight,
  toggleMaximize,
  openCommandPalette,
  // Layout edit mode
  isEditMode,
  setIsEditMode,
  // Context info
  nombreComite,
  agendaSesion,
  // Props P2P
  openLiveModal,
  connectionStatus,
  connectedPeers,
  speakingRequests,
  roomSettings,
  roomId,
  // Props Session Dropdown
  sessionMenuOpen,
  setSessionMenuOpen,
  isDriveLinked,
  driveSyncStatus,
  driveUser,
  driveFileName,
  fileInputRef,
  setIsExportModalOpen,
  setIsDriveModalOpen,
  isCloudModalOpen,
  setIsCloudModalOpen,
  conectarGoogleDrive,
  desconectarGoogleDrive,
  sincronizarDriveManual,
  borrarDatosLocales,
  addToast
}) => {
  const { t } = useTranslation();
  const isLiveActive = connectionStatus === 'host_active';
  const currentTabLabel = t(TAB_CONFIG[activeTab]?.labelKey, TAB_CONFIG[activeTab]?.label || activeTab);

  return (
    <header
      className="openmun-topbar"
      style={{
        position: 'relative',
        zIndex: 920,
        height: '52px',
        minHeight: '52px',
        padding: '0 1.25rem',
        backgroundColor: 'var(--surface-panel)',
        borderBottom: '0.5px solid var(--hairline)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        userSelect: 'none'
      }}
    >
      {/* ── IZQUIERDA: Breadcrumb Contextual (Sesión / Comité / Fase + Tema de Agenda) ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0, flex: 1 }}>
        <button
          onClick={() => setActiveTab('COMIENZO')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            background: 'transparent',
            border: 'none',
            padding: '0.25rem 0.45rem',
            borderRadius: '6px',
            color: 'var(--ink-10)',
            fontSize: '0.8125rem',
            fontWeight: 500,
            cursor: 'pointer',
            minWidth: 0
          }}
          title={t('header.sessionBreadcrumb', 'Ir a configuración de sesión')}
        >
          <Landmark size={14} style={{ color: 'var(--ink-9)', flexShrink: 0 }} />
          <span style={{ color: 'var(--ink-10)', flexShrink: 0 }}>
            {t('header.sessionLabel', 'Sesión')}
          </span>
          <ChevronRight size={13} style={{ color: 'var(--ink-8)', flexShrink: 0 }} />
          <span
            style={{
              color: 'var(--ink-12)',
              fontWeight: 600,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              maxWidth: '220px'
            }}
          >
            {nombreComite || t('header.noCommittee', 'Comité General')}
          </span>
        </button>

        {activeTab !== 'HOME' && (
          <>
            <ChevronRight size={13} style={{ color: 'var(--ink-8)', flexShrink: 0 }} />
            <span
              style={{
                fontSize: '0.8125rem',
                fontWeight: 500,
                color: 'var(--ink-11)',
                whiteSpace: 'nowrap'
              }}
            >
              {currentTabLabel}
            </span>
          </>
        )}

        {agendaSesion?.temaActual && (
          <div
            className="openmun-desktop-only"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              marginLeft: '0.35rem',
              padding: '0.18rem 0.6rem',
              borderRadius: '9999px',
              backgroundColor: 'var(--surface-well)',
              color: 'var(--ink-11)',
              fontSize: '0.75rem',
              fontWeight: 500,
              maxWidth: '280px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
            title={agendaSesion.temaActual}
          >
            <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: 'var(--btn-bg)', flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {agendaSesion.temaActual}
            </span>
          </div>
        )}
      </div>

      {/* ── DERECHA: Estado En Vivo, Buscador (⌘K), Modo Edición Layout, Menú de Sesión y Proyector ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
        {/* Píldora En Vivo (P2P / Sala) */}
        <button
          onClick={openLiveModal}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            height: '30px',
            padding: '0 0.65rem',
            borderRadius: '9999px',
            border: 'none',
            backgroundColor: isLiveActive
              ? (isLight ? 'rgba(5, 150, 105, 0.12)' : 'rgba(16, 185, 129, 0.14)')
              : 'var(--surface-control)',
            color: isLiveActive
              ? (isLight ? '#047857' : '#34d399')
              : 'var(--ink-11)',
            boxShadow: isLiveActive
              ? (isLight
                  ? '0 0 0 1px rgba(5, 150, 105, 0.22), 0 1px 2px rgba(5, 150, 105, 0.12)'
                  : '0 0 0 0.5px rgba(52, 211, 153, 0.35), 0 1px 2px rgba(0, 0, 0, 0.5)')
              : 'var(--shadow-button)',
            fontSize: '0.75rem',
            fontWeight: 600,
            cursor: 'pointer',
            position: 'relative'
          }}
          title={
            isLiveActive
              ? `${t('liveSession.title', 'Sesión en Vivo')}: ${roomId || 'En vivo'} (${connectedPeers?.length || 0})`
              : t('liveSession.title', 'Iniciar o configurar Sesión en Vivo')
          }
        >
          <span
            style={{
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              backgroundColor: isLiveActive ? '#10b981' : 'var(--ink-9)',
              flexShrink: 0
            }}
          />
          <span>
            {isLiveActive
              ? (roomSettings?.privacyMode === 'hidden'
                  ? `${t('liveSession.live', 'En vivo')} (${connectedPeers?.length || 0})`
                  : `${roomId || t('liveSession.live', 'En vivo')} (${connectedPeers?.length || 0})`)
              : t('liveSession.live', 'En vivo')}
          </span>
          {speakingRequests?.length > 0 && (
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: '#ef4444',
                position: 'absolute',
                top: '2px',
                right: '2px'
              }}
            />
          )}
        </button>

        {/* Buscador / Paleta de Comandos (⌘K) como Tactile Well */}
        <button
          onClick={openCommandPalette}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.45rem',
            height: '30px',
            padding: '0 0.6rem',
            borderRadius: '6px',
            border: '0.5px solid var(--hairline)',
            backgroundColor: 'var(--surface-well)',
            color: 'var(--ink-10)',
            fontSize: '0.75rem',
            fontWeight: 500,
            cursor: 'pointer'
          }}
          title={t('palette.buttonTooltip', 'Comandos y Acciones Rápidas (Ctrl+K)')}
        >
          <Search size={13} style={{ color: 'var(--ink-9)' }} />
          <span className="openmun-desktop-only" style={{ fontSize: '0.75rem' }}>
            {t('header.search', 'Buscar')}
          </span>
          <kbd
            className="openmun-desktop-only"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '0.65rem',
              padding: '1px 4px',
              borderRadius: '4px',
              backgroundColor: 'var(--surface-control)',
              color: 'var(--ink-10)',
              boxShadow: 'var(--shadow-button)'
            }}
          >
            ⌘K
          </kbd>
        </button>

        {/* Conmutador de Modo Edición / Bloqueo de Layout (solo en pestañas con módulos) */}
        {activeTab !== 'HOME' && (
          <button
            onClick={() => setIsEditMode && setIsEditMode(prev => !prev)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              height: '30px',
              padding: '0 0.6rem',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: isEditMode
                ? 'color-mix(in srgb, var(--btn-bg) 16%, var(--surface-control))'
                : 'var(--surface-control)',
              color: isEditMode ? 'var(--ink-12)' : 'var(--ink-10)',
              boxShadow: isEditMode
                ? 'inset 0 0 0 1px var(--btn-bg), var(--shadow-button)'
                : 'var(--shadow-button)',
              fontSize: '0.75rem',
              fontWeight: 500,
              cursor: 'pointer'
            }}
            title={
              isEditMode
                ? 'Bloquear disposición para debate en vivo (oculta rejilla y bordes de edición)'
                : 'Personalizar disposición (permite mover, redimensionar o quitar módulos)'
            }
          >
            {isEditMode ? <Unlock size={13} style={{ color: 'var(--btn-bg)' }} /> : <Lock size={13} />}
            <span className="openmun-desktop-only">
              {isEditMode ? t('header.editingLayout', 'Editando layout') : t('header.lockLayout', 'Personalizar')}
            </span>
          </button>
        )}

        {/* Menú Desplegable de Sesión (Guardar, Exportar, Drive, Cloud) */}
        <SessionMenuDropdown
          sessionMenuOpen={sessionMenuOpen}
          setSessionMenuOpen={setSessionMenuOpen}
          isLight={isLight}
          isDriveLinked={isDriveLinked}
          driveSyncStatus={driveSyncStatus}
          driveUser={driveUser}
          driveFileName={driveFileName}
          fileInputRef={fileInputRef}
          setIsExportModalOpen={setIsExportModalOpen}
          setIsDriveModalOpen={setIsDriveModalOpen}
          isCloudModalOpen={isCloudModalOpen}
          setIsCloudModalOpen={setIsCloudModalOpen}
          conectarGoogleDrive={conectarGoogleDrive}
          desconectarGoogleDrive={desconectarGoogleDrive}
          sincronizarDriveManual={sincronizarDriveManual}
          borrarDatosLocales={borrarDatosLocales}
          addToast={addToast}
        />

        {/* Botón Modo Proyector / Pantalla Completa */}
        <button
          onClick={toggleMaximize}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.35rem',
            height: '30px',
            padding: '0 0.6rem',
            borderRadius: '6px',
            border: 'none',
            backgroundColor: 'var(--surface-control)',
            color: 'var(--ink-11)',
            boxShadow: 'var(--shadow-button)',
            fontSize: '0.75rem',
            fontWeight: 500,
            cursor: 'pointer'
          }}
          title={t('header.fullscreen', 'Modo Sala / Proyector a Pantalla Completa (F11)')}
        >
          <Maximize2 size={13} />
          <span className="openmun-desktop-only">{t('header.projector', 'Proyector')}</span>
        </button>
      </div>
    </header>
  );
};

export default DashboardNavbar;
