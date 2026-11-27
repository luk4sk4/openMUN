import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './SeleccionEnmienda.css';

export default function SeleccionEnmienda({ articulo, borrador, onChange }) {
  const { t } = useTranslation();
  const id = useId();
  const originalRef = useRef(null);
  const [faltaSeleccion, setFaltaSeleccion] = useState(false);
  const texto = articulo?.texto?.replace(/\r\n?/g, '\n') || '';
  const tipo = articulo ? borrador?.tipo : 'adicion';
  const rango = borrador?.rangoTexto;
  const seleccionVigente = !!rango && borrador.articuloId === articulo?.id && rango.texto === texto;

  useEffect(() => {
    if (seleccionVigente) originalRef.current?.setSelectionRange(rango.inicio, rango.fin);
  }, [rango, seleccionVigente]);

  function elegir(tipo) {
    const campo = originalRef.current;
    const inicio = campo.selectionStart;
    const fin = campo.selectionEnd;
    const fragmento = texto.slice(inicio, fin);
    if (tipo !== 'adicion' && !fragmento.trim()) {
      setFaltaSeleccion(true);
      campo.focus();
      return;
    }
    setFaltaSeleccion(false);
    if (seleccionVigente && rango.inicio === inicio && rango.fin === fin && borrador.tipo === tipo) return;
    onChange({
      articuloId: articulo.id,
      tipo,
      rangoTexto: { texto, inicio, fin },
      textoOriginal: fragmento,
      textoPropuesto: tipo === 'modificacion' ? fragmento : ''
    });
  }

  return (
    <div className="seleccion-enmienda">
      {articulo && (
        <>
          <label htmlFor={id}>{t('ui.amendmentOriginalClause')}</label>
          <small id={`${id}-ayuda`}>{t('ui.amendmentSelectionHelp')}</small>
          <textarea
            key={texto}
            id={id}
            ref={originalRef}
            readOnly
            value={texto}
            rows={6}
            aria-describedby={`${id}-ayuda`}
            onSelect={() => setFaltaSeleccion(false)}
          />
          <div className="seleccion-enmienda-acciones">
            <button type="button" aria-pressed={tipo === 'modificacion'} onClick={() => elegir('modificacion')}>
              {t('ui.amendmentReplaceSelection')}
            </button>
            <button type="button" aria-pressed={tipo === 'supresion'} onClick={() => elegir('supresion')}>
              {t('ui.amendmentDeleteSelection')}
            </button>
            <button type="button" aria-pressed={tipo === 'adicion'} onClick={() => elegir('adicion')}>
              {t('ui.amendmentInsertHere')}
            </button>
          </div>
          {faltaSeleccion && <small role="alert">{t('ui.amendmentSelectTextFirst')}</small>}
          {seleccionVigente && (
            <div aria-live="polite">
              <small>{t(tipo === 'adicion' ? 'ui.amendmentInsertionPoint' : 'ui.amendmentSelectedText')}</small>
              <div className="seleccion-enmienda-fragmento">
                {tipo === 'adicion'
                  ? <>{texto.slice(Math.max(0, rango.fin - 32), rango.fin)}<mark aria-label={t('ui.amendmentInsertionPoint')}>▏</mark>{texto.slice(rango.fin, rango.fin + 32)}</>
                  : borrador.textoOriginal}
              </div>
            </div>
          )}
        </>
      )}
      {rango && !seleccionVigente && <small role="alert">{t('ui.amendmentSelectionOutdated')}</small>}
      {tipo && tipo !== 'supresion' && (
        <>
          <label htmlFor={`${id}-propuesta`}>{t(tipo === 'adicion' ? 'ui.newTextToAdd' : 'ui.proposedNewWording')}</label>
          {articulo && tipo === 'adicion' && <small id={`${id}-espacios`}>{t('ui.amendmentInsertionSpacing')}</small>}
          <textarea
            id={`${id}-propuesta`}
            aria-describedby={articulo && tipo === 'adicion' ? `${id}-espacios` : undefined}
            rows={3}
            required
            value={articulo || !rango ? borrador?.textoPropuesto || '' : ''}
            onChange={e => onChange({ ...(articulo ? borrador : null), tipo, textoPropuesto: e.target.value })}
          />
        </>
      )}
    </div>
  );
}
