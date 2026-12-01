import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Send, UserCheck, Check } from 'lucide-react';
import { crisisStore } from '../../services/crisisStore';
import { CrisisSeverity, CrisisTopic, CrisisPrivate, CrisisCountries } from './CrisisBadges';
import { useCrisis, useCrisisPaises, useCrisisImage } from './useCrisis';
import { formatTime, involves, LIMITS } from './catalog';
import './crisis.css';

// What a delegation receives of the crisis: the events for the whole room and the ones that name it,
// newest first. An event that names it can be answered; the answer reaches the cabinet.
export default function DelegateCrisisPanel() {
  const { t } = useTranslation();
  const crisis = useCrisis();
  const paises = useCrisisPaises(crisis);
  const ids = crisis.events.map(event => event.id).join(',');

  // Seeing the list counts as receiving every event in it.
  useEffect(() => {
    if (ids) crisisStore.ack(ids.split(','));
  }, [ids]);

  if (!crisis.events.length) {
    return <p className="crisis-empty">{t('crisisRoom.delegate.empty')}</p>;
  }
  return (
    <div className="crisis-panel crisis-root" style={{ height: 'auto', overflow: 'visible', background: 'transparent' }}>
      {crisis.events.map(event => <DelegateEvent key={event.id} event={event} crisis={crisis} paises={paises} />)}
    </div>
  );
}

function DelegateEvent({ event, crisis, paises }) {
  const { t } = useTranslation();
  const picture = useCrisisImage(event.image);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mine = involves(event, crisis.country);
  const replies = crisis.replies.filter(reply => reply.eventId === event.id);
  const canReply = mine && event.status !== 'resuelto' && replies.length < LIMITS.repliesPerEvent;

  const send = async submit => {
    submit.preventDefault();
    if (!text.trim()) return setError(t('crisisRoom.delegate.needReply'));
    setBusy(true);
    setError('');
    try {
      await crisisStore.reply(event.id, text.trim());
      setText('');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="crisis-card">
      <div className="crisis-meta">
        <CrisisSeverity event={event} />
        {mine && <span className="crisis-mine"><UserCheck size={11} aria-hidden="true" />{t('crisisRoom.delegate.mine')}</span>}
        {event.scope === 'implicadas' && <CrisisPrivate />}
        {event.id === crisis.onAir && <span className="crisis-onair-label">{t('crisisRoom.onScreen')}</span>}
      </div>
      <div className="crisis-item-title">{event.title}</div>
      {picture && <img className="crisis-picture" src={picture} alt="" />}
      {event.text && <p>{event.text}</p>}
      <div className="crisis-meta">
        <CrisisTopic topic={event.topic} />
        <span className="crisis-muted crisis-num">{formatTime(event.at)}</span>
        {event.source && <span className="crisis-muted">{t('crisisRoom.sourceLabel', { source: event.source })}</span>}
      </div>
      {event.countries.length > 0 && <CrisisCountries names={event.countries} paises={paises} />}
      {replies.map(reply => (
        <div key={reply.id} className="crisis-reply">
          <Check size={13} aria-hidden="true" style={{ color: 'var(--success-color)', flexShrink: 0 }} />
          <p><strong>{t('crisisRoom.delegate.yourReply')}</strong> {reply.text}</p>
        </div>
      ))}
      {canReply && (
        <form className="crisis-dialog-form" style={{ padding: 0, gap: 6 }} onSubmit={send}>
          <label className="crisis-field" htmlFor={'crisis-reply-' + event.id}>{t('crisisRoom.delegate.replyLabel')}
            <textarea id={'crisis-reply-' + event.id} rows={3} maxLength={LIMITS.reply} value={text}
              placeholder={t('crisisRoom.delegate.replyPlaceholder')} onChange={e => setText(e.target.value)} />
          </label>
          {error && <p className="crisis-error" role="alert" style={{ margin: 0 }}>{error}</p>}
          <div><button type="submit" className="crisis-btn crisis-btn--primary crisis-btn--small" disabled={busy}>
            <Send size={13} aria-hidden="true" />{t('crisisRoom.delegate.send')}
          </button></div>
        </form>
      )}
    </article>
  );
}
