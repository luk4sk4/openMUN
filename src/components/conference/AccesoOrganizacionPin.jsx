import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, Shield } from 'lucide-react';
import conferenceService from '../../services/conferenceService';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import './Perfiles.css';

// A profile-only conference refuses the observer access the conference screen opens with, but
// the organization PIN still works: this form signs the organization in so the screen can load.
const AccesoOrganizacionPin = ({ conferenceId, onAccess }) => {
  const { t } = useTranslation();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async event => {
    event.preventDefault();
    if (!pin.trim() || !conferenceId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await conferenceService.verificarAdmin(conferenceId, pin.trim());
      setPin('');
      onAccess();
    } catch (failure) {
      setError(failure?.status === 401 ? t('ui.incorrectOrganizerPin') : failure?.message ? mensajeErrorServidor(failure, t) : t('profiles.errors.generic'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="perfiles-section" style={{ padding: 16, gap: 10 }} onSubmit={handleSubmit} noValidate>
      <p className="perfiles-help" style={{ margin: 0 }}>{t('profiles.orgPin.help')}</p>
      <div className="perfiles-field">
        <label className="perfiles-label" htmlFor="conference-org-pin">{t('ui.organizerPin')}</label>
        <input id="conference-org-pin" type="password" className="perfiles-input" value={pin} autoComplete="off"
          onChange={event => { setPin(event.target.value); if (error) setError(null); }} readOnly={busy} />
      </div>
      {error && (
        <div className="perfiles-message perfiles-message-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" /><span>{error}</span>
        </div>
      )}
      <button type="submit" className="perfiles-btn perfiles-btn-primary" disabled={busy || !pin.trim()}>
        <Shield size={15} aria-hidden="true" /> {busy ? t('ui.verifying') : t('ui.enterOrganizersPanel')}
      </button>
    </form>
  );
};

export default AccesoOrganizacionPin;
