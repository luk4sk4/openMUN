// The crisis room's shared rules: the same catalogue, limits and clock arithmetic in the server
// (src/realtime/handlers/crisis.js) and in every browser (src/components/crisis/).
//
// A crisis event has a severity (how urgent it is: decides its colour and sound) and a topic (what it
// is about: shown with an icon and a word). The two used to be one list of categories.

export const SEVERITIES = ['ultima', 'importante', 'aviso'];
export const TOPICS = ['militar', 'diplomatico', 'economico', 'inteligencia', 'humanitario', 'politico'];
// sala: every delegation and the projection screen. implicadas: only the delegations it names.
export const SCOPES = ['sala', 'implicadas'];
// Simulated minutes per real minute.
export const SPEEDS = [1, 2, 5, 10, 30, 60];
export const STATUSES = ['activo', 'resuelto'];

export const LIMITS = Object.freeze({
  title: 200,
  text: 2000,
  source: 120,
  channel: 60,
  countries: 60,
  // Kept per committee; the oldest resolved events go first when a new one does not fit.
  events: 150,
  prepared: 60,
  reply: 1000,
  // Replies one delegation may send to one event.
  repliesPerEvent: 5,
  images: 60,
  imageBytes: 1024 * 1024,
  // A simulated crisis lasts at most this many days.
  days: 365
});

// Pictures OpenMUN ships itself (public/crisis/<name>.svg), usable without uploading anything.
export const PRESET_IMAGES = ['satelite', 'radar', 'mercados', 'diplomacia', 'despliegue'];
export const isPresetImage = value => typeof value === 'string' && value.startsWith('preset:') && PRESET_IMAGES.includes(value.slice(7));

export const DEFAULT_CHANNEL = 'OpenMUN Noticias';
export const DEFAULT_CLOCK = Object.freeze({ base: 8 * 60, since: null, speed: 1 });

// The old categories (one list mixing urgency and subject), as severity and topic.
export const LEGACY_CATEGORIES = Object.freeze({
  CRITICA: { severity: 'ultima', topic: 'politico' },
  MILITAR: { severity: 'importante', topic: 'militar' },
  DIPLOMATICA: { severity: 'aviso', topic: 'diplomatico' },
  ECONOMICA: { severity: 'importante', topic: 'economico' },
  CIBERNETICA: { severity: 'importante', topic: 'inteligencia' },
  POLITICA: { severity: 'importante', topic: 'politico' }
});

const maxMinutes = LIMITS.days * 24 * 60;

// The simulated time, in minutes since day 1 at 00:00, of a clock at real time `now` (ms).
// clock: { base: minutes when it was last set, since: real ms when it started running (null: paused), speed }.
export function clockMinutes(clock, now = Date.now()) {
  const base = Number.isFinite(clock?.base) ? clock.base : DEFAULT_CLOCK.base;
  if (!Number.isFinite(clock?.since)) return base;
  const speed = SPEEDS.includes(clock.speed) ? clock.speed : 1;
  return Math.min(maxMinutes, base + Math.max(0, now - clock.since) / 60000 * speed);
}

// Real milliseconds until a running clock reaches `minutes`; Infinity when paused, 0 when already there.
export function msUntil(clock, minutes, now = Date.now()) {
  const current = clockMinutes(clock, now);
  if (minutes <= current) return 0;
  if (!Number.isFinite(clock?.since)) return Infinity;
  const speed = SPEEDS.includes(clock.speed) ? clock.speed : 1;
  return Math.ceil((minutes - current) / speed * 60000);
}

// { day, hours, minutes } of a simulated time (day 1 is the first).
export function splitMinutes(total) {
  const whole = Math.max(0, Math.floor(Number(total) || 0));
  return { day: Math.floor(whole / 1440) + 1, hours: Math.floor((whole % 1440) / 60), minutes: whole % 60 };
}

export function joinMinutes(day, hours, minutes) {
  const d = Math.min(LIMITS.days, Math.max(1, Math.floor(Number(day) || 1)));
  const h = Math.min(23, Math.max(0, Math.floor(Number(hours) || 0)));
  const m = Math.min(59, Math.max(0, Math.floor(Number(minutes) || 0)));
  return (d - 1) * 1440 + h * 60 + m;
}

const pad = value => String(value).padStart(2, '0');
// "Día 2 · 14:05"; `dayWord` lets each language name the day.
export function formatMinutes(total, dayWord = 'Día') {
  const { day, hours, minutes } = splitMinutes(total);
  return `${dayWord} ${day} · ${pad(hours)}:${pad(minutes)}`;
}

const norm = value => typeof value === 'string' ? value.trim().toLocaleLowerCase('es') : '';

// Whether a delegation (its name, any case) receives an event.
export function reaches(event, country) {
  if (event?.scope !== 'implicadas') return true;
  const wanted = norm(country);
  return Boolean(wanted) && Array.isArray(event.countries) && event.countries.some(name => norm(name) === wanted);
}

// Whether an event names a delegation among the ones it involves.
export function involves(event, country) {
  const wanted = norm(country);
  return Boolean(wanted) && Array.isArray(event?.countries) && event.countries.some(name => norm(name) === wanted);
}
