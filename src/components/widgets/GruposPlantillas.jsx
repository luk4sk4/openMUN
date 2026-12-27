import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Trash2, Upload } from 'lucide-react';
import { useConfirm } from '../../context/ConfirmContext';
import { borrarPropia, descargarPropia, guardarPropia } from '../../plantillas/comites/propias';

const GRUPOS = [
  ['todas', 'countries.templatesAll'],
  ['organismos', 'countries.templatesBodies'],
  ['parlamentos', 'countries.templatesParliaments'],
  ['historicas', 'countries.templatesHistorical'],
  ['fantasia', 'countries.templatesFantasy'],
  ['propias', 'countries.templatesOwn']
];

/** Filtro por tipo de las plantillas de comité, en Comienzo y en el importador. */
export default function GruposPlantillas({ grupo, onCambiar }) {
  const { t } = useTranslation();
  return (
    <div className="template-groups" role="group" aria-label={t('countries.templateGroups')}>
      {GRUPOS.map(([id, etiqueta]) => (
        <button key={id} type="button" aria-pressed={grupo === id} onClick={() => onCambiar(id)}>{t(etiqueta)}</button>
      ))}
      {grupo === 'propias' && <ImportarPlantilla />}
    </div>
  );
}

// Un archivo que otra persona ha descargado de las suyas.
function ImportarPlantilla() {
  const { t } = useTranslation();
  const archivo = useRef(null);
  const [error, setError] = useState(false);
  const leer = async e => {
    const [elegido] = e.target.files;
    e.target.value = '';
    if (!elegido) return;
    let plantilla = null;
    try { plantilla = elegido.size < 5_000_000 ? JSON.parse(await elegido.text()) : null; } catch { /* no es JSON: se dice abajo */ }
    const guardada = plantilla && guardarPropia({ ...plantilla, id: undefined });
    setError(!guardada);
    if (guardada) window.dispatchEvent(new CustomEvent('openmun_toast', { detail: { type: 'success', message: t('countries.templateImported', { name: plantilla.nombre }) } }));
  };
  return (
    <>
      <button type="button" className="template-import" onClick={() => archivo.current.click()}><Upload size={13} aria-hidden="true" />{t('countries.templateImport')}</button>
      <input ref={archivo} type="file" accept=".json,application/json" hidden onChange={leer} />
      {error && <p role="alert">{t('countries.templateNotValid')}</p>}
    </>
  );
}

/** Descargar y borrar una plantilla propia; nada en las que vienen con openMUN. */
export function AccionesPropia({ plantilla }) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  if (!plantilla.propia) return null;
  const datos = { name: plantilla.nombre };
  const borrar = async () => {
    if (await confirm({ title: t('countries.templateDeleteTitle'), message: t('countries.templateDeleteMessage', datos), confirmText: t('common.delete'), cancelText: t('common.cancel'), type: 'danger' })) borrarPropia(plantilla.id);
  };
  return (
    <span className="template-own-actions">
      <button type="button" onClick={() => descargarPropia(plantilla)} aria-label={t('countries.templateDownload', datos)} title={t('countries.templateDownload', datos)}><Download size={14} aria-hidden="true" /></button>
      <button type="button" onClick={borrar} aria-label={t('countries.templateDelete', datos)} title={t('countries.templateDelete', datos)}><Trash2 size={14} aria-hidden="true" /></button>
    </span>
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
