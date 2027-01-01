import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  FileUp,
  IdCard,
  Pencil,
  RefreshCw,
  RotateCcwKey,
  Search,
  ShieldCheck,
  ShieldOff,
  UserRoundPlus
} from 'lucide-react';
import { luaxAccess } from '../../services/luaxAccess.js';
import { useConfirm } from '../../context/ConfirmContext';
import { useToast } from '../../context/ToastContext';
import EmptyState from '../common/EmptyState';
import PerfilesCodigosPanel from './PerfilesCodigosPanel';
import PerfilesImportar from './PerfilesImportar';
import {
  FORM_ROLES,
  PROFILE_ROLES,
  chunk,
  committeeCountry,
  countryIndex,
  countryKey,
  parseProfileRows,
  roleAllowsCommittee,
  roleAllowsCountry,
  roleAllowsTeam,
  roleNeedsCommittee,
  validateProfile
} from '../../utils/profileCodes';
import { crearComiteNuevo, delegacionesNuevas } from '../../services/comitesNuevos';
import './Perfiles.css';

const LIST_STEP = 100;

// New codes survive switching tabs inside the organization panel, but only in memory: never in
// localStorage, and they are gone once the organizer closes the panel or reloads the page.
const pendingCodes = new Map();

const countryNames = committee => (Array.isArray(committee?.datos_json?.paises) ? committee.datos_json.paises : [])
  .map(country => (typeof country === 'string' ? country : country?.nombre))
  .filter(Boolean);

