import React from 'react';
import { useTranslation } from 'react-i18next';
import PerfilesCodigosPanel from './PerfilesCodigosPanel';

// El enlace de una Mesa: la pantalla de entrada con su sala y el papel de Mesa ya puestos. Falta el PIN.
const enlaceMesa = id => {
  const base = (import.meta.env?.VITE_PUBLIC_APP_URL || `${window.location.origin}${window.location.pathname}`).replace(/\/$/, '');
  return `${base}/?room=${encodeURIComponent(id)}&role=chair`;
};

// Los PIN de Mesa generados que la organización aún no ha guardado, uno por comité: para copiarlos,
// descargarlos o imprimir una tarjeta por Mesa. pines: [{ id, nombre, pin }]
const PinesMesa = ({ pines, conferenceName, onDismiss }) => {
  const { t } = useTranslation();
  return (
    <PerfilesCodigosPanel
      codes={pines.map(({ id, nombre, pin }) => ({ id, nombre, codigo: pin }))}
      conferenceName={conferenceName}
      describe={({ id }) => ({ role: t('profiles.roles.chair'), committee: id, country: '', team: '' })}
      onDismiss={onDismiss}
      title={t('chairPins.title', { total: pines.length })}
      help={t('chairPins.help')}
      onlyOnce={t('chairPins.onlyOnce')}
      instructions={t('chairPins.instructions')}
      link={({ id }) => enlaceMesa(id)}
      message={({ id, nombre, codigo }) => t('chairPins.message', { committee: nombre, room: id, pin: codigo, link: enlaceMesa(id) })}
    />
  );
};

export default PinesMesa;
