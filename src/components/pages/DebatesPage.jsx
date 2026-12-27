import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Dices, Hand, Hourglass, Pause, Play, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAccessibility } from '../../context/AccessibilityContext';
import { useConfirm } from '../../context/ConfirmContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import { FORMATOS, PUNTO, colocar, duracion, fallo, golpes, momento, rango, reloj } from '../../debates/formatos';
import { TEXTOS } from '../../debates/textos';
import { guardar } from '../../utils/almacen';
import { playTimerAlarm } from '../../utils/audioAlerts';
import './DebatesPage.css';

const CLAVE = 'openmun_debates';
const VACIA = { i: 0, usados: {}, puntos: {}, desde: null, puestos: {}, notas: {} };
const INICIAL = { formato: 'bp', mocion: '', campana: true, preparaHasta: null, partidas: {} };
const pon = (texto, n, a) => texto.replace('{n}', n).replace('{a}', a);

// Lo que quedó en este navegador. Un reloj olvidado en marcha no sigue contando: se para donde acababa.
function leer() {
  try {
    const guardado = { ...INICIAL, ...JSON.parse(localStorage.getItem(CLAVE)) };
    if (!FORMATOS[guardado.formato]) return INICIAL;
    const partidas = Object.fromEntries(Object.keys(FORMATOS).map(f => {
      const p = { ...VACIA, ...guardado.partidas[f] };
      const llevaba = (p.usados[p.i] || 0) + (p.desde ? (Date.now() - p.desde) / 1000 : 0);
      return [f, p.desde && llevaba > duracion(f, p.i) + 60 ? { ...p, desde: null, usados: { ...p.usados, [p.i]: duracion(f, p.i) } } : p];
    }));
    return { ...guardado, partidas };
  } catch { return INICIAL; }
}

