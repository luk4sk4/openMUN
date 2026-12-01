import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, Send, CalendarClock, FileText, Users, Lock, ImagePlus, Trash2 } from 'lucide-react';
import { crisisStore } from '../../services/crisisStore';
import { SEVERITIES, TOPICS, SEVERITY, TOPIC, LIMITS, splitMinutes, joinMinutes, formatTime } from './catalog';
import { PRESET_IMAGES } from '../../../backend/luax/src/shared/crisis.mjs';
import { CrisisBannerContent } from './CrisisBanner';
import './crisis.css';

const SOURCES = ['Inteligencia del gabinete', 'Ministerio de Asuntos Exteriores', 'Agencia de noticias internacional', 'Mando de defensa'];
const blank = { title: '', severity: 'ultima', topic: 'militar', source: '', text: '', scope: 'sala', countries: [], image: null };

// The form to write a crisis event: issue it now, schedule it for a simulated time or keep it as a
// draft. A native <dialog>: focus stays inside, Escape closes it and the page behind is inert.
// editing: { kind: 'prepared' | 'event', item } to change an existing one.
export default function CrisisComposer({ open, onClose, editing, paises, now, mode, onDone }) {
  const { t } = useTranslation();
  const dialog = useRef(null);
  const titleInput = useRef(null);
  const fileInput = useRef(null);
  const [form, setForm] = useState(blank);
  const [when, setWhen] = useState('now');
  const [at, setAt] = useState({ day: 1, time: '10:00' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      const item = editing?.item;
      setForm(item ? { ...blank, ...item, countries: item.countries || [] } : { ...blank, source: t('crisisRoom.defaultSource') });
      const next = item?.when ?? now + 30;
      const split = splitMinutes(next);
      setAt({ day: split.day, time: String(split.hours).padStart(2, '0') + ':' + String(split.minutes).padStart(2, '0') });
      setWhen(editing?.kind === 'event' ? 'edit' : editing ? (Number.isFinite(item?.when) ? 'at' : 'draft') : 'now');
      setError('');
      if (typeof node.showModal === 'function') node.showModal(); else node.setAttribute('open', '');
      setTimeout(() => titleInput.current?.focus(), 0);
    } else if (!open && node.open) node.close();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let alive = true;
    crisisStore.imageUrl(form.image).then(url => { if (alive) setPreview(url); });
    return () => { alive = false; };
  }, [form.image]);

  const scheduledAt = useMemo(() => {
    const [hours, minutes] = String(at.time || '00:00').split(':').map(Number);
    return joinMinutes(at.day, hours, minutes);
  }, [at]);

  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const toggleCountry = name => set('countries', form.countries.includes(name) ? form.countries.filter(other => other !== name) : [...form.countries, name]);
  const scopeLocked = editing?.kind === 'event';

  async function pickFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      set('image', await crisisStore.uploadImage(file));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setUploading(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!form.title.trim()) {
      setError(t('crisisRoom.composer.needTitle'));
      titleInput.current?.focus();
      return;
    }
    if (form.scope === 'implicadas' && !form.countries.length) {
      setError(t('crisisRoom.composer.needCountries'));
      return;
    }
    setBusy(true);
    setError('');
    const item = { title: form.title.trim(), severity: form.severity, topic: form.topic, source: form.source.trim(),
      text: form.text.trim(), scope: form.scope, countries: form.countries, image: form.image || null };
    try {
      let message;
      if (editing?.kind === 'event') {
        await crisisStore.edit(editing.item.id, item);
        message = t('crisisRoom.toast.corrected');
      } else if (when === 'now') {
        await crisisStore.publishEvent(item, editing?.kind === 'prepared' ? editing.item.id : undefined);
        message = item.scope === 'sala' ? t('crisisRoom.toast.issuedRoom') : t('crisisRoom.toast.issuedPrivate', { count: item.countries.length });
      } else {
        const target = when === 'at' ? scheduledAt : null;
        await crisisStore.prepare(item, target, editing?.kind === 'prepared' ? editing.item.id : undefined);
        message = target === null ? t('crisisRoom.toast.draftSaved') : t('crisisRoom.toast.scheduled', { time: formatTime(target) });
      }
      onDone?.(message, item);
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const submitLabel = editing?.kind === 'event' ? t('crisisRoom.composer.saveCorrection')
    : when === 'now' ? t('crisisRoom.composer.issueNow') : when === 'at' ? t('crisisRoom.composer.schedule') : t('crisisRoom.composer.saveDraft');
  const SubmitIcon = when === 'at' ? CalendarClock : when === 'draft' ? FileText : Send;
  const previewEvent = { ...form, id: 'preview', title: form.title || t('crisisRoom.composer.titlePlaceholderShort'),
    at: when === 'at' ? scheduledAt : now, status: 'activo' };
  const soundHint = form.severity === 'ultima' ? t('crisisRoom.composer.soundAlarm') : form.severity === 'importante'
    ? t('crisisRoom.composer.soundTone') : t('crisisRoom.composer.soundNone');

  return (
    <dialog ref={dialog} className="crisis-dialog" aria-labelledby="crisis-composer-title" onClose={onClose} onCancel={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="crisis-dialog-head">
          <h3 id="crisis-composer-title">
            {editing?.kind === 'event' ? t('crisisRoom.composer.editEvent') : editing ? t('crisisRoom.composer.editPrepared') : t('crisisRoom.composer.new')}
          </h3>
          <button type="button" className="crisis-btn crisis-btn--ghost crisis-btn--icon" onClick={onClose} aria-label={t('crisisRoom.composer.close')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="crisis-dialog-body">
          <div className="crisis-dialog-form">
            <label className="crisis-field" htmlFor="crisis-f-title">{t('crisisRoom.composer.title')}
              <input id="crisis-f-title" ref={titleInput} value={form.title} maxLength={LIMITS.title} autoComplete="off"
                placeholder={t('crisisRoom.composer.titlePlaceholder')} onChange={e => set('title', e.target.value)} />
            </label>
            <fieldset>
              <legend>{t('crisisRoom.composer.severity')}</legend>
              <div className="crisis-choice">
                {SEVERITIES.map(key => {
                  const Icon = SEVERITY[key].icon;
                  return (
                    <label key={key}>
                      <input type="radio" name="crisis-severity" value={key} checked={form.severity === key} onChange={() => set('severity', key)} />
                      <Icon size={13} aria-hidden="true" />{SEVERITY[key].label}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="crisis-row2">
              <label className="crisis-field" htmlFor="crisis-f-topic">{t('crisisRoom.composer.topic')}
                <select id="crisis-f-topic" value={form.topic} onChange={e => set('topic', e.target.value)}>
                  {TOPICS.map(key => <option key={key} value={key}>{TOPIC[key].label}</option>)}
                </select>
              </label>
              <label className="crisis-field" htmlFor="crisis-f-source">{t('crisisRoom.composer.source')}
                <input id="crisis-f-source" list="crisis-sources" value={form.source} maxLength={LIMITS.source} onChange={e => set('source', e.target.value)} />
                <datalist id="crisis-sources">{SOURCES.map(source => <option key={source} value={source} />)}</datalist>
              </label>
            </div>
            <label className="crisis-field" htmlFor="crisis-f-text">{t('crisisRoom.composer.text')}
              <textarea id="crisis-f-text" value={form.text} maxLength={LIMITS.text} rows={4}
                placeholder={t('crisisRoom.composer.textPlaceholder')} onChange={e => set('text', e.target.value)} />
            </label>
            <fieldset>
              <legend>{t('crisisRoom.composer.countries')}</legend>
              {paises.length ? (
                <div className="crisis-choice crisis-choice--countries">
                  {paises.map(pais => (
                    <label key={pais.nombre}>
                      <input type="checkbox" checked={form.countries.includes(pais.nombre)} disabled={scopeLocked && form.scope === 'implicadas'}
                        onChange={() => toggleCountry(pais.nombre)} />
                      {pais.nombre}
                    </label>
                  ))}
                </div>
              ) : <span className="crisis-hint">{t('crisisRoom.composer.noCountries')}</span>}
            </fieldset>
            <fieldset disabled={scopeLocked}>
              <legend>{t('crisisRoom.composer.scope')}</legend>
              <div className="crisis-choice">
                <label><input type="radio" name="crisis-scope" checked={form.scope === 'sala'} onChange={() => set('scope', 'sala')} />
                  <Users size={13} aria-hidden="true" />{t('crisisRoom.scope.sala')}</label>
                <label><input type="radio" name="crisis-scope" checked={form.scope === 'implicadas'} onChange={() => set('scope', 'implicadas')}
                  disabled={mode === 'local'} />
                  <Lock size={13} aria-hidden="true" />{t('crisisRoom.scope.implicadas')}</label>
              </div>
              <span className="crisis-hint">
                {scopeLocked ? t('crisisRoom.composer.scopeLocked')
                  : mode === 'local' ? t('crisisRoom.composer.scopeLocal')
                    : form.scope === 'sala' ? t('crisisRoom.composer.scopeRoomHint')
                      : form.countries.length ? t('crisisRoom.composer.scopePrivateHint', { names: form.countries.join(', ') })
                        : t('crisisRoom.composer.needCountries')}
              </span>
            </fieldset>
            <fieldset>
              <legend>{t('crisisRoom.composer.image')}</legend>
              <div className="crisis-images" role="group" aria-label={t('crisisRoom.composer.presetImages')}>
                {PRESET_IMAGES.map(name => {
                  const value = 'preset:' + name;
                  return (
                    <button key={name} type="button" aria-pressed={form.image === value} onClick={() => set('image', form.image === value ? null : value)}
                      aria-label={t('crisisRoom.presets.' + name)} title={t('crisisRoom.presets.' + name)}>
                      <img src={`/crisis/${name}.svg`} alt="" />
                    </button>
                  );
                })}
              </div>
              <div className="crisis-actions">
                <button type="button" className="crisis-btn crisis-btn--small" onClick={() => fileInput.current?.click()} disabled={uploading || mode === 'local'}>
                  <ImagePlus size={13} aria-hidden="true" />{uploading ? t('crisisRoom.composer.uploading') : t('crisisRoom.composer.upload')}
                </button>
                {form.image && (
                  <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost" onClick={() => set('image', null)}>
                    <Trash2 size={13} aria-hidden="true" />{t('crisisRoom.composer.removeImage')}
                  </button>
                )}
                <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pickFile} />
              </div>
              <span className="crisis-hint">{mode === 'local' ? t('crisisRoom.composer.uploadLocal') : t('crisisRoom.composer.uploadHint')}</span>
            </fieldset>
            {editing?.kind !== 'event' && (
              <fieldset>
                <legend>{t('crisisRoom.composer.when')}</legend>
                <div className="crisis-choice">
                  <label><input type="radio" name="crisis-when" checked={when === 'now'} onChange={() => setWhen('now')} />{t('crisisRoom.composer.whenNow')}</label>
                  <label><input type="radio" name="crisis-when" checked={when === 'at'} onChange={() => setWhen('at')} />{t('crisisRoom.composer.whenAt')}</label>
                  <label><input type="radio" name="crisis-when" checked={when === 'draft'} onChange={() => setWhen('draft')} />{t('crisisRoom.composer.whenDraft')}</label>
                </div>
                {when === 'at' && (
                  <div className="crisis-actions">
                    <label className="crisis-field" htmlFor="crisis-f-day">{t('crisisRoom.day')}
                      <input id="crisis-f-day" type="number" min="1" max={LIMITS.days} value={at.day} style={{ width: '5em' }}
                        onChange={e => setAt(previous => ({ ...previous, day: e.target.value }))} />
                    </label>
                    <label className="crisis-field" htmlFor="crisis-f-time">{t('crisisRoom.composer.hour')}
                      <input id="crisis-f-time" type="time" value={at.time} onChange={e => setAt(previous => ({ ...previous, time: e.target.value }))} />
                    </label>
                    {scheduledAt <= now && <span className="crisis-hint">{t('crisisRoom.composer.alreadyPassed')}</span>}
                  </div>
                )}
              </fieldset>
            )}
            {error && <p className="crisis-error" role="alert">{error}</p>}
          </div>
          <div className="crisis-dialog-preview">
            <span className="crisis-col-head"><h4>{t('crisisRoom.composer.preview')}</h4></span>
            <div className="crisis-banner" style={{ border: '1px solid var(--border-color)', borderRadius: 6 }}>
              <CrisisBannerContent event={previewEvent} paises={paises} open />
            </div>
            {preview && <img className="crisis-picture" src={preview} alt="" />}
            <p className="crisis-hint">{form.scope === 'sala' ? t('crisisRoom.composer.previewRoom') : t('crisisRoom.composer.previewPrivate')}</p>
          </div>
        </div>
        <div className="crisis-dialog-foot">
          <span className="crisis-hint">{soundHint}</span>
          <div className="crisis-actions">
            <button type="button" className="crisis-btn" onClick={onClose}>{t('crisisRoom.composer.cancel')}</button>
            <button type="submit" className="crisis-btn crisis-btn--primary" disabled={busy}>
              <SubmitIcon size={14} aria-hidden="true" />{submitLabel}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