// onChairPin(conferenceId, committee): a committee the import created, with the chair PIN it was given.
const PerfilesTab = ({ conferenceId, conferenceName, onChairPin }) => {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const { addToast } = useToast();

  const [summary, setSummary] = useState(null);
  const [profiles, setProfiles] = useState([]);
  const [listState, setListState] = useState('loading');
  const [listError, setListError] = useState(null);
  const [codes, setCodes] = useState(() => pendingCodes.get(conferenceId) || []);
  const [togglingOnly, setTogglingOnly] = useState(false);
  const [mode, setMode] = useState('single');

  const [query, setQuery] = useState('');
  const [committeeFilter, setCommitteeFilter] = useState('ALL');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [visible, setVisible] = useState(LIST_STEP);

  // faculty: the checkbox next to the team; it stands in for the role while it is ticked.
  const [form, setForm] = useState({ role: 'delegate', name: '', committeeId: '', country: '', team: '', faculty: false });
  const formRole = form.faculty ? 'faculty' : form.role;
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);
  const updateForm = patch => {
    setCreateError(null);
    setForm(previous => ({ ...previous, ...patch }));
  };

  const [editing, setEditing] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [countries, setCountries] = useState(() => new Map());
  const requestedCountries = useRef(new Set());
  const listRequest = useRef(0);

  const describeError = useCallback(error => (error?.status === 401
    ? t('profiles.errors.sessionExpired')
    : error?.message || t('profiles.errors.generic')), [t]);

  const committees = useMemo(() => [...(summary?.comites || [])]
    .sort((a, b) => String(a.nombre || a.id).localeCompare(String(b.nombre || b.id))), [summary]);
  const committeesById = useMemo(() => new Map(committees.map(c => [c.id, c])), [committees]);

  const roleLabel = useCallback(role => t('profiles.roles.' + role), [t]);

  const describe = useCallback(profile => ({
    role: roleLabel(profile.rol, profile.comiteId),
    committee: profile.comiteId
      ? committeesById.get(profile.comiteId)?.nombre || profile.comiteId
      : profile.rol === 'staff' ? t('profiles.wholeConference') : '',
    country: profile.pais || '',
    team: profile.equipo || ''
  }), [committeesById, roleLabel, t]);

  const loadSummary = useCallback(async () => {
    try {
      setSummary(await luaxAccess.getSummary(conferenceId));
    } catch (error) {
      setListError(describeError(error));
    }
  }, [conferenceId, describeError]);

  const loadProfiles = useCallback(async () => {
    const request = ++listRequest.current;
    try {
      const { perfiles } = await luaxAccess.listProfiles(conferenceId);
      if (request !== listRequest.current) return;
      setProfiles(Array.isArray(perfiles) ? perfiles : []);
      setListError(null);
      setListState('ready');
    } catch (error) {
      if (request !== listRequest.current) return;
      setListError(describeError(error));
      setListState(state => (state === 'loading' ? 'error' : state));
    }
  }, [conferenceId, describeError]);

  const loadCountries = useCallback(ids => {
    for (const id of ids) {
      if (!id || requestedCountries.current.has(id)) continue;
      requestedCountries.current.add(id);
      luaxAccess.getCommittee(id, conferenceId, { organization: true })
        .then(committee => setCountries(previous => new Map(previous).set(id, countryNames(committee))))
        .catch(() => requestedCountries.current.delete(id));
    }
  }, [conferenceId]);

  useEffect(() => {
    loadSummary();
    loadProfiles();
    const ours = event => !event.detail?.conferencia_id || event.detail.conferencia_id === conferenceId;
    const onProfiles = event => { if (ours(event)) loadProfiles(); };
    const onCommittees = event => {
      if (!ours(event)) return;
      requestedCountries.current.clear();
      setCountries(new Map());
      loadSummary();
    };
    window.addEventListener('openmun_perfiles_actualizados', onProfiles);
    window.addEventListener('openmun_comites_actualizados', onCommittees);
    window.addEventListener('openmun_conferencia_actualizada', onCommittees);
    return () => {
      window.removeEventListener('openmun_perfiles_actualizados', onProfiles);
      window.removeEventListener('openmun_comites_actualizados', onCommittees);
      window.removeEventListener('openmun_conferencia_actualizada', onCommittees);
    };
  }, [conferenceId, loadProfiles, loadSummary]);

  useEffect(() => {
    if (form.role === 'delegate' && form.committeeId) loadCountries([form.committeeId]);
  }, [form.role, form.committeeId, loadCountries]);

  useEffect(() => {
    if (editing?.rol === 'delegate' && editing.comiteId) loadCountries([editing.comiteId]);
  }, [editing?.rol, editing?.comiteId, loadCountries]);

  const countrySets = useMemo(() => countryIndex(countries), [countries]);

  const addCodes = useCallback(created => {
    const fresh = created.filter(profile => profile?.codigo);
    if (!fresh.length) return;
    setCodes(previous => {
      const next = [...previous.filter(code => !fresh.some(item => item.id === code.id)), ...fresh];
      pendingCodes.set(conferenceId, next);
      return next;
    });
    const withoutCode = fresh.map(({ codigo: _codigo, ...profile }) => profile);
    setProfiles(previous => {
      const byId = new Map(previous.map(profile => [profile.id, profile]));
      for (const profile of withoutCode) byId.set(profile.id, { ...byId.get(profile.id), ...profile });
      return [...byId.values()];
    });
  }, [conferenceId]);

  const replaceProfile = profile => {
    if (!profile?.id) return;
    const { codigo: _codigo, ...clean } = profile;
    setProfiles(previous => previous.map(item => (item.id === clean.id ? { ...item, ...clean } : item)));
  };

  const dismissCodes = () => {
    pendingCodes.delete(conferenceId);
    setCodes([]);
  };

  const importInputs = useCallback(async inputs => {
    const created = [];
    try {
      for (const part of chunk(inputs)) {
        const { perfiles } = await luaxAccess.importProfiles(conferenceId, part);
        created.push(...perfiles);
      }
      return { created };
    } catch (error) {
      return { created, error: { message: describeError(error) } };
    } finally {
      addCodes(created);
    }
  }, [addCodes, conferenceId, describeError]);

  // The whole sheet: first the committees and delegations it names and the conference lacks, then its
  // people. Read again at this moment, so a retry after a failure never repeats what is already done.
  const importSheet = useCallback(async (matrix, { createCommittees, addCountries }) => {
    try {
      const { comites = [] } = await luaxAccess.getSummary(conferenceId);
      const ids = new Set(parseProfileRows(matrix, comites).rows.filter(row => row.role === 'delegate' && row.committeeId).map(row => row.committeeId));
      const lists = new Map(await Promise.all([...ids].map(async id =>
        [id, countryNames(await luaxAccess.getCommittee(id, conferenceId, { organization: true }))])));
      const plan = parseProfileRows(matrix, comites, { countries: countryIndex(lists), createCommittees });
      const used = comites.map(committee => committee.id);
      const made = new Map();
      if (createCommittees) {
        for (const { key, name, countries: names } of plan.newCommittees) {
          const committee = await crearComiteNuevo(conferenceId, { nombre: name, paises: names }, used);
          used.push(committee.id);
          made.set(key, committee.id);
          onChairPin?.(conferenceId, committee);
        }
      }
      if (addCountries) {
        for (const { committeeId, countries: names } of plan.newCountries) {
          await luaxAccess.addCountries(committeeId, conferenceId, delegacionesNuevas(names, comites.find(c => c.id === committeeId)?.nombre));
        }
      }
      return await importInputs(plan.rows.filter(row => row.input)
        .map(row => (row.newCommittee ? { ...row.input, comiteId: made.get(row.newCommittee) } : row.input)));
    } catch (error) {
      return { created: [], error: { message: describeError(error) } };
    }
  }, [conferenceId, describeError, importInputs, onChairPin]);

  const errorText = errors => errors.map(code => t('profiles.errors.' + code)).join(' ');

  const handleCreate = async event => {
    event.preventDefault();
    const name = form.name.trim();
    const country = committeeCountry(form.country.trim(), countrySets.get(form.committeeId));
    const team = roleAllowsTeam(formRole) ? form.team.trim() : '';
    const committeeId = roleAllowsCommittee(formRole) ? form.committeeId || null : null;
    const { errors } = validateProfile({ role: formRole, name, committeeId, country: roleAllowsCountry(formRole) ? country : '', team });
    if (errors.length) {
      setCreateError(errorText(errors));
      return;
    }
    setCreating(true);
    setCreateError(null);
    const { created, error } = await importInputs([{
      rol: formRole,
      nombre: name,
      comiteId: committeeId,
      pais: roleAllowsCountry(formRole) && country ? country : null,
      equipo: team || null
    }]);
    setCreating(false);
    // The team stays filled in: a school's delegations are usually entered one after another.
    if (error) setCreateError(error.message);
    else if (created.length) setForm(previous => ({ ...previous, name: '', country: '' }));
  };

  const handleToggleOnly = async () => {
    if (!summary || togglingOnly) return;
    const enable = !summary.soloPerfiles;
    if (enable) {
      const ok = await confirm({
        title: t('profiles.profileOnly.confirmTitle'),
        message: t('profiles.profileOnly.confirmMessage'),
        confirmText: t('profiles.profileOnly.confirmAction'),
        cancelText: t('common.cancel'),
        type: 'warning'
      });
      if (!ok) return;
    }
    setTogglingOnly(true);
    try {
      const result = await luaxAccess.setProfileOnly(conferenceId, enable);
      setSummary(previous => ({ ...previous, soloPerfiles: result?.soloPerfiles ?? enable }));
      addToast(enable ? t('profiles.profileOnly.enabledToast') : t('profiles.profileOnly.disabledToast'), 'success');
    } catch (error) {
      addToast(describeError(error), 'error');
    } finally {
      setTogglingOnly(false);
    }
  };

  const handleRevoke = async profile => {
    const ok = await confirm({
      title: t('profiles.revoke.title'),
      message: t('profiles.revoke.message', { name: profile.nombre }),
      confirmText: t('profiles.revoke.confirm'),
      cancelText: t('common.cancel'),
      type: 'danger'
    });
    if (!ok) return;
    setBusyId(profile.id);
    try {
      const { perfil } = await luaxAccess.revokeProfile(conferenceId, profile.id);
      replaceProfile(perfil);
      addToast(t('profiles.revoke.done', { name: profile.nombre }), 'success');
    } catch (error) {
      addToast(describeError(error), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRotate = async profile => {
    const ok = await confirm({
      title: profile.revocado ? t('profiles.rotate.reactivateTitle') : t('profiles.rotate.title'),
      message: profile.revocado
        ? t('profiles.rotate.reactivateMessage', { name: profile.nombre })
        : t('profiles.rotate.message', { name: profile.nombre }),
      confirmText: t('profiles.rotate.confirm'),
      cancelText: t('common.cancel'),
      type: 'warning'
    });
    if (!ok) return;
    setBusyId(profile.id);
    try {
      const { perfil } = await luaxAccess.rotateProfile(conferenceId, profile.id);
      addCodes([perfil]);
      replaceProfile(perfil);
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      addToast(describeError(error), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const startEdit = profile => {
    setEditError(null);
    setEditing({ id: profile.id, rol: profile.rol, nombre: profile.nombre, comiteId: profile.comiteId || '', pais: profile.pais || '',
      equipo: profile.equipo || '' });
  };

  // Return keyboard focus to the row's edit button once the inline form closes.
  const closeEdit = () => {
    const id = editing?.id;
    setEditing(null);
    if (id) requestAnimationFrame(() => document.querySelector(`[data-profile-edit="${id}"]`)?.focus());
  };

  const handleSaveEdit = async event => {
    event.preventDefault();
    if (!editing) return;
    const name = editing.nombre.trim();
    const country = committeeCountry(editing.pais.trim(), countrySets.get(editing.comiteId));
    const team = roleAllowsTeam(editing.rol) ? editing.equipo.trim() : '';
    const committeeId = roleAllowsCommittee(editing.rol) ? editing.comiteId || null : null;
    const { errors } = validateProfile({ role: editing.rol, name, committeeId, country: roleAllowsCountry(editing.rol) ? country : '', team });
    if (errors.length) {
      setEditError(errorText(errors));
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      const payload = { id: editing.id, nombre: name };
      if (roleAllowsCommittee(editing.rol)) payload.comiteId = committeeId;
      if (roleAllowsCountry(editing.rol)) payload.pais = country || null;
      if (roleAllowsTeam(editing.rol)) payload.equipo = team || null;
      const { perfil } = await luaxAccess.updateProfile(conferenceId, payload);
      replaceProfile(perfil);
      closeEdit();
      addToast(t('profiles.edit.saved', { name }), 'success');
    } catch (error) {
      setEditError(describeError(error));
    } finally {
      setSavingEdit(false);
    }
  };

  const filtered = useMemo(() => {
    const text = countryKey(query);
    return profiles.filter(profile =>
      (committeeFilter === 'ALL' || (committeeFilter === 'CONF' ? !profile.comiteId : profile.comiteId === committeeFilter)) &&
      (roleFilter === 'ALL' || profile.rol === roleFilter) &&
      (!text || [profile.nombre, profile.pais, profile.equipo].some(value => countryKey(value || '').includes(text))));
  }, [profiles, query, committeeFilter, roleFilter]);

  useEffect(() => { setVisible(LIST_STEP); }, [query, committeeFilter, roleFilter]);

  const revokedCount = profiles.filter(profile => profile.revocado).length;

  // Teams already used, offered as suggestions so a faculty and its delegations share one spelling.
  const knownTeams = useMemo(() => {
    const byKey = new Map();
    for (const profile of profiles) {
      if (profile.equipo && !byKey.has(countryKey(profile.equipo))) byKey.set(countryKey(profile.equipo), profile.equipo);
    }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b));
  }, [profiles]);
  const profileOnly = Boolean(summary?.soloPerfiles);

  const committeeSelect = (id, value, role, onChange, disabled) => (
    <select id={id} className="perfiles-select" value={value} onChange={onChange} disabled={disabled || !roleAllowsCommittee(role)}>
      {!roleAllowsCommittee(role) && <option value="">{t('profiles.noCommitteeForOrg')}</option>}
      {roleAllowsCommittee(role) && !roleNeedsCommittee(role) && <option value="">{t('profiles.wholeConference')}</option>}
      {roleNeedsCommittee(role) && <option value="">{t('profiles.chooseCommittee')}</option>}
      {roleAllowsCommittee(role) && committees.map(committee => (
        <option key={committee.id} value={committee.id}>{committee.nombre || committee.id}</option>
      ))}
    </select>
  );

  const countryInput = (id, value, role, committeeId, onChange, disabled) => (
    <>
      <input
        id={id}
        className="perfiles-input"
        value={roleAllowsCountry(role) ? value : ''}
        onChange={onChange}
        disabled={disabled || !roleAllowsCountry(role)}
        list={roleAllowsCountry(role) && committeeId ? id + '-options' : undefined}
        placeholder={roleAllowsCountry(role) ? t('profiles.countryPlaceholder') : t('profiles.countryOnlyDelegates')}
        maxLength={128}
        autoComplete="off"
      />
      {roleAllowsCountry(role) && committeeId && (
        <datalist id={id + '-options'}>
          {(countries.get(committeeId) || []).map(name => <option key={name} value={name} />)}
        </datalist>
      )}
    </>
  );

  const teamInput = (id, value, role, onChange, disabled) => (
    <input
      id={id}
      className="perfiles-input"
      value={roleAllowsTeam(role) ? value : ''}
      onChange={onChange}
      disabled={disabled || !roleAllowsTeam(role)}
      list={roleAllowsTeam(role) && knownTeams.length ? 'perfiles-team-options' : undefined}
      placeholder={roleAllowsTeam(role) ? t('profiles.teamPlaceholder') : t('profiles.teamOnlyDelegates')}
      maxLength={128}
      autoComplete="off"
      aria-required={role === 'faculty'}
    />
  );

  return (
    <div className="perfiles-root">
      {knownTeams.length > 0 && (
        <datalist id="perfiles-team-options">
          {knownTeams.map(name => <option key={name} value={name} />)}
        </datalist>
      )}
      <section className="perfiles-section" aria-labelledby="perfiles-title">
        <div className="perfiles-section-head">
          <div>
            <h3 id="perfiles-title" className="perfiles-title">
              <IdCard size={20} aria-hidden="true" /> {t('profiles.title')}
            </h3>
            <p className="perfiles-help">{t('profiles.help')}</p>
          </div>
          <button type="button" className="perfiles-btn" onClick={() => { loadSummary(); loadProfiles(); }}>
            <RefreshCw size={15} aria-hidden="true" /> {t('profiles.refresh')}
          </button>
        </div>

        <div className="perfiles-toggle-row">
          <div className="perfiles-toggle-text">
            <strong id="perfiles-only-label">{t('profiles.profileOnly.label')}</strong>
            <p className="perfiles-help" id="perfiles-only-help">{t('profiles.profileOnly.help')}</p>
            <span className={`perfiles-toggle-state ${profileOnly ? 'perfiles-status-ok' : 'perfiles-cell-muted'}`}>
              {profileOnly ? <ShieldCheck size={15} aria-hidden="true" /> : <ShieldOff size={15} aria-hidden="true" />}
              {profileOnly ? t('profiles.profileOnly.on') : t('profiles.profileOnly.off')}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            className="perfiles-switch"
            aria-checked={profileOnly}
            aria-labelledby="perfiles-only-label"
            aria-describedby="perfiles-only-help"
            onClick={handleToggleOnly}
            disabled={!summary || togglingOnly}
          />
        </div>
      </section>

      {codes.length > 0 && (
        <PerfilesCodigosPanel codes={codes} conferenceName={summary?.nombre || conferenceName} describe={describe} onDismiss={dismissCodes} />
      )}

      <section className="perfiles-section" aria-labelledby="perfiles-add-title">
        <div className="perfiles-section-head">
          <h3 id="perfiles-add-title" className="perfiles-title">
            <UserRoundPlus size={18} aria-hidden="true" /> {t('profiles.addTitle')}
          </h3>
          <div className="perfiles-actions" role="group" aria-label={t('profiles.addTitle')}>
            <button type="button" className="perfiles-btn" aria-pressed={mode === 'single'} onClick={() => setMode('single')}
              style={mode === 'single' ? { borderColor: 'var(--accent-color)', color: 'var(--accent-color)', background: 'var(--accent-soft)' } : undefined}>
              <UserRoundPlus size={15} aria-hidden="true" /> {t('profiles.modeSingle')}
            </button>
            <button type="button" className="perfiles-btn" aria-pressed={mode === 'import'} onClick={() => setMode('import')}
              style={mode === 'import' ? { borderColor: 'var(--accent-color)', color: 'var(--accent-color)', background: 'var(--accent-soft)' } : undefined}>
              <FileUp size={15} aria-hidden="true" /> {t('profiles.modeImport')}
            </button>
          </div>
        </div>

        {mode === 'single' ? (
          <form onSubmit={handleCreate} className="perfiles-root" style={{ gap: 12 }} noValidate>
            <div className="perfiles-create-grid">
              <div className="perfiles-field">
                <label className="perfiles-label" htmlFor="perfiles-new-name">{t('profiles.fields.name')}</label>
                <input id="perfiles-new-name" className="perfiles-input" value={form.name} maxLength={128} required
                  onChange={event => updateForm({ name: event.target.value })}
                  placeholder={t('profiles.namePlaceholder')} autoComplete="off" />
              </div>
              <div className="perfiles-field">
                <label className="perfiles-label" htmlFor="perfiles-new-role">{t('profiles.fields.role')}</label>
                <select id="perfiles-new-role" className="perfiles-select" value={formRole} disabled={form.faculty}
                  onChange={event => updateForm({ role: event.target.value })}>
                  {(form.faculty ? ['faculty'] : FORM_ROLES).map(role => <option key={role} value={role}>{t('profiles.roles.' + role)}</option>)}
                </select>
              </div>
              <div className="perfiles-field">
                <label className="perfiles-label" htmlFor="perfiles-new-committee">{t('profiles.fields.committee')}</label>
                {committeeSelect('perfiles-new-committee', form.committeeId, formRole,
                  event => updateForm({ committeeId: event.target.value }))}
              </div>
              <div className="perfiles-field">
                <label className="perfiles-label" htmlFor="perfiles-new-country">{t('profiles.fields.country')}</label>
                {countryInput('perfiles-new-country', form.country, formRole, form.committeeId,
                  event => updateForm({ country: event.target.value }))}
              </div>
              <div className="perfiles-field">
                <div className="perfiles-label-row">
                  <label className="perfiles-label" htmlFor="perfiles-new-team">{t('profiles.fields.team')}</label>
                  <label className="perfiles-check">
                    <input type="checkbox" checked={form.faculty} onChange={event => updateForm({ faculty: event.target.checked })}
                      aria-describedby="perfiles-new-role-help" />
                    {t('profiles.facultyCheck')}
                  </label>
                </div>
                {teamInput('perfiles-new-team', form.team, formRole, event => updateForm({ team: event.target.value }))}
              </div>
              <button type="submit" className="perfiles-btn perfiles-btn-primary" disabled={creating}>
                <UserRoundPlus size={15} aria-hidden="true" /> {creating ? t('profiles.creating') : t('profiles.create')}
              </button>
            </div>
            <p id="perfiles-new-role-help" className="perfiles-field-hint" style={{ margin: 0 }}>{t('profiles.roleHelp.' + formRole)}</p>
            {committees.length === 0 && roleNeedsCommittee(formRole) && (
              <div className="perfiles-message perfiles-message-warning" role="note">
                <AlertCircle size={16} aria-hidden="true" /><span>{t('profiles.noCommittees')}</span>
              </div>
            )}
            {createError && (
              <div className="perfiles-message perfiles-message-error" role="alert">
                <AlertCircle size={16} aria-hidden="true" /><span>{createError}</span>
              </div>
            )}
          </form>
        ) : (
          <PerfilesImportar committees={committees} countries={countrySets} loadCountries={loadCountries} roleLabel={roleLabel} onImport={importSheet} />
        )}
      </section>

      <section className="perfiles-section" aria-labelledby="perfiles-list-title">
        <div className="perfiles-section-head">
          <div>
            <h3 id="perfiles-list-title" className="perfiles-title">{t('profiles.listTitle')}</h3>
            <p className="perfiles-count" style={{ margin: '4px 0 0' }}>
              {t('profiles.listCount', { total: profiles.length, revoked: revokedCount })}
            </p>
          </div>
        </div>

        <div className="perfiles-filters">
          <div className="perfiles-field">
            <label className="perfiles-label" htmlFor="perfiles-search">{t('common.search')}</label>
            <div className="perfiles-search">
              <Search size={15} aria-hidden="true" />
              <input id="perfiles-search" type="search" className="perfiles-input" value={query}
                onChange={event => setQuery(event.target.value)} placeholder={t('profiles.searchPlaceholder')} />
            </div>
          </div>
          <div className="perfiles-field">
            <label className="perfiles-label" htmlFor="perfiles-filter-committee">{t('profiles.fields.committee')}</label>
            <select id="perfiles-filter-committee" className="perfiles-select" value={committeeFilter} onChange={event => setCommitteeFilter(event.target.value)}>
              <option value="ALL">{t('profiles.filters.allCommittees')}</option>
              <option value="CONF">{t('profiles.filters.noCommittee')}</option>
              {committees.map(committee => <option key={committee.id} value={committee.id}>{committee.nombre || committee.id}</option>)}
            </select>
          </div>
          <div className="perfiles-field">
            <label className="perfiles-label" htmlFor="perfiles-filter-role">{t('profiles.fields.role')}</label>
            <select id="perfiles-filter-role" className="perfiles-select" value={roleFilter} onChange={event => setRoleFilter(event.target.value)}>
              <option value="ALL">{t('profiles.filters.allRoles')}</option>
              {PROFILE_ROLES.map(role => <option key={role} value={role}>{t('profiles.roles.' + role)}</option>)}
            </select>
          </div>
        </div>

        {listError && (
          <div className="perfiles-message perfiles-message-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span style={{ flex: 1 }}>{listError}</span>
            <button type="button" className="perfiles-btn" onClick={() => { loadSummary(); loadProfiles(); }}>{t('profiles.retry')}</button>
          </div>
        )}

        {listState === 'loading' && <p className="perfiles-count" role="status">{t('common.loading')}</p>}

        {listState === 'ready' && profiles.length === 0 && (
          <EmptyState compact icon={IdCard} title={t('profiles.emptyTitle')} description={t('profiles.emptyDescription')} />
        )}

        {listState === 'ready' && profiles.length > 0 && filtered.length === 0 && (
          <p className="perfiles-count">{t('profiles.noMatches')}</p>
        )}

        {filtered.length > 0 && (
          <div className="perfiles-list" role="table" aria-labelledby="perfiles-list-title">
            <div className="perfiles-row perfiles-row-head" role="row">
              <span role="columnheader">{t('profiles.fields.name')}</span>
              <span role="columnheader">{t('profiles.fields.role')}</span>
              <span role="columnheader">{t('profiles.fields.committee')}</span>
              <span role="columnheader">{t('profiles.fields.country')}</span>
              <span role="columnheader">{t('profiles.fields.team')}</span>
              <span role="columnheader">{t('profiles.fields.status')}</span>
              <span role="columnheader" style={{ textAlign: 'right' }}>{t('common.actions')}</span>
            </div>
            {filtered.slice(0, visible).map(profile => {
              const info = describe(profile);
              const busy = busyId === profile.id;
              if (editing?.id === profile.id) {
                return (
                  <form key={profile.id} className="perfiles-edit" onSubmit={handleSaveEdit} aria-label={t('profiles.edit.title', { name: profile.nombre })} noValidate>
                    <strong style={{ fontSize: '0.9rem' }}>{t('profiles.edit.title', { name: profile.nombre })} · {info.role}</strong>
                    <div className="perfiles-edit-grid">
                      <div className="perfiles-field">
                        <label className="perfiles-label" htmlFor="perfiles-edit-name">{t('profiles.fields.name')}</label>
                        <input id="perfiles-edit-name" className="perfiles-input" value={editing.nombre} maxLength={128} autoFocus
                          onChange={event => setEditing(previous => ({ ...previous, nombre: event.target.value }))} />
                      </div>
                      <div className="perfiles-field">
                        <label className="perfiles-label" htmlFor="perfiles-edit-committee">{t('profiles.fields.committee')}</label>
                        {committeeSelect('perfiles-edit-committee', editing.comiteId, editing.rol,
                          event => setEditing(previous => ({ ...previous, comiteId: event.target.value })), savingEdit)}
                      </div>
                      <div className="perfiles-field">
                        <label className="perfiles-label" htmlFor="perfiles-edit-country">{t('profiles.fields.country')}</label>
                        {countryInput('perfiles-edit-country', editing.pais, editing.rol, editing.comiteId,
                          event => setEditing(previous => ({ ...previous, pais: event.target.value })), savingEdit)}
                      </div>
                      <div className="perfiles-field">
                        <label className="perfiles-label" htmlFor="perfiles-edit-team">{t('profiles.fields.team')}</label>
                        {teamInput('perfiles-edit-team', editing.equipo, editing.rol,
                          event => setEditing(previous => ({ ...previous, equipo: event.target.value })), savingEdit)}
                      </div>
                    </div>
                    <p className="perfiles-field-hint" style={{ margin: 0 }}>{t('profiles.edit.signOutNote')}</p>
                    {editError && (
                      <div className="perfiles-message perfiles-message-error" role="alert">
                        <AlertCircle size={16} aria-hidden="true" /><span>{editError}</span>
                      </div>
                    )}
                    <div className="perfiles-actions">
                      <button type="submit" className="perfiles-btn perfiles-btn-primary" disabled={savingEdit}>
                        {savingEdit ? t('profiles.edit.saving') : t('common.saveChanges')}
                      </button>
                      <button type="button" className="perfiles-btn" onClick={closeEdit} disabled={savingEdit}>{t('common.cancel')}</button>
                    </div>
                  </form>
                );
              }
              return (
                <div key={profile.id} className={`perfiles-row${profile.revocado ? ' perfiles-row-revoked' : ''}`} role="row">
                  <span className="perfiles-cell perfiles-cell-name" role="cell">{profile.nombre}</span>
                  <span className="perfiles-cell" role="cell"><span className="perfiles-cell-label">{t('profiles.fields.role')}</span>{info.role}</span>
                  <span className="perfiles-cell" role="cell"><span className="perfiles-cell-label">{t('profiles.fields.committee')}</span>{info.committee || '—'}</span>
                  <span className="perfiles-cell" role="cell"><span className="perfiles-cell-label">{t('profiles.fields.country')}</span>{info.country || '—'}</span>
                  <span className="perfiles-cell" role="cell"><span className="perfiles-cell-label">{t('profiles.fields.team')}</span>{info.team || '—'}</span>
                  <span className="perfiles-cell" role="cell">
                    <span className="perfiles-cell-label">{t('profiles.fields.status')}</span>
                    {profile.revocado
                      ? <span className="perfiles-status perfiles-status-error"><Ban size={14} aria-hidden="true" />{t('profiles.status.revoked')}</span>
                      : <span className="perfiles-status perfiles-status-ok"><CheckCircle2 size={14} aria-hidden="true" />{t('profiles.status.active')}</span>}
                  </span>
                  <span className="perfiles-row-actions" role="cell">
                    <button type="button" className="perfiles-btn perfiles-btn-icon" onClick={() => startEdit(profile)} disabled={busy} data-profile-edit={profile.id}
                      aria-label={t('profiles.edit.action', { name: profile.nombre })} title={t('profiles.edit.action', { name: profile.nombre })}>
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button type="button" className="perfiles-btn" onClick={() => handleRotate(profile)} disabled={busy}
                      aria-label={t('profiles.rotate.action', { name: profile.nombre })} title={t('profiles.rotate.action', { name: profile.nombre })}>
                      <RotateCcwKey size={15} aria-hidden="true" /> {profile.revocado ? t('profiles.rotate.reactivateShort') : t('profiles.rotate.short')}
                    </button>
                    {!profile.revocado && (
                      <button type="button" className="perfiles-btn perfiles-btn-icon perfiles-btn-danger" onClick={() => handleRevoke(profile)} disabled={busy}
                        aria-label={t('profiles.revoke.action', { name: profile.nombre })} title={t('profiles.revoke.action', { name: profile.nombre })}>
                        <Ban size={15} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {filtered.length > visible && (
          <button type="button" className="perfiles-btn" style={{ alignSelf: 'flex-start' }} onClick={() => setVisible(count => count + LIST_STEP)}>
            {t('profiles.showMore', { shown: visible, total: filtered.length })}
          </button>
        )}
      </section>
    </div>
  );
};

export default PerfilesTab;
