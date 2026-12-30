import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react';
import { LIMITES_PUNTUACION, PLANTILLAS_PUNTUACION, puntuacionInicial } from '../../../backend/luax/src/shared/puntuacion.mjs';
import { useConfirm } from '../../context/ConfirmContext';
import { useToast } from '../../context/ToastContext';
import { criteriosParaCompartir, leerCriterios } from '../../utils/puntuacionExport';
import { guardarArchivo, nombreDeArchivo } from '../../utils/guardarArchivo';
import { nombreElemento } from '../../utils/puntuacion';

// Un campo que se guarda al salir o con Intro: un cambio por campo, no uno por letra. Si no vale, vuelve.
function Campo({ etiqueta, valor, alGuardar, numero, oculta, ...props }) {
  const [texto, setTexto] = useState(null);
  const guardar = () => {
    if (texto === null) return;
    const nuevo = numero ? (texto.trim() === '' ? NaN : Number(texto.replace(',', '.'))) : texto.trim();
    if (nuevo !== valor) alGuardar(nuevo);
    setTexto(null);
  };
  return (
    <label className="pt-campo">
      <span className={oculta ? 'pt-solo-lector' : undefined}>{etiqueta}</span>
      <input {...props} type={numero ? 'number' : 'text'} value={texto ?? valor} autoComplete="off" onChange={e => setTexto(e.target.value)} onBlur={guardar}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); guardar(); } else if (e.key === 'Escape' && texto !== null) { e.stopPropagation(); setTexto(null); } }} />
    </label>
  );
}

function Lista({ datos, lista, items, children, titulo, ayuda, aviso, nuevoTexto }) {
  const { t, puntuador, avisar, cerrada } = datos;
  const raiz = useRef(null);
  const foco = useRef(null);
  const activos = items.filter(i => !i.x);
  const archivados = items.filter(i => i.x);
  const guardar = (id, cambios, antesDe) => avisar(puntuador.guardarElementoPuntuacion(lista, id, cambios, antesDe));
  const mover = (i, paso) => {
    const id = activos[i].id;
    foco.current = [id, paso];
    guardar(id, {}, paso < 0 ? activos[i - 1].id : activos[i + 2]?.id ?? null);
  };
  // La fila cambia de sitio y el navegador suelta el foco: vuelve a su botón, para seguir moviéndola.
  useEffect(() => {
    if (!foco.current) return;
    const [id, paso] = foco.current;
    foco.current = null;
    const botones = [paso, -paso].map(p => raiz.current?.querySelector(`[data-mover="${id}:${p}"]`));
    botones.find(b => b && !b.disabled)?.focus();
  }, [items]);
  return (
    <section ref={raiz}>
      <h3>{titulo}</h3>
      {ayuda && <p className="pt-ayuda">{ayuda}</p>}
      {aviso && <p className="pt-aviso" role="status">{aviso}</p>}
      <ul className="pt-editor">
        {activos.map((item, i) => {
          const nombre = nombreElemento(lista, item, t);
          return (
            <li key={item.id} data-elemento={item.id}>
              <div className="pt-mover">
                <button type="button" className="pt-icono" data-mover={`${item.id}:-1`} disabled={Boolean(cerrada) || i === 0} aria-label={t('scoring.ui.moveUp', { name: nombre })} onClick={() => mover(i, -1)}><ArrowUp size={14} /></button>
                <button type="button" className="pt-icono" data-mover={`${item.id}:1`} disabled={Boolean(cerrada) || i === activos.length - 1} aria-label={t('scoring.ui.moveDown', { name: nombre })} onClick={() => mover(i, 1)}><ArrowDown size={14} /></button>
              </div>
              <div className="pt-editor-campos">{children(item, cambios => guardar(item.id, cambios), nombre)}</div>
              <button type="button" className="pt-boton" disabled={Boolean(cerrada)} aria-label={t('scoring.ui.archiveNamed', { name: nombre })} onClick={() => guardar(item.id, { x: true })}>{t('scoring.ui.archive')}</button>
            </li>
          );
        })}
      </ul>
      <div className="pt-fila">
        <button type="button" className="pt-boton" disabled={Boolean(cerrada)} onClick={() => guardar(null, { n: nuevoTexto })}><Plus size={14} aria-hidden="true" /> {t('common.add')}</button>
      </div>
      {archivados.length > 0 && (
        <details>
          <summary>{t('scoring.ui.archived', { count: archivados.length })}</summary>
          <div className="pt-fila">
            {archivados.map(item => <button key={item.id} type="button" className="pt-boton" disabled={Boolean(cerrada)} onClick={() => guardar(item.id, { x: false })}>{t('scoring.ui.recover', { name: nombreElemento(lista, item, t) })}</button>)}
          </div>
        </details>
      )}
    </section>
  );
}

