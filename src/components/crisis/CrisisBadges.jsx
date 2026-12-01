import { Check, Lock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import CountryFlag from '../common/CountryFlag';
import { severityOf, topicOf } from './catalog';
import './crisis.css';

// How urgent an event is, or «Resuelto» once it is closed. Colour always comes with icon and word.
export function CrisisSeverity({ event, severity = event?.severity, large = false }) {
  const { t } = useTranslation();
  if (event?.status === 'resuelto') {
    return (
      <span className={'crisis-badge crisis-badge--resolved' + (large ? ' crisis-badge--large' : '')}>
        <Check size={large ? 16 : 12} aria-hidden="true" />{t('crisisRoom.resolved')}
      </span>
    );
  }
  const meta = severityOf(severity);
  const Icon = meta.icon;
  return (
    <span className={'crisis-badge crisis-badge--' + (severity || 'importante') + (large ? ' crisis-badge--large' : '')}>
      <Icon size={large ? 16 : 12} aria-hidden="true" />{meta.label}
    </span>
  );
}

export function CrisisTopic({ topic }) {
  const meta = topicOf(topic);
  const Icon = meta.icon;
  return <span className="crisis-topic"><Icon size={13} aria-hidden="true" />{meta.label}</span>;
}

export function CrisisPrivate({ count }) {
  const { t } = useTranslation();
  return (
    <span className="crisis-private">
      <Lock size={12} aria-hidden="true" />
      {count != null ? t('crisisRoom.privateCount', { count }) : t('crisisRoom.private')}
    </span>
  );
}

// The delegations an event names, with their flags as the committee lists them.
export function CrisisCountries({ names = [], paises = [], compact = false }) {
  if (!names.length) return null;
  return (
    <span className="crisis-countries">
      {names.map(name => {
        const pais = paises.find(item => item?.nombre === name);
        return (
          <span key={name} className="crisis-country" title={name}>
            <CountryFlag bandera={pais?.bandera} nombre={name} size="xs" />
            {!compact && <span>{name}</span>}
          </span>
        );
      })}
    </span>
  );
}