// Un debate de competición de principio a fin, sin sala ni cuenta: todo vive en este navegador.
export default function DebatesPage({ onBack }) {
  const { i18n } = useTranslation();
  const { isLight, toggleThemeMode } = useAccessibility();
  const { confirm } = useConfirm();
  const [accesibilidad, setAccesibilidad] = useState(false);
  const [estado, setEstado] = useState(leer);
  const [ahora, setAhora] = useState(Date.now);
  const [puntoHasta, setPuntoHasta] = useState(null);
  const [preparado, setPreparado] = useState(false);
  const textos = i18n.language?.startsWith('en') ? TEXTOS.en : TEXTOS.es;

  const { formato, mocion, campana, preparaHasta } = estado;
  const reglas = FORMATOS[formato];
  const partida = estado.partidas[formato] || VACIA;
  const { i, desde } = partida;
  const segundos = (partida.usados[i] || 0) + (desde ? Math.max(0, ahora - desde) / 1000 : 0);
  const total = duracion(formato, i);
  const fase = momento(formato, i, segundos);
  const [papel, equipo, replica] = reglas.orden[i];
  const enPunto = puntoHasta && desde && puntoHasta > ahora;

  const cambiar = cambios => setEstado(previo => ({ ...previo, ...cambios }));
  const jugar = cambios => setEstado(previo => {
    const actual = previo.partidas[previo.formato] || VACIA;
    return { ...previo, partidas: { ...previo.partidas, [previo.formato]: { ...actual, ...(typeof cambios === 'function' ? cambios(actual) : cambios) } } };
  });
  // El tiempo hablado se apunta al parar; mientras corre, se calcula desde que empezó.
  const parado = p => ({ desde: null, usados: p.desde ? { ...p.usados, [p.i]: (p.usados[p.i] || 0) + (Date.now() - p.desde) / 1000 } : p.usados });

  useEffect(() => { guardar(CLAVE, estado); }, [estado]);

  useEffect(() => {
    const descripcion = document.querySelector('meta[name="description"]');
    const anterior = descripcion?.content;
    document.title = textos.tituloPagina;
    if (descripcion) descripcion.content = textos.descripcion;
    return () => { if (descripcion) descripcion.content = anterior; };
  }, [textos]);

  // El reloj y sus campanas.
  const oido = useRef({ campana });
  useEffect(() => { oido.current.campana = campana; }, [campana]);
  useEffect(() => {
    if (!desde && !preparaHasta) return undefined;
    const base = partida.usados[i] || 0;
    let antes = desde ? base + (Date.now() - desde) / 1000 : 0;
    const paso = () => {
      const t = Date.now();
      setAhora(t);
      if (desde) {
        const va = base + (t - desde) / 1000;
        const suena = golpes(formato, i, antes, va);
        antes = va;
        if (suena && oido.current.campana) playTimerAlarm(suena);
      }
      if (preparaHasta && t >= preparaHasta) {
        setEstado(previo => ({ ...previo, preparaHasta: null }));
        setPreparado(true);
        if (oido.current.campana) playTimerAlarm(2);
      }
    };
    paso();
    const intervalo = setInterval(paso, 200);
    return () => clearInterval(intervalo);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lo hablado solo cambia al parar o reiniciar, y entonces cambia «desde»
  }, [desde, preparaHasta, formato, i]);

  // Un móvil usado de reloj no se apaga a mitad del discurso.
  const enMarcha = Boolean(desde || preparaHasta);
  useEffect(() => {
    if (!enMarcha || !navigator.wakeLock) return undefined;
    let cerrojo = null, vivo = true;
    const pedir = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(c => { if (vivo) cerrojo = c; else c.release(); }).catch(() => {});
    };
    pedir();
    document.addEventListener('visibilitychange', pedir);
    return () => { vivo = false; cerrojo?.release().catch(() => {}); document.removeEventListener('visibilitychange', pedir); };
  }, [enMarcha]);

  const marcha = () => {
    setAhora(Date.now());
    setPreparado(false);
    if (desde) { setPuntoHasta(null); jugar(parado); } else { cambiar({ preparaHasta: null }); jugar({ desde: Date.now() }); }
  };
  const irA = k => { setPuntoHasta(null); jugar(p => ({ ...parado(p), i: k })); };
  const reiniciar = () => { setPuntoHasta(null); jugar(p => ({ desde: null, usados: { ...p.usados, [p.i]: 0 }, puntos: { ...p.puntos, [p.i]: 0 } })); };
  const pedirPunto = () => { setAhora(Date.now()); setPuntoHasta(Date.now() + PUNTO * 1000); jugar(p => ({ puntos: { ...p.puntos, [p.i]: (p.puntos[p.i] || 0) + 1 } })); };
  const preparar = () => {
    setAhora(Date.now());
    setPreparado(false);
    setPuntoHasta(null);
    jugar(parado);
    cambiar({ preparaHasta: preparaHasta ? null : Date.now() + reglas.preparacion * 1000 });
  };
  const proponer = () => {
    const otras = textos.mociones.filter(m => m !== mocion);
    cambiar({ mocion: otras[Math.floor(Math.random() * otras.length)] });
  };
  const empezado = desde || i > 0 || [partida.usados, partida.puntos, partida.puestos, partida.notas].some(o => Object.values(o).some(Boolean));
  const vaciar = async () => {
    if (!await confirm({ title: textos.vaciar, message: textos.vaciarPregunta, confirmText: textos.vaciar, type: 'warning' })) return;
    setPuntoHasta(null);
    setPreparado(false);
    jugar(VACIA);
  };

  const veredicto = useMemo(() => fallo(formato, partida.puestos, partida.notas), [formato, partida.puestos, partida.notas]);
  const pct = s => `${100 * s / total}%`;
  const notaMala = k => { const n = partida.notas[k], [min, max] = rango(formato, k); return n !== undefined && n !== '' && !(n >= min && n <= max); };

  return (
    <div className="debates">
      <AccessibilityModal isOpen={accesibilidad} onClose={() => setAccesibilidad(false)} />
      <ConsoleNavbar showContext={false} liveRoom={false} isLight={isLight} toggleThemeMode={toggleThemeMode} setIsAccessOpen={setAccesibilidad} onBack={onBack} />

      <main>
        <header className="debates-cabecera">
          <div>
            <h1>{textos.titulo}</h1>
            <p>{textos.entrada}</p>
          </div>
          <div className="debates-formatos" role="group" aria-label={textos.formato}>
            {Object.keys(FORMATOS).map(f => (
              <button key={f} type="button" className="debates-boton" aria-pressed={f === formato}
                onClick={() => { if (f === formato) return; setPuntoHasta(null); setPreparado(false); jugar(parado); cambiar({ formato: f, preparaHasta: null }); }}>{textos[f]}</button>
            ))}
          </div>
        </header>

        <div className="debates-mocion">
          <label>{textos.mocion}
            <input type="text" value={mocion} maxLength={300} placeholder={textos.mocionEjemplo} onChange={e => cambiar({ mocion: e.target.value })} />
          </label>
          <button type="button" className="debates-boton" onClick={proponer}><Dices size={17} aria-hidden="true" />{textos.otraMocion}</button>
          <button type="button" className="debates-boton" aria-pressed={Boolean(preparaHasta)} onClick={preparar}>
            <Hourglass size={17} aria-hidden="true" />{preparaHasta ? pon(textos.preparando, reloj(Math.max(0, Math.ceil((preparaHasta - ahora) / 1000)))) : pon(textos.preparar, reglas.preparacion / 60)}
          </button>
        </div>
        <p className="debates-aviso" role="status">{preparado && textos.preparado}</p>

        <div className="debates-pista">
          <section className="debates-cronometro" aria-label={textos.cronometro}>
            <div className="debates-quien">
              <p>{textos.equipos[equipo]}</p>
              <h2>{textos.papeles[papel][0]}</h2>
              <p className="debates-tarea">{textos.papeles[papel][1]}</p>
            </div>
            <p className="debates-reloj" role="timer" data-fase={fase}>{reloj(segundos)}</p>
            <div className="debates-tiempo">
              <div className="debates-barra" aria-hidden="true">
                {!replica && <i style={{ left: pct(reglas.abre), width: pct(reglas.cierra - reglas.abre) }} />}
                <b style={{ width: `${Math.min(100, 100 * segundos / total)}%` }} />
              </div>
              <p><span>0:00</span><span>{replica ? textos.sinPuntos : pon(textos.tramo, reloj(reglas.cierra), reloj(reglas.abre))}</span><span>{reloj(total)}</span></p>
            </div>
            <p className="debates-fase" role="status" data-fase={enPunto ? 'punto' : fase}>
              <Hand size={18} aria-hidden="true" />{enPunto ? pon(textos.puntoEnCurso, Math.ceil((puntoHasta - ahora) / 1000)) : textos.momento[fase]}
            </p>
            <div className="debates-mandos">
              <button type="button" className="debates-boton is-principal" onClick={marcha}>
                {desde ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}{desde ? textos.pausar : segundos ? textos.seguir : textos.empezar}
              </button>
              <button type="button" className="debates-boton" disabled={!desde || fase !== 'abierto' || Boolean(enPunto)} onClick={pedirPunto}>
                {textos.punto}{partida.puntos[i] ? ` (${partida.puntos[i]})` : ''}
              </button>
              <button type="button" className="debates-boton" disabled={i === reglas.orden.length - 1} onClick={() => irA(i + 1)}>{textos.siguiente}<ChevronRight size={17} aria-hidden="true" /></button>
              <button type="button" className="debates-boton is-icono" aria-label={textos.reiniciar} title={textos.reiniciar} disabled={!segundos} onClick={reiniciar}><RotateCcw size={17} aria-hidden="true" /></button>
            </div>
            <label className="debates-campana"><input type="checkbox" checked={campana} onChange={e => cambiar({ campana: e.target.checked })} />{textos.campana}</label>
          </section>

          <section aria-labelledby="debates-orden">
            <h2 id="debates-orden">{textos.orden}</h2>
            <ol className="debates-orden">
              {reglas.orden.map(([suPapel, suEquipo], k) => (
                <li key={suPapel}>
                  <button type="button" aria-current={k === i ? 'step' : undefined} onClick={() => irA(k)}>
                    <span className="debates-num">{k + 1}</span>
                    <span><strong>{textos.papeles[suPapel][0]}</strong><small>{textos.equipos[suEquipo]}</small></span>
                    {k !== i && partida.usados[k] > 0 && <Check size={15} aria-hidden="true" />}
                    <span className="debates-num">{reloj(k === i && segundos ? segundos : partida.usados[k] || duracion(formato, k))}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <section className="debates-fallo" aria-labelledby="debates-fallo">
          <h2 id="debates-fallo">{textos.fallo}</h2>
          <p>{textos.ayudaFallo[formato]}</p>
          <div className="debates-equipos">
            {reglas.equipos.map(e => (
              <fieldset key={e}>
                <legend>{textos.equipos[e]}</legend>
                <div className="debates-puestos" role="group" aria-label={`${textos.puesto}: ${textos.equipos[e]}`}>
                  {textos.puestos[formato].map((nombre, k) => (
                    <button key={nombre} type="button" className="debates-boton" aria-pressed={partida.puestos[e] === k + 1}
                      onClick={() => jugar(p => ({ puestos: colocar(formato, p.puestos, e, k + 1) }))}>{nombre}</button>
                  ))}
                </div>
                {reglas.orden.map(([suPapel, suyo], k) => suyo === e && (
                  <label key={suPapel}>{textos.papeles[suPapel][0]}
                    <input type="number" inputMode="numeric" min={rango(formato, k)[0]} max={rango(formato, k)[1]} placeholder={rango(formato, k).join('–')}
                      value={partida.notas[k] ?? ''} aria-invalid={notaMala(k) || undefined} onChange={ev => { const n = ev.target.value; jugar(p => ({ notas: { ...p.notas, [k]: n } })); }} />
                  </label>
                ))}
                <p><span>{textos.suma}</span><b>{veredicto.suma[e]}</b></p>
              </fieldset>
            ))}
          </div>
          <div className="debates-veredicto">
            <p role="status" data-estado={veredicto.estado}>
              {veredicto.estado === 'listo' && <Check size={18} aria-hidden="true" />}
              {pon(textos.estado[veredicto.estado], veredicto.estado === 'listo' ? textos.equipos[veredicto.clasificacion[0].equipo] : veredicto.faltan)}
              {veredicto.estado === 'listo' && reglas.puntos && <small>{textos.puntos}: {veredicto.clasificacion.map(c => `${textos.equipos[c.equipo]} ${c.puntos}`).join(' · ')}</small>}
            </p>
            <button type="button" className="debates-boton" disabled={!empezado} onClick={vaciar}><RotateCcw size={17} aria-hidden="true" />{textos.vaciar}</button>
          </div>
        </section>

        <section className="debates-guia" aria-labelledby="debates-guia">
          <h2 id="debates-guia">{textos.guia}</h2>
          <div>
            {textos.consejos.map(([titulo, pasos], k) => {
              const Lista = k === 0 ? 'ol' : 'ul';
              return <article key={titulo}><h3>{titulo}</h3><Lista>{pasos.map(paso => <li key={paso}>{paso}</li>)}</Lista></article>;
            })}
          </div>
          <p><strong>{textos.practica}.</strong> {textos.practicaTexto}</p>
        </section>
      </main>
    </div>
  );
}
