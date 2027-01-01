import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RadioTower, Plus, Play, Pause, Send, Pencil, Trash2, CalendarClock, FileText, Check, RotateCcw, MonitorOff, Monitor,
  Volume2, VolumeX, Download, Upload, Clock, Undo2
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { crisisStore, normalizeEvent } from '../../services/crisisStore';
import { CrisisSeverity, CrisisTopic, CrisisPrivate, CrisisCountries } from '../crisis/CrisisBadges';
import CrisisComposer from '../crisis/CrisisComposer';
import { SOUND, soundEnabled } from '../crisis/CrisisBanner';
import { useCrisis, useCrisisPaises, useCrisisMinutes, useCrisisImage } from '../crisis/useCrisis';
import { SPEEDS, formatTime, splitMinutes, joinMinutes } from '../crisis/catalog';
import '../crisis/crisis.css';

// The crisis cabinet: prepared events (drafts and scheduled), what is on screen and the timeline,
// with the shared simulated clock. The Mesa, the Secretariat and the Backroom run the same crisis
// from their own devices; without a live room it works in this browser alone.
const GestorCrisis = () => {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const crisis = useCrisis();
  const paises = useCrisisPaises(crisis);
  const minutes = useCrisisMinutes(crisis.clock, crisis.serverOffset);
  const [composer, setComposer] = useState({ open: false, editing: null });
  const [filter, setFilter] = useState('todos');
  const [confirming, setConfirming] = useState(null);
  const [clockEdit, setClockEdit] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [sound, setSound] = useState(soundEnabled);
  const importInput = useRef(null);
  const running = Number.isFinite(crisis.clock.since);

  const notify = (message, type = 'success', action) => addToast({ title: t('crisisRoom.title'), message, type, action, duration: action ? 7000 : 4000 });
  const run = async (task, success) => {
    try {
      const result = await task();
      if (success) notify(typeof success === 'function' ? success(result) : success);
      return result;
    } catch (error) {
      notify(error.message, 'error');
      return null;
    }
  };

  const onAir = crisis.events.find(event => event.id === crisis.onAir) || null;
  // The centre shows the event picked in the timeline, or what is on screen.
  const selected = crisis.events.find(event => event.id === selectedId) || onAir || null;
  const prepared = useMemo(() => [...crisis.prepared].sort((a, b) => (a.when ?? Infinity) - (b.when ?? Infinity)), [crisis.prepared]);
  const timeline = crisis.events.filter(event => filter === 'todos' || event.status === filter);

  if (!crisis.manager) {
    return <div className="crisis-root"><div className="crisis-col"><p className="crisis-empty">{t('crisisRoom.notManager')}</p></div></div>;
  }

  const discard = async item => {
    const done = await run(() => crisisStore.discard(item.id));
    if (done) notify(t('crisisRoom.toast.discarded', { title: item.title }), 'info',
      { label: t('crisisRoom.undo'), icon: <Undo2 size={13} />, onClick: () => run(() => crisisStore.restorePrepared(item)) });
  };
  const remove = async event => {
    setConfirming(null);
    const done = await run(() => crisisStore.remove(event.id));
    if (done) notify(t('crisisRoom.toast.removed', { title: event.title }), 'info',
      { label: t('crisisRoom.undo'), icon: <Undo2 size={13} />, onClick: () => run(() => crisisStore.restore(done.event, done.receipts)) });
  };
  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    try { localStorage.setItem(SOUND, String(next)); } catch { /* sin almacenamiento */ }
  };
  const openClockEdit = () => {
    const split = splitMinutes(minutes);
    setClockEdit({ day: split.day, time: String(split.hours).padStart(2, '0') + ':' + String(split.minutes).padStart(2, '0') });
  };
  const applyClock = async event => {
    event.preventDefault();
    const [hours, mins] = String(clockEdit.time || '00:00').split(':').map(Number);
    const done = await run(() => crisisStore.clock({ set: joinMinutes(clockEdit.day, hours, mins) }));
    if (done) setClockEdit(null);
  };

  const exportJson = () => {
    const data = { tipo: 'openmun_crisis_export', version: '3.0', fechaExportacion: new Date().toISOString(),
      relojCrisis: crisis.clock, alertasCrisis: crisis.events, preparados: crisis.prepared, canal: crisis.channel };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `crisis_${new Date().toISOString().slice(0, 10)}.json` });
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify(t('crisisRoom.toast.exported'));
  };
  const importJson = event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      let parsed;
      try { parsed = JSON.parse(reader.result); } catch { return notify(t('crisisRoom.toast.badFile'), 'error'); }
      const list = Array.isArray(parsed) ? parsed : parsed?.alertasCrisis || parsed?.eventosCrisis || parsed?.crisisEventos || parsed?.eventos || [];
      const events = (Array.isArray(list) ? list : []).map(normalizeEvent).filter(Boolean);
      if (!events.length) return notify(t('crisisRoom.toast.noEventsInFile'), 'error');
      if (crisis.mode === 'room') {
        await run(() => crisisStore.importLocalEvents(events), result => t('crisisRoom.toast.imported', { count: result?.added ?? 0 }));
      } else {
        crisisStore.mergeLocalEvents(events);
        notify(t('crisisRoom.toast.imported', { count: events.length }));
      }
    };
    reader.readAsText(file);
  };

  const link = crisis.mode === 'local' ? { cls: 'crisis-link--local', text: t('crisisRoom.link.local') }
    : crisis.connected ? { cls: 'crisis-link--on', text: t('crisisRoom.link.room') } : { cls: 'crisis-link--off', text: t('crisisRoom.link.reconnecting') };

  return (
    <div className="crisis-root">
      <div className="crisis-bar">
        <div className="crisis-title">
          <h3><RadioTower size={16} aria-hidden="true" />{t('crisisRoom.cabinet')}</h3>
          <span className={'crisis-link ' + link.cls}><span className="dot" aria-hidden="true" />{link.text}</span>
        </div>
        <div className="crisis-clock" role="group" aria-label={t('crisisRoom.clock.label')}>
          <button type="button" className="crisis-clock-read" onClick={openClockEdit} title={t('crisisRoom.clock.adjust')}>
            <Clock size={14} aria-hidden="true" /><span>{formatTime(minutes)}</span>{!running && <small>{t('crisisRoom.clock.paused')}</small>}
          </button>
          <button type="button" className="crisis-btn crisis-btn--icon" onClick={() => run(() => crisisStore.clock({ running: !running }))}
            aria-label={running ? t('crisisRoom.clock.pause') : t('crisisRoom.clock.start')} title={running ? t('crisisRoom.clock.pause') : t('crisisRoom.clock.start')}>
            {running ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          </button>
          <select aria-label={t('crisisRoom.clock.speed')} value={crisis.clock.speed} onChange={e => run(() => crisisStore.clock({ speed: Number(e.target.value) }))}>
            {SPEEDS.map(speed => <option key={speed} value={speed}>{speed === 1 ? t('crisisRoom.clock.realTime') : t('crisisRoom.clock.speedOption', { speed })}</option>)}
          </select>
          <button type="button" className="crisis-btn crisis-btn--small" onClick={() => run(() => crisisStore.clock({ jump: 15 }))}>+15 min</button>
          <button type="button" className="crisis-btn crisis-btn--small" onClick={() => run(() => crisisStore.clock({ jump: 60 }))}>+1 h</button>
        </div>
        <div className="crisis-actions">
          <button type="button" className="crisis-btn crisis-btn--icon" aria-pressed={sound} onClick={toggleSound}
            aria-label={sound ? t('crisisRoom.soundOn') : t('crisisRoom.soundOff')} title={sound ? t('crisisRoom.soundOn') : t('crisisRoom.soundOff')}>
            {sound ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
          </button>
          <button type="button" className="crisis-btn crisis-btn--icon" onClick={exportJson} aria-label={t('crisisRoom.export')} title={t('crisisRoom.export')}>
            <Download size={14} aria-hidden="true" />
          </button>
          <button type="button" className="crisis-btn crisis-btn--icon" onClick={() => importInput.current?.click()} aria-label={t('crisisRoom.import')} title={t('crisisRoom.import')}>
            <Upload size={14} aria-hidden="true" />
          </button>
          <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={importJson} />
          <button type="button" className="crisis-btn crisis-btn--primary" onClick={() => setComposer({ open: true, editing: null })}>
            <Plus size={14} aria-hidden="true" />{t('crisisRoom.newEvent')}
          </button>
        </div>
      </div>

      {clockEdit && (
        <form className="crisis-notice" onSubmit={applyClock}>
          <label className="crisis-field" htmlFor="crisis-clock-day">{t('crisisRoom.day')}
            <input id="crisis-clock-day" type="number" min="1" value={clockEdit.day} style={{ width: '5em' }}
              onChange={e => setClockEdit(previous => ({ ...previous, day: e.target.value }))} />
          </label>
          <label className="crisis-field" htmlFor="crisis-clock-time">{t('crisisRoom.composer.hour')}
            <input id="crisis-clock-time" type="time" value={clockEdit.time} onChange={e => setClockEdit(previous => ({ ...previous, time: e.target.value }))} />
          </label>
          <button type="submit" className="crisis-btn crisis-btn--primary crisis-btn--small">{t('crisisRoom.clock.apply')}</button>
          <button type="button" className="crisis-btn crisis-btn--small" onClick={() => setClockEdit(null)}>{t('crisisRoom.composer.cancel')}</button>
          <span className="crisis-hint">{t('crisisRoom.clock.sharedHint')}</span>
        </form>
      )}
      {crisis.mode === 'local' && <div className="crisis-notice"><span className="crisis-muted">{t('crisisRoom.localNotice')}</span></div>}
      {crisis.localPending > 0 && (
        <div className="crisis-notice">
          <span>{t('crisisRoom.localPending', { count: crisis.localPending })}</span>
          <button type="button" className="crisis-btn crisis-btn--small crisis-btn--primary"
            onClick={() => run(() => crisisStore.importLocal(), result => t('crisisRoom.toast.imported', { count: result?.added ?? 0 }))}>
            {t('crisisRoom.bringLocal')}
          </button>
          <button type="button" className="crisis-btn crisis-btn--small" onClick={() => crisisStore.discardLocal()}>{t('crisisRoom.forgetLocal')}</button>
        </div>
      )}

      <div className="crisis-cols">
        <section className="crisis-col" aria-labelledby="crisis-prepared-head">
          <div className="crisis-col-head"><h4 id="crisis-prepared-head">{t('crisisRoom.prepared', { count: prepared.length })}</h4></div>
          {prepared.length === 0 ? (
            <div className="crisis-empty">
              {t('crisisRoom.preparedEmpty')}
              <button type="button" className="crisis-btn crisis-btn--small" onClick={() => setComposer({ open: true, editing: null })}>
                <Plus size={13} aria-hidden="true" />{t('crisisRoom.prepareOne')}
              </button>
            </div>
          ) : prepared.map(item => {
            const left = Number.isFinite(item.when) ? Math.max(0, item.when - minutes) : null;
            return (
              <article key={item.id} className="crisis-item">
                <div className="crisis-meta"><CrisisSeverity severity={item.severity} /><CrisisTopic topic={item.topic} /></div>
                <div className="crisis-item-title">{item.title}</div>
                <div className="crisis-meta">
                  {left === null
                    ? <span className="crisis-when"><FileText size={13} aria-hidden="true" />{t('crisisRoom.draft')}</span>
                    : <span className={'crisis-when' + (left <= 10 ? ' crisis-when--soon' : '')}><CalendarClock size={13} aria-hidden="true" />
                      {left === 0 ? t('crisisRoom.goesNow', { time: formatTime(item.when) }) : t('crisisRoom.goesAt', { time: formatTime(item.when), count: left })}</span>}
                  {item.scope === 'implicadas' && <CrisisPrivate count={item.countries.length} />}
                </div>
                <div className="crisis-actions">
                  <button type="button" className="crisis-btn crisis-btn--small"
                    onClick={() => run(() => crisisStore.publishEvent(null, item.id), () => item.scope === 'sala'
                      ? t('crisisRoom.toast.issuedRoom') : t('crisisRoom.toast.issuedPrivate', { count: item.countries.length }))}>
                    <Send size={13} aria-hidden="true" />{t('crisisRoom.issueNow')}
                  </button>
                  <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost crisis-btn--icon"
                    onClick={() => setComposer({ open: true, editing: { kind: 'prepared', item } })}
                    aria-label={t('crisisRoom.editNamed', { title: item.title })} title={t('crisisRoom.edit')}>
                    <Pencil size={13} aria-hidden="true" />
                  </button>
                  <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost crisis-btn--danger crisis-btn--icon"
                    onClick={() => discard(item)} aria-label={t('crisisRoom.deleteNamed', { title: item.title })} title={t('crisisRoom.delete')}>
                    <Trash2 size={13} aria-hidden="true" />
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        <section className="crisis-col" aria-labelledby="crisis-onair-head">
          <div className="crisis-col-head">
            <h4 id="crisis-onair-head">{selected && selected.id !== crisis.onAir ? t('crisisRoom.selected') : t('crisisRoom.onAir')}</h4>
            {selected && selected.id !== crisis.onAir && onAir && (
              <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost" onClick={() => setSelectedId(null)}>{t('crisisRoom.backToOnAir')}</button>
            )}
          </div>
          {selected ? (
            <OnAir event={selected} crisis={crisis} paises={paises} run={run}
              onEdit={() => setComposer({ open: true, editing: { kind: 'event', item: selected } })} />
          ) : (
            <div className="crisis-empty">{t('crisisRoom.onAirEmpty')}</div>
          )}
        </section>

        <section className="crisis-col" aria-labelledby="crisis-log-head">
          <div className="crisis-col-head">
            <h4 id="crisis-log-head">{t('crisisRoom.timeline')}</h4>
            <div className="crisis-seg" role="group" aria-label={t('crisisRoom.filter')}>
              {['todos', 'activo', 'resuelto'].map(key => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{t('crisisRoom.filters.' + key)}</button>
              ))}
            </div>
          </div>
          {timeline.length === 0 ? (
            <div className="crisis-empty">{filter === 'todos' ? t('crisisRoom.timelineEmpty') : t('crisisRoom.timelineFilteredEmpty')}</div>
          ) : timeline.map(event => {
            const isOnAir = event.id === crisis.onAir;
            return (
              <article key={event.id} className={'crisis-log' + (isOnAir ? ' crisis-log--onair' : '') + (event.status === 'resuelto' ? ' crisis-log--resolved' : '')}>
                <span className="crisis-log-time">{formatTime(event.at).replace(t('crisisRoom.day') + ' ', t('crisisRoom.dayShort'))}</span>
                <div className="crisis-item" style={{ padding: 0, border: 0 }}>
                  <div className="crisis-meta">
                    <CrisisSeverity event={event} />
                    {event.scope === 'implicadas' && <CrisisPrivate count={event.countries.length} />}
                  </div>
                  <button type="button" className="crisis-log-title crisis-log-pick" aria-pressed={selected?.id === event.id}
                    onClick={() => setSelectedId(event.id)}>{event.title}</button>
                  {crisis.replies.some(reply => reply.eventId === event.id) && (
                    <span className="crisis-muted">{t('crisisRoom.replies', { count: crisis.replies.filter(reply => reply.eventId === event.id).length })}</span>
                  )}
                  {confirming === event.id ? (
                    <div className="crisis-confirm" role="group" aria-label={t('crisisRoom.confirmDelete')}>
                      {t('crisisRoom.confirmDelete')}
                      <button type="button" className="crisis-btn crisis-btn--small crisis-btn--danger" onClick={() => remove(event)}>{t('crisisRoom.delete')}</button>
                      <button type="button" className="crisis-btn crisis-btn--small" onClick={() => setConfirming(null)}>{t('crisisRoom.composer.cancel')}</button>
                    </div>
                  ) : (
                    <div className="crisis-actions">
                      {isOnAir ? <span className="crisis-onair-label">{t('crisisRoom.onScreen')}</span>
                        : event.scope === 'sala' && (
                          <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost" onClick={() => run(() => crisisStore.project(event.id))}>
                            <Monitor size={13} aria-hidden="true" />{t('crisisRoom.project')}
                          </button>
                        )}
                      <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost crisis-btn--icon"
                        onClick={() => setComposer({ open: true, editing: { kind: 'event', item: event } })}
                        aria-label={t('crisisRoom.editNamed', { title: event.title })} title={t('crisisRoom.edit')}>
                        <Pencil size={13} aria-hidden="true" />
                      </button>
                      <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost crisis-btn--danger crisis-btn--icon"
                        onClick={() => setConfirming(event.id)} aria-label={t('crisisRoom.deleteNamed', { title: event.title })} title={t('crisisRoom.delete')}>
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      </div>

      <CrisisComposer open={composer.open} editing={composer.editing} paises={paises} now={minutes} mode={crisis.mode}
        onClose={() => setComposer({ open: false, editing: null })} onDone={message => notify(message)} />
    </div>
  );
};

function OnAir({ event, crisis, paises, run, onEdit }) {
  const { t } = useTranslation();
  const picture = useCrisisImage(event.image);
  const receipt = crisis.receipts[event.id];
  const replies = crisis.replies.filter(reply => reply.eventId === event.id);
  return (
    <div className="crisis-onair">
      <div className="crisis-meta">
        <CrisisSeverity event={event} /><CrisisTopic topic={event.topic} />
        <span className="crisis-muted crisis-num">{formatTime(event.at)}</span>
      </div>
      <div className="crisis-onair-title">{event.title}</div>
      {picture && <img className="crisis-picture" src={picture} alt="" />}
      {event.text && <p className="crisis-onair-text" style={{ margin: 0 }}>{event.text}</p>}
      {event.source && <span className="crisis-muted">{t('crisisRoom.sourceLabel', { source: event.source })}</span>}
      {event.countries.length > 0 && <div className="crisis-meta"><span className="crisis-muted">{t('crisisRoom.involved')}</span><CrisisCountries names={event.countries} paises={paises} /></div>}
      {crisis.mode === 'room' && receipt && receipt.of > 0 && (
        <div className="crisis-receipt">
          <span className="crisis-num">{t('crisisRoom.received', { received: Math.min(receipt.received, receipt.of), of: receipt.of })}</span>
          <div className="crisis-bar-track" role="img" aria-label={t('crisisRoom.received', { received: Math.min(receipt.received, receipt.of), of: receipt.of })}>
            <i style={{ width: `${Math.min(100, (receipt.received / receipt.of) * 100)}%` }} />
          </div>
        </div>
      )}
      <div className="crisis-actions">
        {event.status === 'resuelto'
          ? <button type="button" className="crisis-btn crisis-btn--small" onClick={() => run(() => crisisStore.setStatus(event.id, 'activo'))}><RotateCcw size={13} aria-hidden="true" />{t('crisisRoom.reopen')}</button>
          : <button type="button" className="crisis-btn crisis-btn--small" onClick={() => run(() => crisisStore.setStatus(event.id, 'resuelto'))}><Check size={13} aria-hidden="true" />{t('crisisRoom.markResolved')}</button>}
        {event.id === crisis.onAir ? (
          <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost" onClick={() => run(() => crisisStore.project(null))}>
            <MonitorOff size={13} aria-hidden="true" />{t('crisisRoom.offScreen')}
          </button>
        ) : event.scope === 'sala' ? (
          <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost" onClick={() => run(() => crisisStore.project(event.id))}>
            <Monitor size={13} aria-hidden="true" />{t('crisisRoom.project')}
          </button>
        ) : <CrisisPrivate count={event.countries.length} />}
        <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost" onClick={onEdit}>
          <Pencil size={13} aria-hidden="true" />{t('crisisRoom.correct')}
        </button>
      </div>
      {crisis.mode === 'room' && (
        <div className="crisis-replies">
          <span className="crisis-muted" style={{ fontWeight: 650 }}>{t('crisisRoom.replies', { count: replies.length })}</span>
          {replies.length ? replies.map(reply => (
            <div key={reply.id} className="crisis-reply">
              <CrisisCountries names={[reply.country]} paises={paises} />
              <p>{reply.text}</p>
            </div>
          )) : <span className="crisis-muted" style={{ padding: '6px 0' }}>{t(event.countries.length ? 'crisisRoom.noReplies' : 'crisisRoom.nobodyCanReply')}</span>}
        </div>
      )}
    </div>
  );
}

export default GestorCrisis;
