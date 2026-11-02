import React, { useState, useEffect, useRef } from 'react';
import {
  FolderArchive,
  RefreshCw,
  ChevronDown,
  Upload,
  Download,
  Trash2,
  FolderOpen,
  LogOut,
  ShieldCheck,
  Database,
  Save,
  Check,
  X
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../context/SessionContext';
import { navigateTo } from '../../utils/router';

const SessionMenuDropdown = ({
  sessionMenuOpen,
  setSessionMenuOpen,
  isLight,
  fileInputRef,
  setIsExportModalOpen,
  setIsCloudModalOpen,
  borrarDatosLocales,
  addToast
}) => {
  const { t } = useTranslation();
  const menuContainerRef = useRef(null);

  const {
    isCloudLinked,
    cloudAccount,
    cloudSyncStatus,
    cloudComitesList,
    cloudLastSync,
    cloudActiveComiteName,
    desconectarCloud,
    guardarComiteCloud,
    nombreComite
  } = useSession();

  const [quickSaveOpen, setQuickSaveOpen] = useState(false);
  const [quickSaveName, setQuickSaveName] = useState('');
  const [cloudLoading, setCloudLoading] = useState(false);

  // Cerrar al hacer clic fuera o presionar Escape
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target)) {
        setSessionMenuOpen(false);
        setQuickSaveOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSessionMenuOpen(false);
        setQuickSaveOpen(false);
      }
    };
    if (sessionMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [sessionMenuOpen, setSessionMenuOpen]);

  const handleQuickSave = async (e) => {
    e?.preventDefault();
    if (!quickSaveName.trim() || cloudLoading) return;
    setCloudLoading(true);
    try {
      await guardarComiteCloud(quickSaveName.trim());
      if (addToast) addToast(`Comité "${quickSaveName.trim()}" guardado en la nube`, 'success');
      setQuickSaveOpen(false);
    } catch (err) {
      if (addToast) addToast(err.message || 'Error al guardar', 'error');
    } finally {
      setCloudLoading(false);
    }
  };

  const handleClearSession = () => {
    setSessionMenuOpen(false);
    addToast({
      type: 'confirm',
      isLarge: true,
      title: t('toast.confirmClearSessionTitle', '¿Eliminar sesión y datos locales?'),
      message: t('toast.confirmClearSessionDesc', 'Esta acción restablecerá el comité actual, la conferencia conectada, lista de oradores, votaciones y datos guardados en el navegador. No se puede deshacer si no tienes una copia de seguridad.'),
      confirmText: t('toast.confirmClearSessionBtn', 'Eliminar sesión'),
      cancelText: t('toast.cancelBtn', 'Cancelar'),
      onConfirm: () => {
        borrarDatosLocales();
        addToast({
          type: 'success',
          title: t('toast.sessionClearedTitle', '¡Sesión eliminada!'),
          message: t('toast.sessionClearedDesc', 'Se ha restablecido la sesión local y la información de la conferencia por completo.'),
          duration: 3500
        });
      }
    });
  };

  const surfaceHover = isLight ? 'color-mix(in srgb, var(--panel-color) 4.0%, transparent)' : 'rgba(225, 220, 201, 0.05)';
  const subtleBg = isLight ? 'color-mix(in srgb, var(--panel-color) 2.5%, transparent)' : 'rgba(225, 220, 201, 0.03)';

  return (
    <div style={{ position: 'relative' }} ref={menuContainerRef}>
      {/* Botón Principal de Sesión */}
      <button
        onClick={() => setSessionMenuOpen(prev => !prev)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.45rem',
          backgroundColor: sessionMenuOpen
            ? (isLight ? 'color-mix(in srgb, var(--btn-bg) 10.0%, transparent)' : 'color-mix(in srgb, var(--btn-bg) 18.0%, transparent)')
            : (isCloudLinked ? 'rgba(96, 115, 77, 0.08)' : 'transparent'),
          border: `1px solid ${
            sessionMenuOpen
              ? 'var(--btn-bg)'
              : isCloudLinked
                ? 'rgba(96, 115, 77, 0.35)'
                : 'var(--subborder-color)'
          }`,
          borderRadius: '7px',
          color: 'var(--text-color)',
          padding: '0.38rem 0.65rem',
          fontSize: '0.78rem',
          fontWeight: '600',
          cursor: 'pointer',
          transition: 'all 0.15s ease'
        }}
        title={t('header.sessionMenuTooltip', 'Gestión de Sesión: Importar, Exportar y Nube')}
      >
        <FolderArchive size={14} style={{ color: isCloudLinked ? 'var(--success-text)' : 'currentColor', opacity: 0.9 }} />
        <span>{t('header.sessionMenu', 'Sesión')}</span>

        {/* Indicador de estado de Nube */}
        {isCloudLinked && (
          cloudSyncStatus === 'syncing' ? (
            <RefreshCw size={11} className="spin-animation" style={{ color: 'var(--info-text)' }} />
          ) : (
            <span
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: cloudSyncStatus === 'error' ? '#A13C32' : '#60734D',
                boxShadow: `0 0 6px ${cloudSyncStatus === 'error' ? '#A13C32' : '#60734D'}`
              }}
            />
          )
        )}

        <ChevronDown
          size={13}
          style={{
            transform: sessionMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.15s ease',
            opacity: 0.65
          }}
        />
      </button>

      {/* Menú Desplegable */}
      {sessionMenuOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 8px)',
            right: 0,
            width: '320px',
            maxWidth: 'calc(100vw - 24px)',
            backgroundColor: 'var(--elevated-bg, var(--panel-color))',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--card-radius, 16px)',
            boxShadow: 'var(--menu-shadow)',
            padding: '0.75rem',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            gap: '0.5rem',
            animation: 'fadeScaleIn 0.2s var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1))'
          }}
        >
          {/* ── SECCIÓN 1: ARCHIVOS LOCALES (JSON) ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div style={{
              fontSize: '0.68rem',
              fontWeight: '700',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--muted-text)',
              padding: '0.15rem 0.35rem 0'
            }}>
              {t('header.sessionSectionLocal', 'Archivos Locales (JSON)')}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
              {/* Importar JSON */}
              <button
                onClick={() => {
                  setSessionMenuOpen(false);
                  fileInputRef.current?.click();
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: '0.35rem',
                  padding: '0.6rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid var(--subborder-color)',
                  backgroundColor: subtleBg,
                  color: 'var(--text-color)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.backgroundColor = surfaceHover;
                  e.currentTarget.style.borderColor = 'color-mix(in srgb, var(--btn-bg) 40.0%, transparent)';
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.backgroundColor = subtleBg;
                  e.currentTarget.style.borderColor = 'var(--subborder-color)';
                }}
              >
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  color: 'var(--info-text)',
                  fontSize: '0.78rem',
                  fontWeight: '700'
                }}>
                  <Upload size={14} />
                  <span>{t('header.importSessionShort', 'Importar')}</span>
                </div>
                <span style={{ fontSize: '0.68rem', color: 'var(--muted-text)', lineHeight: 1.25 }}>
                  {t('header.importSessionDesc', 'Cargar archivo .json')}
                </span>
              </button>

              {/* Exportar JSON */}
              <button
                onClick={() => {
                  setSessionMenuOpen(false);
                  setIsExportModalOpen(true);
                }}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  gap: '0.35rem',
                  padding: '0.6rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid var(--subborder-color)',
                  backgroundColor: subtleBg,
                  color: 'var(--text-color)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.backgroundColor = surfaceHover;
                  e.currentTarget.style.borderColor = 'rgba(96, 115, 77, 0.4)';
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.backgroundColor = subtleBg;
                  e.currentTarget.style.borderColor = 'var(--subborder-color)';
                }}
              >
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  color: 'var(--success-text)',
                  fontSize: '0.78rem',
                  fontWeight: '700'
                }}>
                  <Download size={14} />
                  <span>{t('header.exportSessionShort', 'Exportar')}</span>
                </div>
                <span style={{ fontSize: '0.68rem', color: 'var(--muted-text)', lineHeight: 1.25 }}>
                  {t('header.exportSessionDesc', 'Guardar copia .json')}
                </span>
              </button>
            </div>
          </div>

          <div style={{ height: '1px', backgroundColor: 'var(--subborder-color)' }} />

          {/* ── SECCIÓN 2: NUBE DE CONFERENCIA (SUPABASE) ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 0.35rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Database size={12} style={{ color: 'var(--success-text)' }} />
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: '700',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--muted-text)'
                }}>
                  Nube de Conferencia
                </span>
              </div>

              <span style={{
                fontSize: '0.64rem',
                fontWeight: '700',
                padding: '2px 6px',
                borderRadius: '999px',
                backgroundColor: !isCloudLinked
                  ? subtleBg
                  : cloudSyncStatus === 'syncing'
                    ? 'color-mix(in srgb, var(--btn-bg) 14.0%, transparent)'
                    : cloudSyncStatus === 'error'
                      ? 'rgba(161, 60, 50, 0.14)'
                      : 'rgba(96, 115, 77, 0.14)',
                color: !isCloudLinked
                  ? 'var(--muted-text)'
                  : cloudSyncStatus === 'syncing'
                    ? 'var(--btn-bg)'
                    : cloudSyncStatus === 'error'
                      ? '#A13C32'
                      : '#60734D'
              }}>
                {!isCloudLinked
                  ? 'Sin vincular'
                  : cloudSyncStatus === 'syncing'
                    ? 'Guardando...'
                    : cloudSyncStatus === 'error'
                      ? 'Error'
                      : 'Sincronizado'}
              </span>
            </div>

            {!isCloudLinked ? (
              <button
                onClick={() => {
                  setSessionMenuOpen(false);
                  setIsCloudModalOpen?.(true);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.6rem',
                  padding: '0.6rem 0.7rem',
                  borderRadius: '8px',
                  border: '1px solid var(--subborder-color)',
                  backgroundColor: subtleBg,
                  color: 'var(--text-color)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s ease'
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.backgroundColor = surfaceHover;
                  e.currentTarget.style.borderColor = 'rgba(96, 115, 77, 0.45)';
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.backgroundColor = subtleBg;
                  e.currentTarget.style.borderColor = 'var(--subborder-color)';
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 0 }}>
                  <div style={{
                    width: '30px',
                    height: '30px',
                    borderRadius: '7px',
                    backgroundColor: 'rgba(96, 115, 77, 0.12)',
                    color: 'var(--success-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0
                  }}>
                    <Database size={15} />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: '600' }}>
                      Conectar con la nube
                    </span>
                    <span style={{ fontSize: '0.68rem', color: 'var(--muted-text)' }}>
                      Vincular conferencia y respaldar comités
                    </span>
                  </div>
                </div>
                <FolderOpen size={14} style={{ color: 'var(--muted-text)', flexShrink: 0 }} />
              </button>
            ) : (
              <div style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
                padding: '0.6rem',
                borderRadius: '8px',
                backgroundColor: subtleBg,
                border: '1px solid var(--subborder-color)'
              }}>
                {/* Info de conferencia activa */}
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{
                      fontSize: '0.78rem',
                      fontWeight: '700',
                      color: 'var(--text-color)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}>
                      {cloudAccount?.name || 'Conferencia Conectada'}
                    </div>
                    {cloudActiveComiteName && (
                      <div style={{ fontSize: '0.68rem', color: 'var(--muted-text)', marginTop: '1px' }}>
                        Comité: <strong style={{ color: 'var(--text-color)' }}>{cloudActiveComiteName}</strong>
                      </div>
                    )}
                    {cloudLastSync && (
                      <div style={{ fontSize: '0.64rem', color: 'var(--muted-text)', marginTop: '1px', opacity: 0.8 }}>
                        Guardado: {cloudLastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    )}
                  </div>

                  <button
                    onClick={() => {
                      desconectarCloud();
                      setSessionMenuOpen(false);
                      if (addToast) addToast('Conferencia desconectada de la nube', 'info');
                    }}
                    title="Desconectar Nube"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      background: 'transparent',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: '6px',
                      color: 'var(--muted-text)',
                      padding: '4px 6px',
                      fontSize: '0.68rem',
                      fontWeight: '600',
                      cursor: 'pointer',
                      flexShrink: 0,
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.color = 'var(--danger-text)';
                      e.currentTarget.style.borderColor = 'rgba(161, 60, 50, 0.35)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.color = 'var(--muted-text)';
                      e.currentTarget.style.borderColor = 'var(--subborder-color)';
                    }}
                  >
                    <LogOut size={12} />
                    <span>Salir</span>
                  </button>
                </div>

                {/* Acciones de Nube */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.15rem' }}>
                  <button
                    onClick={() => {
                      setSessionMenuOpen(false);
                      setIsCloudModalOpen?.(true);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: 'rgba(96, 115, 77, 0.1)',
                      border: '1px solid rgba(96, 115, 77, 0.3)',
                      borderRadius: '6px',
                      color: 'var(--success-text)',
                      padding: '0.45rem 0.6rem',
                      fontSize: '0.74rem',
                      fontWeight: '600',
                      cursor: 'pointer',
                      transition: 'background-color 0.15s ease'
                    }}
                    onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(96, 115, 77, 0.16)'; }}
                    onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'rgba(96, 115, 77, 0.1)'; }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                      <FolderOpen size={13} />
                      <span>Explorar comités</span>
                    </span>
                    <span style={{
                      fontSize: '0.66rem',
                      padding: '1px 5px',
                      borderRadius: '4px',
                      backgroundColor: 'rgba(96, 115, 77, 0.18)',
                      fontWeight: '700'
                    }}>
                      {cloudComitesList.length}
                    </span>
                  </button>

                  {!quickSaveOpen ? (
                    <button
                      onClick={() => {
                        setQuickSaveName(nombreComite || 'Comité Principal');
                        setQuickSaveOpen(true);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        background: 'var(--card-header-bg)',
                        border: '1px solid var(--subborder-color)',
                        borderRadius: '6px',
                        color: 'var(--text-color)',
                        padding: '0.45rem 0.6rem',
                        fontSize: '0.74rem',
                        fontWeight: '600',
                        cursor: 'pointer',
                        textAlign: 'left',
                        transition: 'background-color 0.15s ease'
                      }}
                      onMouseEnter={e => { e.currentTarget.style.backgroundColor = surfaceHover; }}
                      onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'var(--card-header-bg)'; }}
                    >
                      <Save size={13} style={{ color: 'var(--muted-text)' }} />
                      <span>Guardar sesión actual</span>
                    </button>
                  ) : (
                    <form
                      onSubmit={handleQuickSave}
                      style={{
                        display: 'flex',
                        gap: '0.3rem',
                        alignItems: 'center',
                        marginTop: '0.1rem'
                      }}
                    >
                      <input
                        type="text"
                        value={quickSaveName}
                        onChange={(e) => setQuickSaveName(e.target.value)}
                        placeholder="Nombre del comité..."
                        autoFocus
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: '0.38rem 0.5rem',
                          borderRadius: '6px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-color)',
                          color: 'var(--text-color)',
                          fontSize: '0.74rem',
                          outline: 'none'
                        }}
                      />
                      <button
                        type="submit"
                        disabled={cloudLoading || !quickSaveName.trim()}
                        title="Guardar en la nube"
                        style={{
                          padding: '0.38rem 0.55rem',
                          borderRadius: '6px',
                          backgroundColor: '#60734D',
                          color: '#F4F0E4',
                          border: 'none',
                          fontSize: '0.72rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        {cloudLoading ? <RefreshCw size={13} className="spin-animation" /> : <Check size={13} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setQuickSaveOpen(false)}
                        title="Cancelar"
                        style={{
                          padding: '0.38rem 0.45rem',
                          borderRadius: '6px',
                          backgroundColor: 'transparent',
                          color: 'var(--muted-text)',
                          border: '1px solid var(--subborder-color)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}
                      >
                        <X size={13} />
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>

          <div style={{ height: '1px', backgroundColor: 'var(--subborder-color)' }} />

          {/* ── SECCIÓN 3: PIE DE MENÚ (RESTABLECER Y PRIVACIDAD) ── */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem' }}>
            <button
              onClick={handleClearSession}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.4rem 0.55rem',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--danger-text)',
                fontSize: '0.73rem',
                fontWeight: '600',
                cursor: 'pointer',
                transition: 'background-color 0.15s ease'
              }}
              onMouseEnter={e => { e.currentTarget.style.backgroundColor = 'rgba(161, 60, 50, 0.1)'; }}
              onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}
              title={t('header.clearLocalDataDesc', 'Restablecer comités, oradores y conferencia')}
            >
              <Trash2 size={13} />
              <span>{t('header.clearLocalData', 'Eliminar sesión')}</span>
            </button>

            <button
              onClick={() => {
                setSessionMenuOpen(false);
                navigateTo('/privacy');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.4rem 0.55rem',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--muted-text)',
                fontSize: '0.72rem',
                fontWeight: '500',
                cursor: 'pointer',
                transition: 'color 0.15s ease, background-color 0.15s ease'
              }}
              onMouseEnter={e => {
                e.currentTarget.style.color = 'var(--text-color)';
                e.currentTarget.style.backgroundColor = surfaceHover;
              }}
              onMouseLeave={e => {
                e.currentTarget.style.color = 'var(--muted-text)';
                e.currentTarget.style.backgroundColor = 'transparent';
              }}
            >
              <ShieldCheck size={13} style={{ color: 'var(--success-text)' }} />
              <span>{t('legalBanner.privacyLink', 'Privacidad')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SessionMenuDropdown;
