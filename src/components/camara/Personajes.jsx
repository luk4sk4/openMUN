import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Lock, Pencil, Send, SlidersHorizontal } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { crisisStore } from '../../services/crisisStore';
import { fueraDeJuego, habilidadesDe } from '../../../backend/luax/src/shared/camara.mjs';
import { LIMITS } from '../../../backend/luax/src/shared/crisis.mjs';
import { useCrisis } from '../crisis/useCrisis';
import CountryFlag from '../common/CountryFlag';
import { abrirEditorCamara } from './abrirEditor';
import { Poderes, Recursos, useSituacion } from './Ficha';
import SinCamara from './SinCamara';
import '../widgets/ControlVotacion.css';

// Un mensaje que solo recibe esa persona. Va por la sala de crisis, que lo envía únicamente a su destinatario y a
// quien dirige la crisis; en el estado del comité lo leería toda la sala.
function MensajePrivado({ pais }) {
  const { t } = useTranslation();
  const crisis = useCrisis();
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  if (crisis.mode !== 'room') return <p className="camara-ayuda"><Lock size={13} aria-hidden="true" /> {t('chamber.privateNeedsRoom')}</p>;
  const enviados = crisis.events.filter(e => e.scope === 'implicadas' && e.countries.length === 1 && e.countries[0] === pais.nombre).slice(0, 5);
  const enviar = async e => {
    e.preventDefault();
    if (!texto.trim()) return setError(t('chamber.privateEmpty'));
    setEnviando(true);
    setError('');
    try {
      await crisisStore.publishEvent({ title: t('chamber.privateTitle'), text: texto.trim(), severity: 'aviso', topic: 'inteligencia', source: '', scope: 'implicadas', countries: [pais.nombre], image: null });
      setTexto('');
    } catch (fallo) {
      setError(fallo.message);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <form className="camara-privado" onSubmit={enviar}>
      <label><span><Lock size={13} aria-hidden="true" /> {t('chamber.privateLabel', { name: pais.nombre })}</span>
        <textarea rows={3} maxLength={LIMITS.text} value={texto} placeholder={t('chamber.privatePlaceholder')} onChange={e => setTexto(e.target.value)} /></label>
      {error && <p className="camara-error" role="alert">{error}</p>}
      <button type="submit" className="camara-boton is-principal" disabled={enviando}><Send size={13} aria-hidden="true" />{t('chamber.privateSend')}</button>
      {enviados.length > 0 && (
        <ul className="camara-enviados">
          {enviados.map(e => (
            <li key={e.id}><p>{e.text || e.title}</p>
              <small>{crisis.receipts[e.id]?.received > 0 ? <><Check size={12} aria-hidden="true" /> {t('chamber.privateSeen')}</> : t('chamber.privateSent')}</small>
              {(crisis.replies || []).filter(r => r.eventId === e.id).map(r => <p key={r.id} className="camara-respuesta"><b>{t('chamber.privateReply')}</b> {r.text}</p>)}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}

// «1962-10-16» se escribe como una fecha; «Año 10191», tal cual.
function fecha(inicio, idioma) {
  const [, a, m, d] = /^(\d{4})-(\d\d)-(\d\d)$/.exec(inicio) || [];
  return a ? new Intl.DateTimeFormat(idioma, { dateStyle: 'long' }).format(new Date(+a, m - 1, +d)) : inicio;
}

// La ficha de cada personaje: bando, cargo, qué le ha pasado, sus poderes y sus recursos.
export default function Personajes() {
  const { t, i18n } = useTranslation();
  const { camara, paises, actualizarPais, ajustarPersonaje } = useSession();
  const situacion = useSituacion(camara);
  const [bando, setBando] = useState('');
  const [elegido, setElegido] = useState(null);
  if (!camara || !paises.length) return <SinCamara />;
  const bandos = [...new Set(paises.map(p => p.bloque).filter(Boolean))];
  const lista = paises.filter(p => !bandos.includes(bando) || p.bloque === bando);
  const pais = lista.find(p => p.id === elegido) || lista[0];

  return (
    <section className="camara" aria-label={t('sidebar.widgets.personajes.title')}>
      {camara.apertura && <details className="camara-apertura"><summary>{camara.inicio ? t('chamber.openingOn', { date: fecha(camara.inicio, i18n.language) }) : t('chamber.opening')}</summary><p>{camara.apertura}</p></details>}
      <div className="camara-cabecera">
        {bandos.length > 1 && <div className="vote-rules-options" role="group" aria-label={t('chamber.side')}>
          <button type="button" aria-pressed={!bandos.includes(bando)} onClick={() => setBando('')}>{t('chamber.everyone')}</button>
          {bandos.map(b => <button key={b} type="button" aria-pressed={b === bando} onClick={() => setBando(b)}>{b}</button>)}
        </div>}
        <button type="button" className="camara-boton" onClick={() => abrirEditorCamara({ seccion: 'grupos' })}><SlidersHorizontal size={13} aria-hidden="true" />{t('chamber.customize')}</button>
      </div>
      <div className="camara-personajes">
        <ul className="camara-lista">
          {lista.map(p => (
            <li key={p.id}><button type="button" aria-current={p.id === pais.id} data-fuera={fueraDeJuego(p)} onClick={() => setElegido(p.id)}>
              <CountryFlag country={p} bandera={p.bandera} nombre={p.nombre} size="md" />
              <span><strong>{p.nombre}</strong><small>{situacion.de(p) || p.cargo || p.bloque}</small></span>
            </button></li>
          ))}
        </ul>
        <div className="camara-ficha">
          <header><CountryFlag country={pais} bandera={pais.bandera} nombre={pais.nombre} size="lg" />
            <div><h3>{pais.nombre}</h3><p>{[pais.cargo, pais.bloque].filter(Boolean).join(' · ')}</p></div>
            <button type="button" className="camara-boton" onClick={() => abrirEditorCamara({ seccion: 'grupos', grupo: pais.id })}><Pencil size={13} aria-hidden="true" />{t('chamber.editCharacter')}</button></header>
          <div><h4 className="camara-titulo">{t('chamber.situation')}</h4>
            <div className="vote-rules-options" role="group" aria-label={t('chamber.situation')}>
              <button type="button" aria-pressed={!situacion.de(pais)} onClick={() => actualizarPais(pais.id, { situacion: null, sinVotar: null })}>{t('chamber.inPlay')}</button>
              {situacion.situaciones.map(s => <button key={s.id} type="button" aria-pressed={pais.situacion === s.id} onClick={() => actualizarPais(pais.id, { situacion: s.id, sinVotar: !s.vota })}>{situacion.nombre(s)}</button>)}
            </div>
            {fueraDeJuego(pais) && <p className="camara-ayuda">{t('chamber.outNoVote')}</p>}
          </div>
          {camara.recursos?.length > 0 && <div><h4 className="camara-titulo">{t('chamber.resources')}</h4><Recursos camara={camara} pais={pais} onCambiar={(recurso, cambio) => ajustarPersonaje(pais.id, { recurso, cambio })} /></div>}
          {habilidadesDe(pais).length > 0 && <div><h4 className="camara-titulo">{t('chamber.power', { count: habilidadesDe(pais).length })}</h4>
            <Poderes pais={pais} onGastar={(habilidad, cambio) => ajustarPersonaje(pais.id, { habilidad, cambio })} /></div>}
          <MensajePrivado key={pais.id} pais={pais} />
        </div>
      </div>
    </section>
  );
}
