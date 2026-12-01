import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pause, Play, Pencil, Check, X, Maximize2, Minimize2 } from 'lucide-react';
import { crisisStore } from '../../services/crisisStore';
import { CrisisSeverity, CrisisTopic, CrisisCountries } from '../crisis/CrisisBadges';
import { useCrisis, useCrisisPaises, useCrisisMinutes, useCrisisImage } from '../crisis/useCrisis';
import { formatTime, severityOf, LIMITS } from '../crisis/catalog';
import '../crisis/crisis.css';

const PAUSED = 'openmun_crisis_titulares_pausa';

// The news screen for the projector: what the cabinet put on screen, in large type, and the other
// open events of the whole room running below. Only events for the whole room ever appear here.
// It follows the light or dark theme; with reduced motion the headlines stand still.
const TeleNoticiasCrisis = () => {
  const { t } = useTranslation();
  const crisis = useCrisis();
  const paises = useCrisisPaises(crisis);
  const minutes = useCrisisMinutes(crisis.clock, crisis.serverOffset);
  const [paused, setPaused] = useState(() => { try { return localStorage.getItem(PAUSED) === 'true'; } catch { return false; } });
  const [channelEdit, setChannelEdit] = useState(null);
  const [error, setError] = useState('');
  const screen = useRef(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === screen.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else screen.current?.requestFullscreen?.().catch(() => {});
  };
  const event = crisis.events.find(item => item.id === crisis.onAir && item.scope === 'sala') || null;
  const picture = useCrisisImage(event?.image);
  const others = crisis.events.filter(item => item.scope === 'sala' && item.status === 'activo' && item.id !== event?.id);
  const headlines = others.length ? others.map(item => `${severityOf(item.severity).label}: ${item.title}`) : [t('crisisRoom.tv.noOthers')];

  const togglePause = () => {
    setPaused(!paused);
    try { localStorage.setItem(PAUSED, String(!paused)); } catch { /* sin almacenamiento */ }
  };
  const saveChannel = async submit => {
    submit.preventDefault();
    try {
      await crisisStore.settings({ channel: channelEdit });
      setChannelEdit(null);
      setError('');
    } catch (failure) {
      setError(failure.message);
    }
  };

  return (
    <div className="crisis-tv" role="region" aria-label={t('crisisRoom.tv.label')} ref={screen}>
      <div className="crisis-tv-top">
        {channelEdit !== null ? (
          <form className="crisis-actions" onSubmit={saveChannel}>
            <label htmlFor="crisis-channel" className="crisis-hint">{t('crisisRoom.tv.channel')}</label>
            <input id="crisis-channel" value={channelEdit} maxLength={LIMITS.channel} onChange={e => setChannelEdit(e.target.value)}
              style={{ font: 'inherit', fontSize: '0.8rem', padding: '3px 6px', border: '1px solid var(--border-color)', borderRadius: 5,
                background: 'var(--input-bg)', color: 'var(--text-color)' }} />
            <button type="submit" className="crisis-btn crisis-btn--small crisis-btn--icon" aria-label={t('crisisRoom.tv.saveChannel')}><Check size={13} aria-hidden="true" /></button>
            <button type="button" className="crisis-btn crisis-btn--small crisis-btn--icon" onClick={() => setChannelEdit(null)} aria-label={t('crisisRoom.composer.cancel')}><X size={13} aria-hidden="true" /></button>
            {error && <span className="crisis-error">{error}</span>}
          </form>
        ) : (
          <span className="crisis-tv-channel">
            {crisis.channel}
            <span className="crisis-tv-live"><span className="dot" aria-hidden="true" />{t('crisisRoom.tv.live')}</span>
          </span>
        )}
        <span className="crisis-actions">
          <span className="crisis-tv-clock">{formatTime(minutes)}</span>
          {crisis.manager && channelEdit === null && (
            <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost crisis-btn--icon" onClick={() => setChannelEdit(crisis.channel)}
              aria-label={t('crisisRoom.tv.renameChannel')} title={t('crisisRoom.tv.renameChannel')}>
              <Pencil size={13} aria-hidden="true" />
            </button>
          )}
          {document.fullscreenEnabled && (
            <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost crisis-btn--icon" onClick={toggleFull}
              aria-label={full ? t('crisisRoom.tv.exitFullscreen') : t('crisisRoom.tv.fullscreen')} title={full ? t('crisisRoom.tv.exitFullscreen') : t('crisisRoom.tv.fullscreen')}>
              {full ? <Minimize2 size={13} aria-hidden="true" /> : <Maximize2 size={13} aria-hidden="true" />}
            </button>
          )}
        </span>
      </div>

      {event ? (
        <div className={'crisis-tv-body' + (picture ? ' crisis-tv-body--picture' : '')}>
          <div className="crisis-tv-text">
            <div className="crisis-meta"><CrisisSeverity event={event} large /></div>
            <div className="crisis-tv-title">{event.title}</div>
            {event.text && <div className="crisis-tv-desc">{event.text}</div>}
            <div className="crisis-tv-meta">
              <CrisisTopic topic={event.topic} />
              {event.source && <span>{t('crisisRoom.sourceLabel', { source: event.source })}</span>}
              <span className="crisis-num">{formatTime(event.at)}</span>
              <CrisisCountries names={event.countries} paises={paises} />
            </div>
          </div>
          {picture && <img className="crisis-picture" src={picture} alt="" />}
        </div>
      ) : (
        <div className="crisis-tv-body">
          <div className="crisis-tv-standby">
            <strong>{t('crisisRoom.tv.standbyTitle')}</strong>
            <span>{t('crisisRoom.tv.standbyText')}</span>
          </div>
        </div>
      )}

      <div className={'crisis-ticker' + (paused ? ' crisis-ticker--paused' : '')}>
        <span className="crisis-ticker-label">{t('crisisRoom.tv.headlines')}</span>
        <div className="crisis-ticker-view">
          <div className="crisis-ticker-track" style={{ '--crisis-ticker-duration': `${Math.max(20, headlines.join(' ').length / 6)}s` }}>
            {headlines.map(line => <span key={line}>{line}</span>)}
          </div>
        </div>
        <button type="button" className="crisis-ticker-pause" onClick={togglePause}
          aria-label={paused ? t('crisisRoom.tv.resume') : t('crisisRoom.tv.pause')} title={paused ? t('crisisRoom.tv.resume') : t('crisisRoom.tv.pause')}>
          {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
};

export default TeleNoticiasCrisis;
