import { useTranslation } from 'react-i18next';
import { Landmark, UserRound } from 'lucide-react';
import { irAPestana } from '../../hooks/usePuntuarUi';
import { abrirEditorCamara } from './abrirEditor';
import './camara.css';

// Estos widgets se pueden poner en cualquier comité: sin reglas propias, desde aquí se escriben o se eligen.
export default function SinCamara() {
  const { t } = useTranslation();
  return (
    <div className="camara camara-vacia">
      <Landmark size={22} aria-hidden="true" />
      <p>{t('chamber.needsRules')}</p>
      <div className="camara-acciones">
        <button type="button" className="camara-boton" onClick={() => abrirEditorCamara({ tipo: 'parlamento' })}><Landmark size={14} aria-hidden="true" />{t('chamber.create')}</button>
        <button type="button" className="camara-boton" onClick={() => abrirEditorCamara({ tipo: 'personajes' })}><UserRound size={14} aria-hidden="true" />{t('chamber.createCrisis')}</button>
        <button type="button" className="camara-boton" onClick={() => irAPestana('COMIENZO')}>{t('chamber.goToSetup')}</button>
      </div>
    </div>
  );
}
