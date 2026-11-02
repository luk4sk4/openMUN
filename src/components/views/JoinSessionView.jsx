import React, { useState, useEffect } from 'react';
import {
  Radio,
  ArrowLeft,
  Key,
  ShieldCheck,
  User,
  Lock,
  Globe,
  AlertCircle,
  Sparkles,
  Layers,
  Eye,
  EyeOff,
  Building2,
  ShieldAlert,
  CheckCircle2,
  Sun,
  Moon,
  Megaphone
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useP2P } from '../../context/P2PContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import OpenMunLogo from '../common/OpenMunLogo';
import LanguageSelector from '../common/LanguageSelector';

const JoinSessionView = ({ isLight: propIsLight, onBackToChair }) => {
  const { t } = useTranslation();
  const { joinRoom, connectionStatus, error, roomId: defaultRoomId } = useP2P();
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);

  const [roomIdInput, setRoomIdInput] = useState('');
  const [roomError, setRoomError] = useState(null);
  const [selectedRole, setSelectedRole] = useState('delegate'); // 'delegate' | 'secretariat' | 'staff' | 'backroom'
  const [passwordInput, setPasswordInput] = useState('');
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    // Si viene en la URL ?room=MUN-XXXX
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlRoom = params.get('room');
      const urlRole = params.get('role') || params.get('mode');
      if (urlRoom) setRoomIdInput(urlRoom.toUpperCase());
      else if (defaultRoomId) setRoomIdInput(defaultRoomId);

      if (urlRole && ['delegate', 'secretariat', 'staff', 'backroom'].includes(urlRole)) {
        setSelectedRole(urlRole);
      }
    }
  }, [defaultRoomId]);

  const handleJoin = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    // ponytail: Reel DerLFVuB339 — replace blocking alert() with inline field error directly below input
    if (!roomIdInput.trim()) {
      setRoomError('Introduce el código de la sala proporcionado por la Mesa.');
      return;
    }
    setRoomError(null);

    setIsSubmitting(true);
    await joinRoom({
      targetRoomId: roomIdInput.trim().toUpperCase(),
      targetRole: selectedRole,
      password: passwordInput,
      country: ''
    });
    setIsSubmitting(false);
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem 1rem',
      backgroundColor: 'var(--bg-color)',
      color: 'var(--text-color)',
      fontFamily: 'var(--font-family, Inter, system-ui, sans-serif)',
      position: 'relative'
    }}>
      <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />

      {/* Barra Superior con botón Volver y Controles */}
      <header className="openmun-join-topbar" style={{
        position: 'absolute',
        top: '20px',
        left: '20px',
        right: '20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.5rem',
        zIndex: 10
      }}>
        {/* Botón Volver a la Mesa Principal */}
        <button
          onClick={onBackToChair}
          style={{
            background: 'transparent',
            border: '1px solid var(--subborder-color)',
            borderRadius: '10px',
            color: 'var(--muted-text)',
            padding: '0.5rem 0.85rem',
            fontSize: '0.8rem',
            fontWeight: '700',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            transition: 'all 0.15s ease'
          }}
        >
          <ArrowLeft size={16} /> <span className="btn-text">{t('views.join.backToHome', 'Volver a Modo Mesa (Chair)')}</span>
        </button>

        {/* Controles de Accesibilidad y Tema */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem'
        }}>
          <button
            className="openmun-topbar-btn"
            onClick={() => setIsAccessModalOpen(true)}
            style={{
              background: 'transparent',
              border: '1px solid var(--subborder-color)',
              borderRadius: '10px',
              color: 'var(--text-color)',
              padding: '0.5rem 0.75rem',
              fontSize: '0.8rem',
              fontWeight: '600',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              transition: 'all 0.15s ease'
            }}
            title={t('accessibility.title', "Accesibilidad y Tema")}
          >
            <Eye size={15} /> <span className="btn-text">{t('accessibility.title', 'Accesibilidad')}</span>
          </button>
          <button
            className="openmun-topbar-btn"
            onClick={toggleThemeMode}
            style={{
              background: 'transparent',
              border: '1px solid var(--subborder-color)',
              borderRadius: '10px',
              color: 'var(--text-color)',
              padding: '0.5rem 0.65rem',
              fontSize: '0.8rem',
              fontWeight: '600',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              transition: 'all 0.15s ease'
            }}
            title={isLight ? t('header.darkMode', "Cambiar a Modo Oscuro") : t('header.lightMode', "Cambiar a Modo Claro")}
          >
            {isLight ? <Moon size={15} /> : <Sun size={15} />}
          </button>
          <LanguageSelector showIcon={false} />
        </div>
      </header>

      <div className="openmun-join-card" style={{
        backgroundColor: 'var(--elevated-bg, var(--panel-color))',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--card-radius, 16px)',
        padding: '2.5rem 2.2rem',
        maxWidth: '520px',
        width: '100%',
        boxShadow: 'var(--menu-shadow)',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.5rem',
        animation: 'fadeIn 0.2s var(--ease-snappy, cubic-bezier(0.22, 1, 0.36, 1))'
      }}>
        {/* Encabezado y Logo */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '0.85rem' }}>
          <OpenMunLogo height={46} isLight={isLight} />
          <div>
            <h2 style={{ margin: 0, fontSize: '1.45rem', fontWeight: '800', letterSpacing: '-0.02em' }}>
              {t('views.join.title', 'Unirse a Sala en Vivo')}
            </h2>
            <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.82rem', color: 'var(--muted-text)' }}>
              {t('views.join.subtitle', 'Conéctate a la sesión activa en tiempo real')}
            </p>
          </div>
        </div>

        {/* Mensaje de Error si ocurrió alguno */}
        {error && (
          <div style={{
            backgroundColor: 'rgba(161, 60, 50, 0.12)',
            border: '1px solid rgba(161, 60, 50, 0.35)',
            borderRadius: '10px',
            padding: '0.75rem 1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
            color: 'var(--danger-text)',
            fontSize: '0.82rem'
          }}>
            <AlertCircle size={17} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Código de Sala */}
          <div>
            <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Código de Sala (Room ID)
            </label>
            <div style={{ position: 'relative', marginTop: '0.4rem' }}>
              <input
                type="text"
                placeholder="Ej: MUN-4921"
                value={roomIdInput}
                onChange={e => {
                  setRoomIdInput(e.target.value.toUpperCase());
                  if (roomError) setRoomError(null);
                }}
                style={{
                  width: '100%',
                  backgroundColor: 'var(--card-header-bg)',
                  border: `1px solid ${roomError ? '#A13C32' : 'var(--subborder-color)'}`,
                  borderRadius: 'var(--card-inner-radius, 8px)',
                  padding: '0.75rem 1rem',
                  color: 'var(--text-color)',
                  fontWeight: '800',
                  fontFamily: 'monospace',
                  fontSize: '1.15rem',
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase'
                }}
              />
              <Radio size={18} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--muted-text)' }} />
            </div>
            {roomError ? (
              <span style={{ fontSize: '0.75rem', color: 'var(--danger-text)', fontWeight: '600', marginTop: '0.3rem', display: 'block' }}>
                {roomError}
              </span>
            ) : (
              <span style={{ fontSize: '0.73rem', color: 'var(--muted-text)', marginTop: '0.3rem', display: 'block' }}>
                Código alfanumérico visible en la barra superior de la Mesa (ej. MUN-4921).
              </span>
            )}
          </div>

          {/* Selector de Rol en Tarjetas */}
          <div>
            <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Tipo de Acceso / Rol
            </label>
            <div className="openmun-grid-4col" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', marginTop: '0.4rem' }}>
              {/* Delegado */}
              <div
                onClick={() => setSelectedRole('delegate')}
                style={{
                  border: `1.5px solid ${selectedRole === 'delegate' ? '#60734D' : 'var(--subborder-color)'}`,
                  backgroundColor: selectedRole === 'delegate' ? 'rgba(96, 115, 77, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                  borderRadius: '10px',
                  padding: '0.75rem 0.3rem',
                  cursor: 'pointer',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.3rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <User size={18} color={selectedRole === 'delegate' ? 'var(--success-text)' : 'var(--muted-text)'} />
                <span style={{ fontSize: '0.76rem', fontWeight: '800', color: selectedRole === 'delegate' ? 'var(--success-text)' : 'var(--text-color)' }}>
                  Delegado
                </span>
              </div>

              {/* Secretaría */}
              <div
                onClick={() => setSelectedRole('secretariat')}
                style={{
                  border: `1.5px solid ${selectedRole === 'secretariat' ? 'var(--btn-bg)' : 'var(--subborder-color)'}`,
                  backgroundColor: selectedRole === 'secretariat' ? 'color-mix(in srgb, var(--btn-bg) 12.0%, transparent)' : 'rgba(225, 220, 201, 0.02)',
                  borderRadius: '10px',
                  padding: '0.75rem 0.3rem',
                  cursor: 'pointer',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.3rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <Layers size={18} color={selectedRole === 'secretariat' ? 'var(--info-text)' : 'var(--muted-text)'} />
                <span style={{ fontSize: '0.76rem', fontWeight: '800', color: selectedRole === 'secretariat' ? 'var(--info-text)' : 'var(--text-color)' }}>
                  Secretaría
                </span>
              </div>

              {/* Staff */}
              <div
                onClick={() => setSelectedRole('staff')}
                style={{
                  border: `1.5px solid ${selectedRole === 'staff' ? '#60734D' : 'var(--subborder-color)'}`,
                  backgroundColor: selectedRole === 'staff' ? 'rgba(96, 115, 77, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                  borderRadius: '10px',
                  padding: '0.75rem 0.3rem',
                  cursor: 'pointer',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.3rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <Megaphone size={18} color={selectedRole === 'staff' ? 'var(--success-text)' : 'var(--muted-text)'} />
                <span style={{ fontSize: '0.76rem', fontWeight: '800', color: selectedRole === 'staff' ? 'var(--success-text)' : 'var(--text-color)' }}>
                  Staff
                </span>
              </div>

              {/* Backroom */}
              <div
                onClick={() => setSelectedRole('backroom')}
                style={{
                  border: `1.5px solid ${selectedRole === 'backroom' ? '#412D15' : 'var(--subborder-color)'}`,
                  backgroundColor: selectedRole === 'backroom' ? 'rgba(65, 45, 21, 0.12)' : 'rgba(225, 220, 201, 0.02)',
                  borderRadius: '10px',
                  padding: '0.75rem 0.3rem',
                  cursor: 'pointer',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '0.3rem',
                  transition: 'all 0.15s ease'
                }}
              >
                <ShieldAlert size={18} color={selectedRole === 'backroom' ? 'var(--orange-text)' : 'var(--muted-text)'} />
                <span style={{ fontSize: '0.76rem', fontWeight: '800', color: selectedRole === 'backroom' ? 'var(--orange-text)' : 'var(--text-color)' }}>
                  Backroom
                </span>
              </div>
            </div>
          </div>

          {/* Formulario según el Rol seleccionado */}
          {selectedRole === 'delegate' ? (
            <div style={{
              backgroundColor: 'rgba(96, 115, 77, 0.08)',
              border: '1px solid rgba(96, 115, 77, 0.25)',
              borderRadius: '12px',
              padding: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.85rem'
            }}>
              <div style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: 'rgba(96, 115, 77, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--success-text)',
                flexShrink: 0
              }}>
                <Globe size={20} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <div style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--text-color)' }}>
                  Acceso de Delegaciones Oficiales
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--muted-text)', lineHeight: '1.35' }}>
                  Al conectar, recibirás la lista oficial de países configurada en la sesión para que elijas tu delegación asignada.
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label style={{ fontSize: '0.75rem', fontWeight: '800', color: 'var(--muted-text)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Contraseña de Acceso ({selectedRole === 'secretariat' ? 'Secretaría' : selectedRole === 'staff' ? 'Staff' : 'Backroom'})
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  type={mostrarPassword ? 'text' : 'password'}
                  placeholder="Introduce la contraseña proporcionada por el Chair"
                  value={passwordInput}
                  onChange={e => setPasswordInput(e.target.value)}
                  style={{
                    width: '100%',
                    backgroundColor: 'var(--card-header-bg)',
                    border: '1px solid var(--subborder-color)',
                    borderRadius: '10px',
                    padding: '0.75rem 2.5rem 0.75rem 1rem',
                    color: 'var(--text-color)',
                    fontSize: '0.88rem'
                  }}
                />
                <button
                  type="button"
                  className="touch-target-44"
                  onClick={() => setMostrarPassword(!mostrarPassword)}
                  style={{
                    position: 'absolute',
                    right: '2px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--muted-text)',
                    cursor: 'pointer'
                  }}
                >
                  {mostrarPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}

          {/* Botón de Enviar (Reel DfJ8ofuI_MV: feedback de carga con spinner e ignora toques extra) */}
          <button
            type="submit"
            aria-busy={isSubmitting}
            style={{
              backgroundColor: 'var(--btn-bg)',
              color: 'var(--btn-text)',
              border: 'none',
              borderRadius: 'var(--card-inner-radius, 8px)',
              minHeight: '44px',
              padding: '0.85rem 1rem',
              fontWeight: '800',
              fontSize: '0.92rem',
              cursor: isSubmitting ? 'wait' : 'pointer',
              opacity: isSubmitting ? 0.85 : 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              marginTop: '0.5rem',
              boxShadow: '0 4px 16px color-mix(in srgb, var(--btn-bg) 25.0%, transparent)',
              transition: 'all 0.15s ease'
            }}
          >
            <Radio size={17} className={isSubmitting ? 'spin-animation' : ''} /> {isSubmitting ? 'Conectando...' : 'Entrar a la Sesión'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default JoinSessionView;
