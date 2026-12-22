import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, GraduationCap, KeyRound, Plus, RefreshCw, School, Search, Trash2, X } from 'lucide-react';
import { luaxAccess } from '../../services/luaxAccess.js';
import { useConfirm } from '../../context/ConfirmContext';
import { useDialog } from '../../hooks/useDialog';
import { mensajeErrorServidor } from '../../utils/mensajesServidor';
import { accesoPorEquipo, claveEquipo, nombreAsesor } from '../../utils/accesoFaculty';
import { signInLink } from '../../utils/profileCodes';
import PerfilesCodigosPanel from './PerfilesCodigosPanel';
import './Perfiles.css';
import './AccesoFaculty.css';

// A code is shown once: the server keeps only a digest. New ones stay here until the page closes, so
// closing this window by mistake does not lose them.
const pendingCodes = new Map();

// The organization gives each team's faculty advisors their access: a personal code (a profile with
// the role 'faculty') that opens, on any device, their own team and nothing else.
const AccesoFaculty = ({ conferenceId, conferenceName, teams, initialTeam = '', onClose }) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const dialogRef = useDialog(true, onClose);
  const [profiles, setProfiles] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState(initialTeam);
  const [codes, setCodes] = useState(() => pendingCodes.get(conferenceId) || []);
  const bodyRef = useRef(null);

  const describeError = useCallback(failure => (failure?.status === 401
    ? t('profiles.errors.sessionExpired') : mensajeErrorServidor(failure, t)), [t]);

  const load = useCallback(async () => {
    try {
      const { perfiles } = await luaxAccess.listProfiles(conferenceId);
      setProfiles(perfiles.filter(profile => profile.rol === 'faculty'));
      setError(null);
    } catch (failure) {
      setError(describeError(failure));
    }
  }, [conferenceId, describeError]);

  useEffect(() => {
    load();
    window.addEventListener('openmun_perfiles_actualizados', load);
    return () => window.removeEventListener('openmun_perfiles_actualizados', load);
  }, [load]);

  const rows = useMemo(() => accesoPorEquipo(teams, profiles || []), [teams, profiles]);
  const visible = rows.filter(row => claveEquipo(row.equipo).includes(claveEquipo(query)));
  const missing = rows.filter(row => !row.asesores.length);

  const showCodes = fresh => {
    const next = [...codes.filter(code => !fresh.some(item => item.id === code.id)), ...fresh];
    pendingCodes.set(conferenceId, next);
    setCodes(next);
    bodyRef.current?.scrollTo?.({ top: 0 });
  };
  const run = async action => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (failure) {
      setError(describeError(failure));
    } finally {
      setBusy(false);
    }
  };

  const create = targets => run(async () => {
    const { perfiles } = await luaxAccess.importProfiles(conferenceId, targets.map(row => ({
      rol: 'faculty', nombre: nombreAsesor(row), comiteId: null, pais: null, equipo: row.equipo
    })));
    showCodes(perfiles);
  });

  const renew = async profile => {
    const ok = await confirm({ title: t('profiles.rotate.title'), message: t('profiles.rotate.message', { name: profile.nombre }),
      confirmText: t('profiles.rotate.confirm'), cancelText: t('common.cancel'), type: 'warning' });
    if (ok) run(async () => showCodes([(await luaxAccess.rotateProfile(conferenceId, profile.id)).perfil]));
  };

  const remove = async profile => {
    const ok = await confirm({ title: t('faculty.removeTitle'), message: t('faculty.removeMessage', { name: profile.nombre }),
      confirmText: t('faculty.remove'), cancelText: t('common.cancel'), type: 'danger' });
    if (!ok) return;
    run(async () => {
      await luaxAccess.revokeProfile(conferenceId, profile.id);
      const rest = codes.filter(code => code.id !== profile.id);
      pendingCodes.set(conferenceId, rest);
      setCodes(rest);
    });
  };

  const message = row => t('faculty.message', { conference: conferenceName, team: row.equipo, code: row.codigo, url: signInLink(row.codigo) });

  return (
    <div className="faculty-overlay" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="faculty-dialog" role="dialog" aria-modal="true" aria-labelledby="faculty-title">
        <header className="faculty-head">
          <div>
            <h3 id="faculty-title" className="perfiles-title"><GraduationCap size={20} aria-hidden="true" /> {t('faculty.title')}</h3>
            <p className="perfiles-help">{t('faculty.help')}</p>
          </div>
          <button type="button" className="perfiles-btn perfiles-btn-icon" onClick={onClose} aria-label={t('teams.performance.closeWindow')}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="faculty-body" ref={bodyRef}>
          {error && (
            <div className="perfiles-message perfiles-message-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" /><span>{error}</span>
            </div>
          )}

          {codes.length > 0 && (
            <PerfilesCodigosPanel
              codes={codes}
              conferenceName={conferenceName}
              describe={() => ({ role: t('profiles.roles.faculty'), committee: '', country: '', team: '' })}
              message={message}
              help={t('faculty.codesHelp')}
              onDismiss={() => { pendingCodes.delete(conferenceId); setCodes([]); }}
            />
          )}

          <div className="faculty-tools">
            {rows.length > 6 && (
              <div className="perfiles-search">
                <Search size={15} aria-hidden="true" />
                <input className="perfiles-input" type="search" value={query} onChange={event => setQuery(event.target.value)}
                  placeholder={t('teams.performance.searchSchoolPlaceholder')} aria-label={t('teams.performance.searchSchoolPlaceholder')} />
              </div>
            )}
            {profiles && missing.length > 1 && (
              <button type="button" className="perfiles-btn perfiles-btn-primary" disabled={busy} onClick={() => create(missing)}>
                <KeyRound size={15} aria-hidden="true" /> {t('faculty.createMissing', { count: missing.length })}
              </button>
            )}
          </div>

          {!rows.length ? <p className="faculty-empty">{t('teams.performance.noTeamsConfigured')}</p>
            : !profiles ? !error && <p className="faculty-empty" role="status">{t('common.loading')}</p>
              : !visible.length ? <p className="faculty-empty">{t('teams.performance.noSchoolsFound', { search: query })}</p>
                : (
                  <ul className="faculty-list">
                    {visible.map(row => (
                      <li key={claveEquipo(row.equipo)}>
                        <div className="faculty-team">
                          <span className="faculty-name"><School size={16} aria-hidden="true" /> {row.equipo}</span>
                          <button type="button" className="perfiles-btn" disabled={busy} onClick={() => create([row])}
                            aria-label={t(row.asesores.length ? 'faculty.createAnotherFor' : 'faculty.createFor', { team: row.equipo })}>
                            <Plus size={15} aria-hidden="true" /> {t(row.asesores.length ? 'faculty.createAnother' : 'faculty.create')}
                          </button>
                        </div>
                        {row.asesores.length === 0 ? <p className="faculty-none">{t('faculty.none')}</p> : row.asesores.map(profile => (
                          <div className="faculty-advisor" key={profile.id}>
                            <span>{profile.nombre}</span>
                            <button type="button" className="perfiles-btn" disabled={busy} onClick={() => renew(profile)}
                              aria-label={t('profiles.rotate.action', { name: profile.nombre })}>
                              <RefreshCw size={14} aria-hidden="true" /> {t('profiles.rotate.short')}
                            </button>
                            <button type="button" className="perfiles-btn perfiles-btn-icon perfiles-btn-danger" disabled={busy} onClick={() => remove(profile)}
                              aria-label={t('faculty.removeFor', { name: profile.nombre })} title={t('faculty.removeFor', { name: profile.nombre })}>
                              <Trash2 size={15} aria-hidden="true" />
                            </button>
                          </div>
                        ))}
                      </li>
                    ))}
                  </ul>
                )}
        </div>
      </div>
    </div>
  );
};

export default AccesoFaculty;
