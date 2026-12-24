import React, { useState } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import i18n from '../../languages/index.js';
import { useDialog } from '../../hooks/useDialog';
import { guardarArchivo, nombreDeArchivo } from '../../utils/guardarArchivo';
import { puntuacionCSV, puntuacionExcel } from '../../utils/puntuacionExport';

export default function Exportar({ datos, alCerrar }) {
  const { t, session, calculo } = datos;
  const [nombres, setNombres] = useState(true);
  const [soloComentarios, setSoloComentarios] = useState(false);
  const [estado, setEstado] = useState(null); // null, el formato que se está haciendo, o 'error'
  const dialogo = useDialog(true, alCerrar);
  const opciones = { t, nombres, soloComentarios };
  const archivo = extension => nombreDeArchivo(soloComentarios ? t('scoring.export.comments') : t('scoring.ui.title'), session.nombreComite, extension);
  const FORMATOS = {
    PDF: async () => (await import('../../utils/puntuacionPdf')).puntuacionPDF(calculo, { ...opciones, comite: session.nombreComite, idioma: i18n.resolvedLanguage }).then(pdf => guardarArchivo(pdf, archivo('pdf'), 'application/pdf')),
    Excel: async () => guardarArchivo(await puntuacionExcel(calculo, opciones), archivo('xlsx'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    CSV: async () => guardarArchivo(puntuacionCSV(calculo, opciones), archivo('csv'), 'text/csv;charset=utf-8')
  };
  const exportar = async (formato) => {
    setEstado(formato);
    try {
      await FORMATOS[formato]();
      alCerrar();
    } catch (error) {
      console.error('No se ha podido exportar la puntuación:', error);
      setEstado('error');
    }
  };
  // Fuera del widget: su «transform» encerraría la ventana dentro de él.
  return createPortal(
    <div className="pt-fondo" onClick={(e) => { if (e.target === e.currentTarget) alCerrar(); }}>
      <div ref={dialogo} className="pt-dialogo pt-raiz" role="dialog" aria-modal="true" aria-labelledby="pt-exportar">
        <header className="pt-panel-cabecera">
          <h2 id="pt-exportar">{t('scoring.ui.exportTitle')}</h2>
          <button type="button" className="pt-icono" onClick={alCerrar} aria-label={t('common.close')} title={t('common.close')}><X size={18} /></button>
        </header>
        <fieldset>
          <legend>{t('scoring.ui.exportWhat')}</legend>
          <label className="pt-casilla"><input type="radio" name="pt-que" checked={!soloComentarios} onChange={() => setSoloComentarios(false)} /><span>{t('scoring.ui.exportAll')}</span></label>
          <label className="pt-casilla"><input type="radio" name="pt-que" checked={soloComentarios} onChange={() => setSoloComentarios(true)} /><span>{t('scoring.ui.exportComments')}</span></label>
        </fieldset>
        {!soloComentarios && <label className="pt-casilla"><input type="checkbox" checked={nombres} onChange={e => setNombres(e.target.checked)} /><span>{t('scoring.ui.exportNames')}</span></label>}
        <p className="pt-ayuda">{soloComentarios ? t('scoring.ui.exportCommentsNote') : t('scoring.ui.confidentialNote')}</p>
        {estado === 'error' && <p className="pt-error" role="alert">{t('scoring.ui.exportError')}</p>}
        <div className="pt-fila">
          {Object.keys(FORMATOS).map(formato => (
            <button key={formato} type="button" className={`pt-boton${formato === 'PDF' ? ' pt-principal' : ''}`} disabled={Boolean(estado) && estado !== 'error'} onClick={() => exportar(formato)}>
              {estado === formato ? t('common.loading') : formato}
            </button>
          ))}
        </div>
      </div>
    </div>, document.body);
}
