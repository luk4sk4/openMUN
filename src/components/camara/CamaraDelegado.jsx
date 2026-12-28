import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { habilidadesDe } from '../../../backend/luax/src/shared/camara.mjs';
import { votosDe } from '../../utils/votacion';
import { Apertura, Poderes, Recursos, useSituacion } from './Ficha';
import Hemiciclo, { Pactos } from './Hemiciclo';

// «Tu papel»: quién eres en la cámara o en la crisis, lo que vales y lo que puedes hacer.
export function TuPapel({ pais, camara }) {
  const { t } = useTranslation();
  const situacion = useSituacion(camara).de(pais);
  if (!pais || !(pais.cargo || pais.bloque || pais.escanos || situacion || camara?.recursos?.length || habilidadesDe(pais).length)) return <Apertura camara={camara} />;
  return (<>
    <Apertura camara={camara} />
    <section className="camara-papel" aria-label={t('chamber.yourRole')}>
      <h3>{t('chamber.yourRole')}{situacion && <em>{situacion}</em>}</h3>
      <p>{[pais.cargo, pais.bloque, pais.escanos && t('counts.votes', { count: votosDe(pais) })].filter(Boolean).join(' · ')}</p>
      <Recursos camara={camara} pais={pais} />
      <Poderes pais={pais} />
    </section>
  </>);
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
