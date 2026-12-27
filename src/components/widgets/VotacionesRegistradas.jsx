import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import './ControlVotacion.css';

const ICONO = { aprobada: CheckCircle2, vetada: ShieldAlert };
const SENTIDOS = [['favor', 'voting.inFavor'], ['contra', 'voting.against'], ['abstencion', 'voting.abstention']];

// Las votaciones terminadas del comité, la última primero: qué se votó, qué salió y quién votó qué.
export default function VotacionesRegistradas({ votaciones }) {
  const { t, i18n } = useTranslation();
  if (!votaciones.length) return <p className="vote-log-empty">{t('voting.logEmpty')}</p>;
  const cuando = new Intl.DateTimeFormat(i18n.resolvedLanguage, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (
    <ul className="vote-log">
      {votaciones.map(v => {
        const Icono = ICONO[v.estado] || XCircle;
        const fecha = new Date(v.fecha);
        return (
          <li key={v.id} data-state={v.estado}>
            <details>
              <summary>
                <span className="vote-log-result"><Icono size={14} aria-hidden="true" />{t(`roomScreen.result.${v.estado}`)}</span>
                <span className="vote-log-title"><strong>{v.asunto || t('ui.draftResolutionMotion')}</strong>
                  <small>{[v.tema, !Number.isNaN(fecha.getTime()) && cuando.format(fecha), v.decidida && t('voting.decidedByChair')].filter(Boolean).join(' · ')}</small></span>
                <span className="vote-log-count" aria-label={`${v.favor} ${t('voting.inFavor')}, ${v.contra} ${t('voting.against')}, ${v.abstencion} ${t('voting.abstention')}`}>
                  {v.favor} – {v.contra}{v.tipoVotacion === 'substantive' && ` – ${v.abstencion}`}</span>
              </summary>
              {v.votos?.length ? (
                <dl>
                  {SENTIDOS.map(([sentido, nombre]) => {
                    const paises = v.votos.filter(voto => voto.voto === sentido);
                    return paises.length > 0 && <div key={sentido}><dt>{t(nombre)} ({paises.reduce((suma, p) => suma + (p.votos || 1), 0)})</dt>
                      <dd>{paises.map(p => {
                        const notas = [p.votos > 1 && p.votos, p.conDerechos && t('voting.withRights').toLowerCase()].filter(Boolean).join(', ');
                        return notas ? `${p.pais} (${notas})` : p.pais;
                      }).join(', ')}</dd></div>;
                  })}
                </dl>
              ) : <p>{t(v.aMano ? 'voting.logByHands' : 'voting.logNoNames')}</p>}
            </details>
          </li>
        );
      })}
    </ul>
  );
}
