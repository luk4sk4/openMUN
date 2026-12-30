import React from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { useDialog } from '../../hooks/useDialog';
import './live.css';

// La ventana con la que una delegación escribe algo para la Mesa (una moción, un punto) y lo envía.
// falta: lo que queda por rellenar, dicho junto al botón apagado. onEnviar devuelve si se envió.
export default function VentanaPeticion({ abierta, onCerrar, titulo, icon: Icon, enviar, falta, onEnviar, children }) {
  const { t } = useTranslation();
  const ref = useDialog(abierta, onCerrar);
  if (!abierta) return null;
  const alEnviar = async e => {
    e.preventDefault();
    if (!falta && await onEnviar()) onCerrar();
  };
  return (
    <div className="live-dialog-backdrop">
      <form ref={ref} role="dialog" aria-modal="true" aria-label={titulo} className="openmun-modal-box live-dialog" onSubmit={alEnviar}>
        <header>
          <h2 className="live-section-title"><Icon size={18} aria-hidden="true" />{titulo}</h2>
          <button type="button" className="live-btn live-dialog-close" onClick={onCerrar} aria-label={t('common.close')} title={t('common.close')}><X size={16} aria-hidden="true" /></button>
        </header>
        {children}
        <footer>
          {falta && <p className="live-help" role="status">{falta}</p>}
          <button type="button" className="live-btn" onClick={onCerrar}>{t('common.cancel')}</button>
          <button type="submit" className="live-btn live-btn-primary" disabled={Boolean(falta)}>{enviar}</button>
        </footer>
      </form>
    </div>
  );
}
