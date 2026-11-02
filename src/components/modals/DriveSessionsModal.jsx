import React, { useState, useEffect } from 'react';
import {
  X,
  RefreshCw,
  Download,
  Plus,
  Trash2,
  CheckCircle2,
  Folder,
  FileText,
  LogOut,
  Calendar,
  HardDrive,
  Link,
  AlertCircle
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../context/SessionContext';
import ConfirmModal from './ConfirmModal';

const DriveSessionsModal = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const {
    isDriveLinked,
    driveSyncStatus,
    driveUser,
    driveLastSync,
    driveFileName,
    driveFilesList,
    conectarGoogleDrive,
    desconectarGoogleDrive,
    sincronizarDriveManual,
    listarSesionesDrive,
    cargarSesionDesdeDrive,
    guardarNuevaSesionEnDrive,
    vincularArchivoDrive,
    eliminarSesionDrive,
    resolverConflictoDrive,
    nombreComite
  } = useSession();

  const [loading, setLoading] = useState(false);
  const [nuevoNombre, setNuevoNombre] = useState('');
  const [mostrarCrear, setMostrarCrear] = useState(false);
  const [mensajeFeedback, setFeedback] = useState(null);
  const [confirmConfig, setConfirmConfig] = useState(null);

  // Inicializar nombre por defecto cuando se abre la creación
  useEffect(() => {
    if (isOpen) {
      const sanitizedComite = (nombreComite || 'Asamblea').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      const fecha = new Date().toISOString().slice(0, 10);
      setNuevoNombre(`openmun_${sanitizedComite}_${fecha}.json`);
      if (isDriveLinked) {
        listarSesionesDrive();
      }
    }
  }, [isOpen, isDriveLinked, nombreComite]);

  if (!isOpen) return null;

  const showNotification = (msg, type = 'success') => {
    setFeedback({ msg, type });
    setTimeout(() => setFeedback(null), 3500);
  };

  const handleRefresh = async () => {
    setLoading(true);
    await listarSesionesDrive();
    setLoading(false);
  };

  const handleCargarArchivo = (file) => {
    setConfirmConfig({
      title: '¿Cargar Sesión de Google Drive?',
      message: 'Esta acción descargará y aplicará todos los datos de la sesión seleccionada.',
      highlightText: file.name,
      submessage: '⚠️ Los datos actuales del navegador se reemplazarán por los del archivo.',
      confirmText: 'Cargar Sesión',
      cancelText: 'Cancelar',
      type: 'load',
      onConfirm: async () => {
        setConfirmConfig(null);
        setLoading(true);
        const ok = await cargarSesionDesdeDrive(file.id, file.name);
        setLoading(false);
        if (ok) {
          showNotification(`Sesión "${file.name}" cargada correctamente`);
        }
      }
    });
  };

  const handleGuardarNuevo = async (e) => {
    e.preventDefault();
    if (!nuevoNombre.trim()) return;
    setLoading(true);
    const res = await guardarNuevaSesionEnDrive(nuevoNombre.trim());
    setLoading(false);
    if (res) {
      showNotification(`Sesión guardada en Drive como "${res.name}"`);
      setMostrarCrear(false);
    }
  };

  const handleEliminar = (file) => {
    setConfirmConfig({
      title: '¿Eliminar archivo de Drive?',
      message: '¿Estás seguro de que deseas eliminar permanentemente este archivo de tu Google Drive?',
      highlightText: file.name,
      submessage: 'Esta acción no se puede deshacer.',
      confirmText: 'Eliminar Archivo',
      cancelText: 'Cancelar',
      type: 'danger',
      onConfirm: async () => {
        setConfirmConfig(null);
        setLoading(true);
        const ok = await eliminarSesionDrive(file.id);
        setLoading(false);
        if (ok) {
          showNotification(`Archivo "${file.name}" eliminado de Drive`);
        }
      }
    });
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return '0 KB';
    const kb = bytes / 1024;
    return kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb.toFixed(1)} KB`;
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
        backdropFilter: 'blur(4px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem'
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'var(--card-bg, #1F150C)',
          border: '1px solid var(--subborder-color, rgba(225, 220, 201, 0.12))',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '620px',
          maxHeight: '85vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.5)',
          color: 'var(--text-color, #F4F0E4)',
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabecera */}
        <div
          style={{
            padding: '1rem 1.25rem',
            borderBottom: '1px solid var(--subborder-color, rgba(225, 220, 201, 0.08))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--card-header-bg, rgba(225, 220, 201, 0.02))'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <svg width="22" height="22" viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
              <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
              <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
              <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
              <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
              <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="var(--btn-bg)" />
              <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 27h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
            </svg>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: '700' }}>
                Gestor de Sesiones en Google Drive
              </h3>
              <div style={{ fontSize: '0.72rem', color: 'var(--muted-text, #B9AA8D)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '2px' }}>
                <Folder size={12} />
                <span>Carpeta dedicada: <strong>Google Drive &gt; openMUN</strong></span>
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--muted-text, #B9AA8D)',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Notificación Feedback */}
        {mensajeFeedback && (
          <div
            style={{
              padding: '0.5rem 1rem',
              backgroundColor: mensajeFeedback.type === 'success' ? 'rgba(0, 172, 71, 0.15)' : 'rgba(234, 67, 53, 0.15)',
              borderBottom: `1px solid ${mensajeFeedback.type === 'success' ? 'rgba(0, 172, 71, 0.3)' : 'rgba(234, 67, 53, 0.3)'}`,
              color: mensajeFeedback.type === 'success' ? 'var(--success-text)' : 'var(--danger-text)',
              fontSize: '0.78rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem'
            }}
          >
            {mensajeFeedback.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            <span>{mensajeFeedback.msg}</span>
          </div>
        )}

        {/* Cuerpo */}
        <div style={{ padding: '1.2rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Si no está conectado */}
          {!isDriveLinked ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem' }}>
              <HardDrive size={42} style={{ color: 'var(--muted-text)', marginBottom: '0.8rem', opacity: 0.7 }} />
              <h4 style={{ margin: '0 0 0.4rem 0', fontSize: '1rem' }}>Conecta tu cuenta de Google</h4>
              <p style={{ fontSize: '0.8rem', color: 'var(--muted-text)', maxWidth: '420px', margin: '0 auto 1.2rem auto' }}>
                Guarda tus sesiones organizadas automáticamente en la carpeta <strong>openMUN/</strong> de tu Google Drive y continúa tu debate en cualquier dispositivo.
              </p>
              <button
                onClick={conectarGoogleDrive}
                disabled={driveSyncStatus === 'connecting'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  backgroundColor: 'var(--btn-bg)',
                  color: 'var(--btn-text)',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '0.6rem 1.2rem',
                  fontSize: '0.85rem',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                {driveSyncStatus === 'connecting' ? (
                  <>
                    <RefreshCw size={15} className="spin-animation" />
                    <span>Conectando...</span>
                  </>
                ) : (
                  <span>Conectar con Google Drive</span>
                )}
              </button>

              <div
                style={{
                  marginTop: '1.5rem',
                  padding: '0.75rem 1rem',
                  backgroundColor: 'rgba(225, 220, 201, 0.03)',
                  border: '1px solid var(--subborder-color, rgba(225, 220, 201, 0.08))',
                  borderRadius: '8px',
                  textAlign: 'left',
                  fontSize: '0.75rem',
                  color: 'var(--muted-text, #B9AA8D)',
                  lineHeight: '1.4'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--info-text)', fontWeight: '600', marginBottom: '0.25rem' }}>
                  <AlertCircle size={14} />
                  <span>Privacidad y uso de datos</span>
                </div>
                <p style={{ margin: 0 }}>
                  La aplicación es 100% cliente/local. Tu información <strong>navega exclusivamente entre tu Google Drive y tu ordenador</strong>. Ningún dato pasa ni se almacena jamás en servidores externos o a los que nosotros tengamos acceso.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Tarjeta de Cuenta y Estado de Sesión Activa */}
              <div
                style={{
                  backgroundColor: 'var(--card-sub-bg, rgba(225, 220, 201, 0.03))',
                  border: '1px solid var(--subborder-color, rgba(225, 220, 201, 0.08))',
                  borderRadius: '8px',
                  padding: '0.8rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--muted-text)' }}>Cuenta vinculada:</div>
                  <div style={{ fontSize: '0.85rem', fontWeight: '600' }}>
                    {driveUser?.name || 'Google Drive'} {driveUser?.email && <span style={{ fontWeight: 'normal', color: 'var(--muted-text)', fontSize: '0.78rem' }}>({driveUser.email})</span>}
                  </div>
                  <div style={{
                    fontSize: '0.72rem',
                    color: driveSyncStatus === 'conflict' ? 'var(--warning-text)' : '#00ac47',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    marginTop: '3px'
                  }}>
                    <span style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      backgroundColor: driveSyncStatus === 'conflict' ? '#9D7236' : '#00ac47'
                    }} />
                    <span>
                      {driveSyncStatus === 'conflict'
                        ? <>Conflicto detectado en: <strong>{driveFileName || 'sesion_activa.json'}</strong></>
                        : <>Sincronizando activamente con: <strong>{driveFileName || 'sesion_activa.json'}</strong></>}
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    onClick={() => sincronizarDriveManual(false)}
                    title="Forzar sincronización ahora"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      background: 'color-mix(in srgb, var(--btn-bg) 10.0%, transparent)',
                      border: '1px solid color-mix(in srgb, var(--btn-bg) 30.0%, transparent)',
                      color: 'var(--info-text)',
                      borderRadius: '6px',
                      padding: '5px 9px',
                      fontSize: '0.75rem',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    <RefreshCw size={13} className={driveSyncStatus === 'syncing' ? 'spin-animation' : ''} />
                    <span>Sincronizar</span>
                  </button>

                  <button
                    onClick={() => {
                      desconectarGoogleDrive();
                      onClose();
                    }}
                    title="Desconectar cuenta"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      background: 'rgba(234, 67, 53, 0.08)',
                      border: '1px solid rgba(234, 67, 53, 0.25)',
                      color: '#ea4335',
                      borderRadius: '6px',
                      padding: '5px 9px',
                      fontSize: '0.75rem',
                      fontWeight: '600',
                      cursor: 'pointer'
                    }}
                  >
                    <LogOut size={13} />
                    <span>Desconectar</span>
                  </button>
                </div>
              </div>

              {/* Alerta de Conflicto de Concurrencia */}
              {driveSyncStatus === 'conflict' && (
                <div
                  style={{
                    backgroundColor: 'rgba(157, 114, 54, 0.1)',
                    border: '1px solid rgba(157, 114, 54, 0.35)',
                    borderRadius: '8px',
                    padding: '0.85rem 1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--warning-text)', fontWeight: '600', fontSize: '0.85rem' }}>
                    <AlertCircle size={16} />
                    <span>Conflicto de Sincronización Detectado</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--muted-text)', lineHeight: '1.4' }}>
                    Se ha detectado una versión más reciente en Google Drive guardada desde otro dispositivo o pestaña. Para evitar sobreescribir datos accidentalmente, el autoguardado está en pausa.
                  </p>
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
                    <button
                      onClick={async () => {
                        setLoading(true);
                        const ok = await resolverConflictoDrive('recargar');
                        setLoading(false);
                        if (ok) showNotification('Sesión actualizada desde Google Drive', 'success');
                      }}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        border: '1px solid color-mix(in srgb, var(--btn-bg) 30.0%, transparent)',
                        backgroundColor: 'var(--btn-bg)',
                        color: 'var(--btn-text)',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        cursor: 'pointer'
                      }}
                    >
                      Cargar versión más reciente de Drive
                    </button>
                    <button
                      onClick={async () => {
                        setLoading(true);
                        const ok = await resolverConflictoDrive('sobrescribir');
                        setLoading(false);
                        if (ok) showNotification('Archivo en Drive sobrescrito con la sesión local', 'info');
                      }}
                      style={{
                        padding: '5px 10px',
                        borderRadius: '6px',
                        border: '1px solid rgba(157, 114, 54, 0.4)',
                        backgroundColor: 'transparent',
                        color: 'var(--warning-text)',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        cursor: 'pointer'
                      }}
                    >
                      Sobrescribir Drive con mi sesión actual
                    </button>
                  </div>
                </div>
              )}

              {/* Botón y Formulario de Nueva Sesión */}
              {!mostrarCrear ? (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-color)' }}>
                    Archivos en Google Drive ({driveFilesList.length})
                  </span>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      onClick={handleRefresh}
                      disabled={loading}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        background: 'transparent',
                        border: '1px solid var(--subborder-color)',
                        borderRadius: '6px',
                        color: 'var(--text-color)',
                        padding: '4px 8px',
                        fontSize: '0.74rem',
                        cursor: 'pointer'
                      }}
                    >
                      <RefreshCw size={12} className={loading ? 'spin-animation' : ''} />
                      <span>Actualizar</span>
                    </button>

                    <button
                      onClick={() => setMostrarCrear(true)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        background: 'var(--btn-bg)',
                        border: 'none',
                        borderRadius: '6px',
                        color: 'var(--btn-text)',
                        padding: '4px 10px',
                        fontSize: '0.74rem',
                        fontWeight: '600',
                        cursor: 'pointer'
                      }}
                    >
                      <Plus size={13} />
                      <span>Guardar como nuevo archivo...</span>
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleGuardarNuevo}
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--btn-bg) 5.0%, transparent)',
                    border: '1px solid color-mix(in srgb, var(--btn-bg) 30.0%, transparent)',
                    borderRadius: '8px',
                    padding: '0.8rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.6rem'
                  }}
                >
                  <div style={{ fontSize: '0.8rem', fontWeight: '600', color: 'var(--info-text)' }}>
                    Guardar sesión actual como nuevo archivo en Drive
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <input
                      type="text"
                      value={nuevoNombre}
                      onChange={(e) => setNuevoNombre(e.target.value)}
                      placeholder="Nombre del archivo (ej. comite_seguridad.json)"
                      style={{
                        flex: 1,
                        background: 'var(--input-bg, rgba(0,0,0,0.3))',
                        border: '1px solid var(--subborder-color)',
                        borderRadius: '6px',
                        color: 'var(--text-color)',
                        padding: '6px 10px',
                        fontSize: '0.8rem'
                      }}
                      autoFocus
                    />
                    <button
                      type="submit"
                      disabled={loading || !nuevoNombre.trim()}
                      style={{
                        background: '#00ac47',
                        color: '#F4F0E4',
                        border: 'none',
                        borderRadius: '6px',
                        padding: '6px 12px',
                        fontSize: '0.78rem',
                        fontWeight: '600',
                        cursor: 'pointer'
                      }}
                    >
                      Guardar
                    </button>
                    <button
                      type="button"
                      onClick={() => setMostrarCrear(false)}
                      style={{
                        background: 'transparent',
                        color: 'var(--muted-text)',
                        border: '1px solid var(--subborder-color)',
                        borderRadius: '6px',
                        padding: '6px 10px',
                        fontSize: '0.78rem',
                        cursor: 'pointer'
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}

              {/* Lista de Archivos */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '350px', overflowY: 'auto' }}>
                {driveFilesList.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--muted-text)', fontSize: '0.8rem' }}>
                    No hay archivos de sesión guardados en la carpeta <strong>openMUN</strong> de Google Drive.
                  </div>
                ) : (
                  driveFilesList.map((file) => {
                    const isCurrent = file.name === driveFileName;
                    return (
                      <div
                        key={file.id}
                        style={{
                          backgroundColor: isCurrent ? 'color-mix(in srgb, var(--btn-bg) 8.0%, transparent)' : 'var(--card-sub-bg, rgba(225, 220, 201, 0.02))',
                          border: `1px solid ${isCurrent ? 'color-mix(in srgb, var(--btn-bg) 40.0%, transparent)' : 'var(--subborder-color, rgba(225, 220, 201, 0.06))'}`,
                          borderRadius: '8px',
                          padding: '0.65rem 0.85rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.8rem',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1 }}>
                          <FileText size={18} style={{ color: isCurrent ? 'var(--info-text)' : 'var(--muted-text)', flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{
                              fontSize: '0.82rem',
                              fontWeight: '600',
                              color: 'var(--text-color)',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.4rem'
                            }}>
                              <span>{file.name}</span>
                              {isCurrent && (
                                <span style={{
                                  fontSize: '0.65rem',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  backgroundColor: 'color-mix(in srgb, var(--btn-bg) 20.0%, transparent)',
                                  color: 'var(--info-text)',
                                  fontWeight: 'bold'
                                }}>
                                  Activo
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--muted-text)', display: 'flex', gap: '0.8rem', marginTop: '2px' }}>
                              <span>Modificado: {file.modifiedTime ? new Date(file.modifiedTime).toLocaleString() : '---'}</span>
                              {file.size && <span>{formatFileSize(file.size)}</span>}
                            </div>
                          </div>
                        </div>

                        {/* Acciones por archivo */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                          <button
                            onClick={() => handleCargarArchivo(file)}
                            title="Cargar esta sesión y reemplazar estado local"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              background: 'rgba(0, 172, 71, 0.12)',
                              border: '1px solid rgba(0, 172, 71, 0.3)',
                              color: '#00ac47',
                              borderRadius: '5px',
                              padding: '4px 8px',
                              fontSize: '0.72rem',
                              fontWeight: '600',
                              cursor: 'pointer'
                            }}
                          >
                            <Download size={12} />
                            <span>Cargar</span>
                          </button>

                          {!isCurrent && (
                            <button
                              onClick={async () => {
                                await vincularArchivoDrive(file.id, file.name);
                                showNotification(`Sincronización vinculada a "${file.name}"`);
                              }}
                              title="Vincular guardado automático a este archivo"
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                background: 'transparent',
                                border: '1px solid var(--subborder-color)',
                                color: 'var(--text-color)',
                                borderRadius: '5px',
                                padding: '4px 8px',
                                fontSize: '0.72rem',
                                cursor: 'pointer'
                              }}
                            >
                              <Link size={12} />
                              <span>Vincular</span>
                            </button>
                          )}

                          <button
                            onClick={() => handleEliminar(file)}
                            title="Eliminar archivo de Drive"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              background: 'transparent',
                              border: '1px solid transparent',
                              color: 'var(--muted-text)',
                              borderRadius: '5px',
                              padding: '4px',
                              cursor: 'pointer',
                              opacity: 0.7
                            }}
                            onMouseEnter={(e) => { e.currentTarget.style.color = '#ea4335'; e.currentTarget.style.opacity = '1'; }}
                            onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--muted-text)'; e.currentTarget.style.opacity = '0.7'; }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </div>

        {/* Pie */}
        <div
          style={{
            padding: '0.75rem 1.25rem',
            borderTop: '1px solid var(--subborder-color, rgba(225, 220, 201, 0.08))',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            background: 'var(--card-header-bg, rgba(225, 220, 201, 0.02))'
          }}
        >
          <div style={{ fontSize: '0.7rem', color: 'var(--muted-text, #B9AA8D)', opacity: 0.85, maxWidth: '420px' }}>
            🔒 Tus datos navegan únicamente entre tu navegador y Google Drive. Ningún dato pasa por servidores externos.
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: '1px solid var(--subborder-color)',
              borderRadius: '6px',
              color: 'var(--text-color)',
              padding: '5px 14px',
              fontSize: '0.8rem',
              fontWeight: '500',
              cursor: 'pointer'
            }}
          >
            Cerrar
          </button>
        </div>
      </div>

      {/* Modal Estilizado de Confirmación */}
      <ConfirmModal
        isOpen={!!confirmConfig}
        onClose={() => setConfirmConfig(null)}
        loading={loading}
        {...confirmConfig}
      />
    </div>
  );
};

export default DriveSessionsModal;
