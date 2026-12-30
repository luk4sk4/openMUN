import { useTranslation } from 'react-i18next';
import { Undo2 } from 'lucide-react';
import { useDeshacer } from '../../hooks/useDeshacer';

// Takes back the chair's last action; its tooltip says which one.
export default function BotonDeshacer() {
  const { t } = useTranslation();
  const { puede, deshacer } = useDeshacer();
  const texto = puede ? t('undo.button', { accion: puede }) : t('undo.nothing');
  return (
    <button type="button" className="dashboard-undo" onClick={deshacer} disabled={!puede} aria-label={texto} title={`${texto} · Ctrl+Z`}>
      <Undo2 size={16} aria-hidden="true" />
    </button>
  );
}
