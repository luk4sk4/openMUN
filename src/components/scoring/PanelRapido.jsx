import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Maximize2, Pause, Play, SkipForward, Undo2, X } from 'lucide-react';
import { atajoPermitido } from '../../hooks/useGlobalHotkeys';
import { useDebateEnUso, useRelojDebate } from '../../hooks/useRelojDebate';
import { cuentaAtras } from '../../utils/estadoSala';
import { cambiarPuntuarUi, irAPestana, usePuntuarUi } from '../../hooks/usePuntuarUi';
import { esAccionPuntuacion } from '../../../backend/luax/src/shared/puntuacion.mjs';
import { nombreElemento, nombreEvaluador, pendientesDe } from '../../utils/puntuacion';
import CountryFlag from '../common/CountryFlag';
import Evaluador from './Evaluador';
import { Hechos } from './FichaDelegacion';
import Rubrica from './Rubrica';
import { buscarDelegaciones, sinAcentos, sinFocoAlPulsar, usePorEnviar, usePuntuacion } from './usePuntuacion';
import './scoring.css';

const A_LA_VISTA = 8;
const EN_LISTA = 40;
// Un toque que iba a quien hablaba no puede caer en quien otra Mesa acaba de poner a hablar.
const TRAS_CAMBIO_AJENO = 600;
const avanzaOrador = ({ action, payload }) => action === 'pasarSiguienteOrador' || action === 'avanzarOradorCaucus' ||
  (action === 'controlarRelojDebate' && payload?.comando === 'next_speaker');
