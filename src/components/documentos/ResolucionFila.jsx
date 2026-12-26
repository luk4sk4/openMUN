import React, { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, CheckCircle2, ChevronDown, ChevronRight, ScrollText } from 'lucide-react';
import CountryFlag from '../common/CountryFlag';
import { ayuda, botonSecundario, fila, mismaDelegacion, pastilla } from './estilos';

const botonAval = { ...botonSecundario, minHeight: '40px', padding: '0.4rem 0.85rem', fontSize: '0.8rem' };
const elegido = { border: '1px solid var(--accent-color)', background: 'var(--accent-soft)' };

// Un borrador (o la resolución aprobada) con las firmas que reúne. `minimo` son las que hacen falta
// para presentarlo; null cuando el servidor no lleva firmas. Con `sinPasarLista`, el mínimo automático
// aún no se sabe (nadie consta como presente) y ningún borrador se da por listo. Con `onAvalar`, la delegación `pais`
// patrocina, firma o retira: recibe 'patrocina', 'firma' o null y devuelve el mensaje de error, o null.
export default function ResolucionFila({ doc, pastillas, detalle, acciones, minimo = null, sinPasarLista = false, pais = null, onAvalar = null }) {
  const { t } = useTranslation();
  const [abierta, setAbierta] = useState(false);
  const [ocupada, setOcupada] = useState(false);
  const [error, setError] = useState(null);
  const firmar = useRef(null);
  const lista = useId();

  const avales = minimo === null ? null : doc.avales;
  const total = avales?.length || 0;
  const aprobada = doc.estado === 'aprobada';
  const listaParaPresentar = !aprobada && !sinPasarLista && total >= minimo;
  const propio = pais ? avales?.find(aval => mismaDelegacion(aval.pais, pais)) : null;

  // aria-disabled y no disabled: el foco del teclado se queda en el botón mientras responde el servidor.
  const avalar = async (tipo) => {
    if (ocupada || (propio?.tipo ?? null) === tipo) return;
    setOcupada(true);
    setError(await onAvalar(tipo));
    setOcupada(false);
    if (tipo === null) firmar.current?.focus(); // «Retirar» acaba de desaparecer
  };

  const grupo = (tipo, titulo) => {
    const suyos = avales.filter(aval => aval.tipo === tipo);
    return (
      <div style={{ flex: '1 1 180px', minWidth: 0 }}>
        <h4 style={{ margin: '0 0 0.35rem', fontSize: '0.76rem', fontWeight: '700' }}>{titulo}</h4>
        {suyos.length === 0 ? <p style={ayuda}>{t('documents.endorsements.nobody')}</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
            {suyos.map(aval => (
              <li key={aval.pais} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', minWidth: 0 }}>
                <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}><CountryFlag nombre={aval.pais} size="xs" /></span>
                <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{aval.pais}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div role="group" aria-label={doc.titulo || doc.nombre} style={{ ...fila, flexDirection: 'column', flexWrap: 'nowrap', alignItems: 'stretch' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', minWidth: 0 }}>
        <ScrollText size={16} aria-hidden="true" style={{ color: 'var(--muted-text)', flexShrink: 0 }} />
        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: '700', fontSize: '0.84rem', overflowWrap: 'anywhere' }}>{doc.titulo || doc.nombre}</span>
            {pastillas}
            {avales && listaParaPresentar && (
              <span style={{ ...pastilla, backgroundColor: 'var(--success-soft)', color: 'var(--success-color)' }}>
                <CheckCircle2 size={12} aria-hidden="true" /> {t('documents.endorsements.ready')}
              </span>
            )}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--muted-text)', overflowWrap: 'anywhere' }}>
            {(doc.pais || t('documents.resolutions.byChair'))} · {detalle}
          </div>
        </div>
        {acciones}
      </div>

      {avales && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', borderTop: '1px solid var(--subborder-color)', paddingTop: '0.55rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button type="button" aria-expanded={abierta} aria-controls={lista} onClick={() => setAbierta(!abierta)}
              style={{ ...botonSecundario, border: 'none', minHeight: '40px', padding: '0.2rem 0.3rem 0.2rem 0', fontSize: '0.8rem', fontVariantNumeric: 'tabular-nums' }}>
              {abierta ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
              {aprobada ? t('documents.endorsements.total', { count: total }) : total > minimo ? t('documents.endorsements.overMinimum', { v0: minimo, count: total })
                : t('documents.endorsements.progress', { v0: total, count: minimo })}
            </button>
            {!aprobada && (
              <div aria-hidden="true" style={{ flex: '1 1 90px', maxWidth: '220px', height: '6px', borderRadius: '100px', backgroundColor: 'var(--border-color)', overflow: 'hidden' }}>
                <div style={{ width: `${Math.min(100, (total / minimo) * 100)}%`, height: '100%', borderRadius: 'inherit',
                  backgroundColor: listaParaPresentar ? 'var(--success-color)' : 'var(--accent-color)' }} />
              </div>
            )}
          </div>

          <div id={lista} hidden={!abierta}>
            <div style={{ display: 'flex', gap: '0.9rem', flexWrap: 'wrap' }}>
              {grupo('patrocina', t('documents.endorsements.sponsors'))}
              {grupo('firma', t('documents.endorsements.signatories'))}
            </div>
          </div>

          {onAvalar && !aprobada && (propio?.autor ? <p style={ayuda}>{t('documents.endorsements.author')}</p> : (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {[['patrocina', t('documents.endorsements.sponsor')], ['firma', t('documents.endorsements.sign')]].map(([tipo, texto]) => (
                <button key={tipo} ref={tipo === 'firma' ? firmar : undefined} type="button" aria-pressed={propio?.tipo === tipo} aria-disabled={ocupada}
                  onClick={() => avalar(tipo)} style={{ ...botonAval, ...(propio?.tipo === tipo && elegido) }}>
                  {propio?.tipo === tipo && <Check size={14} aria-hidden="true" />} {texto}
                </button>
              ))}
              {propio && (
                <button type="button" aria-disabled={ocupada} onClick={() => avalar(null)} style={{ ...botonAval, border: '1px solid transparent' }}>
                  {t('documents.endorsements.withdraw')}
                </button>
              )}
            </div>
          ))}
          {error && <p role="alert" style={{ ...ayuda, color: 'var(--danger-color)' }}>{error}</p>}
        </div>
      )}
    </div>
  );
}
