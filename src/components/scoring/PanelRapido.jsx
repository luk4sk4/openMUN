import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Maximize2, Pause, Play, SkipForward, Undo2, X } from 'lucide-react';
import { useRelojDebate } from '../../hooks/useRelojDebate';
import { cambiarPuntuarUi, irAPestana, usePuntuarUi } from '../../hooks/usePuntuarUi';
import { nombreElemento, nombreEvaluador, pendientesDe, ultimaMarcaDe } from '../../utils/puntuacion';
import { getCurrentSpeaker } from '../../utils/speakerNotes';
import CountryFlag from '../common/CountryFlag';
import Evaluador from './Evaluador';
import Rubrica from './Rubrica';
import { buscarDelegaciones, sinAcentos, sinFocoAlPulsar, usePorEnviar, usePuntuacion } from './usePuntuacion';
import './scoring.css';

const A_LA_VISTA = 8;
const EN_LISTA = 40;
const minutos = (seg) => {
  const s = Math.abs(Math.trunc(seg));
  return `${seg < 0 ? '-' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

// El debate, sin salir del panel: en un móvil la hoja tapa los cronómetros.
function Reloj({ session, orador, t }) {
  const modo = session.caucusActivo?.activo ? 'CAUCUS' : 'GSL';
  const reloj = useRelojDebate(modo);
  const queda = modo === 'CAUCUS' ? reloj.tiempoOradorSeg : reloj.segundosRestantes;
  return (
    <div className="pt-reloj">
      <span className="pt-reloj-orador">{orador ? orador.nombre : t('scoring.ui.nobodySpeaks')}</span>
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

// fijo: siempre a la vista en «Mesa privada» (no toma el foco, no se cierra, y el reloj ya está al lado).
export default function PanelRapido({ onClose = () => {}, fijo = false }) {
  const datos = usePuntuacion();
  const { t, session, puntuacion, puntuador, calculo, sesionActual, avisar, formato, nombreSesion, yo, cerrada } = datos;
  const { ocultas } = usePuntuarUi();
  const porEnviar = usePorEnviar();
  const panel = useRef(null);
  const buscador = useRef(null);
  const idLista = useId();

  const [fijada, setFijada] = useState(null); // null: la que habla. Si no, { id, porEscribir? }
  const [sesionFijada, setSesionFijada] = useState(null); // null: la actual
  const [busqueda, setBusqueda] = useState('');
  const [marcada, setMarcada] = useState(0); // en la lista del buscador
  const [masTicks, setMasTicks] = useState(false);
  const [conRubrica, setConRubrica] = useState(true);
  const [motivoDe, setMotivoDe] = useState(null); // tipo cuyo motivo se pide
  const [aviso, setAviso] = useState(null); // { texto, id? }: lo último que se ha hecho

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
  const cola = session.caucusActivo?.activo ? session.oradoresCaucus : session.oradoresCola;
  const orador = getCurrentSpeaker(session.oradoresCola, session.oradoresCaucus, session.caucusActivo);
  const deNombre = persona => porNombre.get(sinAcentos(typeof persona === 'string' ? persona : persona?.nombre)) || null;
  const habla = deNombre(orador);
  const siguiente = deNombre(cola?.[1]);
  const anterior = deNombre(session.registroIntervenciones?.map(i => i.pais || i.orador).find(n => sinAcentos(n) !== sinAcentos(orador?.nombre)));
  const tarjetas = [[habla, 'speaking'], [anterior, 'before'], [siguiente, 'next']]
    .filter(([f], i, todas) => f && todas.findIndex(([otra]) => otra === f) === i);

  const ficha = (fijada && fichas.find(f => f.id === fijada.id)) || habla;
  const elegir = (f) => {
    setFijada(f && f !== habla ? { id: f.id } : null);
    setBusqueda('');
    if (document.activeElement === buscador.current) panel.current.focus({ preventScroll: true }); // los números vuelven a ser ticks
    setMotivoDe(null);
  };
  const sesion = sesionFijada !== null && (sesionFijada === 0 || calculo.sesiones.includes(sesionFijada)) ? sesionFijada : sesionActual;

  // ── Ticks ──
  const manuales = calculo.tipos.filter(tipo => !tipo.auto);
  const cuentaDe = (tipo, campo) => ficha?.tipos.find(x => x.id === tipo.id)?.sesiones.find(x => x.s === sesionActual)?.[campo] || 0;
  const ponerTick = (tipo, motivo) => {
    if (!ficha || cerrada) return;
    if (tipo.p < 0 && motivo === undefined) return void setMotivoDe(tipo);
    setMotivoDe(null);
    const reciente = Object.values(puntuacion?.marcas || {}).find(m => m.d === ficha.id && m.t === tipo.id && m.a !== yo && !m.x && Date.now() - m.h < 15_000);
    const resultado = puntuador.puntuarMarca(ficha.id, tipo.id, { motivo });
    if (!avisar(resultado)) return;
    const hecho = t('scoring.ui.tickDone', { type: nombreElemento('tipos', tipo, t), name: ficha.nombre });
    setAviso({ id: resultado.id, texto: reciente
      ? `${hecho}. ${t('scoring.ui.alsoTicked', { who: nombreEvaluador(calculo, reciente.a, t), n: Math.max(1, Math.round((Date.now() - reciente.h) / 1000)) })}` : hecho });
  };
  const deshacer = () => {
    const ultima = aviso?.id && puntuacion?.marcas[aviso.id] ? { id: aviso.id, ...puntuacion.marcas[aviso.id] } : ultimaMarcaDe(puntuacion, yo);
    if (!ultima || cerrada) return;
    if (!avisar(puntuador.quitarMarca(ultima.id))) return;
    const tipo = calculo.tipos.find(x => x.id === ultima.t);
    setAviso({ texto: t('scoring.ui.tickUndone', { type: tipo ? nombreElemento('tipos', tipo, t) : ultima.t, name: fichas.find(f => f.id === ultima.d)?.nombre ?? t('scoring.removedDelegation') }) });
  };

  const resultados = buscarDelegaciones(fichas, busqueda);
  const pendientes = pendientesDe(calculo, yo, sesion);
  const irASiguientePendiente = () => {
    const desde = fichas.indexOf(ficha);
    elegir(pendientes.find(f => fichas.indexOf(f) > desde) || pendientes[0]);
  };

  const alPulsar = (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && !fijo) { e.preventDefault(); onClose(); return; }
    if (e.repeat || e.target.closest('input, textarea, select')) return;
    if (e.key === '/') { e.preventDefault(); buscador.current?.focus(); }
    else if (e.key.toLowerCase() === 'u') { e.preventDefault(); deshacer(); }
    else if (/^[1-8]$/.test(e.key) && manuales[e.key - 1]) { e.preventDefault(); ponerTick(manuales[e.key - 1]); }
  };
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

  const conLista = Boolean(busqueda) || !ficha;
  const automaticos = ficha ? calculo.tipos.filter(tipo => tipo.auto && cuentaDe(tipo, 'automaticas')) : [];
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
    <aside ref={panel} className="pt-panel" tabIndex={-1} aria-label={t('scoring.ui.panel')} onMouseDown={sinFocoAlPulsar} onKeyDown={alPulsar}>
      <header className="pt-panel-cabecera">
        <h2>{t('scoring.ui.panel')}</h2>
        <button type="button" className="pt-icono" aria-pressed={ocultas} aria-label={t('scoring.ui.hideScores')} title={t('scoring.ui.hideScores')} onClick={() => cambiarPuntuarUi({ ocultas: !ocultas })}>
          {ocultas ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
        <button type="button" className="pt-icono" aria-label={t('scoring.ui.fullView')} title={t('scoring.ui.fullView')} onClick={() => { cambiarPuntuarUi({ vista: 'puntuacion' }); irAPestana('INFO'); onClose(); }}><Maximize2 size={16} /></button>
        {!fijo && <button type="button" className="pt-icono" aria-label={t('common.close')} title={t('common.close')} onClick={onClose}><X size={18} /></button>}
      </header>
      {!fijo && <Reloj session={session} orador={orador} t={t} />}

      <div className="pt-panel-cuerpo">
        {calculo.otraVersion ? <p className="pt-aviso">{t('scoring.errors.version')}</p> : !fichas.length ? (
          <div className="pt-aviso">
            <p>{t('scoring.ui.noDelegations')}</p>
            <button type="button" className="pt-boton pt-principal" onClick={() => { irAPestana('COMIENZO'); onClose(); }}>{t('scoring.ui.addDelegations')}</button>
          </div>
        ) : <>
          {tarjetas.length > 0 && (
            <div className="pt-tarjetas" role="group" aria-label={t('scoring.ui.inDebate')}>
              {tarjetas.map(([f, papel]) => (
                <button key={f.id} type="button" className="pt-tarjeta" aria-pressed={ficha === f} title={f.nombre} onClick={() => elegir(f)}>
                  <span className="pt-corta">{f.nombre}</span><small>{t('scoring.ui.' + papel)}</small>
                </button>
              ))}
            </div>
          )}
          <input ref={buscador} type="search" className="pt-buscador" role="combobox" aria-expanded={conLista} aria-controls={idLista} aria-autocomplete="list"
            aria-activedescendant={busqueda && resultados[marcada] ? `${idLista}-${marcada}` : undefined} aria-label={t('scoring.ui.search')} placeholder={t('scoring.ui.search')}
            value={busqueda} autoComplete="off" onChange={(e) => { setBusqueda(e.target.value); setMarcada(0); }} onKeyDown={alPulsarBuscador} />
          {conLista && (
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
            {fijada && habla && ficha !== habla && (
              <button type="button" className="pt-enlace" onClick={() => elegir(habla)}>{t('scoring.ui.nowSpeaking', { name: habla.nombre })} <ArrowRight size={14} aria-hidden="true" /></button>
            )}
            <div className="pt-delegacion">
              <CountryFlag country={ficha.pais} size="sm" />
              <h3>{ficha.nombre}</h3>
              {!ocultas && <p><b>{formato.nota(ficha.final)}</b> <span className="pt-tenue">{ficha.final === null ? t('scoring.status.sinEvaluar') : t('scoring.ui.criteriaDone', { n: ficha.criteriosConNota, total: ficha.criteriosQuePesan })}</span></p>}
            </div>
            {!ocultas && automaticos.length > 0 && (
              <p className="pt-ayuda">{automaticos.map(tipo => `${nombreElemento('tipos', tipo, t)}: ${cuentaDe(tipo, 'automaticas')}`).join(' · ')} ({t('scoring.export.automatic')})</p>
            )}

            {motivoDe ? <PedirMotivo t={t} nombre={nombreElemento('tipos', motivoDe, t)} delegacion={ficha.nombre} alPoner={motivo => ponerTick(motivoDe, motivo)}
              alCancelar={() => { setMotivoDe(null); panel.current?.focus({ preventScroll: true }); }} /> : (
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
              : conRubrica && <Rubrica datos={datos} ficha={ficha} sesion={sesion}
                // Mientras se escribe, el panel no salta a quien habla después.
                alEscribir={() => { if (!fijada) setFijada({ id: ficha.id, porEscribir: true }); }}
                alGuardar={() => { if (fijada?.porEscribir && ficha === habla) setFijada(null); }} />}
          </>}
          <Evaluador datos={datos} />
        </>}
      </div>

      <footer className="pt-panel-pie">
        <p aria-live="polite">{aviso?.texto || (ficha ? t('scoring.ui.ready') : '')}</p>
        {aviso?.id && puntuacion?.marcas[aviso.id] && !cerrada && <button type="button" className="pt-boton" aria-keyshortcuts="u" onClick={deshacer}><Undo2 size={14} aria-hidden="true" /> {t('scoring.ui.undo')}</button>}
        {porEnviar > 0 && <p className="pt-atencion">{t('scoring.ui.toSend', { count: porEnviar })}</p>}
        {fichas.length > 0 && !ocultas && (pendientes.length > 0
          ? <button type="button" className="pt-enlace" onClick={irASiguientePendiente}>{t('scoring.ui.nextPending', { count: pendientes.length })}</button>
          : <p className="pt-tenue">{t('scoring.ui.allDone')}</p>)}
      </footer>
    </aside>
  );
}
