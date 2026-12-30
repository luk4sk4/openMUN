import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ayuda, botonSecundario, campo } from './estilos';

// La Mesa fija cuántas firmas necesita un borrador para presentarse, o vuelve al mínimo automático.
// `onGuardar` recibe el número, o null para el automático, y devuelve true si se guardó.
export default function MinimoAvales({ avales, ocupado, onGuardar }) {
  const { t } = useTranslation();
  const [valor, setValor] = useState('');

  const guardar = async (e) => {
    e.preventDefault();
    if (await onGuardar(Number(valor))) setValor('');
  };

  return (
    <form onSubmit={guardar} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <p style={{ ...ayuda, color: 'var(--text-color)' }}>
        <strong>{t('documents.endorsements.minimum', { v0: avales.minimo })}</strong>{' '}
        {avales.automatico ? t('documents.endorsements.automaticHelp', { v0: avales.presentes }) : t('documents.endorsements.fixedHelp')}
      </p>
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', fontSize: '0.76rem', fontWeight: '700' }}>
          {t('documents.endorsements.minimumLabel')}
          <input type="number" inputMode="numeric" min={1} max={200} step={1} required value={valor} placeholder={String(avales.minimo)}
            onChange={(e) => setValor(e.target.value)} style={{ ...campo, width: '7rem', minHeight: '40px', fontWeight: 400 }} />
        </label>
        <button type="submit" disabled={ocupado} style={{ ...botonSecundario, minHeight: '40px' }}>{t('documents.endorsements.minimumSave')}</button>
        {!avales.automatico && (
          <button type="button" disabled={ocupado} onClick={() => onGuardar(null)} style={{ ...botonSecundario, minHeight: '40px' }}>
            {t('documents.endorsements.minimumAutomatic')}
          </button>
        )}
      </div>
    </form>
  );
}
