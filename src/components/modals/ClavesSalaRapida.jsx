import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Key, Copy, Check, ExternalLink, Gavel, Landmark } from 'lucide-react';

const etiqueta = { fontSize: '0.72rem', fontWeight: '700', color: 'var(--muted-text)', textTransform: 'uppercase', letterSpacing: '0.04em' };
const valor = {
  fontFamily: 'monospace',
  fontSize: '1.05rem',
  fontWeight: '800',
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: '0.06em',
  color: 'var(--text-color)',
  overflowWrap: 'anywhere'
};
const botonCopiar = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '30px',
  height: '30px',
  flexShrink: 0,
  background: 'transparent',
  border: '1px solid var(--border-color)',
  borderRadius: 'var(--border-radius, 6px)',
  color: 'var(--text-color)',
  cursor: 'pointer'
};
const tarjeta = {
  backgroundColor: 'var(--bg-color)',
  border: '1px solid var(--subborder-color)',
  borderRadius: 'var(--border-radius, 6px)',
  padding: '0.85rem 1rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.5rem',
  minWidth: 0
};
const ayuda = { margin: 0, fontSize: '0.75rem', color: 'var(--muted-text)', lineHeight: 1.45 };

// Claves de una sala rápida (un comité abierto sin conferencia): el PIN de Mesa, para que entren
// otras Mesas y para volver a entrar cuando caduca la sesión, y el código y PIN de organización,
// para abrir el panel de la conferencia. Solo el navegador que creó la sala las conoce.
export default function ClavesSalaRapida({ info, onAbrirOrganizacion }) {
  const { t } = useTranslation();
  const [copiada, setCopiada] = useState(null);

  const copiar = async (clave, texto) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiada(clave);
      setTimeout(() => setCopiada(actual => (actual === clave ? null : actual)), 1800);
    } catch { /* sin portapapeles: el valor sigue a la vista */ }
  };

  const fila = (clave, nombre, texto) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
      {nombre && <span style={{ ...etiqueta, minWidth: '3.5rem' }}>{nombre}</span>}
      <span style={{ ...valor, flex: 1 }}>{texto}</span>
      <button type="button" onClick={() => copiar(clave, texto)} style={botonCopiar}
        aria-label={`${t('liveSession.copyValue')}: ${nombre || t('liveSession.chairPinLabel')}`} title={t('liveSession.copyValue')}>
        {copiada === clave ? <Check size={14} style={{ color: 'var(--success-color)' }} /> : <Copy size={14} />}
      </button>
    </div>
  );

  return (
    <section aria-labelledby="claves-sala-rapida" style={{
      backgroundColor: 'var(--card-header-bg)',
      border: '1px solid var(--subborder-color)',
      borderRadius: 'var(--border-radius, 6px)',
      padding: '1rem 1.25rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.75rem'
    }}>
      <div>
        <h3 id="claves-sala-rapida" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.95rem', fontWeight: '650' }}>
          <Key size={17} style={{ color: 'var(--accent-color)' }} /> {t('liveSession.quickRoomTitle')}
        </h3>
        <p style={{ ...ayuda, marginTop: '0.3rem' }}>{t('liveSession.quickRoomIntro')}</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
        <div style={tarjeta}>
          <span style={{ ...etiqueta, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Gavel size={14} /> {t('liveSession.chairPinLabel')}
          </span>
          {fila('mesa', '', info.chairPin)}
          <p style={ayuda}>{t('liveSession.chairPinHelp')}</p>
        </div>

        <div style={tarjeta}>
          <span style={{ ...etiqueta, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Landmark size={14} /> {t('liveSession.orgLabel')}
          </span>
          {fila('codigo', t('liveSession.orgCode'), info.conferenceId)}
          {fila('org', t('liveSession.orgPin'), info.orgPin)}
          <p style={ayuda}>{t('liveSession.orgHelp')}</p>
          <button type="button" onClick={onAbrirOrganizacion} style={{
            alignSelf: 'flex-start',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            background: 'transparent',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--border-radius, 6px)',
            color: 'var(--text-color)',
            padding: '0.45rem 0.8rem',
            fontWeight: '700',
            fontSize: '0.78rem',
            cursor: 'pointer'
          }}>
            <ExternalLink size={14} /> {t('liveSession.openOrgPanel')}
          </button>
        </div>
      </div>
    </section>
  );
}
