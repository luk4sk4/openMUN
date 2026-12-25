import React, { useState, useId } from 'react';
import { LUAX_API_URL, luaxAccess } from '../../services/luaxAccess.js';
import { useEntrarComoMesa } from '../../hooks/useEntrarComoMesa';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import {
  Radio,
  User,
  Globe,
  AlertCircle,
  Layers,
  Eye,
  EyeOff,
  ShieldAlert,
  Megaphone,
  Gavel
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { useAccessibility } from '../../context/AccessibilityContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import PersonalCodeSignIn from '../conference/PersonalCodeSignIn';

// Only rooms this device actually joined are remembered; a chair's own or a generated code never is.
const LAST_JOINED_ROOM_KEY = 'openmun_last_joined_room';

const readLastJoinedRoom = () => {
  try {
    return localStorage.getItem(LAST_JOINED_ROOM_KEY) || '';
  } catch {
    return '';
  }
};

// ?room=MUN-XXXX comes from the chair's link or QR; otherwise reuse the last room joined here. Read before
// the first paint, so the field is never seen empty and then filled in.
const initialRoom = () => (new URLSearchParams(window.location.search).get('room') || readLastJoinedRoom()).toUpperCase();
const initialRole = () => {
  const params = new URLSearchParams(window.location.search);
  const role = params.get('role') || params.get('mode');
  return ['delegate', 'secretariat', 'staff', 'backroom', ...(LUAX_API_URL ? ['chair'] : [])].includes(role) ? role : 'delegate';
};

const JoinSessionView = ({ isLight: propIsLight, onBackToChair }) => {
  const { t } = useTranslation();
  const { joinRoom, enterRoomAsChair, error } = useLiveRoom();
  const entrarComoMesa = useEntrarComoMesa();
  const [errorMesa, setErrorMesa] = useState(null);
  const errorVisible = errorMesa || error;
  const { isLight: contextIsLight, toggleThemeMode } = useAccessibility();
  const isLight = propIsLight !== undefined ? propIsLight : contextIsLight;
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const fieldId = useId();

  const [roomIdInput, setRoomIdInput] = useState(initialRoom);
  const [selectedRole, setSelectedRole] = useState(initialRole); // 'delegate' | 'secretariat' | 'staff' | 'backroom' | 'chair'
  const [passwordInput, setPasswordInput] = useState('');
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [roomError, setRoomError] = useState('');

  const roles = [
    { key: 'delegate', label: t('liveSession.roles.delegate'), Icon: User },
    { key: 'secretariat', label: t('views.secretariat.badge'), Icon: Layers },
    { key: 'staff', label: t('conferences.issuerStaff'), Icon: Megaphone },
    { key: 'backroom', label: t('views.backroom.badge'), Icon: ShieldAlert },
    // Otra presidencia del comité, con el PIN de Mesa.
    ...(LUAX_API_URL ? [{ key: 'chair', label: t('views.join.chairRole'), Icon: Gavel }] : [])
  ];
  const selectedRoleLabel = roles.find(r => r.key === selectedRole)?.label || '';
  const needsPassword = !(selectedRole === 'delegate' && !LUAX_API_URL);

  const handleJoin = async (e) => {
    e.preventDefault();
    const code = roomIdInput.trim().toUpperCase();
    if (!code) {
      setRoomError(t('ui.pleaseEnterTheRoomCode'));
      return;
    }
    setRoomError('');
    try { localStorage.setItem(LAST_JOINED_ROOM_KEY, code); } catch { /* storage unavailable */ }

    setIsSubmitting(true);
    setErrorMesa(null);
    if (selectedRole === 'chair') {
      // Otra Mesa del comité: con el código de sala y el PIN de Mesa entra al panel de Mesa y a la sala en vivo.
      const committeeId = code.toLowerCase();
      try {
        await luaxAccess.verifyChair(committeeId, passwordInput.trim());
        const sesion = luaxAccess.socketSession(committeeId, null, 'chair');
        await entrarComoMesa({ committeeId, conferenceId: sesion.conferenceId });
        await enterRoomAsChair();
      } catch (err) {
        setErrorMesa([400, 401, 403, 404].includes(err?.status) ? t('views.join.chairPinWrong') : mensajeErrorServidor(err, t, 'join'));
      }
      setIsSubmitting(false);
      return;
    }
    await joinRoom({
      targetRoomId: code,
      targetRole: selectedRole,
      password: passwordInput,
      country: ''
    });
    setIsSubmitting(false);
  };

  const handleBack = () => {
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('mode');
        url.searchParams.delete('room');
        url.searchParams.delete('role');
        window.history.replaceState({}, document.title, url.pathname + (url.search ? url.search : '') + url.hash);
        // Back from joining leads to the landing page, not to a chair tab left open earlier.
        sessionStorage.removeItem('openmun_active_tab');
      } catch { /* ignore */ }
    }
    if (onBackToChair) {
      onBackToChair();
    }
  };

  return (
    <div className="join-page">
      <AccessibilityModal isOpen={isAccessModalOpen} onClose={() => setIsAccessModalOpen(false)} />

      <ConsoleNavbar
        title=""
        showContext={false}
        isLight={isLight}
        toggleThemeMode={toggleThemeMode}
        setIsAccessOpen={setIsAccessModalOpen}
        onBack={handleBack}
      />

      <main className="join-main">
        <div className="openmun-join-card join-card">
          <div className="join-heading">
            <h1>{t('views.join.title', 'Unirse a Sala en Vivo')}</h1>
            <p>{t('views.join.subtitle', 'Conéctate a la sesión activa en tiempo real')}</p>
          </div>

          {errorVisible && (
            <div className="join-error" role="alert">
              <AlertCircle size={17} aria-hidden="true" />
              <span>{errorVisible}</span>
            </div>
          )}

          {LUAX_API_URL && <PersonalCodeSignIn />}

          <form onSubmit={handleJoin} className="join-form" noValidate>
            <div className="join-field">
              <label htmlFor={`${fieldId}-room`}>{t('ui.roomCodeRoomId')}</label>
              <div className="join-input-wrap">
                <input
                  id={`${fieldId}-room`}
                  className="join-room-input"
                  type="text"
                  placeholder={t('ui.eGMun4921')}
                  value={roomIdInput}
                  onChange={e => { setRoomIdInput(e.target.value.toUpperCase()); setRoomError(''); }}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="go"
                  aria-invalid={roomError ? 'true' : undefined}
                  aria-describedby={roomError ? `${fieldId}-room-error` : undefined}
                />
                <Radio size={18} aria-hidden="true" />
              </div>
              {roomError && <p id={`${fieldId}-room-error`} className="join-field-error">{roomError}</p>}
            </div>

            <fieldset className="join-field join-roles">
              <legend>{t('ui.accessTypeRole')}</legend>
              <div className="join-role-grid" role="radiogroup">
                {roles.map(({ key, label, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={selectedRole === key}
                    className="join-role"
                    onClick={() => setSelectedRole(key)}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            {!needsPassword ? (
              <div className="join-note">
                <Globe size={18} aria-hidden="true" />
                <div>
                  <strong>{t('ui.officialDelegationAccess')}</strong>
                  <span>{t('ui.whenYouConnectYouWillReceiveTheOfficialCountryList')}</span>
                </div>
              </div>
            ) : (
              <div className="join-field">
                <label htmlFor={`${fieldId}-pass`}>
                  {selectedRole === 'chair' ? t('views.join.chairPin') : selectedRole === 'delegate'
                    ? t('ui.conferenceAccessPinOptional')
                    : t('flow.rolePassword', { role: selectedRoleLabel, defaultValue: 'Contraseña de {{role}}' })}
                </label>
                <div className="join-input-wrap">
                  <input
                    id={`${fieldId}-pass`}
                    type={mostrarPassword ? 'text' : 'password'}
                    inputMode={selectedRole === 'chair' ? 'numeric' : undefined}
                    placeholder={selectedRole === 'chair' ? '••••••' : t('ui.enterThePasswordProvidedByTheChair')}
                    value={passwordInput}
                    onChange={e => setPasswordInput(e.target.value)}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="join-reveal"
                    onClick={() => setMostrarPassword(!mostrarPassword)}
                    aria-label={mostrarPassword ? t('flow.hidePassword', 'Ocultar contraseña') : t('flow.showPassword', 'Mostrar contraseña')}
                    aria-pressed={mostrarPassword}
                  >
                    {mostrarPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {selectedRole === 'chair' && <p className="join-help">{t('views.join.chairPinHelp')}</p>}
              </div>
            )}

            <button type="submit" className="join-submit" disabled={isSubmitting}>
              {selectedRole === 'chair' ? <Gavel size={17} aria-hidden="true" /> : <Radio size={17} aria-hidden="true" />}
              {isSubmitting ? t('ui.connecting') : selectedRole === 'chair' ? t('views.join.enterAsChair') : t('ui.enterSession')}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};

export default JoinSessionView;
