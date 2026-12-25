import React, { useEffect, useId, useRef, useState } from 'react';
import { BANDAS_PUNTUACION, LIMITES_PUNTUACION } from '../../../backend/luax/src/shared/puntuacion.mjs';
import { nombreElemento, nombreEvaluador } from '../../utils/puntuacion';
import { parteDe } from './usePuntuacion';

const NOTAS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const bandaDe = nota => BANDAS_PUNTUACION.findIndex(([, hasta]) => nota <= hasta);

// Un criterio: diez botones y medio punto. Tocar otra vez la nota puesta la quita.
function Criterio({ criterio, mia, otras, ciego, calculo, alPoner, desactivado, t, formato }) {
  const id = useId();
  const entera = mia === null ? null : Math.floor(mia);
  const nombre = nombreElemento('criterios', criterio, t);
  const poner = n => alPoner(n === mia ? null : n);
  // Tras tocar una nota, el foco se queda en su criterio: los números siguen siendo notas de él. Espacio es el
  // reloj, no otra vez el mismo botón, salvo que se haya llegado hasta aquí con el teclado.
  const grupo = useRef(null);
  const conPuntero = useRef(false);
  const alTocar = (e, hacer) => {
    hacer();
    if (!e.detail) return; // pulsado con el teclado
    conPuntero.current = true;
    const boton = e.currentTarget.getAttribute('role') ? e.currentTarget : grupo.current.querySelector('[aria-checked="true"]');
    boton?.focus({ preventScroll: true });
  };
  const alEspacio = (e) => {
    if (e.code !== 'Space' || !conPuntero.current) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'keydown' && !e.repeat && !document.querySelector('[aria-modal="true"]')) window.dispatchEvent(new CustomEvent('openmun_hotkey_toggle_timer'));
  };
  const medio = () => { if (mia !== null && mia < 10) alPoner(mia % 1 ? mia - 0.5 : mia + 0.5); };

  const alPulsar = (e) => {
    if (e.code === 'Space') return alEspacio(e);
    if (e.ctrlKey || e.metaKey || e.altKey || desactivado) return;
    const salto = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (salto) {
      conPuntero.current = false;
      const botones = [...e.currentTarget.querySelectorAll('[role="radio"]')];
      botones[(botones.indexOf(document.activeElement) + salto + 10) % 10].focus();
    } else if (/^\d$/.test(e.key)) {
      if (!e.repeat) alPoner(Number(e.key) || 10);
    } else if (e.key === 'Backspace' || e.key === 'Delete') alPoner(null);
    else if (e.key === ',' || e.key === '.') medio();
    else return;
    e.preventDefault();
    e.stopPropagation(); // en el panel, un número suelto es un tick
  };

  return (
    <div className="pt-criterio">
      <div className="pt-criterio-cabecera">
        <span id={id + 'n'} className="pt-criterio-nombre">{nombre}{criterio.u && <small> · {t('scoring.ui.onceOnly')}</small>}</span>
        <span className="pt-criterio-valor" aria-live="polite">
          {mia === null ? <span className="pt-tenue">{t('scoring.ui.noScore')}</span>
            : <><b>{formato.numero(mia)}</b> <span className="pt-tenue">{t('scoring.ui.band' + (bandaDe(Math.max(1, mia)) + 1))}</span></>}
        </span>
      </div>
      {criterio.d && <p id={id + 'd'} className="pt-ayuda">{criterio.d}</p>}
      <div className="pt-notas">
        <div ref={grupo} className="pt-notas-diez" role="radiogroup" aria-labelledby={id + 'n'} aria-describedby={criterio.d ? id + 'd' : undefined} onKeyDown={alPulsar} onKeyUp={alEspacio}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) conPuntero.current = false; }}>
          {NOTAS.map(n => (
            <button key={n} type="button" role="radio" aria-checked={entera === n} tabIndex={(entera || 1) === n ? 0 : -1}
              className="pt-nota" disabled={desactivado} onClick={e => alTocar(e, () => poner(n))}>{n}</button>
          ))}
        </div>
        <button type="button" className="pt-nota pt-medio" aria-pressed={Boolean(mia !== null && mia % 1)} aria-label={t('scoring.ui.halfPoint', { name: nombre })}
          title={t('scoring.ui.halfPoint', { name: nombre })} disabled={desactivado || mia === null || mia === 10} onClick={e => alTocar(e, medio)}>+½</button>
      </div>
      {otras.length > 0 && (
        <p className="pt-ayuda">
          {ciego && mia === null
            ? t('scoring.ui.othersScored', { names: otras.map(o => nombreEvaluador(calculo, o.a, t)).join(', ') })
            : otras.map(o => `${nombreEvaluador(calculo, o.a, t)}: ${formato.numero(o.nota)}`).join(' · ')}
          {!(ciego && mia === null) && mia !== null && otras.some(o => Math.abs(o.nota - mia) >= 2) && <b className="pt-atencion"> · {t('scoring.ui.discrepancy')}</b>}
        </p>
      )}
    </div>
  );
}