function Ajustes({ datos }) {
  const { t, calculo, puntuador, avisar, cerrada } = datos;
  const { pesoRubrica, objetivo, ciego } = calculo.ajustes;
  const [peso, setPeso] = useState(null); // mientras se arrastra
  const id = useId();
  const guardarPeso = () => {
    if (peso !== null && peso !== pesoRubrica) avisar(puntuador.ajustarPuntuacion({ pesoRubrica: peso }));
    setPeso(null);
  };
  const visto = peso ?? pesoRubrica;
  return (
    <section>
      <h3>{t('scoring.ui.howItCounts')}</h3>
      <div className="pt-campo">
        <label htmlFor={id}>{t('scoring.ui.balance', { rubric: visto, participation: 100 - visto })}</label>
        <input id={id} type="range" min={0} max={100} step={5} value={visto} disabled={Boolean(cerrada)} aria-valuetext={t('scoring.ui.balance', { rubric: visto, participation: 100 - visto })}
          onChange={e => setPeso(Number(e.target.value))} onPointerUp={guardarPeso} onKeyUp={guardarPeso} onBlur={guardarPeso} />
      </div>
      <Campo numero etiqueta={t('scoring.export.target')} valor={objetivo} min={1} max={50} step={0.5} disabled={Boolean(cerrada)} alGuardar={n => avisar(puntuador.ajustarPuntuacion({ objetivo: n }))} />
      <label className="pt-casilla">
        <input type="checkbox" checked={ciego} disabled={Boolean(cerrada)} onChange={e => avisar(puntuador.ajustarPuntuacion({ ciego: e.target.checked }))} />
        <span>{t('scoring.ui.blind')}</span>
      </label>
    </section>
  );
}

