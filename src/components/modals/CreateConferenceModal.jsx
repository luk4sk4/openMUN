import React, { useState } from 'react';
import {
  X,
  Building2,
  Key,
  Lock,
  CheckCircle2,
  Layers,
  ArrowRight,
  Shield,
  Eye,
  EyeOff,
  Sparkles,
  ExternalLink,
  Mail,
  Clock,
  AlertCircle
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import conferenceService from '../../services/conferenceService';

const CreateConferenceModal = ({ isOpen, onClose, isLight, onConferenceCreated }) => {
  const { t } = useTranslation();

  const [nombre, setNombre] = useState('');
  const [confId, setConfId] = useState('');
  const [emailAdmin, setEmailAdmin] = useState('');
  const [pinAdmin, setPinAdmin] = useState('');
  const [requierePinAcceso, setRequierePinAcceso] = useState(false);
  const [pinAcceso, setPinAcceso] = useState('');

  const [mostrarPinAdmin, setMostrarPinAdmin] = useState(false);
  const [mostrarPinAcceso, setMostrarPinAcceso] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [creacionExitosa, setCreacionExitosa] = useState(null);

  if (!isOpen) return null;

  const handleNombreChange = (e) => {
    const val = e.target.value;
    setNombre(val);
    if (fieldErrors.nombre) setFieldErrors(prev => ({ ...prev, nombre: null }));
    // Sugerir ID automáticamente si no se ha escrito uno manual
    if (!confId || confId === slugify(nombre)) {
      setConfId(slugify(val));
      if (fieldErrors.confId) setFieldErrors(prev => ({ ...prev, confId: null }));
    }
  };

  const slugify = (text) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^\w\s-]/g, '')
      .replace(/[\s_-]+/g, '')
      .substring(0, 16);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    // ponytail: Reel DerLFVuB339 — point to skipped fields with inline messages directly under them
    const nextErrors = {};
    if (!nombre.trim()) nextErrors.nombre = 'Introduce el nombre de la conferencia.';
    if (!confId.trim()) nextErrors.confId = 'Introduce un identificador corto para el evento.';
    if (!pinAdmin.trim()) nextErrors.pinAdmin = 'Define un PIN de Secretaría para proteger el panel.';
    if (requierePinAcceso && !pinAcceso.trim()) nextErrors.pinAcceso = 'Introduce el PIN de acceso general o desmarca la opción.';

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});

    setIsSubmitting(true);
    try {
      // 1. Crear la conferencia (sin comités base)
      const cleanEmail = emailAdmin.trim() || null;
      const res = await conferenceService.crearConferencia({
        id: confId.trim().toLowerCase(),
        nombre: nombre.trim(),
        pin_admin: pinAdmin.trim(),
        pin_acceso: requierePinAcceso ? pinAcceso.trim() : null,
        email_admin: cleanEmail
      });

      const confResult = {
        id: res.id,
        nombre: nombre.trim(),
        pin_admin: pinAdmin.trim(),
        pin_acceso: requierePinAcceso ? pinAcceso.trim() : null,
        email_admin: cleanEmail
      };

      conferenceService.guardarSesionActiva(confResult);
      setCreacionExitosa(confResult);

      if (typeof onConferenceCreated === 'function') {
        onConferenceCreated(confResult);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error al crear la conferencia en el servidor.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const bgModal = 'var(--elevated-bg, var(--panel-color))';
  const borderCol = 'var(--border-color)';
  const textMuted = 'var(--muted-text)';
  const headerBg = isLight ? '#F4F0E4' : 'var(--card-header-bg)';

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: '1rem'
    }}>
      <div style={{
        backgroundColor: bgModal,
        border: `1px solid ${borderCol}`,
        borderRadius: 'var(--card-radius, 16px)',
        width: '100%',
        maxWidth: '560px',
        maxHeight: '90vh',
        display: 'flex',
        flexDirection: 'column',
        boxShadow: 'var(--menu-shadow)',
        overflow: 'hidden'
      }}>
        {/* Header */}
        <div style={{
          padding: '1.25rem 1.5rem',
          borderBottom: `1px solid ${borderCol}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: headerBg
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: isLight ? 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)' : 'color-mix(in srgb, var(--btn-bg) 25.0%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--info-text)'
            }}>
              <Building2 size={22} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: '800', margin: 0, color: 'var(--text-color)' }}>
                {t('conferences.createTitle', 'Crear Nueva Conferencia')}
              </h2>
              <p style={{ fontSize: '0.8rem', color: textMuted, margin: 0 }}>
                {t('conferences.createSubtitle', 'Configura tu evento central con comités sincronizados.')}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="touch-target-44"
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: textMuted,
              padding: '0.35rem',
              borderRadius: '8px'
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1 }}>
          {creacionExitosa ? (
            <div style={{ textAlign: 'center', padding: '1rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                backgroundColor: isLight ? '#dcfce7' : 'rgba(96, 115, 77, 0.2)',
                color: 'var(--success-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <CheckCircle2 size={36} />
              </div>

              <div>
                <h3 style={{ fontSize: '1.3rem', fontWeight: '800', margin: '0 0 0.4rem 0', color: 'var(--text-color)' }}>
                  {t('conferences.createdSuccess', '¡Conferencia creada con éxito!')}
                </h3>
                <p style={{ fontSize: '0.9rem', color: textMuted, margin: 0 }}>
                  Tu evento ya está listo en el servidor. Comparte el código con tus mesas y delegados.
                </p>
              </div>

              <div style={{
                backgroundColor: headerBg,
                border: `1px solid ${borderCol}`,
                borderRadius: '12px',
                padding: '1rem',
                width: '100%',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
                fontSize: '0.88rem'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: textMuted }}>{t('conferences.confName', 'Conferencia')}:</span>
                  <strong style={{ color: 'var(--text-color)' }}>{creacionExitosa.nombre}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: textMuted }}>{t('conferences.confId', 'Código ID')}:</span>
                  <code style={{
                    padding: '0.2rem 0.5rem',
                    borderRadius: '6px',
                    backgroundColor: isLight ? '#D6CEB8' : 'rgba(225, 220, 201, 0.1)',
                    fontWeight: '800',
                    color: 'var(--info-text)'
                  }}>
                    {creacionExitosa.id}
                  </code>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: textMuted }}>{t('conferences.adminPin', 'PIN Secretaría')}:</span>
                  <strong style={{ color: 'var(--text-color)' }}>{creacionExitosa.pin_admin}</strong>
                </div>
                {creacionExitosa.email_admin && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: textMuted }}>Email Secretaría:</span>
                    <strong style={{ color: 'var(--text-color)' }}>{creacionExitosa.email_admin}</strong>
                  </div>
                )}
                {creacionExitosa.pin_acceso && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: textMuted }}>{t('conferences.accessPin', 'PIN Acceso General')}:</span>
                    <strong style={{ color: 'var(--text-color)' }}>{creacionExitosa.pin_acceso}</strong>
                  </div>
                )}
              </div>

              {/* Avisos importantes sobre inactividad, backup y avisos */}
              <div style={{
                backgroundColor: headerBg,
                border: `1px solid ${borderCol}`,
                borderRadius: '12px',
                padding: '0.85rem 1rem',
                width: '100%',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                fontSize: '0.82rem',
                lineHeight: '1.4'
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', color: 'var(--warning-text)' }}>
                  <Clock size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong style={{ color: 'var(--text-color)' }}>Inactividad:</strong> {t('conferences.inactivityNotice', 'Un mes de inactividad provocará el cierre y eliminación automática de la conferencia para optimizar recursos del servidor.')}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', color: 'var(--info-text)' }}>
                  <Mail size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong style={{ color: 'var(--text-color)' }}>Copia de seguridad (Archive):</strong> {t('conferences.archiveEmailNotice', 'Puedes añadir un correo electrónico en la configuración para recibir el archive (copia de seguridad) de tu conferencia.')}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', color: isLight ? '#66533D' : '#B9AA8D' }}>
                  <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong style={{ color: 'var(--text-color)' }}>Avisos y mensajes:</strong> {t('conferences.announcementsNotice', 'Los avisos y mensajes emitidos en la conferencia se borran automáticamente a las 24 horas.')}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', width: '100%', marginTop: '0.5rem' }}>
                <button
                  onClick={() => {
                    onClose();
                    window.dispatchEvent(new CustomEvent('openmun_navigate_view', {
                      detail: { view: 'conference', confId: creacionExitosa.id, mode: 'admin' }
                    }));
                  }}
                  style={{
                    flex: 1,
                    padding: '0.75rem',
                    borderRadius: '8px',
                    backgroundColor: 'var(--btn-bg)',
                    color: 'var(--btn-text)',
                    border: 'none',
                    fontWeight: '700',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem'
                  }}
                >
                  <Shield size={16} /> {t('conferences.goToAdmin', 'Ir al Panel de Secretaría')}
                </button>

                <button
                  onClick={() => {
                    onClose();
                    window.dispatchEvent(new CustomEvent('openmun_navigate_view', {
                      detail: { view: 'conference', confId: creacionExitosa.id, mode: 'explore' }
                    }));
                  }}
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                    backgroundColor: 'transparent',
                    border: `1px solid ${borderCol}`,
                    color: 'var(--text-color)',
                    fontWeight: '700',
                    cursor: 'pointer'
                  }}
                >
                  {t('conferences.exploreCommittees', 'Ver Comités')}
                </button>
              </div>
            </div>
          ) : (
            <form noValidate onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              {/* Bloque Informativo de Donaciones (Infraestructura y Apoyo) */}
              <div style={{
                padding: '1rem 1.15rem',
                borderRadius: '12px',
                background: isLight
                  ? 'linear-gradient(135deg, rgba(254, 243, 199, 0.7) 0%, rgba(157, 114, 54, 0.4) 100%)'
                  : 'linear-gradient(135deg, rgba(157, 114, 54, 0.1) 0%, rgba(157, 114, 54, 0.05) 100%)',
                border: isLight
                  ? '1px solid rgba(157, 114, 54, 0.3)'
                  : '1px solid rgba(157, 114, 54, 0.15)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                fontSize: '0.84rem',
                lineHeight: '1.45',
                color: 'var(--text-color)'
              }}>
                <p style={{ margin: 0 }}>
                  Mantener una conferencia conectada a tiempo real consume recursos de nuestros servidores y bases de datos. Recuerda eliminar la conferencia una vez acabado el evento para no tomar más de lo necesario. Si puedes donar, aporta a la comunidad para mantener las funcionalidades gratuitas para todos.
                </p>

                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', margin: '0.1rem 0 0 0' }}>
                  <a
                    href="https://buymeacoffee.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.5rem 1rem',
                      borderRadius: '6px',
                      backgroundColor: '#ffdd00',
                      color: '#000000',
                      fontWeight: '800',
                      textDecoration: 'none',
                      boxShadow: '0 2px 8px rgba(255, 221, 0, 0.2)',
                      transition: 'transform 0.15s ease'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-1px)'}
                    onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}
                  >
                    Invítanos a un café / Donar <ExternalLink size={12} />
                  </a>
                </div>
              </div>

              {errorMsg && (
                <div style={{
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  backgroundColor: isLight ? '#fee2e2' : 'rgba(161, 60, 50, 0.15)',
                  border: '1px solid rgba(161, 60, 50, 0.4)',
                  color: 'var(--danger-text)',
                  fontSize: '0.85rem',
                  fontWeight: '600'
                }}>
                  {errorMsg}
                </div>
              )}

              {/* Nombre de la Conferencia (Reel DerLFVuB339: sin asteriscos en campos obligatorios, solo marcar opcionales) */}
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', marginBottom: '0.35rem' }}>
                  {t('conferences.confName', 'Nombre de la Conferencia')}
                </label>
                <input
                  type="text"
                  value={nombre}
                  onChange={handleNombreChange}
                  placeholder={t('conferences.confNamePlaceholder', 'ej. Harvard National MUN 2026')}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--card-inner-radius, 8px)',
                    border: `1px solid ${fieldErrors.nombre ? '#A13C32' : borderCol}`,
                    backgroundColor: headerBg,
                    color: 'var(--text-color)',
                    fontSize: '0.9rem'
                  }}
                />
                {fieldErrors.nombre && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--danger-text)', fontWeight: '600', marginTop: '0.25rem', display: 'block' }}>
                    {fieldErrors.nombre}
                  </span>
                )}
              </div>

              {/* ID de la Conferencia */}
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', marginBottom: '0.35rem' }}>
                  {t('conferences.confId', 'Código / Identificador (ID)')}
                </label>
                <input
                  type="text"
                  value={confId}
                  onChange={(e) => {
                    setConfId(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
                    if (fieldErrors.confId) setFieldErrors(prev => ({ ...prev, confId: null }));
                  }}
                  placeholder={t('conferences.confIdPlaceholder', 'ej. hmun2026')}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--card-inner-radius, 8px)',
                    border: `1px solid ${fieldErrors.confId ? '#A13C32' : borderCol}`,
                    backgroundColor: headerBg,
                    color: 'var(--text-color)',
                    fontSize: '0.9rem',
                    fontFamily: 'monospace'
                  }}
                />
                {fieldErrors.confId ? (
                  <span style={{ fontSize: '0.75rem', color: 'var(--danger-text)', fontWeight: '600', marginTop: '0.25rem', display: 'block' }}>
                    {fieldErrors.confId}
                  </span>
                ) : (
                  <span style={{ fontSize: '0.75rem', color: textMuted, marginTop: '0.25rem', display: 'block' }}>
                    {t('conferences.confIdHelp', 'Solo minúsculas, números y guiones (máx. 16 caracteres) para que los delegados encuentren tu evento.')}
                  </span>
                )}
              </div>

              {/* Correo Electrónico de Secretaría (Admin) */}
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', marginBottom: '0.35rem' }}>
                  Correo Electrónico de Secretaría <span style={{ fontWeight: '500', color: textMuted }}>(Opcional)</span>
                </label>
                <input
                  type="email"
                  value={emailAdmin}
                  onChange={(e) => setEmailAdmin(e.target.value)}
                  placeholder="ej. secretaria@hmun.org"
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    borderRadius: 'var(--card-inner-radius, 8px)',
                    border: `1px solid ${borderCol}`,
                    backgroundColor: headerBg,
                    color: 'var(--text-color)',
                    fontSize: '0.9rem'
                  }}
                />
                <span style={{ fontSize: '0.75rem', color: textMuted, marginTop: '0.25rem', display: 'block' }}>
                  Permite recibir respaldos automáticos y notificaciones administrativas.
                </span>
              </div>

              {/* PIN Secretaría (Admin) */}
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', marginBottom: '0.35rem' }}>
                  {t('conferences.adminPin', 'PIN de Secretaría (Admin)')}
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={mostrarPinAdmin ? 'text' : 'password'}
                    value={pinAdmin}
                    onChange={(e) => {
                      setPinAdmin(e.target.value);
                      if (fieldErrors.pinAdmin) setFieldErrors(prev => ({ ...prev, pinAdmin: null }));
                    }}
                    placeholder="ej. secret2026"
                    style={{
                      width: '100%',
                      padding: '0.65rem 2.75rem 0.65rem 0.85rem',
                      borderRadius: 'var(--card-inner-radius, 8px)',
                      border: `1px solid ${fieldErrors.pinAdmin ? '#A13C32' : borderCol}`,
                      backgroundColor: headerBg,
                      color: 'var(--text-color)',
                      fontSize: '0.9rem'
                    }}
                  />
                  <button
                    type="button"
                    className="touch-target-44"
                    onClick={() => setMostrarPinAdmin(!mostrarPinAdmin)}
                    style={{
                      position: 'absolute',
                      right: '2px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      color: textMuted,
                      cursor: 'pointer'
                    }}
                  >
                    {mostrarPinAdmin ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {fieldErrors.pinAdmin ? (
                  <span style={{ fontSize: '0.75rem', color: 'var(--danger-text)', fontWeight: '600', marginTop: '0.25rem', display: 'block' }}>
                    {fieldErrors.pinAdmin}
                  </span>
                ) : (
                  <span style={{ fontSize: '0.75rem', color: textMuted, marginTop: '0.25rem', display: 'block' }}>
                    {t('conferences.adminPinHelp', 'Clave para acceder al panel de control, emitir avisos y crear comités.')}
                  </span>
                )}
              </div>

              {/* Opción de PIN de Acceso General */}
              <div style={{
                padding: '0.85rem',
                borderRadius: 'var(--card-inner-radius, 8px)',
                backgroundColor: headerBg,
                border: `1px solid ${borderCol}`
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontSize: '0.88rem', fontWeight: '600' }}>
                  <input
                    type="checkbox"
                    checked={requierePinAcceso}
                    onChange={(e) => {
                      setRequierePinAcceso(e.target.checked);
                      if (fieldErrors.pinAcceso) setFieldErrors(prev => ({ ...prev, pinAcceso: null }));
                    }}
                  />
                  {t('conferences.requireAccessPin', 'Proteger acceso general con PIN')} <span style={{ fontWeight: '500', color: textMuted, fontSize: '0.78rem' }}>(Opcional)</span>
                </label>

                {requierePinAcceso && (
                  <div style={{ marginTop: '0.75rem' }}>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={mostrarPinAcceso ? 'text' : 'password'}
                        value={pinAcceso}
                        onChange={(e) => {
                          setPinAcceso(e.target.value);
                          if (fieldErrors.pinAcceso) setFieldErrors(prev => ({ ...prev, pinAcceso: null }));
                        }}
                        placeholder="ej. mun2026"
                        style={{
                          width: '100%',
                          padding: '0.55rem 2.75rem 0.55rem 0.75rem',
                          borderRadius: '6px',
                          border: `1px solid ${fieldErrors.pinAcceso ? '#A13C32' : borderCol}`,
                          backgroundColor: bgModal,
                          color: 'var(--text-color)',
                          fontSize: '0.85rem'
                        }}
                      />
                      <button
                        type="button"
                        className="touch-target-44"
                        onClick={() => setMostrarPinAcceso(!mostrarPinAcceso)}
                        style={{
                          position: 'absolute',
                          right: '2px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'transparent',
                          border: 'none',
                          color: textMuted,
                          cursor: 'pointer'
                        }}
                      >
                        {mostrarPinAcceso ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {fieldErrors.pinAcceso ? (
                      <span style={{ fontSize: '0.75rem', color: 'var(--danger-text)', fontWeight: '600', marginTop: '0.2rem', display: 'block' }}>
                        {fieldErrors.pinAcceso}
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.75rem', color: textMuted, marginTop: '0.2rem', display: 'block' }}>
                        {t('conferences.accessPinHelp', 'Si se deja vacío, la lista de comités será pública para cualquier participante.')}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Botón Submit (Reel DfJ8ofuI_MV: spinner en carga, ignora toques extra) */}
              <button
                type="submit"
                aria-busy={isSubmitting}
                style={{
                  marginTop: '0.5rem',
                  minHeight: '44px',
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--card-inner-radius, 8px)',
                  backgroundColor: 'var(--btn-bg)',
                  color: 'var(--btn-text)',
                  border: 'none',
                  fontSize: '0.95rem',
                  fontWeight: '800',
                  cursor: isSubmitting ? 'wait' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  opacity: isSubmitting ? 0.85 : 1,
                  boxShadow: '0 4px 14px color-mix(in srgb, var(--btn-bg) 30.0%, transparent)'
                }}
              >
                {isSubmitting ? <Clock size={18} className="spin-animation" /> : <Sparkles size={18} />}
                {isSubmitting ? 'Creando conferencia...' : t('conferences.createBtn', 'Crear Conferencia')}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default CreateConferenceModal;
