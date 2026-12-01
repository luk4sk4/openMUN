import i18n from '../../languages/index.js';
import { Siren, AlertTriangle, Info, Shield, Landmark, TrendingDown, Cpu, HeartPulse, Vote } from 'lucide-react';
import {
  SEVERITIES, TOPICS, SCOPES, SPEEDS, LIMITS, DEFAULT_CHANNEL, DEFAULT_CLOCK, LEGACY_CATEGORIES,
  clockMinutes, msUntil, splitMinutes, joinMinutes, formatMinutes, reaches, involves
} from '../../../backend/luax/src/shared/crisis.mjs';

// The crisis room's one catalogue, shared with the server (backend/luax/src/shared/crisis.mjs).
// Severity decides colour and sound and uses the state tokens; a topic only classifies and is shown
// with an icon and a word, never a colour.
export {
  SEVERITIES, TOPICS, SCOPES, SPEEDS, LIMITS, DEFAULT_CHANNEL, DEFAULT_CLOCK, LEGACY_CATEGORIES,
  clockMinutes, msUntil, splitMinutes, joinMinutes, formatMinutes, reaches, involves
};

export const SEVERITY = {
  ultima: { icon: Siren, color: 'var(--danger-color)', soft: 'var(--danger-soft)', sound: 'alarm',
    get label() { return i18n.t('crisisRoom.severity.ultima'); } },
  importante: { icon: AlertTriangle, color: 'var(--warning-color)', soft: 'var(--warning-soft)', sound: 'tone',
    get label() { return i18n.t('crisisRoom.severity.importante'); } },
  aviso: { icon: Info, color: 'var(--info-color)', soft: 'var(--info-soft)', sound: null,
    get label() { return i18n.t('crisisRoom.severity.aviso'); } }
};

export const TOPIC = {
  militar: { icon: Shield, get label() { return i18n.t('crisisRoom.topic.militar'); } },
  diplomatico: { icon: Landmark, get label() { return i18n.t('crisisRoom.topic.diplomatico'); } },
  economico: { icon: TrendingDown, get label() { return i18n.t('crisisRoom.topic.economico'); } },
  inteligencia: { icon: Cpu, get label() { return i18n.t('crisisRoom.topic.inteligencia'); } },
  humanitario: { icon: HeartPulse, get label() { return i18n.t('crisisRoom.topic.humanitario'); } },
  politico: { icon: Vote, get label() { return i18n.t('crisisRoom.topic.politico'); } }
};

export const severityOf = key => SEVERITY[key] || SEVERITY.importante;
export const topicOf = key => TOPIC[key] || TOPIC.politico;

// "Día 2 · 14:05" in the interface's language.
export const formatTime = minutes => formatMinutes(minutes, i18n.t('crisisRoom.day'));
