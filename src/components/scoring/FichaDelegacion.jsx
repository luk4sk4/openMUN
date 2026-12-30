import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { useDialog } from '../../hooks/useDialog';
import { useLiveRoomOptional } from '../../context/LiveRoomContext';
import { nombreElemento, nombreEvaluador } from '../../utils/puntuacion';
import { calculateSpeakerScoreStats, reunirNotasOradores } from '../../utils/speakerNotes';
import CountryFlag from '../common/CountryFlag';
import { ComentarioPuesto } from './Comentarios';
import Rubrica from './Rubrica';
import { sinFocoAlPulsar } from './usePuntuacion';

const segundosDe = hechos => hechos.filter(h => h.auto === 'discurso').reduce((total, { item }) => total + (Number(item.tiempoHabladoExacto ?? item.tiempoHablado) || 0), 0);

// La operación completa, con los números que se ven: 0,75 × 7,67 + 0,25 × 5,63 = 7,16.
export function operacion({ ficha, ajustes, formato, t }) {
  const { rubrica, participacion, final } = ficha;
  if (final === null) return t('scoring.ui.noFinal', { value: formato.nota(participacion) });
  if (ajustes.pesoRubrica === 0) return t('scoring.ui.onlyParticipation', { value: formato.nota(final) });
  if (participacion === null) return t('scoring.ui.onlyRubric', { value: formato.nota(final) });
  const peso = n => formato.numero(n / 100);
  return `${peso(ajustes.pesoRubrica)} × ${formato.nota(rubrica)} + ${peso(100 - ajustes.pesoRubrica)} × ${formato.nota(participacion)} = ${formato.nota(final)}`;
}

// Los hechos que openMUN ha contado solo, uno a uno, con «No contar» y «Contar». alCambiar(id): el tick que
// descarta el hecho (para «Deshacer»), o null al volver a contarlo.
export function Hechos({ datos, ficha, hechos, alCambiar }) {
  const { t, calculo, puntuador, avisar, nombreSesion, cerrada } = datos;
  const bloqueado = Boolean(cerrada) || !ficha.pais;
  const cambiar = (hecho) => {
    if (hecho.descarte) {
      for (const marca of ficha.marcas) if (marca.x === hecho.ref) avisar(puntuador.quitarMarca(marca.id));
      return alCambiar?.(null, hecho);
    }
    const resultado = puntuador.puntuarMarca(ficha.id, hecho.tipo, { descarta: hecho.ref });
    if (avisar(resultado)) alCambiar?.(resultado.id, hecho);
  };
  return hechos.map((h, i) => (
    <li key={h.ref || i} className={h.descarte || h.fuera ? 'es-descartado' : undefined}>
      <span>{nombreElemento('tipos', calculo.tipos.find(tipo => tipo.id === h.tipo), t)}</span>
      <span className="pt-tenue">{[nombreSesion(h.s), h.auto !== 'discurso' && (h.item.tema || h.item.tipo), t(h.descarte ? 'scoring.export.discarded' : h.fuera ? 'scoring.facts.' + h.fuera : 'scoring.export.automatic')].filter(Boolean).join(' · ')}</span>
      {h.ref && !h.fuera && <button type="button" className="pt-boton" disabled={bloqueado} onClick={() => cambiar(h)}>{h.descarte ? t('scoring.ui.countAgain') : t('scoring.ui.dontCount')}</button>}
    </li>
  ));
}

