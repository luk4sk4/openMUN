import { useTranslation } from 'react-i18next';
import { Timer } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { useRelojDebate, useRelojFueraDeVista } from '../../hooks/useRelojDebate';
import { cuentaAtras, minutosSegundos, resumenSala } from '../../utils/estadoSala';

// A clock that runs while the chair is on another tab: who has the floor and what is left, so nobody
// goes over their time unseen. Pressing it goes to that timer.
export default function RelojEnCurso({ onIr }) {
  const modo = useRelojFueraDeVista();
  return modo ? <Reloj modo={modo} onIr={onIr} /> : null;
}

function Reloj({ modo, onIr }) {
  const { t } = useTranslation();
  const { caucusActivo, oradoresCola, oradoresCaucus, relojDebateState } = useSession();
  const segundos = cuentaAtras(modo, caucusActivo, useRelojDebate(modo));
  const { orador, libre } = resumenSala({ caucusActivo, oradoresCola, oradoresCaucus, relojDebateState });
  const que = orador?.nombre || t(libre ? `sessionValues.${caucusActivo.tipo}` : modo === 'CAUCUS' ? 'roomScreen.caucus' : 'tabs.gsl', { defaultValue: caucusActivo?.tipo });
  const aviso = segundos < 0 || (libre && segundos <= 0) ? ' is-over' : segundos <= 10 ? ' is-ending' : '';
  return (
    <button type="button" className={`dashboard-reloj${aviso}`} onClick={() => onIr(modo)} title={t('timers.goToRunning')} aria-label={`${t('timers.running')}: ${que}. ${t('timers.goToRunning')}`}>
      <Timer size={14} aria-hidden="true" /><span>{que}</span><b>{minutosSegundos(segundos)}</b>
    </button>
  );
}
