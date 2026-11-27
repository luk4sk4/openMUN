import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, KeyRound, LogIn } from 'lucide-react';
import { luaxAccess } from '../../services/luaxAccess.js';
import conferenceService from '../../services/conferenceService';
import { useP2P } from '../../context/P2PContext';
import { useSession } from '../../context/SessionContext';
import { useToast } from '../../context/ToastContext';
import { SESSION_STORAGE_KEYS } from '../../utils/sessionValidator';
import { isCompleteProfileCode } from '../../utils/profileCodes';
import './Perfiles.css';

const clearJoinParams = () => {
  try {
    const url = new URL(window.location.href);
    ['mode', 'room', 'role'].forEach(name => url.searchParams.delete(name));
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  } catch { /* keep the address as it is */ }
};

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
const PersonalCodeSignIn = () => {
  const { t } = useTranslation();
  const { joinRoom, setViewMode } = useP2P();
  const { establecerEstadoComiteCompleto, cambiarTipoSesion } = useSession();
  const { addToast } = useToast();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const openConference = (conferenceId, mode) => {
    clearJoinParams();
    window.dispatchEvent(new CustomEvent('openmun_navigate_view', { detail: { view: 'conference', confId: conferenceId, mode } }));
  };

  // Same steps as entering a committee as chair from the conference screen.
  const enterChair = async ({ committeeId, conferenceId }) => {
    const committee = await luaxAccess.getCommittee(committeeId, conferenceId);
    const previous = localStorage.getItem('openmun_current_comite_id') || localStorage.getItem('openmun_last_room_id');
    if (previous && previous.toLowerCase() !== committeeId) {
      SESSION_STORAGE_KEYS.forEach(key => { try { localStorage.removeItem(key); } catch { /* storage unavailable */ } });
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('openmun_session_cleared'));
    }
    localStorage.setItem('openmun_current_comite_id', committeeId);
    localStorage.setItem('openmun_current_conf_id', conferenceId);
    localStorage.setItem('openmun_mesa_activa', 'true');
    localStorage.setItem('openmun_user_role', 'chair');
    localStorage.setItem('openmun_last_room_id', committeeId);

    let data = committee?.datos_json;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { data = null; }
    }
    const name = committee?.nombre || committeeId;
    establecerEstadoComiteCompleto(data && Object.keys(data).length ? data : {
      comision: name,
      nombreComite: name,
      paises: [],
      agendaSesion: {},
      tipoSesion: committee?.tipo_sesion || 'formal'
    }, name);
    if (committee?.tipo_sesion) cambiarTipoSesion(committee.tipo_sesion, false);

    localStorage.setItem('openmun_pending_nav_tab', 'COMIENZO');
    clearJoinParams();
    addToast({ type: 'success', title: t('ui.sessionLoadedSuccessfully'), message: t('ui.youHaveJoinedTheChairOf', { v0: name }), duration: 4000 });
    setViewMode('chair');
  };

  const messageFor = failure => {
    if (failure?.status === 401 || failure?.status === 400) return t('profiles.signIn.invalid');
    if (failure instanceof TypeError) return t('profiles.signIn.network');
    return failure?.message || t('profiles.errors.generic');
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
          <button type="submit" className="perfiles-btn perfiles-btn-primary" disabled={busy} style={{ minHeight: 48, padding: '0 18px' }}>
            <LogIn size={16} aria-hidden="true" /> {busy ? t('profiles.signIn.busy') : t('profiles.signIn.submit')}
          </button>
        </div>
        <p id="personal-code-help" className="perfiles-field-hint" style={{ margin: 0 }}>{t('profiles.signIn.help')}</p>
        {error && (
          <div className="perfiles-message perfiles-message-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" /><span>{error}</span>
          </div>
        )}
      </form>
      <div className="perfiles-divider" role="separator">{t('profiles.signIn.or')}</div>
    </>
  );
};

export default PersonalCodeSignIn;
