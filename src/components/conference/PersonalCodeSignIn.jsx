import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, KeyRound, LogIn } from 'lucide-react';
import { luaxAccess } from '../../services/luaxAccess.js';
import conferenceService from '../../services/conferenceService';
import { useLiveRoom } from '../../context/LiveRoomContext';
import { useEntrarComoMesa, limpiarParametrosDeEntrada } from '../../hooks/useEntrarComoMesa';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import { codeFromHash, isCompleteProfileCode } from '../../utils/profileCodes';
import './Perfiles.css';

const clearJoinParams = limpiarParametrosDeEntrada;

// The conference this person belongs to becomes the active one, so notices and checklists load
// for it and not for a conference used earlier on this device.
const rememberConference = conferenceId => {
  if (conferenceService.obtenerSesionActiva()?.id !== conferenceId) {
    try { localStorage.removeItem('openmun_active_conference'); } catch { /* storage unavailable */ }
  }
  conferenceService.guardarSesionActiva({ id: conferenceId });
};

// Sign in with a personal profile code: the server decides role, committee and delegation, and
// this form sends the person to the screen for that role.
// The link the organization sends (signInLink) arrives with the code typed. divider: another way in follows.
const PersonalCodeSignIn = ({ divider = true, help = null }) => {
  const { t } = useTranslation();
  const { joinRoom } = useLiveRoom();
  const [code, setCode] = useState(() => codeFromHash(window.location.hash));
  const submitRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!codeFromHash(window.location.hash)) return;
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    submitRef.current?.focus();
  }, []);

  const openConference = (conferenceId, mode) => {
    clearJoinParams();
    window.dispatchEvent(new CustomEvent('openmun_navigate_view', { detail: { view: 'conference', confId: conferenceId, mode } }));
  };

  const enterChair = useEntrarComoMesa();

  const messageFor = failure => {
    if (failure?.status === 401 || failure?.status === 400) return t('profiles.signIn.invalid');
    if (failure instanceof TypeError) return t('profiles.signIn.network');
    return failure?.message ? mensajeErrorServidor(failure, t) : t('profiles.errors.generic');
  };

  const handleSubmit = async event => {
    event.preventDefault();
    if (busy) return;
    if (!isCompleteProfileCode(code)) {
      setError(t('profiles.signIn.incomplete'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const session = await luaxAccess.accessProfile(code.trim());
      rememberConference(session.conferenceId);
      if (session.role === 'org') openConference(session.conferenceId, 'admin');
      else if (session.role === 'staff' && !session.committeeId) openConference(session.conferenceId, 'staff');
      // A faculty advisor goes straight to their team's performance, with no PIN.
      else if (session.role === 'faculty') openConference(session.conferenceId, 'equipos');
      else if (session.role === 'chair') await enterChair(session);
      else {
        // Committee roles reuse the profile session; a delegate arrives with its delegation.
        await joinRoom({
          targetRoomId: session.committeeId.toUpperCase(),
          targetRole: session.role,
          password: '',
          country: session.country || ''
        });
      }
    } catch (failure) {
      setError(messageFor(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form className="perfiles-code-signin" onSubmit={handleSubmit} noValidate>
        <label className="perfiles-code-signin-label" htmlFor="personal-code-input">
          <KeyRound size={14} aria-hidden="true" /> {t('profiles.signIn.label')}
        </label>
        <div className="perfiles-code-signin-row">
          <input
            id="personal-code-input"
            value={code}
            onChange={event => { setCode(event.target.value.toUpperCase()); if (error) setError(null); }}
            placeholder="XXXX-XXXX-XXXX"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={24}
            aria-describedby="personal-code-help"
            aria-invalid={Boolean(error)}
            readOnly={busy}
          />
          <button ref={submitRef} type="submit" className="perfiles-btn perfiles-btn-primary" disabled={busy} style={{ minHeight: 48, padding: '0 18px' }}>
            <LogIn size={16} aria-hidden="true" /> {busy ? t('profiles.signIn.busy') : t('profiles.signIn.submit')}
          </button>
        </div>
        <p id="personal-code-help" className="perfiles-field-hint" style={{ margin: 0 }}>{help || t('profiles.signIn.help')}</p>
        {error && (
          <div className="perfiles-message perfiles-message-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" /><span>{error}</span>
          </div>
        )}
      </form>
      {divider && <div className="perfiles-divider" role="separator">{t('profiles.signIn.or')}</div>}
    </>
  );
};

export default PersonalCodeSignIn;