// El comentario se guarda al salir del campo, al cambiar de delegación o al cerrar.
function Comentario({ etiqueta, ayuda, guardado, alGuardar, alEscribir, desactivado }) {
  const id = useId();
  const [texto, setTexto] = useState(null); // null: lo guardado, sin tocar
  const pendiente = useRef(null);
  const guardar = () => {
    if (texto !== null && alGuardar(texto)) setTexto(null);
  };
  useEffect(() => {
    pendiente.current = texto !== null && texto.trim() !== guardado ? () => alGuardar(texto) : null;
  });
  useEffect(() => () => pendiente.current?.(), []);
  return (
    <div className="pt-campo">
      <label htmlFor={id}>{etiqueta}</label>
      <textarea id={id} rows={2} maxLength={LIMITES_PUNTUACION.comentario} value={texto ?? guardado} disabled={desactivado}
        placeholder={ayuda} onChange={(e) => { setTexto(e.target.value); alEscribir?.(); }} onBlur={guardar} />
    </div>
  );
}

// La hoja de quien puntúa desde aquí, para una delegación y una sesión. Debajo, lo que no es de ninguna sesión:
// los criterios de nota única, como el position paper, y el comentario general. Se guarda en la sesión 0.
// alPuntuar({ s, criterio, previa, nota }): se ha puesto o quitado una nota. listo(): si se puede tocar ya.
export default function Rubrica({ datos, ficha, sesion, alEscribir, alGuardar, alPuntuar, listo }) {
  const { t, calculo, puntuacion, puntuador, avisar, formato, yo, cerrada } = datos;
  const parte = parteDe(puntuacion, ficha.id, yo, sesion);
  const desactivado = Boolean(cerrada) || !ficha.pais;
  const unicos = calculo.criterios.filter(c => c.u);
  const porSesion = calculo.criterios.filter(c => !c.u);

  const criterioEn = (criterio, s) => {
    const notas = ficha.criterios.find(c => c.id === criterio.id)?.sesiones.find(x => x.s === s)?.notas || [];
    return (
      <Criterio key={criterio.id} criterio={criterio} calculo={calculo} ciego={calculo.ajustes.ciego} desactivado={desactivado} t={t} formato={formato}
        mia={notas.find(n => n.a === yo)?.nota ?? null} otras={notas.filter(n => n.a !== yo)}
        alPoner={(nota) => {
          if (listo && !listo()) return;
          const previa = notas.find(n => n.a === yo)?.nota ?? null;
          if (previa !== nota && avisar(puntuador.puntuarNota(ficha.id, s, criterio.id, nota))) alPuntuar?.({ s, criterio, previa, nota });
        }} />
    );
  };
  const comentarioEn = (s, etiqueta, ayuda) => (
    <Comentario key={`${ficha.id}|${s}|${yo}`} etiqueta={etiqueta} ayuda={ayuda} guardado={parteDe(puntuacion, ficha.id, yo, s)?.c || ''} desactivado={desactivado} alEscribir={alEscribir}
      alGuardar={(comentario) => {
        const guardado = avisar(puntuador.anotarHoja(ficha.id, s, { comentario }));
        if (guardado) alGuardar?.();
        return guardado;
      }} />
  );

  return (
    <div className="pt-rubrica">
      {!calculo.criterios.length && <p className="pt-ayuda">{t('scoring.ui.noCriteria')}</p>}
      {porSesion.map(criterio => criterioEn(criterio, sesion))}
      {sesion !== 0 && <>
        {comentarioEn(sesion, t('scoring.ui.sessionComment'), t('scoring.ui.commentHint'))}
        <label className="pt-casilla">
          <input type="checkbox" checked={Boolean(parte?.f)} disabled={desactivado}
            onChange={e => avisar(puntuador.anotarHoja(ficha.id, sesion, { ausente: e.target.checked }))} />
          <span>{t('scoring.ui.absent')}</span>
        </label>
      </>}
      <div className="pt-general" role="group" aria-label={t('scoring.ui.wholeCommittee')}>
        <h4>{t('scoring.ui.wholeCommittee')}</h4>
        {unicos.map(criterio => criterioEn(criterio, 0))}
        {comentarioEn(0, t('scoring.generalComment'), t('scoring.ui.generalCommentHint'))}
      </div>
    </div>
  );
}
