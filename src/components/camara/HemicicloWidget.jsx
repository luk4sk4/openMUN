import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Minus, RotateCcw, SlidersHorizontal, UserCheck, X } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { useVotacion } from '../../hooks/useVotacion';
import { fueraDeJuego } from '../../../backend/luax/src/shared/camara.mjs';
import { admiteAbstencion, estaEnSala, puedeAbstenerse, puedeVotar, votosDe } from '../../utils/votacion';
import CountryFlag from '../common/CountryFlag';
import { BotonVotacion, MayoriasCamara } from '../widgets/ControlVotacion';
import { coloresDe } from '../../utils/hemiciclo';
import Hemiciclo, { ausentes, Pactos, sentidoDe } from './Hemiciclo';
import { abrirEditorCamara } from './abrirEditor';
import SinCamara from './SinCamara';

// La votación oficial de un parlamento, dibujada por escaños, y la calculadora de pactos.
export default function HemicicloWidget() {
  const { t } = useTranslation();
  const { camara, configurarVotacion, registrarVotoPais, setPaises } = useSession();
  const votacion = useVotacion();
  const { paises, sesion } = votacion;
  const [pactos, setPactos] = useState(false);
  const [elegidos, setElegidos] = useState(() => new Set());
  const [asunto, setAsunto] = useState(sesion.asunto || '');
  useEffect(() => { setAsunto(sesion.asunto || ''); }, [sesion.asunto]);

  if (!camara || !paises.length) return <SinCamara />;
  const colores = coloresDe(paises);
  const faltan = ausentes(paises);
  const guardarAsunto = () => { if (asunto.trim() !== (sesion.asunto || '')) configurarVotacion({ asunto: asunto.trim() }); };
  const opciones = [['favor', camara.etiquetas?.favor || t('voting.inFavor'), Check], ['contra', camara.etiquetas?.contra || t('voting.against'), X],
    ...(admiteAbstencion(sesion) ? [['abstencion', t('voting.abstention'), Minus]] : [])];

  return (
    <section className="camara" aria-label={t('sidebar.widgets.hemiciclo.title')}>
      <header className="camara-cabecera">
        <div className="vote-rules-options" role="group" aria-label={t('chamber.view')}>
          <button type="button" aria-pressed={!pactos} onClick={() => setPactos(false)}>{t('chamber.vote')}</button>
          <button type="button" aria-pressed={pactos} onClick={() => setPactos(true)}>{t('chamber.pacts')}</button>
        </div>
        <div className="camara-acciones">
          <button type="button" className="camara-boton" onClick={() => abrirEditorCamara()}><SlidersHorizontal size={13} aria-hidden="true" />{t('chamber.customize')}</button>
          {!pactos && <><button type="button" className="camara-boton" onClick={votacion.reiniciar} disabled={!votacion.resultado.emitidos}><RotateCcw size={13} aria-hidden="true" />{t('voting.reset')}</button>
            <BotonVotacion votacion={votacion} /></>}
        </div>
      </header>
      {pactos ? (
        <div className="camara-cuerpo">
          <p className="camara-ayuda">{t('chamber.pactsHint')}</p>
          <Pactos paises={paises} camara={camara} elegidos={elegidos} onCambiar={setElegidos} />
        </div>
      ) : (
        <div className="camara-cuerpo">
          <label className="camara-asunto"><span>{t('chamber.question')}</span>
            <input value={asunto} maxLength={300} placeholder={t('chamber.questionPlaceholder')} onChange={e => setAsunto(e.target.value)}
              onBlur={guardarAsunto} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} /></label>
          {camara.mayorias.length > 0 && <MayoriasCamara camara={camara} sesion={sesion} />}
          {faltan.length > 0 && (
            <div className="camara-aviso">
              <span>{t('chamber.absent', { count: faltan.length })}</span>
              <button type="button" className={`camara-boton${faltan.length === paises.length ? ' is-principal' : ''}`} onClick={() => setPaises(paises.map(p => (estaEnSala(p) ? p : { ...p, estatus: 'Presente' })))}><UserCheck size={13} aria-hidden="true" />{t('chamber.allPresent')}</button>
            </div>
          )}
          <Hemiciclo paises={paises} camara={camara} sesion={sesion} />
          <ul className="camara-grupos">
            {paises.map(p => {
              const voto = sentidoDe(votacion.votos, p);
              const vota = puedeVotar(p, sesion);
              return (
                <li key={p.id} data-fuera={!vota}>
                  <i style={{ '--grupo': colores.get(p.id) }} aria-hidden="true" />
                  <span title={p.nombre}>{p.nombre}</span><b>{votosDe(p)}</b>
                  {vota ? (
                    <div className="camara-votos" role="group" aria-label={t('voting.voteOf', { v0: p.nombre })}>
                      {opciones.map(([sentido, nombre, Icono]) => (
                        <button key={sentido} type="button" data-voto={sentido} aria-pressed={voto === sentido} aria-label={nombre} title={nombre}
                          disabled={sentido === 'abstencion' && !puedeAbstenerse(p, sesion)}
                          onClick={() => registrarVotoPais(p.id, voto === sentido ? null : sentido)}><Icono size={15} aria-hidden="true" /></button>
                      ))}
                    </div>
                  ) : <em>{estaEnSala(p) ? t(fueraDeJuego(p) ? 'chamber.outOfPlay' : 'chamber.noVote') : t('sessionValues.Ausente')}</em>}
                </li>
              );
            })}
          </ul>
          {camara.miembros?.length > 0 && <details className="camara-miembros">
            <summary>{t('chamber.members', { count: camara.miembros.length })} · {t('chamber.seats', { count: camara.miembros.reduce((suma, m) => suma + m.escanos, 0) })}</summary>
            <ul>{camara.miembros.map(m => <li key={m.nombre}><CountryFlag bandera={m.bandera} nombre={m.nombre} size="sm" /><span>{m.nombre}</span><b>{m.escanos}</b></li>)}</ul>
            <button type="button" className="camara-boton" onClick={() => abrirEditorCamara({ seccion: 'paises' })}><SlidersHorizontal size={13} aria-hidden="true" />{t('chamber.editMembers')}</button>
          </details>}
        </div>
      )}
    </section>
  );
}