const minutos = (seg) => {
  const s = Math.abs(Math.trunc(seg));
  return `${seg < 0 ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// El debate, sin salir del panel: en un móvil la hoja tapa los cronómetros.
function Reloj({ session, modo, orador, t }) {
  const reloj = useRelojDebate(modo);
  const queda = cuentaAtras(modo, session.caucusActivo, reloj);
  return (
    <div className="pt-reloj">
      <span className="pt-reloj-orador">{orador ? t('scoring.ui.hasTheFloor', { name: orador.nombre }) : t('scoring.ui.nobodySpeaks')}</span>
      <b className={queda < 0 ? 'pt-atencion' : undefined}>{minutos(queda)}</b>
      <button type="button" className="pt-icono" aria-label={reloj.corriendo ? t('common.pause') : t('common.play')} title={reloj.corriendo ? t('common.pause') : t('common.play')}
        disabled={!orador && !reloj.corriendo} onClick={() => session.controlarRelojDebate('toggle', { modo })}>
        {reloj.corriendo ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <button type="button" className="pt-icono" aria-label={t('palette.nextSpeaker')} title={t('palette.nextSpeaker')} disabled={!orador}
        onClick={() => session.controlarRelojDebate('next_speaker', { modo })}><SkipForward size={16} /></button>
    </div>
  );
}

// El motivo de una amonestación (o de cualquier tick que reste) se pide antes: después no se puede añadir.
function PedirMotivo({ nombre, delegacion, alPoner, alCancelar, t }) {
  const id = useId();
  const campo = useRef(null);
  const [motivo, setMotivo] = useState('');
  useEffect(() => { campo.current?.focus(); }, []);
  return (
    <form className="pt-aviso" onSubmit={(e) => { e.preventDefault(); alPoner(motivo.trim()); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); alCancelar(); } }}>
      <label htmlFor={id}>{t('scoring.ui.reasonFor', { type: nombre, name: delegacion })}</label>
      <input id={id} ref={campo} value={motivo} maxLength={200} autoComplete="off" onChange={e => setMotivo(e.target.value)} />
      <div className="pt-fila">
        <button type="submit" className="pt-boton pt-principal">{nombre}</button>
        <button type="button" className="pt-boton" onClick={alCancelar}>{t('common.cancel')}</button>
      </div>
    </form>
  );
}

// fijo: siempre a la vista junto al debate de «Mesa privada» (no toma el foco, no se cierra, y el reloj ya está al
// lado). Ahí solo sale quien habla: para puntuar a las demás está su pestaña Puntuación.
export default function PanelRapido({ onClose = () => {}, fijo = false }) {
  const datos = usePuntuacion();
  const { t, session, puntuacion, puntuador, calculo, sesionActual, avisar, formato, nombreSesion, yo, cerrada } = datos;
  const { ocultas } = usePuntuarUi();
  const porEnviar = usePorEnviar();
  const panel = useRef(null);
  const buscador = useRef(null);
  const idLista = useId();

  // A quién se puntúa. null: a quien habla. Si no, { id, por }:
  //   'elegida'     buscada o tocada en las tarjetas: un tick, o que cambie quien habla, y se vuelve a quien habla
  //   'nota'        ya tiene una nota puesta: sigue aunque otra Mesa pase de orador, hasta que lo haga esta
  //   'comentario'  a medio escribir: sigue pase lo que pase
  //   'fija'        «Seguir con…»: hasta elegir otra
  const [fijada, setFijada] = useState(null);
  const [sesionFijada, setSesionFijada] = useState(null); // null: la actual
  const [busqueda, setBusqueda] = useState('');
  const [marcada, setMarcada] = useState(0); // en la lista del buscador
  const [masTicks, setMasTicks] = useState(false);
  const [conRubrica, setConRubrica] = useState(true);
  const [motivoDe, setMotivoDe] = useState(null); // { tipo, antes }: el tick cuyo motivo se pide y a quién se puntuaba
  const [aviso, setAviso] = useState(null); // { texto, volver? }: lo último que se ha hecho; volver: a quién se le puso
  const [pila, setPila] = useState([]); // lo hecho desde que se abrió el panel, para deshacerlo en orden

  // Al abrir, el foco entra en el panel (los números ponen ticks) y al cerrar vuelve a donde estaba.
  useEffect(() => {
    if (fijo) return;
    const antes = document.activeElement;
    panel.current?.focus({ preventScroll: true });
    return () => { if (antes?.isConnected && antes !== document.body) antes.focus?.({ preventScroll: true }); };
  }, [fijo]);

  // ── Quién habla, quién ha hablado y quién va después ──
  const fichas = calculo.delegaciones;
  const porNombre = useMemo(() => new Map(fichas.map(f => [sinAcentos(f.nombre), f])), [fichas]);
  const { modo, cola, orador } = useDebateEnUso();
  const deNombre = persona => porNombre.get(sinAcentos(typeof persona === 'string' ? persona : persona?.nombre)) || null;
  const habla = deNombre(orador);
  const siguiente = deNombre(cola[1]);
  const anterior = deNombre(session.registroIntervenciones?.map(i => i.pais || i.orador).find(n => sinAcentos(n) !== sinAcentos(orador?.nombre)));
  const tarjetas = [[habla, modo === 'ENMIENDAS' ? 'inAmendments' : 'speaking'], [anterior, 'before'], [siguiente, 'next']]
    .filter(([f], i, todas) => f && todas.findIndex(([otra]) => otra === f) === i);

  const ficha = (fijada && fichas.find(f => f.id === fijada.id)) || habla;
  const elegir = (f, por = 'elegida') => {
    setFijada(f && f !== habla ? { id: f.id, por } : null);
    setBusqueda('');
    if (document.activeElement === buscador.current) panel.current.focus({ preventScroll: true }); // los números vuelven a ser ticks
    setMotivoDe(null);
  };

  // Quien habla cambia. Si lo pasa esta Mesa, se va con ella; si lo pasa otra, se suelta solo lo elegido de paso.
  const propio = useRef(0); // cuándo hizo esta Mesa algo en el debate
  const cambioAjeno = useRef(0);
  useEffect(() => {
    const alActuar = ({ detail }) => {
      if (!detail || esAccionPuntuacion(detail.action)) return;
      propio.current = performance.now();
      if (avanzaOrador(detail)) setFijada(actual => (['nota', 'elegida'].includes(actual?.por) ? null : actual));
    };
    window.addEventListener('openmun_session_action', alActuar);
    return () => window.removeEventListener('openmun_session_action', alActuar);
  }, []);
  const hablaAntes = useRef(habla?.id);
  useLayoutEffect(() => { // antes de que se pueda tocar lo que ya se ve cambiado
    if (hablaAntes.current === habla?.id) return;
    hablaAntes.current = habla?.id;
    if (!fijada && performance.now() - propio.current > TRAS_CAMBIO_AJENO) cambioAjeno.current = performance.now();
    if (fijo) setAviso(habla && !fijada ? { texto: t('scoring.ui.nowSpeaking', { name: habla.nombre }) } : null);
    setFijada(actual => (actual?.por === 'elegida' && habla ? null : actual));
  }, [habla, fijada, fijo, t]);
  const listo = () => {
    if (!cambioAjeno.current || performance.now() - cambioAjeno.current > TRAS_CAMBIO_AJENO) return true;
    setAviso({ texto: t('scoring.ui.justChanged', { name: ficha?.nombre ?? '' }) });
    return false;
  };
  // Otra delegación delante: los números vuelven a ser ticks.
  useEffect(() => {
    setMotivoDe(null);
    if (document.activeElement?.closest?.('.pt-panel .pt-notas-diez')) panel.current?.focus({ preventScroll: true });
  }, [ficha?.id]);

  const sesion = sesionFijada !== null && (sesionFijada === 0 || calculo.sesiones.includes(sesionFijada)) ? sesionFijada : sesionActual;

  // ── Ticks ──
  const manuales = calculo.tipos.filter(tipo => !tipo.auto);
  const cuentaDe = (tipo, campo) => ficha?.tipos.find(x => x.id === tipo.id)?.sesiones.find(x => x.s === sesionActual)?.[campo] || 0;
  const apuntar = hecho => setPila(actual => [...actual, hecho].slice(-50));
  const nombreDe = id => fichas.find(f => f.id === id)?.nombre ?? t('scoring.removedDelegation');
  const ponerTick = (tipo, motivo) => {
    if (!ficha || cerrada || !listo()) return;
    if (document.activeElement?.closest?.('.pt-panel .pt-notas-diez')) panel.current.focus({ preventScroll: true });
    if (tipo.p < 0 && motivo === undefined) {
      // Mientras se escribe el motivo, la delegación no cambia aunque otra Mesa pase de orador.
      setMotivoDe({ tipo, antes: fijada });
      return void setFijada({ id: ficha.id, por: 'comentario' });
    }
    const antes = motivoDe ? motivoDe.antes : fijada;
    const reciente = Object.values(puntuacion?.marcas || {}).find(m => m.d === ficha.id && m.t === tipo.id && m.a !== yo && !m.x && Date.now() - m.h < 15_000);
    const resultado = puntuador.puntuarMarca(ficha.id, tipo.id, { motivo });
    if (!avisar(resultado)) return;
    setMotivoDe(null);
    const hecho = t('scoring.ui.tickDone', { type: nombreElemento('tipos', tipo, t), name: ficha.nombre });
    apuntar({ id: resultado.id, d: ficha.id, que: nombreElemento('tipos', tipo, t) });
    // Un POI de otra delegación mientras alguien habla: puesto el tick, se vuelve a quien habla.
    const vuelve = (!antes || antes.por === 'elegida') && Boolean(habla) && ficha !== habla;
    setFijada(vuelve ? null : antes);
    setAviso({ volver: vuelve && !fijo ? ficha.id : null, texto: reciente
      ? `${hecho}. ${t('scoring.ui.alsoTicked', { who: nombreEvaluador(calculo, reciente.a, t), n: Math.max(1, Math.round((Date.now() - reciente.h) / 1000)) })}` : hecho });
  };
  const alPuntuar = ({ s, criterio, previa, nota }) => {
    const nombre = nombreElemento('criterios', criterio, t);
    const que = nota === null ? t('scoring.ui.scoreRemoved', { name: nombre }) : `${nombre} ${formato.numero(nota)}`;
    apuntar({ d: ficha.id, s, c: criterio.id, previa, que });
    setAviso({ texto: t('scoring.ui.tickDone', { type: que, name: ficha.nombre }) });
    // Con una nota puesta, la siguiente es de la misma delegación aunque otra Mesa pase de orador.
    if (!fijo) setFijada(actual => (!actual || actual.por === 'elegida' ? { id: ficha.id, por: 'nota' } : actual));
  };
  // Solo lo de esta Mesa desde que abrió el panel: lo de antes se quita en la ficha, viendo qué es.
  const deshacible = pila.findLast(hecho => hecho.c || puntuacion?.marcas[hecho.id]);
  const deshacer = () => {
    if (!deshacible || cerrada) return;
    const { id, d, s, c, previa, que } = deshacible;
    if (!avisar(c ? puntuador.puntuarNota(d, s, c, previa) : puntuador.quitarMarca(id))) return;
    setPila(actual => actual.slice(0, actual.indexOf(deshacible)));
    setAviso({ texto: t('scoring.ui.tickUndone', { type: que, name: nombreDe(d) }) });
  };

  const resultados = buscarDelegaciones(fichas, busqueda);
  const pendientes = pendientesDe(calculo, yo, sesion);
  const irASiguientePendiente = () => {
    const desde = fichas.indexOf(ficha);
    elegir(pendientes.find(f => fichas.indexOf(f) > desde) || pendientes[0], 'nota');
  };

  const alPulsar = (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    // Desde un criterio, Escape vuelve a los ticks; desde el resto, cierra.
    const enCriterio = e.target.closest('.pt-notas-diez');
    if (fijo && !enCriterio) return;
    e.preventDefault();
    if (enCriterio) panel.current.focus({ preventScroll: true });
    else onClose();
  };
  // Las teclas valen con el panel abierto, esté donde esté el foco (el cronómetro, una lista…), con los mismos
  // límites que los demás atajos: no mientras se escribe ni detrás de un diálogo.
  const teclas = useRef(null);
  teclas.current = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!atajoPermitido(e, document.activeElement, document.querySelector('[aria-modal="true"], dialog[open]'))) return;
    if (e.key === '/' && buscador.current) buscador.current.focus();
    else if (e.key.toLowerCase() === 'u') deshacer();
    else if (e.key.toLowerCase() === 'c') {
      const criterios = [...(panel.current?.querySelectorAll('.pt-notas-diez') || [])];
      const siguienteCriterio = criterios[(criterios.findIndex(c => c.contains(document.activeElement)) + 1) % criterios.length];
      if (!siguienteCriterio) return;
      siguienteCriterio.querySelector('[tabindex="0"]')?.focus();
    } else if (/^[1-8]$/.test(e.key) && manuales[e.key - 1]) ponerTick(manuales[e.key - 1]);
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const alTeclear = e => teclas.current(e);
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, []);
  useEffect(() => {
    if (busqueda) document.getElementById(`${idLista}-${marcada}`)?.scrollIntoView({ block: 'nearest' });
  }, [busqueda, marcada, idLista]);

  // El teclado de un móvil tapa la parte de abajo sin mover la página: la hoja se queda encima de él.
  const [teclado, setTeclado] = useState(null);
  useEffect(() => {
    const ventana = window.visualViewport;
    if (!ventana || fijo) return; // fijo va en la página, no pegado abajo
    const alCambiar = () => {
      const tapado = Math.max(0, window.innerHeight - ventana.height - ventana.offsetTop);
      setTeclado(tapado > 100 ? { '--pt-tapado': `${Math.round(tapado)}px`, '--pt-visible': `${Math.round(ventana.height)}px` } : null);
    };
    alCambiar();
    ventana.addEventListener('resize', alCambiar);
    ventana.addEventListener('scroll', alCambiar);
    return () => {
      ventana.removeEventListener('resize', alCambiar);
      ventana.removeEventListener('scroll', alCambiar);
    };
  }, [fijo]);
  const alPulsarBuscador = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setBusqueda('');
      panel.current?.focus({ preventScroll: true });
    } else if (['ArrowDown', 'ArrowUp'].includes(e.key) && resultados.length) {
      e.preventDefault();
      const tope = Math.min(resultados.length, EN_LISTA);
      setMarcada(n => (n + (e.key === 'ArrowDown' ? 1 : -1) + tope) % tope);
    } else if (e.key === 'Enter' && busqueda && resultados[marcada]) {
      e.preventDefault();
      elegir(resultados[marcada]);
    }
  };

  const verTodo = () => { cambiarPuntuarUi({ vista: 'puntuacion' }); irAPestana('INFO'); onClose(); };
  const conLista = Boolean(busqueda) || !ficha;
  const automaticos = ficha ? calculo.tipos.filter(tipo => tipo.auto && cuentaDe(tipo, 'automaticas')) : [];
  const hechos = ficha ? ficha.hechos.filter(h => h.tipo && h.s === sesionActual) : [];
  const boton = (tipo, i) => {
    const veces = cuentaDe(tipo, 'aMano');
    return (
      <button key={tipo.id} type="button" className={`pt-tick${tipo.p < 0 ? ' es-resta' : ''}`} disabled={Boolean(cerrada)} aria-keyshortcuts={i < A_LA_VISTA ? String(i + 1) : undefined} onClick={() => ponerTick(tipo)}>
        {i < A_LA_VISTA && <kbd aria-hidden="true">{i + 1}</kbd>}
        <span>{nombreElemento('tipos', tipo, t)}</span>
        {!ocultas && veces > 0 && <b aria-label={t('scoring.ui.timesInSession', { count: veces })}>{veces}</b>}
      </button>
    );
  };

  return (
    <aside ref={panel} className={`pt-panel${busqueda ? ' con-busqueda' : ''}${teclado ? ' con-teclado' : ''}`} style={teclado || undefined} tabIndex={-1} aria-label={t('scoring.ui.panel')} onMouseDown={sinFocoAlPulsar} onKeyDown={alPulsar}>
      <header className="pt-panel-cabecera">
        <h2>{t('scoring.ui.panel')}</h2>
        <button type="button" className="pt-icono" aria-pressed={ocultas} aria-label={t('scoring.ui.hideScores')} title={t('scoring.ui.hideScores')} onClick={() => cambiarPuntuarUi({ ocultas: !ocultas })}>
          {ocultas ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
        <button type="button" className="pt-icono" aria-label={t('scoring.ui.fullView')} title={t('scoring.ui.fullView')} onClick={verTodo}><Maximize2 size={16} /></button>
        {!fijo && <button type="button" className="pt-icono" aria-label={t('common.close')} title={t('common.close')} onClick={onClose}><X size={18} /></button>}
      </header>
      {!fijo && (modo === 'ENMIENDAS'
        ? <div className="pt-reloj"><span className="pt-reloj-orador">{t('scoring.ui.amendmentsTimer', { name: orador?.nombre || '—' })}</span></div>
        : <Reloj session={session} modo={modo} orador={orador} t={t} />)}

      <div className="pt-panel-cuerpo">
        {calculo.otraVersion ? <p className="pt-aviso">{t('scoring.errors.version')}</p> : !fichas.length ? (
          <div className="pt-aviso">
            <p>{t('scoring.ui.noDelegations')}</p>
            <button type="button" className="pt-boton pt-principal" onClick={() => { irAPestana('COMIENZO'); onClose(); }}>{t('scoring.ui.addDelegations')}</button>
          </div>
        ) : <>
          {!fijo && tarjetas.length > 0 && (
            <div className="pt-tarjetas" role="group" aria-label={t('scoring.ui.inDebate')}>
              {tarjetas.map(([f, papel]) => (
                <button key={f.id} type="button" className="pt-tarjeta" aria-pressed={ficha === f} title={f.nombre} onClick={() => elegir(f)}>
                  <span className="pt-corta">{f.nombre}</span><small>{t('scoring.ui.' + papel)}</small>
                </button>
              ))}
            </div>
          )}
          {!fijo && <input ref={buscador} type="search" className="pt-buscador" role="combobox" aria-expanded={conLista} aria-controls={idLista} aria-autocomplete="list"
            aria-activedescendant={busqueda && resultados[marcada] ? `${idLista}-${marcada}` : undefined} aria-label={t('scoring.ui.search')} placeholder={t('scoring.ui.search')}
            value={busqueda} autoComplete="off" onChange={(e) => { setBusqueda(e.target.value); setMarcada(0); }} onKeyDown={alPulsarBuscador} />}
          {fijo && !ficha && (
            <div className="pt-aviso">
              <p>{t('scoring.ui.nobodySpeaks')}</p>
              <button type="button" className="pt-boton" onClick={verTodo}>{t('scoring.ui.fullView')}</button>
            </div>
          )}
          {!fijo && conLista && (
            <div className="pt-resultados" id={idLista} role="listbox" aria-label={t('scoring.ui.search')}>
              {resultados.slice(0, EN_LISTA).map((f, i) => (
                <button key={f.id} id={`${idLista}-${i}`} type="button" role="option" aria-selected={Boolean(busqueda) && i === marcada} tabIndex={-1} onClick={() => elegir(f)}>
                  <CountryFlag country={f.pais} size="xs" /><span>{f.nombre}</span>
                </button>
              ))}
              {!resultados.length && <p className="pt-ayuda">{t('scoring.ui.notFound')}</p>}
              {resultados.length > EN_LISTA && <p className="pt-ayuda">{t('scoring.ui.moreResults', { count: resultados.length - EN_LISTA })}</p>}
            </div>
          )}

          {cerrada && <p className="pt-aviso">{t('scoring.ui.closedBy', { name: nombreEvaluador(calculo, cerrada.a, t), date: formato.fecha(cerrada.h) })}</p>}

          {ficha && !busqueda && <>
            <div className="pt-delegacion">
              <CountryFlag country={ficha.pais} size="sm" />
              <h3><small>{t('scoring.ui.youScore')}</small> {ficha.nombre}</h3>
              {!ocultas && <p><b>{formato.nota(ficha.final)}</b> <span className="pt-tenue">{ficha.final === null ? t('scoring.status.sinEvaluar') : t('scoring.ui.criteriaDone', { n: ficha.criteriosConNota, total: ficha.criteriosQuePesan })}</span></p>}
              {fijada && habla && ficha !== habla && (
                <button type="button" className="pt-enlace" onClick={() => elegir(habla)}>{t(modo === 'ENMIENDAS' ? 'scoring.ui.goTo' : 'scoring.ui.nowSpeaking', { name: habla.nombre })} <ArrowRight size={14} aria-hidden="true" /></button>
              )}
            </div>
            {!ocultas && hechos.length > 0 && (
              <details key={ficha.id} className="pt-ayuda">
                <summary>{automaticos.map(tipo => `${nombreElemento('tipos', tipo, t)}: ${cuentaDe(tipo, 'automaticas')}`).join(' · ') || t('scoring.ui.nothingCounts')} ({t('scoring.export.automatic')})</summary>
                <ul className="pt-lista"><Hechos datos={datos} ficha={ficha} hechos={hechos} alCambiar={(id, hecho) => {
                  const type = `${t('scoring.ui.dontCount')} ${nombreElemento('tipos', calculo.tipos.find(x => x.id === hecho.tipo), t)}`;
                  if (id) apuntar({ id, d: ficha.id, que: type });
                  setAviso(id ? { texto: t('scoring.ui.tickDone', { type, name: ficha.nombre }) } : null);
                }} /></ul>
              </details>
            )}

            {motivoDe ? <PedirMotivo t={t} nombre={nombreElemento('tipos', motivoDe.tipo, t)} delegacion={ficha.nombre} alPoner={motivo => ponerTick(motivoDe.tipo, motivo)}
              alCancelar={() => { setFijada(motivoDe.antes); setMotivoDe(null); panel.current?.focus({ preventScroll: true }); }} /> : (
              <div className="pt-ticks" role="group" aria-label={t('scoring.ui.ticksOf', { name: ficha.nombre })}>
                {manuales.slice(0, A_LA_VISTA).map(boton)}
                {masTicks && manuales.slice(A_LA_VISTA).map((tipo, i) => boton(tipo, i + A_LA_VISTA))}
              </div>
            )}
            {!motivoDe && manuales.length > A_LA_VISTA && (
              <button type="button" className="pt-enlace" aria-expanded={masTicks} onClick={() => setMasTicks(v => !v)}>{masTicks ? t('scoring.ui.lessTicks') : t('scoring.ui.moreTicks', { count: manuales.length - A_LA_VISTA })}</button>
            )}

            <div className="pt-seccion">
              <button type="button" className="pt-desplegar" aria-expanded={conRubrica && !ocultas} disabled={ocultas} onClick={() => setConRubrica(v => !v)}>{t('scoring.export.rubric')}</button>
              <select aria-label={t('scoring.export.session')} value={sesion} onChange={e => setSesionFijada(Number(e.target.value) === sesionActual ? null : Number(e.target.value))}>
                {[0, ...calculo.sesiones].map(s => <option key={s} value={s}>{nombreSesion(s)}</option>)}
              </select>
            </div>
            {ocultas ? <p className="pt-ayuda">{t('scoring.ui.hiddenNote')}</p>
              : conRubrica && <Rubrica datos={datos} ficha={ficha} sesion={sesion} alPuntuar={alPuntuar} listo={listo}
                // Mientras se escribe, el panel no salta a quien habla después.
                alEscribir={() => { if (fijada?.por !== 'comentario' && fijada?.por !== 'fija') setFijada({ id: ficha.id, por: 'comentario' }); }}
                alGuardar={() => { if (fijada?.por === 'comentario') setFijada(fijo ? null : { id: ficha.id, por: 'nota' }); }} />}
          </>}
          <Evaluador datos={datos} />
        </>}
      </div>

      <footer className="pt-panel-pie">
        <p aria-live="polite">{aviso?.texto || (ficha ? t('scoring.ui.ready') : '')}</p>
        {aviso?.volver && <button type="button" className="pt-boton" onClick={() => { elegir(fichas.find(f => f.id === aviso.volver), 'fija'); setAviso({ texto: aviso.texto }); }}>{t('scoring.ui.stayWith', { name: nombreDe(aviso.volver) })}</button>}
        {deshacible && !cerrada && <button type="button" className="pt-boton" aria-keyshortcuts="u" onClick={deshacer}><Undo2 size={14} aria-hidden="true" /> {t('scoring.ui.undo')}</button>}
        {porEnviar > 0 && <p className="pt-atencion">{t('scoring.ui.toSend', { count: porEnviar })}</p>}
        {!fijo && fichas.length > 0 && !ocultas && (pendientes.length > 0
          ? <button type="button" className="pt-enlace" onClick={irASiguientePendiente}>{t('scoring.ui.nextPending', { count: pendientes.length })}</button>
          : <p className="pt-tenue">{t('scoring.ui.allDone')}</p>)}
      </footer>
    </aside>
  );
}
