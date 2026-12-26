import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, GripVertical, Trash2 } from 'lucide-react';
import CountryFlag from '../common/CountryFlag';
import TurnRequestsInline from '../live/TurnRequestsInline';

// Una cola de oradores (lista general o caucus) para la Mesa: las peticiones pendientes de entrar en ella,
// el orden y quitar. Se reordena arrastrando o con las flechas (teclado y táctil). Sin alMover, solo se lee.
// enTurno: si es la lista que se está usando; durante un caucus, quien va primero en la general espera.
export default function ColaOradores({ tipo, titulo, detalle, vacia, oradores, enTurno = true, alReordenar, alMover, alQuitar, textoQuitar }) {
  const { t } = useTranslation();
  const editable = Boolean(alMover);
  const [arrastrado, setArrastrado] = useState(null);
  const [encima, setEncima] = useState(null);
  const terminar = () => { setArrastrado(null); setEncima(null); };

  return (
    <section className="mesa-tarjeta" aria-label={titulo}>
      <h2 className="mesa-tarjeta-titulo">{titulo} <span>({oradores.length})</span></h2>
      {detalle && <p className="mesa-ayuda">{detalle}</p>}
      {editable && <TurnRequestsInline speechType={tipo} />}
      {!oradores.length ? <p className="mesa-ayuda">{vacia}</p> : (
        <ol className={`mesa-cola${editable ? '' : ' mesa-cola-fija'}`}>
          {oradores.map((orador, i) => (
            <li key={orador.id || i} draggable={editable}
              className={`${i === 0 && enTurno ? 'en-turno' : ''}${arrastrado === i ? ' arrastrada' : ''}${encima === i && arrastrado !== i ? ' encima' : ''}`}
              onDragStart={(e) => { e.dataTransfer.setData('text/plain', orador.nombre); e.dataTransfer.effectAllowed = 'move'; setArrastrado(i); }}
              onDragOver={(e) => { if (arrastrado !== null) { e.preventDefault(); setEncima(i); } }}
              onDrop={(e) => { e.preventDefault(); if (arrastrado !== null && arrastrado !== i) alReordenar(arrastrado, i); terminar(); }}
              onDragEnd={terminar}>
              {editable && <GripVertical size={14} className="mesa-asa" aria-hidden="true" />}
              <span className="mesa-puesto">{i + 1}</span>
              <CountryFlag bandera={orador.bandera} nombre={orador.nombre} size="sm" />
              <span className="mesa-nombre" title={orador.nombre}>{orador.nombre}</span>
              {i === 0 && enTurno && <small>{t('ui.speaking2')}</small>}
              {editable && <>
              <button type="button" disabled={i === 0} onClick={() => alMover(i, -1)} aria-label={t('mesaPrivada.moveUp', { name: orador.nombre })} title={t('mesaPrivada.moveUp', { name: orador.nombre })}><ChevronUp size={15} /></button>
              <button type="button" disabled={i === oradores.length - 1} onClick={() => alMover(i, 1)} aria-label={t('mesaPrivada.moveDown', { name: orador.nombre })} title={t('mesaPrivada.moveDown', { name: orador.nombre })}><ChevronDown size={15} /></button>
              <button type="button" onClick={() => alQuitar(orador.id || orador.nombre)} aria-label={`${textoQuitar}: ${orador.nombre}`} title={textoQuitar}><Trash2 size={14} /></button>
              </>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
