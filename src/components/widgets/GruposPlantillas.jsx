import { useTranslation } from 'react-i18next';

const GRUPOS = [
  ['todas', 'countries.templatesAll'],
  ['organismos', 'countries.templatesBodies'],
  ['parlamentos', 'countries.templatesParliaments'],
  ['historicas', 'countries.templatesHistorical'],
  ['fantasia', 'countries.templatesFantasy']
];

/** Filtro por tipo de las plantillas de comité, en Comienzo y en el importador. */
export default function GruposPlantillas({ grupo, onCambiar }) {
  const { t } = useTranslation();
  return (
    <div className="template-groups" role="group" aria-label={t('countries.templateGroups')}>
      {GRUPOS.map(([id, etiqueta]) => (
        <button key={id} type="button" aria-pressed={grupo === id} onClick={() => onCambiar(id)}>{t(etiqueta)}</button>
      ))}
    </div>
  );
}

/** Lo que hay que saber antes de cargar una plantilla: si no es oficial y si se vota por escaños. */
export function AvisosPlantilla({ plantilla }) {
  const { t } = useTranslation();
  const escanos = plantilla.paises.reduce((suma, p) => suma + (p.escanos || 0), 0);
  if (!plantilla.aviso && !escanos) return null;
  return (
    <span className="template-notices">
      {plantilla.aviso && <span>{plantilla.aviso}</span>}
      {escanos > 0 && <span>{t('countries.templatesShare', { count: escanos })}</span>}
    </span>
  );
}
