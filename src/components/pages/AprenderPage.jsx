import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, RotateCcw, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TEXTOS } from '../../aprender/textos';
import { useAccessibility } from '../../context/AccessibilityContext';
import { navigateTo } from '../../utils/router';
import AccessibilityModal from '../modals/AccessibilityModal';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import './AprenderPage.css';

const pon = (texto, datos) => texto.replace(/\{(\w+)\}/g, (_, d) => datos[d]);
const llano = texto => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// *así* se marca lo que va en cursiva en los ejemplos.
const Linea = ({ texto }) => texto.split('*').map((trozo, i) => (i % 2 ? <em key={i}>{trozo}</em> : trozo));

// La dirección dice qué se ve: /aprender#debate, o /aprender#refutar para llegar a una sección.
const enDireccion = () => window.location.hash.slice(1).toLowerCase();
const pistaDe = ancla => Object.keys(TEXTOS.es.pistas).find(p => p === ancla || TEXTOS.es.pistas[p].secciones.some(s => s.id === ancla)) || 'mun';

function Tabla({ columnas, filas, titulo }) {
  return (
    <div className="aprender-tabla" role="table" aria-label={titulo}>
      <div role="row">{columnas.map(c => <span key={c} role="columnheader">{c}</span>)}</div>
      {filas.map(fila => (
        <div key={fila[0]} role="row">{fila.map((celda, i) => <span key={i} role={i ? 'cell' : 'rowheader'} data-columna={columnas[i]}>{celda}</span>)}</div>
      ))}
    </div>
  );
}

function Seccion({ id, titulo, texto, pasos, lista, tabla, ejemplo, nota, enlaces }) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} tabIndex={-1}>
      <h2 id={`${id}-titulo`}>{titulo}</h2>
      {texto?.map(parrafo => <p key={parrafo}>{parrafo}</p>)}
      {pasos && <ol>{pasos.map(paso => <li key={paso}>{paso}</li>)}</ol>}
      {lista && !ejemplo && <ul>{lista.map(x => <li key={x}>{x}</li>)}</ul>}
      {tabla && <Tabla {...tabla} titulo={titulo} />}
      {ejemplo && <figure><figcaption>{ejemplo.titulo}</figcaption>{ejemplo.lineas.map(linea => <p key={linea}><Linea texto={linea} /></p>)}</figure>}
      {lista && ejemplo && <ul>{lista.map(x => <li key={x}>{x}</li>)}</ul>}
      {nota && <p className="aprender-nota">{nota}</p>}
      {enlaces?.map(([nombre, ruta]) => <a key={ruta} className="aprender-enlace" href={ruta} onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); navigateTo(ruta); window.scrollTo(0, 0); }}>{nombre}<ArrowRight size={16} aria-hidden="true" /></a>)}
    </section>
  );
}

