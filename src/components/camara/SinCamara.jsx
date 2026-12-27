import { useTranslation } from 'react-i18next';
import { Landmark } from 'lucide-react';
import { irAPestana } from '../../hooks/usePuntuarUi';
import './camara.css';

// Estos widgets se pueden poner en cualquier comité: sin una plantilla con reglas dicen de dónde salen.
export default function SinCamara({ texto = 'chamber.needsTemplate' }) {
  const { t } = useTranslation();
  return (
    <div className="camara camara-vacia">
      <Landmark size={22} aria-hidden="true" />
      <p>{t(texto)}</p>
      <button type="button" className="camara-boton" onClick={() => irAPestana('COMIENZO')}>{t('chamber.goToSetup')}</button>
    </div>
  );
}