function Participacion({ datos, ficha, sesion }) {
  const { t, calculo, puntuador, avisar, formato, nombreSesion, cerrada } = datos;
  const { ajustes } = calculo;
  const deTipo = new Map(calculo.tipos.map(tipo => [tipo.id, tipo]));
  const nombre = id => nombreElemento('tipos', deTipo.get(id), t);
  const conDatos = ficha.tipos.filter(x => x.automaticas || x.aMano || x.descartadas);
  const hechos = ficha.hechos.filter(h => h.tipo);
  const marcas = ficha.marcas.filter(m => !m.x);
  const bloqueado = Boolean(cerrada) || !ficha.pais;
  const automaticos = calculo.tipos.filter(tipo => tipo.auto);
  return (
    <section>
      <h3>{t('scoring.export.participation')} <span className="pt-tenue">{formato.nota(ficha.participacion)}</span></h3>
      {ficha.sesiones.length > 0 && (
        <ul className="pt-lista">
          {ficha.sesiones.map(x => (
            <li key={x.s}>
              <span>{nombreSesion(x.s)}</span>
              <span className="pt-tenue">{x.ausente ? t('scoring.ui.absentShort') : t('scoring.ui.pointsOf', { points: formato.numero(x.puntos), target: formato.numero(ajustes.objetivo) })}</span>
              <b>{x.ausente ? '—' : formato.nota(x.nota)}</b>
            </li>
          ))}
        </ul>
      )}
      {conDatos.length ? (
        <ul className="pt-lista">
          {conDatos.map(x => (
            <li key={x.id}>
              <span>{nombre(x.id)}</span>
              <span className="pt-tenue">{[x.automaticas && t('scoring.ui.nAutomatic', { count: x.automaticas }), x.aMano && t('scoring.ui.nByHand', { count: x.aMano }),
                x.descartadas && t('scoring.ui.nDiscarded', { count: x.descartadas })].filter(Boolean).join(' + ')}
              {x.puntuan < x.automaticas + x.aMano && ` · ${t('scoring.ui.countOnly', { count: x.puntuan })}`}</span>
              <b>{t('scoring.ui.points', { points: formato.numero(x.puntos) })}</b>
            </li>
          ))}
        </ul>
      ) : <p className="pt-ayuda">{t('scoring.ui.noParticipation')}</p>}
      {segundosDe(ficha.hechos) > 0 && <p className="pt-ayuda">{t('scoring.ui.spokenTime', { minutes: formato.numero(Math.round(segundosDe(ficha.hechos) / 6) / 10) })}</p>}

      {(hechos.length > 0 || marcas.length > 0) && (
        <details>
          <summary>{t('scoring.ui.oneByOne', { count: hechos.length + marcas.length })}</summary>
          <ul className="pt-lista">
            <Hechos datos={datos} ficha={ficha} hechos={hechos} />
            {marcas.map(m => (
              <li key={m.id}>
                <span>{deTipo.has(m.t) ? nombre(m.t) : t('scoring.ui.archivedTick')}{m.m && <small> · {m.m}</small>}</span>
                <span className="pt-tenue">{nombreSesion(m.s)} · {formato.hora(m.h)} · {nombreEvaluador(calculo, m.a, t)}</span>
                <button type="button" className="pt-boton" disabled={bloqueado} onClick={() => avisar(puntuador.quitarMarca(m.id))}>{t('scoring.ui.remove')}</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {automaticos.length > 0 && !bloqueado && sesion === datos.sesionActual && (
        <details>
          <summary>{t('scoring.ui.addAutomatic')}</summary>
          <p className="pt-ayuda">{t('scoring.ui.addAutomaticNote')}</p>
          <div className="pt-fila">
            {automaticos.map(tipo => <button key={tipo.id} type="button" className="pt-boton" onClick={() => avisar(puntuador.puntuarMarca(ficha.id, tipo.id))}>+ {nombre(tipo.id)}</button>)}
          </div>
        </details>
      )}
    </section>
  );
}

function NotasPuestas({ datos, ficha }) {
  const { t, calculo, formato, nombreSesion, yo } = datos;
  const puestas = ficha.criterios.flatMap(c => c.sesiones.map(x => ({ ...x, criterio: calculo.criterios.find(k => k.id === c.id) })));
  if (!puestas.length && !ficha.comentarios.length) return <p className="pt-ayuda">{t('scoring.ui.noScoresYet')}</p>;
  const oculta = (n, x) => {
    if (!calculo.ajustes.ciego || n.a === yo) return false;
    return !x.notas.some(suya => suya.a === yo);
  };
  return <>
    <ul className="pt-lista">
      {puestas.map((x) => {
        const algunaOculta = x.notas.some(n => oculta(n, x));
        return (
          <li key={x.criterio.id + x.s}>
            <span>{nombreElemento('criterios', x.criterio, t)}</span>
            <span className="pt-tenue">{nombreSesion(x.s)} · {x.notas.map(n => `${nombreEvaluador(calculo, n.a, t)}: ${oculta(n, x) ? t('scoring.ui.alreadyScored') : formato.numero(n.nota)}`).join(' · ')}
              {x.discrepancia && !algunaOculta && <b className="pt-atencion"> · {t('scoring.ui.discrepancy')}</b>}</span>
            <b>{algunaOculta ? '··' : formato.nota(x.nota)}</b>
          </li>
        );
      })}
    </ul>
    {ficha.comentarios.map(c => <ComentarioPuesto key={c.a + c.s} comentario={c} datos={datos} />)}
  </>;
}

// Una rúbrica que no puntúa el position paper lo añade de un toque: el suyo si estaba archivado o, si no, uno
// que pesa como la media de los demás.
function SinPositionPaper({ datos }) {
  const { t, calculo, puntuacion, puntuador, avisar } = datos;
  const anadir = () => {
    const pesos = calculo.criterios.map(c => c.p).filter(Boolean);
    const media = pesos.length ? Math.round(pesos.reduce((a, b) => a + b, 0) / pesos.length * 2) / 2 : 1;
    const archivado = puntuacion?.criterios.some(c => c.id === 'pp');
    avisar(puntuador.guardarElementoPuntuacion('criterios', 'pp', archivado ? { x: false } : { p: media || 0.5, u: true }));
  };
  return (
    <div className="pt-aviso">
      <p>{t('scoring.ui.noPositionPaper')}</p>
      <button type="button" className="pt-boton" onClick={anadir}><Plus size={14} aria-hidden="true" /> {t('scoring.ui.addPositionPaper')}</button>
    </div>
  );
}

// Todo lo de una delegación: poner notas en cualquier sesión y ver de dónde sale la nota final.
export default function FichaDelegacion({ datos, ficha, alCerrar, alAnterior, alSiguiente }) {
  const { t, session, calculo, puntuador, avisar, formato, nombreSesion, sesionActual, cerrada } = datos;
  const [sesion, setSesion] = useState(sesionActual);
  const dialogo = useDialog(true, alCerrar);
  const sala = useLiveRoomOptional();
  const orador = useMemo(() => calculateSpeakerScoreStats(reunirNotasOradores(sala?.notes, session.notasOradores), ficha.nombre), [sala?.notes, session.notasOradores, ficha.nombre]);
  const propuesta = Math.round((orador.average || 0) * 2) / 2;
  const nombre = ficha.nombre ?? t('scoring.removedDelegation');
  // Fuera del widget: su «transform» encerraría la ventana dentro de él.
  return createPortal(
    <div className="pt-fondo" onClick={(e) => { if (e.target === e.currentTarget) alCerrar(); }}>
      <div ref={dialogo} className="pt-ficha pt-raiz" role="dialog" aria-modal="true" aria-labelledby="pt-ficha-titulo" onMouseDown={sinFocoAlPulsar}>
        <header className="pt-panel-cabecera">
          {ficha.pais && <CountryFlag country={ficha.pais} size="sm" />}
          <h2 id="pt-ficha-titulo">{nombre}</h2>
          <button type="button" className="pt-icono" disabled={!alAnterior} onClick={alAnterior} aria-label={t('scoring.ui.previous')} title={t('scoring.ui.previous')}><ChevronLeft size={18} /></button>
          <button type="button" className="pt-icono" disabled={!alSiguiente} onClick={alSiguiente} aria-label={t('scoring.ui.following')} title={t('scoring.ui.following')}><ChevronRight size={18} /></button>
          <button type="button" className="pt-icono" onClick={alCerrar} aria-label={t('common.close')} title={t('common.close')}><X size={18} /></button>
        </header>
        <div className="pt-ficha-cuerpo">
          <div className="pt-resumen">
            <p className="pt-final">{formato.nota(ficha.final)}</p>
            <div>
              <p><b>{t('scoring.status.' + ficha.estado)}</b> · {t('scoring.ui.criteriaDone', { n: ficha.criteriosConNota, total: ficha.criteriosQuePesan })}</p>
              <p className="pt-tenue">{operacion({ ficha, ajustes: calculo.ajustes, formato, t })}</p>
              <p className="pt-tenue">{t('scoring.ui.operationNote')}</p>
            </div>
          </div>
          <div className="pt-ficha-columnas">
            <section>
              <div className="pt-seccion">
                <h3>{t('scoring.ui.myScores')}</h3>
                <select aria-label={t('scoring.export.session')} value={sesion} onChange={e => setSesion(Number(e.target.value))}>
                  {[0, ...calculo.sesiones].map(s => <option key={s} value={s}>{nombreSesion(s)}</option>)}
                </select>
              </div>
              {orador.count > 0 && (
                <div className="pt-aviso">
                  <p>{t('scoring.ui.speakerNotes', { average: formato.numero(orador.average), count: orador.count })}</p>
                  {ficha.pais && !cerrada && calculo.criterios.some(c => c.id === 'ora') && (
                    <button type="button" className="pt-boton" onClick={() => avisar(puntuador.puntuarNota(ficha.id, sesion, 'ora', propuesta))}>
                      {t('scoring.ui.useInOratory', { value: formato.numero(propuesta), name: nombreElemento('criterios', calculo.criterios.find(c => c.id === 'ora'), t) })}
                    </button>
                  )}
                </div>
              )}
              <Rubrica datos={datos} ficha={ficha} sesion={sesion} />
              {!cerrada && ficha.pais && !calculo.criterios.some(c => c.id === 'pp') && <SinPositionPaper datos={datos} />}
            </section>
            <div>
              <section>
                <h3>{t('scoring.export.rubric')} <span className="pt-tenue">{formato.nota(ficha.rubrica)}</span></h3>
                <NotasPuestas datos={datos} ficha={ficha} />
              </section>
              <Participacion datos={datos} ficha={ficha} sesion={sesion} />
            </div>
          </div>
        </div>
      </div>
    </div>, document.body);
}
