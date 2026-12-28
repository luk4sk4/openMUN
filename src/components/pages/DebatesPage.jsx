import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, Dices, GraduationCap, Hand, Hourglass, Pause, Play, Plus, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAccessibility } from '../../context/AccessibilityContext';
import { useConfirm } from '../../context/ConfirmContext';
import AccessibilityModal from '../modals/AccessibilityModal';
import ConsoleNavbar from '../dashboard/ConsoleNavbar';
import { FORMATOS, MAX_FORMATOS, colocar, duracion, fallo, golpes, mismosTurnos, momento, normalizarFormato, rango, reglasDe, reloj, tramo } from '../../debates/formatos';
import { nombreDiscurso, nombreEquipo, tareaDiscurso } from '../../debates/borrador';
import { TEXTOS } from '../../debates/textos';
import { guardar } from '../../utils/almacen';
import { playTimerAlarm } from '../../utils/audioAlerts';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { navigateTo } from '../../utils/router';
import './DebatesPage.css';

const EditorFormato = lazyWithRetry(() => import('./EditorFormato'), 'EditorFormato');

const CLAVE = 'openmun_debates';
const VACIA = { i: 0, usados: {}, puntos: {}, desde: null, puestos: {}, notas: {}, nombres: {} };
// atras: el reloj dice lo que queda y no lo que se lleva. ajustes: las reglas cambiadas de un formato de siempre. propios: los que ha escrito la persona.
const INICIAL = { formato: 'ac', mocion: '', campana: true, atras: false, preparaHasta: null, partidas: {}, ajustes: {}, propios: [] };
const pon = (texto, n, a) => texto.replace('{n}', n).replace('{a}', a);
const minutos = s => (s % 60 ? reloj(s) : `${s / 60} min`);

