import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, Loader2 } from 'lucide-react';
import { ACEPTA_DOCUMENTOS, tamanoLegible } from '../../services/documentos';

// Un botón que abre el selector de archivos. descripcion: lo que lee un lector de pantalla cuando la
// etiqueta se repite en cada fila.
export function BotonArchivo({ etiqueta, descripcion, ocupado = false, deshabilitado = false, onArchivo, estilo }) {
  const { t } = useTranslation();
  const entrada = useRef(null);
  // Lo que se pidió al pulsar: con el selector abierto la pantalla puede cambiar por detrás.
  const alElegir = useRef(null);
  return (
    <>
      <input ref={entrada} type="file" accept={ACEPTA_DOCUMENTOS} style={{ display: 'none' }}
        onChange={(e) => { const archivo = e.target.files?.[0]; if (archivo) (alElegir.current || onArchivo)(archivo); e.target.value = ''; }} />
      <button type="button" disabled={ocupado || deshabilitado} onClick={() => { alElegir.current = onArchivo; entrada.current?.click(); }} aria-label={descripcion} style={estilo}>
        {ocupado ? <Loader2 size={14} aria-hidden="true" style={{ animation: 'spin 1s linear infinite' }} /> : <Upload size={14} aria-hidden="true" />}
        {ocupado ? t('documents.uploading') : etiqueta}
      </button>
    </>
  );
}

// Zona para soltar un archivo o elegirlo con el botón (teclado y móvil usan el botón).
// Un solo archivo; la comprobación de tipo y tamaño la hace quien la usa.
export default function ZonaArchivo({ etiqueta, ayuda, limite, ocupado = false, deshabilitada = false, onArchivo, compacta = false }) {
  const { t } = useTranslation();
  const [encima, setEncima] = useState(false);

  const recibir = (lista) => {
    const archivo = lista?.[0];
    if (archivo && !ocupado && !deshabilitada) onArchivo(archivo);
  };

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); if (!deshabilitada) setEncima(true); }}
      onDragLeave={() => setEncima(false)}
      onDrop={(e) => { e.preventDefault(); setEncima(false); recibir(e.dataTransfer?.files); }}
      style={{
        border: `1px dashed ${encima ? 'var(--accent-color)' : 'var(--border-color)'}`,
        backgroundColor: encima ? 'var(--accent-soft)' : 'var(--card-header-bg)',
        borderRadius: 'var(--border-radius, 6px)',
        padding: compacta ? '0.6rem 0.75rem' : '0.9rem 1rem',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        flexWrap: 'wrap',
        opacity: deshabilitada ? 0.6 : 1
      }}
    >
      <BotonArchivo etiqueta={etiqueta} ocupado={ocupado} deshabilitado={deshabilitada} onArchivo={archivo => recibir([archivo])} estilo={{
        display: 'inline-flex', alignItems: 'center', gap: '0.4rem', backgroundColor: 'var(--btn-bg)', color: 'var(--btn-text)', border: 'none',
        borderRadius: 'var(--border-radius, 6px)', padding: '0.45rem 0.85rem', fontWeight: '700', fontSize: '0.8rem',
        cursor: ocupado ? 'wait' : (deshabilitada ? 'not-allowed' : 'pointer'), flexShrink: 0
      }} />
      <span style={{ fontSize: '0.75rem', color: 'var(--muted-text)', lineHeight: 1.45, flex: '1 1 200px', minWidth: 0 }}>
        {ayuda || t('documents.dropHelp', { v0: tamanoLegible(limite) })}
      </span>
    </div>
  );
}
