import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Code2, Coffee, GraduationCap, HelpCircle, Pause, Play, Speech } from 'lucide-react';
import LanguageToggle from '../common/LanguageToggle';
import YoutubeIcon from '../common/YoutubeIcon';
import { navigateTo } from '../../utils/router';
import { iniciarRastra } from '../../utils/rastraBanderas';
import banderasOnu from '../../assets/banderas-onu.webp';
import './Portada.css';

const irAVista = detail => window.dispatchEvent(new CustomEvent('openmun_navigate_view', { detail }));

// Las banderas de los 193 Estados miembros van en una sola imagen de 14 x 14 (flag-icons, por orden de código
// ISO): una petición en vez de 193.
const LADO = 14;
const BANDERAS = Array.from({ length: 193 }, (_, i) => i);
const ponerBandera = (el, i) => {
  el.className = 'portada-bandera';
  el.style.backgroundImage = `url(${banderasOnu})`;
  el.style.backgroundPosition = `${i % LADO / (LADO - 1) * 100}% ${Math.floor(i / LADO) / (LADO - 1) * 100}%`;
};

function Rastra() {
  const { t } = useTranslation();
  const caja = useRef(null), rastra = useRef(null);
  const [lista, setLista] = useState(false);
  const [parada, setParada] = useState(false);
  // Sale cuando la imagen ya está: sin ella (sin conexión) se verían marcos vacíos.
  useEffect(() => {
    let sigue = true;
    // Se toma ya: si otra pantalla tapa esta mientras carga la imagen, React vacía la referencia.
    const sitio = caja.current;
    const imagen = new Image();
    imagen.src = banderasOnu;
    imagen.decode().then(() => {
      if (!sigue) return;
      rastra.current = iniciarRastra(sitio, BANDERAS, ponerBandera);
      setLista(true);
    }, () => { /* sin imagen, la portada se queda sin rastra */ });
    return () => { sigue = false; rastra.current?.quitar(); rastra.current = null; };
  }, []);
  const alternar = () => { rastra.current.parar(!parada); setParada(!parada); };
  return (
    <div className="portada-rastra">
      <div ref={caja} aria-hidden="true" />
      {lista && (
        <button type="button" aria-label={t(parada ? 'home.playFlags' : 'home.pauseFlags')} onClick={alternar}>
          {parada ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
        </button>
      )}
    </div>
  );
}

const Fila = ({ titulo, detalle, onClick }) => (
  <button type="button" className="portada-fila" onClick={onClick}>
    <span><b>{titulo}</b><small>{detalle}</small></span>
    <ArrowRight size={18} aria-hidden="true" />
  </button>
);

const Practica = ({ Icono, ruta, titulo, detalle }) => (
  <li>
    <button type="button" className="portada-enlace" onClick={() => navigateTo(ruta)}><Icono size={16} aria-hidden="true" /><span>{titulo}</span></button>
    <p>{detalle}</p>
  </li>
);

/**
 * La primera pantalla de la web. Lo grande es entrar en un comité (Mesa, delegación o conferencia); aprender y
 * practicar van aparte y más pequeños. onUnirse recibe el código de sala que se haya escrito, o ''.
 */
export default function Portada({ comite, delegaciones, onMesa, onUnirse, onComoUsar }) {
  const { t } = useTranslation();
  const idCodigo = useId();
  const [codigo, setCodigo] = useState('');
  return (
    <section className="portada">
      <div className="portada-cuerpo">
        <div className="portada-texto">
          <h1>{t('home.heroTitle')}</h1>
          <p className="portada-bajada">{t('home.heroPurpose')}</p>
          <Rastra />
          <ul className="portada-practicar">
            <Practica Icono={GraduationCap} ruta="/aprender" titulo={t('home.learn')} detalle={t('home.learnDesc')} />
            <Practica Icono={Speech} ruta="/debates" titulo={t('home.debates')} detalle={t('home.debatesDesc')} />
          </ul>
        </div>

        <div className="portada-panel">
          {/* A chair with delegations already loaded continues where they left off. */}
          <button type="button" className="portada-mesa" onClick={onMesa}>
            <span>
              <b>{delegaciones ? t('flow.continueChair') : t('home.chairCardTitle')}</b>
              <small>{delegaciones
                ? t('flow.continueChairDesc', { committee: comite || t('header.noCommittee'), count: delegaciones })
                : t('home.chairCardDescShort')}</small>
            </span>
            <Play size={26} fill="currentColor" aria-hidden="true" />
          </button>
          <form className="portada-codigo" onSubmit={e => { e.preventDefault(); onUnirse(codigo.trim().toUpperCase()); }}>
            <label htmlFor={idCodigo}>{t('home.joinCardTitle')}</label>
            <div>
              <input id={idCodigo} value={codigo} onChange={e => setCodigo(e.target.value)} placeholder={t('ui.eGMun4921')}
                autoComplete="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="go" aria-describedby={`${idCodigo}-ayuda`} />
              <button type="submit">{t('ui.enter')}</button>
            </div>
            <p id={`${idCodigo}-ayuda`}>{t('home.joinCardDescShort')}</p>
          </form>
          <Fila titulo={t('conferences.createTitle')} detalle={t('conferences.createDescShort')} onClick={() => irAVista({ view: 'create-conference' })} />
          <Fila titulo={t('conferences.joinTitle')} detalle={t('conferences.joinDescShort')} onClick={() => irAVista({ view: 'conference', mode: 'explore' })} />
        </div>
      </div>

      <div className="portada-final">
        <button type="button" className="portada-enlace" onClick={onComoUsar}><HelpCircle size={16} aria-hidden="true" /><span>{t('home.howToUseOpenMun')}</span></button>
        <nav aria-label={t('home.projectLinks')}>
          <a href="https://buymeacoffee.com/openmun" target="_blank" rel="noopener noreferrer"><Coffee size={15} aria-hidden="true" />{t('home.coffee')}</a>
          <a href="https://www.youtube.com/playlist?list=PLYm1G3W5Ex2k" target="_blank" rel="noopener noreferrer"><YoutubeIcon size={15} color="currentColor" />{t('header.tutorials')}</a>
          <a href="https://github.com/luk4sk4/OPENMUN" target="_blank" rel="noopener noreferrer"><Code2 size={15} aria-hidden="true" />{t('home.github')}</a>
        </nav>
        <LanguageToggle />
      </div>
    </section>
  );
}