// Lo que quedó en este navegador. Un reloj olvidado en marcha no sigue contando: se para donde acababa.
function leer() {
  try {
    const guardado = { ...INICIAL, ...JSON.parse(localStorage.getItem(CLAVE)) };
    const ajustes = Object.fromEntries(Object.keys(FORMATOS).map(f => [f, normalizarFormato(guardado.ajustes?.[f])]).filter(([, r]) => r));
    const propios = (Array.isArray(guardado.propios) ? guardado.propios : []).slice(0, MAX_FORMATOS).flatMap(f => {
      const r = normalizarFormato(f);
      return r && f.id && f.nombre ? [{ ...r, id: String(f.id), nombre: String(f.nombre) }] : [];
    });
    const limpio = { ...guardado, ajustes, propios };
    const ids = [...Object.keys(FORMATOS), ...propios.map(f => f.id)];
    if (!ids.includes(limpio.formato)) limpio.formato = INICIAL.formato;
    limpio.partidas = Object.fromEntries(ids.map(f => {
      const r = reglasDe(limpio, f);
      const p = { ...VACIA, ...guardado.partidas?.[f] };
      if (!r.orden[p.i]) p.i = 0;
      const llevaba = (p.usados[p.i] || 0) + (p.desde ? (Date.now() - p.desde) / 1000 : 0);
      return [f, p.desde && llevaba > duracion(r, p.i) + 60 ? { ...p, desde: null, usados: { ...p.usados, [p.i]: duracion(r, p.i) } } : p];
    }));
    return limpio;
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
  const [editando, setEditando] = useState(null); // el formato abierto en el editor
  const textos = i18n.language?.startsWith('en') ? TEXTOS.en : TEXTOS.es;

  const { formato, mocion, campana, atras, preparaHasta } = estado;
  const reglas = reglasDe(estado, formato);
  const propio = estado.propios.find(f => f.id === formato);
  const nombreFormato = id => textos.formatos[id] || estado.propios.find(f => f.id === id)?.nombre;
  const partida = estado.partidas[formato] || VACIA;
  const { i, desde } = partida;
  const segundos = (partida.usados[i] || 0) + (desde ? Math.max(0, ahora - desde) / 1000 : 0);
  const total = duracion(reglas, i);
  const fase = momento(reglas, i, segundos);
  const abierto = tramo(reglas, i);
  const actual = reglas.orden[i];
  const nombrePunto = reglas.nombrePunto || textos.puntoDe[formato] || textos.punto;
  // Quién debate hoy en cada equipo («Colegio Norte») es de este debate; cómo se llama el equipo, del formato.
  const bandoDe = id => nombreEquipo(textos, reglas.equipos.find(e => e.id === id));
  const equipoDe = id => { const quien = partida.nombres?.[id]?.trim(); return quien ? `${quien} · ${bandoDe(id)}` : bandoDe(id); };
  // Pasado el tiempo, la cuenta atrás dice cuánto se ha pasado.
  const marca = !atras ? reloj(segundos) : segundos > total ? `+${reloj(segundos - total)}` : reloj(Math.ceil(total - segundos));
  const nombrePuesto = k => (reglas.equipos.length === 2 ? textos.ganaPierde[k] : pon(textos.ordinal, k + 1));
  const enPunto = puntoHasta && desde && puntoHasta > ahora;

  const cambiar = cambios => setEstado(previo => ({ ...previo, ...cambios }));
  const jugar = cambios => setEstado(previo => {
    const actual = previo.partidas[previo.formato] || VACIA;
    return { ...previo, partidas: { ...previo.partidas, [previo.formato]: { ...actual, ...(typeof cambios === 'function' ? cambios(actual) : cambios) } } };
  });
  // El tiempo hablado se apunta al parar; mientras corre, se calcula desde que empezó.
  const parado = p => ({ desde: null, usados: p.desde ? { ...p.usados, [p.i]: (p.usados[p.i] || 0) + (Date.now() - p.desde) / 1000 } : p.usados });

  // Con la página en dos pestañas, cada una sigue lo que hace la otra: si no, la última en tocar algo borraría lo demás.
  const deOtra = useRef(null);
  useEffect(() => { if (estado !== deOtra.current) guardar(CLAVE, estado); }, [estado]);
  useEffect(() => {
    const seguir = e => { if (e.key === CLAVE && e.newValue) { deOtra.current = leer(); setEstado(deOtra.current); } };
    window.addEventListener('storage', seguir);
    return () => window.removeEventListener('storage', seguir);
  }, []);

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
        const suena = golpes(reglas, i, antes, va);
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
  }, [desde, preparaHasta, reglas, i]);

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
  const pedirPunto = () => { setAhora(Date.now()); setPuntoHasta(Date.now() + reglas.punto * 1000); jugar(p => ({ puntos: { ...p.puntos, [p.i]: (p.puntos[p.i] || 0) + 1 } })); };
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

  const elegir = f => { if (f === formato) return; setPuntoHasta(null); setPreparado(false); jugar(parado); cambiar({ formato: f, preparaHasta: null }); };

  // Guardar un formato. Cambiar los minutos a mitad de un debate lo deja seguir; cambiar los turnos, no.
  const guardarFormato = async (nuevas, nombre) => {
    if (editando.nuevo) {
      const id = `f${Date.now().toString(36)}`;
      jugar(parado);
      setEstado(previo => ({ ...previo, formato: id, preparaHasta: null, propios: [...previo.propios, { ...nuevas, id, nombre }], partidas: { ...previo.partidas, [id]: VACIA } }));
    } else {
      const sigue = mismosTurnos(reglas, nuevas);
      const { reiniciarTitulo, reiniciarMensaje, reiniciarSi, cancelar } = textos.editor;
      if (!sigue && empezado && !await confirm({ title: reiniciarTitulo, message: reiniciarMensaje, confirmText: reiniciarSi, cancelText: cancelar, type: 'warning' })) return;
      setEstado(previo => {
        const { [formato]: _, ...ajustes } = previo.ajustes;
        if (!propio && JSON.stringify(nuevas) !== JSON.stringify(normalizarFormato(FORMATOS[formato]))) ajustes[formato] = nuevas;
        return { ...previo, ajustes, propios: previo.propios.map(f => (f.id === formato ? { ...nuevas, id: f.id, nombre } : f)), partidas: sigue ? previo.partidas : { ...previo.partidas, [formato]: VACIA } };
      });
    }
    setPuntoHasta(null);
    setPreparado(false);
    setEditando(null);
  };
  const restaurar = async () => {
    const { restaurarTitulo, restaurarMensaje, restaurar: si, cancelar } = textos.editor;
    if (await confirm({ title: restaurarTitulo, message: restaurarMensaje, confirmText: si, cancelText: cancelar, type: 'warning' })) guardarFormato(normalizarFormato(FORMATOS[formato]));
  };
  const borrarFormato = async () => {
    const { borrarTitulo, borrarMensaje, borrar, cancelar } = textos.editor;
    if (!await confirm({ title: borrarTitulo, message: borrarMensaje.replace('{nombre}', propio.nombre), confirmText: borrar, cancelText: cancelar, type: 'danger' })) return;
    setPuntoHasta(null);
    setEditando(null);
    setEstado(previo => {
      const { [formato]: _, ...partidas } = previo.partidas;
      return { ...previo, formato: INICIAL.formato, preparaHasta: null, partidas, propios: previo.propios.filter(f => f.id !== formato) };
    });
  };

  const veredicto = useMemo(() => fallo(reglas, partida.puestos, partida.notas), [reglas, partida.puestos, partida.notas]);
  const pct = s => `${100 * s / total}%`;
  const notaMala = k => { const n = partida.notas[k], [min, max] = rango(reglas, k); return n !== undefined && n !== '' && !(n >= min && n <= max); };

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
            {[...Object.keys(FORMATOS), ...estado.propios.map(f => f.id)].map(f => (
              <button key={f} type="button" className="debates-boton" aria-pressed={f === formato} onClick={() => elegir(f)}>{nombreFormato(f)}{estado.ajustes[f] && <small> ({textos.ajustado})</small>}</button>
            ))}
            <span className="debates-editar">
              <button type="button" className="debates-boton" onClick={() => setEditando({ id: formato, nombre: nombreFormato(formato), reglas, propio: Boolean(propio), ajustado: Boolean(estado.ajustes[formato]) })}><SlidersHorizontal size={17} aria-hidden="true" />{textos.ajustar}</button>
              {estado.propios.length < MAX_FORMATOS && <button type="button" className="debates-boton" onClick={() => setEditando({ nuevo: true, id: formato, nombre: '', reglas })}><Plus size={17} aria-hidden="true" />{textos.crear}</button>}
            </span>
          </div>
        </header>

        {editando && <Suspense fallback={null}><EditorFormato formato={editando} textos={textos} onClose={() => setEditando(null)} onGuardar={guardarFormato} onBorrar={borrarFormato}
          bases={[...Object.keys(FORMATOS).map(f => [f, nombreFormato(f), reglasDe(estado, f)]), ...estado.propios.map(f => [f.id, f.nombre, f])]}
          onRestaurar={restaurar} /></Suspense>}

        <div className="debates-mocion">
          <label>{textos.mocion}
            <input type="text" value={mocion} maxLength={300} placeholder={textos.mocionEjemplo} onChange={e => cambiar({ mocion: e.target.value })} />
          </label>
          <button type="button" className="debates-boton" onClick={proponer}><Dices size={17} aria-hidden="true" />{textos.otraMocion}</button>
          {reglas.preparacion > 0 && <button type="button" className="debates-boton" aria-pressed={Boolean(preparaHasta)} onClick={preparar}>
            <Hourglass size={17} aria-hidden="true" />{preparaHasta ? pon(textos.preparando, reloj(Math.max(0, Math.ceil((preparaHasta - ahora) / 1000)))) : pon(textos.preparar, minutos(reglas.preparacion))}
          </button>}
        </div>
        <details className="debates-nombres">
          <summary>{textos.nombres}</summary>
          <div>{reglas.equipos.map(({ id: e }) => (
            <label key={e}>{bandoDe(e)}<input type="text" maxLength={60} placeholder={textos.nombreEj} value={partida.nombres?.[e] ?? ''} onChange={ev => { const quien = ev.target.value; jugar(p => ({ nombres: { ...p.nombres, [e]: quien } })); }} /></label>
          ))}</div>
        </details>
        <p className="debates-aviso" role="status">{preparado && textos.preparado}</p>

        <div className="debates-pista">
          <section className="debates-cronometro" aria-label={textos.cronometro}>
            <div className="debates-quien">
              <p>{equipoDe(actual.equipo)}</p>
              <h2>{nombreDiscurso(textos, actual)}</h2>
              <p className="debates-tarea">{tareaDiscurso(textos, actual)}</p>
            </div>
            <p className="debates-reloj" role="timer" data-fase={fase}>{marca}</p>
            <div className="debates-tiempo">
              <div className="debates-barra" aria-hidden="true">
                {abierto && <i style={{ left: pct(abierto[0]), width: pct(abierto[1] - abierto[0]) }} />}
                <b style={{ width: `${Math.min(100, 100 * segundos / total)}%` }} />
              </div>
              <p><span>0:00</span><span>{abierto && pon(textos.tramo, reloj(abierto[1]), reloj(abierto[0]))}</span><span>{reloj(total)}</span></p>
            </div>
            <p className="debates-fase" role="status" data-fase={enPunto ? 'punto' : fase}>
              <Hand size={18} aria-hidden="true" />{enPunto ? <span>{textos.puntoEnCurso}<span aria-hidden="true">: {Math.ceil((puntoHasta - ahora) / 1000)} s</span></span> : pon(textos.momento[fase], reloj(abierto?.[1] ?? 0), reloj(abierto?.[0] ?? 0))}
            </p>
            <div className="debates-mandos">
              <button type="button" className="debates-boton is-principal" onClick={marcha}>
                {desde ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}{desde ? textos.pausar : segundos ? textos.seguir : textos.empezar}
              </button>
              {abierto && <button type="button" className="debates-boton" disabled={!desde || fase !== 'abierto' || Boolean(enPunto)} onClick={pedirPunto}>
                {nombrePunto}{partida.puntos[i] ? ` (${partida.puntos[i]})` : ''}
              </button>}
              <button type="button" className="debates-boton" disabled={i === reglas.orden.length - 1} onClick={() => irA(i + 1)}>{textos.siguiente}<ChevronRight size={17} aria-hidden="true" /></button>
              <button type="button" className="debates-boton is-icono" aria-label={textos.reiniciar} title={textos.reiniciar} disabled={!segundos} onClick={reiniciar}><RotateCcw size={17} aria-hidden="true" /></button>
            </div>
            <div className="debates-opciones">
              <label className="debates-campana"><input type="checkbox" checked={campana} onChange={e => cambiar({ campana: e.target.checked })} />{textos.campana}</label>
              <label className="debates-campana"><input type="checkbox" checked={atras === true} onChange={e => cambiar({ atras: e.target.checked })} />{textos.atras}</label>
            </div>
          </section>

          <section aria-labelledby="debates-orden">
            <h2 id="debates-orden">{textos.orden}</h2>
            <ol className="debates-orden">
              {reglas.orden.map((d, k) => (
                <li key={k}>
                  <button type="button" aria-current={k === i ? 'step' : undefined} onClick={() => irA(k)}>
                    <span className="debates-num">{k + 1}</span>
                    <span><strong>{nombreDiscurso(textos, d)}</strong><small>{equipoDe(d.equipo)}</small></span>
                    {k !== i && partida.usados[k] > 0 && <Check size={15} aria-hidden="true" />}
                    <span className="debates-num">{reloj(k === i && segundos ? segundos : partida.usados[k] || duracion(reglas, k))}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <section className="debates-fallo" aria-labelledby="debates-fallo">
          <h2 id="debates-fallo">{textos.fallo}</h2>
          <p>{[reglas.equipos.length === 2 ? textos.ayudaDos : pon(textos.ayudaVarios, reglas.equipos.length), pon(textos.ayudaNotas, reglas.notas[1], reglas.notas[0]), reglas.orden.some(d => d.mitad) && textos.ayudaMitad].filter(Boolean).join(' ')}</p>
          <div className="debates-equipos">
            {reglas.equipos.map(({ id: e }) => (
              <fieldset key={e}>
                <legend>{equipoDe(e)}</legend>
                <div className="debates-puestos" role="group" aria-label={`${textos.puesto}: ${equipoDe(e)}`}>
                  {reglas.equipos.map((_, k) => (
                    <button key={k} type="button" className="debates-boton" aria-pressed={partida.puestos[e] === k + 1}
                      onClick={() => jugar(p => ({ puestos: colocar(reglas, p.puestos, e, k + 1) }))}>{nombrePuesto(k)}</button>
                  ))}
                </div>
                {reglas.orden.map((d, k) => d.equipo === e && (
                  <label key={k}>{nombreDiscurso(textos, d)}
                    <input type="number" inputMode="numeric" min={rango(reglas, k)[0]} max={rango(reglas, k)[1]} placeholder={rango(reglas, k).join('–')}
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
              {pon(textos.estado[veredicto.estado], veredicto.estado === 'listo' ? equipoDe(veredicto.clasificacion[0].equipo) : veredicto.faltan)}
              {veredicto.estado === 'listo' && reglas.puntos && <small>{textos.puntos}: {veredicto.clasificacion.map(c => `${equipoDe(c.equipo)} ${c.puntos}`).join(' · ')}</small>}
            </p>
            <button type="button" className="debates-boton" disabled={!empezado} onClick={vaciar}><RotateCcw size={17} aria-hidden="true" />{textos.vaciar}</button>
          </div>
        </section>

        <p className="debates-guia"><a href="/aprender#debate" onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); navigateTo('/aprender#debate'); window.scrollTo(0, 0); }}><GraduationCap size={18} aria-hidden="true" />{textos.guia}</a></p>
      </main>
    </div>
  );
}