export default function CriteriosTicks({ datos }) {
  const { t, session, puntuacion, puntuador, avisar, calculo, cerrada, formato } = datos;
  const confirm = useConfirm();
  const { addToast } = useToast();
  const [plantilla, setPlantilla] = useState('general');
  const archivo = useRef(null);
  const p = puntuacion || puntuacionInicial();
  const sumaPesos = calculo.criterios.reduce((total, c) => total + c.p, 0);
  const campos = { disabled: Boolean(cerrada), maxLength: LIMITES_PUNTUACION.nombre };

  // Antes de aplicar una rúbrica se dice qué entra y qué se archiva.
  const aplicar = async (nueva, titulo) => {
    const nombres = ids => ids.map(c => nombreElemento('criterios', c, t)).join(', ') || '—';
    const ok = await confirm({
      title: titulo, confirmText: t('common.apply'), cancelText: t('common.cancel'),
      message: `${t('scoring.ui.templateIn', { names: nombres(nueva.criterios.map(c => ({ ...p.criterios.find(x => x.id === c.id), ...c }))) })} ${t('scoring.ui.templateOut', { names: nombres(calculo.criterios.filter(c => !nueva.criterios.some(x => x.id === c.id))) })}`,
      submessage: t('scoring.ui.templateNote')
    });
    if (ok && avisar(puntuador.aplicarPlantillaPuntuacion(nueva))) addToast({ type: 'success', title: titulo, message: t('scoring.ui.templateDone') });
  };
  const cargar = async (e) => {
    const [elegido] = e.target.files;
    e.target.value = '';
    if (!elegido) return;
    const leida = leerCriterios(await elegido.text());
    if (leida) await aplicar(leida, t('scoring.ui.loadCriteria'));
    else addToast({ type: 'error', title: t('scoring.ui.loadCriteria'), message: t('scoring.ui.notCriteria') });
  };

  return (
    <div className="pt-dos">
      <div>
        <Lista datos={datos} lista="criterios" items={p.criterios} titulo={t('scoring.ui.criteriaTitle')} ayuda={t('scoring.ui.criteriaNote')} nuevoTexto={t('scoring.ui.newCriterion')} aviso={calculo.sinPesos && t('scoring.ui.noWeights')}>
          {(c, guardar, nombre) => <>
            <Campo {...campos} etiqueta={t('scoring.ui.nameOf', { name: nombre })} oculta valor={nombre} alGuardar={n => guardar({ n: n || null })} />
            <Campo {...campos} numero etiqueta={t('scoring.export.weightColumn')} valor={c.p} min={0} max={100} step={0.5} alGuardar={n => guardar({ p: n })} />
            <span className="pt-porcentaje">{sumaPesos ? formato.numero(Math.round(c.p / sumaPesos * 1000) / 10) : 0} %</span>
            <details>
              <summary>{t('scoring.ui.more')}</summary>
              <Campo disabled={Boolean(cerrada)} maxLength={LIMITES_PUNTUACION.descripcion} etiqueta={t('scoring.export.description')} valor={c.d || ''} alGuardar={d => guardar({ d: d || null })} />
              <label className="pt-casilla"><input type="checkbox" checked={Boolean(c.u)} disabled={Boolean(cerrada)} onChange={e => guardar({ u: e.target.checked })} /><span>{t('scoring.ui.onceOnlyLong')}</span></label>
            </details>
          </>}
        </Lista>
        <section>
          <h3>{t('scoring.ui.templatesTitle')}</h3>
          <div className="pt-fila">
            <select aria-label={t('scoring.ui.templatesTitle')} value={plantilla} disabled={Boolean(cerrada)} onChange={e => setPlantilla(e.target.value)}>
              {Object.keys(PLANTILLAS_PUNTUACION).map(id => <option key={id} value={id}>{t('scoring.templates.' + id)}</option>)}
            </select>
            <button type="button" className="pt-boton" disabled={Boolean(cerrada)} onClick={() => aplicar({ criterios: PLANTILLAS_PUNTUACION[plantilla] }, t('scoring.ui.applyTemplate', { name: t('scoring.templates.' + plantilla) }))}>{t('common.apply')}</button>
          </div>
          <p className="pt-ayuda">{t('scoring.ui.shareNote')}</p>
          <div className="pt-fila">
            <button type="button" className="pt-boton" onClick={() => guardarArchivo(JSON.stringify(criteriosParaCompartir(calculo), null, 2), nombreDeArchivo(t('scoring.export.criteria'), session.nombreComite, 'json'), 'application/json')}>{t('scoring.ui.downloadCriteria')}</button>
            <button type="button" className="pt-boton" disabled={Boolean(cerrada)} onClick={() => archivo.current.click()}>{t('scoring.ui.loadCriteria')}</button>
            <input ref={archivo} type="file" accept=".json" hidden onChange={cargar} />
          </div>
        </section>
        <Ajustes datos={datos} />
      </div>
      <div>
        <Lista datos={datos} lista="tipos" items={p.tipos} titulo={t('scoring.ui.ticksTitle')} ayuda={t('scoring.ui.ticksNote')} nuevoTexto={t('scoring.ui.newTick')}>
          {(tipo, guardar, nombre) => <>
            <Campo {...campos} etiqueta={t('scoring.ui.nameOf', { name: nombre })} oculta valor={nombre} alGuardar={n => guardar({ n: n || null })} />
            <Campo {...campos} numero etiqueta={t('scoring.export.points')} valor={tipo.p} min={-10} max={10} step={0.5} alGuardar={n => guardar({ p: n })} />
            <Campo {...campos} numero etiqueta={t('scoring.ui.cap')} valor={tipo.tope} min={0} max={100} step={1} alGuardar={n => guardar({ tope: n })} />
            {tipo.auto && <small className="pt-tenue">{t('scoring.ui.countsAlone')}</small>}
          </>}
        </Lista>
        <Lista datos={datos} lista="premios" items={p.premios} titulo={t('scoring.ui.awardsTitle')} ayuda={t('scoring.ui.awardsConfigNote')} nuevoTexto={t('scoring.ui.newAward')}>
          {(premio, guardar, nombre) => <>
            <Campo {...campos} etiqueta={t('scoring.ui.nameOf', { name: nombre })} oculta valor={nombre} alGuardar={n => guardar({ n: n || null })} />
            <label className="pt-campo"><span>{t('scoring.ui.sortedBy')}</span>
              <select value={premio.c || ''} disabled={Boolean(cerrada)} onChange={e => guardar({ c: e.target.value || null })}>
                <option value="">{t('scoring.export.final')}</option>
                {calculo.criterios.map(c => <option key={c.id} value={c.id}>{nombreElemento('criterios', c, t)}</option>)}
              </select>
            </label>
          </>}
        </Lista>
      </div>
    </div>
  );
}
