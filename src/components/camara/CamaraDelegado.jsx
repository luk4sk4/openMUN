import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Zap, ZapOff } from 'lucide-react';
import { fueraDeJuego } from '../../../backend/luax/src/shared/camara.mjs';
import { votosDe } from '../../utils/votacion';
import Hemiciclo, { Pactos } from './Hemiciclo';

// «Tu papel»: quién eres en la cámara o en la crisis, lo que vales y lo que puedes hacer.
export function TuPapel({ pais }) {
  const { t } = useTranslation();
  if (!pais || !(pais.cargo || pais.poderes || pais.bloque || pais.escanos)) return null;
  return (
    <section className="camara-papel" aria-label={t('chamber.yourRole')}>
      <h3>{t('chamber.yourRole')}{fueraDeJuego(pais) && <em>{t(pais.situacion === 'detenido' ? 'chamber.arrested' : 'chamber.outOfPlay')}</em>}</h3>
      <p>{[pais.cargo, pais.bloque, pais.escanos && t('counts.votes', { count: votosDe(pais) })].filter(Boolean).join(' · ')}</p>
      {pais.poderes && <p className="camara-poder" data-usado={Boolean(pais.poderUsado)}>{pais.poderUsado ? <ZapOff size={14} aria-hidden="true" /> : <Zap size={14} aria-hidden="true" />}
        <span>{pais.poderes}</span>{pais.poderUsado && <em>{t('chamber.powerUsed')}</em>}</p>}
    </section>
  );
}

// La cámara en el móvil de una delegación: cómo va la votación y sus propias cuentas de pactos.
export default function CamaraDelegado({ state }) {
  const { t } = useTranslation();
  const [elegidos, setElegidos] = useState(() => new Set());
  const paises = state.paises || [];
  return (
    <div className="camara-movil">
      {state.votacionSesion?.asunto && <section><h2>{state.votacionSesion.asunto}</h2><Hemiciclo paises={paises} camara={state.camara} sesion={state.votacionSesion} /></section>}
      <section><h2>{t('chamber.pacts')}</h2><p className="camara-ayuda">{t('chamber.pactsHintPhone')}</p>
        <Pactos paises={paises} camara={state.camara} elegidos={elegidos} onCambiar={setElegidos} /></section>
    </div>
  );
}
