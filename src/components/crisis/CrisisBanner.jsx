import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, EyeOff } from 'lucide-react';
import { crisisStore } from '../../services/crisisStore';
import { playBreakingNewsAlert, playChimeAlert } from '../../utils/audioAlerts';
import { CrisisSeverity, CrisisTopic, CrisisCountries } from './CrisisBadges';
import { formatTime, severityOf } from './catalog';
import { useCrisis, useCrisisPaises } from './useCrisis';
import './crisis.css';

const ENABLED = 'openmun_permanent_banner_enabled';
const EXPANDED = 'openmun_permanent_banner_expanded';
export const SOUND = 'openmun_crisis_sonido';

const flag = (key, fallback) => {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === 'true';
  } catch {
    return fallback;
  }
};
const remember = (key, value) => {
  try { localStorage.setItem(key, String(value)); } catch { /* sin almacenamiento */ }
};

export const soundEnabled = () => flag(SOUND, true);

// The tone of an event's severity: the alarm for «Última hora», a short tone for «Importante».
export function playSeverity(severity) {
  if (!soundEnabled()) return;
  const sound = severityOf(severity).sound;
  if (sound === 'alarm') playBreakingNewsAlert(0.45);
  else if (sound === 'tone') playChimeAlert(0.35);
}

// One event as the banner shows it: severity, title, time, delegations; details below when open.
export function CrisisBannerContent({ event, paises, open, actions }) {
  const { t } = useTranslation();
  return (
    <>
      <div className="crisis-banner-row">
        <CrisisSeverity event={event} />
        <span className="crisis-banner-title">{event.title}</span>
        <span className="crisis-muted crisis-num">{formatTime(event.at)}</span>
        <CrisisCountries names={event.countries} paises={paises} compact />
        {actions}
      </div>
      {open && (
        <div className="crisis-banner-detail">
          <div className="crisis-meta">
            <CrisisTopic topic={event.topic} />
            {event.source && <span className="crisis-muted">{t('crisisRoom.sourceLabel', { source: event.source })}</span>}
          </div>
          {event.text && <p>{event.text}</p>}
          {event.countries?.length > 0 && (
            <div className="crisis-meta"><span className="crisis-muted">{t('crisisRoom.involved')}</span>
              <CrisisCountries names={event.countries} paises={paises} /></div>
          )}
        </div>
      )}
    </>
  );
}

// What the room has on screen, above every tab of the Mesa and of the delegations. A new event is
// highlighted once (no endless pulse) and sounds by its severity.
export default function CrisisBanner({ sound = true }) {
  const { t } = useTranslation();
  const crisis = useCrisis();
  const paises = useCrisisPaises(crisis);
  const [enabled, setEnabled] = useState(() => flag(ENABLED, true));
  const [open, setOpen] = useState(() => flag(EXPANDED, false));
  const [fresh, setFresh] = useState(false);
  const shown = useRef(undefined);
  const event = crisis.events.find(item => item.id === crisis.onAir) || null;

  useEffect(() => {
    const sync = () => setEnabled(flag(ENABLED, true));
    window.addEventListener('openmun_crisis_update', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('openmun_crisis_update', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    const id = event?.id ?? null;
    if (shown.current === undefined) {
      shown.current = id;
      return undefined;
    }
    if (id === shown.current) return undefined;
    shown.current = id;
    if (!event || event.status === 'resuelto') return undefined;
    if (sound) playSeverity(event.severity);
    setFresh(true);
    const timer = setTimeout(() => setFresh(false), 2200);
    return () => clearTimeout(timer);
  }, [event, sound]);

  // A delegation's screen showing an event counts as received.
  useEffect(() => {
    if (event && crisis.role === 'delegate' && enabled) crisisStore.ack([event.id]);
  }, [event, crisis.role, enabled]);

  if (!enabled || !event) return null;
  const toggle = () => { setOpen(!open); remember(EXPANDED, !open); };
  const hide = () => {
    setEnabled(false);
    remember(ENABLED, false);
    window.dispatchEvent(new CustomEvent('openmun_crisis_update', { detail: { sourceId: 'banner' } }));
  };
  return (
    <section className={'crisis-banner' + (fresh ? ' crisis-banner--new' : '')} aria-label={t('crisisRoom.banner.label')} aria-live="polite">
      <CrisisBannerContent event={event} paises={paises} open={open} actions={(
        <span className="crisis-actions">
          <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost" onClick={toggle} aria-expanded={open}>
            {open ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
            {open ? t('crisisRoom.banner.less') : t('crisisRoom.banner.details')}
          </button>
          <button type="button" className="crisis-btn crisis-btn--small crisis-btn--ghost crisis-btn--icon" onClick={hide}
            aria-label={t('crisisRoom.banner.hide')} title={t('crisisRoom.banner.hide')}>
            <EyeOff size={13} aria-hidden="true" />
          </button>
        </span>
      )} />
    </section>
  );
}
