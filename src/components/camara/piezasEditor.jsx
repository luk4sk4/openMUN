import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';

// Lo que comparten el editor de la cámara y el de los formatos de debate.
export function Orden({ tx, nombre, i, n, onMover, onQuitar, fijo = false }) {
  return (
    <div className="editor-orden">
      <button type="button" disabled={i === 0} onClick={() => onMover(i, -1)} aria-label={`${tx('subir')}: ${nombre}`} title={tx('subir')}><ArrowUp size={15} aria-hidden="true" /></button>
      <button type="button" disabled={i === n - 1} onClick={() => onMover(i, 1)} aria-label={`${tx('bajar')}: ${nombre}`} title={tx('bajar')}><ArrowDown size={15} aria-hidden="true" /></button>
      <button type="button" disabled={fijo} onClick={onQuitar} aria-label={`${tx('quitar')}: ${nombre}`} title={tx('quitar')}><Trash2 size={15} aria-hidden="true" /></button>
    </div>
  );
}

export const Campo = ({ etiqueta, ancho, children }) => <label className="editor-campo" data-ancho={ancho}><span>{etiqueta}</span>{children}</label>;
