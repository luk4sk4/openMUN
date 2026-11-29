import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { FolderOpen, X } from 'lucide-react';
import DocumentosComite from './DocumentosComite';

// Ventana de documentos del comité para la Mesa (desde las herramientas del panel).
export default function DocumentosModal({ isOpen, onClose, comiteId, conferenciaId, rol = 'chair', paises = [], onAbrirEnControlador = null, documentoEnControlador = null }) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!isOpen) return undefined;
    const alPulsar = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', alPulsar);
    return () => window.removeEventListener('keydown', alPulsar);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="presentation"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 0, 0, 0.7)', zIndex: 99999,
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="documentos-modal-titulo"
        className="openmun-mobile-work-dialog"
        style={{
          backgroundColor: 'var(--bg-color)', border: '1px solid var(--border-color)', borderRadius: 'var(--border-radius, 6px)',
          width: '900px', maxWidth: '96vw', maxHeight: '90vh', display: 'flex', flexDirection: 'column', overflow: 'hidden'
        }}
      >
        <header style={{
          display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.9rem 1.1rem',
          borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--panel-color)'
        }}>
          <FolderOpen size={20} aria-hidden="true" style={{ color: 'var(--accent-color)', flexShrink: 0 }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="documentos-modal-titulo" style={{ margin: 0, fontSize: '1.05rem', fontWeight: '700' }}>{t('documents.modalTitle')}</h2>
            <p style={{ margin: 0, fontSize: '0.76rem', color: 'var(--muted-text)' }}>{t('documents.modalSubtitle')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('common.close', 'Cerrar')}
            style={{ background: 'transparent', border: 'none', color: 'var(--text-color)', cursor: 'pointer', padding: '0.3rem' }}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div style={{ padding: '1rem 1.1rem', overflowY: 'auto' }}>
          <DocumentosComite comiteId={comiteId} conferenciaId={conferenciaId} rol={rol} paises={paises}
            onAbrirEnControlador={onAbrirEnControlador} documentoEnControlador={documentoEnControlador} />
        </div>
      </div>
    </div>
  );
}