function Cuestionario({ textos, preguntas }) {
  const [respuestas, setRespuestas] = useState([]);
  const [i, setI] = useState(0);
  // Al pasar de pregunta el botón desaparece: el foco va a la nueva, que así también se lee en voz alta.
  const caja = useRef(null);
  const ir = k => { setI(k); requestAnimationFrame(() => caja.current?.focus()); };
  const elegida = respuestas[i];
  const [enunciado, opciones, buena, porque] = preguntas[Math.min(i, preguntas.length - 1)];
  const aciertos = respuestas.filter((r, k) => r === preguntas[k][2]).length;
  if (i === preguntas.length) {
    return (
      <div className="aprender-prueba">
        <p className="aprender-resultado" ref={caja} tabIndex={-1}>{pon(textos.resultado, { n: aciertos, total: preguntas.length })}</p>
        <button type="button" className="aprender-boton" onClick={() => { setRespuestas([]); ir(0); }}><RotateCcw size={16} aria-hidden="true" />{textos.repetir}</button>
      </div>
    );
  }
  return (
    <div className="aprender-prueba">
      <p className="aprender-cuenta">{pon(textos.pregunta, { n: i + 1, total: preguntas.length })}</p>
      <h3 id="aprender-enunciado" ref={caja} tabIndex={-1}>{enunciado}</h3>
      <div role="group" aria-labelledby="aprender-enunciado">
        {opciones.map((opcion, k) => {
          const estado = elegida === undefined ? undefined : k === buena ? 'bien' : k === elegida ? 'mal' : 'otra';
          return (
            <button key={opcion} type="button" data-estado={estado} aria-pressed={elegida === k} aria-disabled={elegida !== undefined} onClick={() => { if (elegida === undefined) setRespuestas([...respuestas, k]); }}>
              {opcion}{estado === 'bien' && <Check size={17} role="img" aria-label={textos.correcta} />}{estado === 'mal' && <X size={17} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <p role="status">{elegida !== undefined && <><strong>{elegida === buena ? textos.bien : textos.mal}</strong> {porque}</>}</p>
      {elegida !== undefined && <button type="button" className="aprender-boton" onClick={() => ir(i + 1)}>{i + 1 === preguntas.length ? textos.verResultado : textos.siguiente}<ArrowRight size={16} aria-hidden="true" /></button>}
    </div>
  );
}

function Glosario({ textos, palabras }) {
  const [busca, setBusca] = useState('');
  const ordenadas = useMemo(() => [...palabras].sort((a, b) => a[0].localeCompare(b[0])), [palabras]);
  const quedan = ordenadas.filter(([palabra, que]) => llano(`${palabra} ${que}`).includes(llano(busca.trim())));
  return (
    <>
      <label className="aprender-buscar"><Search size={17} aria-hidden="true" /><input type="search" value={busca} placeholder={textos.buscar} aria-label={textos.buscar} onChange={e => setBusca(e.target.value)} /></label>
      <p role="status" className="aprender-nota">{!quedan.length && textos.sinPalabras}</p>
      <dl>{quedan.map(([palabra, que]) => <div key={palabra}><dt>{palabra}</dt><dd>{que}</dd></div>)}</dl>
    </>
  );
}

// La guía para empezar en un MUN o en un torneo de debate. No guarda nada.
export default function AprenderPage({ onBack }) {
  const { i18n } = useTranslation();
  const { isLight, toggleThemeMode } = useAccessibility();
  const [accesibilidad, setAccesibilidad] = useState(false);
  const [pista, setPista] = useState(() => pistaDe(enDireccion()));
  const textos = i18n.language?.startsWith('en') ? TEXTOS.en : TEXTOS.es;
  const { secciones, preguntas, glosario } = textos.pistas[pista];

  useEffect(() => {
    const descripcion = document.querySelector('meta[name="description"]');
    const anterior = descripcion?.content;
    document.title = textos.tituloPagina;
    if (descripcion) descripcion.content = textos.descripcion;
    return () => { if (descripcion) descripcion.content = anterior; };
  }, [textos]);

  // Una dirección con sección lleva a ella, también cuando está en el otro tema.
  useEffect(() => {
    const ir = () => {
      const ancla = enDireccion();
      if (!ancla) return;
      setPista(['cuestionario', 'glosario'].includes(ancla) ? actual => actual : pistaDe(ancla));
      requestAnimationFrame(() => document.getElementById(ancla)?.scrollIntoView());
    };
    ir();
    window.addEventListener('hashchange', ir);
    return () => window.removeEventListener('hashchange', ir);
  }, []);

  const cambiarPista = p => { setPista(p); window.history.replaceState(window.history.state, '', `#${p}`); };

  return (
    <div className="aprender">
      <AccessibilityModal isOpen={accesibilidad} onClose={() => setAccesibilidad(false)} />
      <ConsoleNavbar showContext={false} liveRoom={false} isLight={isLight} toggleThemeMode={toggleThemeMode} setIsAccessOpen={setAccesibilidad} onBack={onBack} />
      <main>
        <header>
          <h1>{textos.titulo}</h1>
          <p>{textos.entrada}</p>
          <div className="aprender-temas" role="group" aria-label={textos.temas}>
            {Object.entries(textos.pistas).map(([id, { nombre }]) => <button key={id} type="button" aria-pressed={id === pista} onClick={() => cambiarPista(id)}>{nombre}</button>)}
          </div>
        </header>
        <div className="aprender-hoja">
          <nav aria-label={textos.indice}>
            <h2>{textos.indice}</h2>
            <ul>{[...secciones, { id: 'cuestionario', titulo: textos.cuestionario }, { id: 'glosario', titulo: textos.glosario }].map(({ id, titulo }) => <li key={id}><a href={`#${id}`}>{titulo}</a></li>)}</ul>
          </nav>
          <article>
            {secciones.map(seccion => <Seccion key={seccion.id} {...seccion} />)}
            <section id="cuestionario" aria-labelledby="cuestionario-titulo" tabIndex={-1}>
              <h2 id="cuestionario-titulo">{textos.cuestionario}</h2>
              <p>{textos.cuestionarioTexto}</p>
              <Cuestionario key={pista} textos={textos} preguntas={preguntas} />
            </section>
            <section id="glosario" aria-labelledby="glosario-titulo" tabIndex={-1}>
              <h2 id="glosario-titulo">{textos.glosario}</h2>
              <Glosario key={pista} textos={textos} palabras={glosario} />
            </section>
          </article>
        </div>
      </main>
    </div>
  );
}
