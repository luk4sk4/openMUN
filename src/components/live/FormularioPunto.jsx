import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HelpCircle } from 'lucide-react';
import VentanaPeticion from './VentanaPeticion';

// El valor es el que guarda la Mesa; se muestra traducido.
const PUNTOS = [
  ['Punto de Información (POI)', 'ui.pointOfInformationPoiQuestionToTheCurrentSpeaker'],
  ['Punto de Información a la Mesa', 'ui.pointOfInformationToTheChair'],
  ['Punto de Privilegio Personal', 'ui.pointOfPersonalPrivilegeSoundVisibilityDiscomfort'],
  ['Punto de Orden', 'ui.pointOfOrderViolationOfTheRules'],
  ['Punto de Duda Parlamentaria', 'ui.parliamentaryInquiryQuestionAboutProcedure']
];

// Levantar un punto parlamentario desde el dispositivo de una delegación.
export default function FormularioPunto({ abierta, onCerrar, pais, onPedir }) {
  const { t } = useTranslation();
  const [tipo, setTipo] = useState(PUNTOS[0][0]);
  const [motivo, setMotivo] = useState('');
  const enviar = async () => {
    const enviado = await onPedir('POINT', { country: pais, tipo, tema: motivo.trim(), urgente: true });
    if (enviado) setMotivo('');
    return enviado;
  };
  return (
    <VentanaPeticion abierta={abierta} onCerrar={onCerrar} titulo={t('ui.raiseParliamentaryPointPoi')} icon={HelpCircle}
      enviar={t('ui.sendPointPoiToTheChair')} falta={!motivo.trim() && t('ui.missingPointReason')} onEnviar={enviar}>
      <label className="live-field">
        <span className="live-label">{t('ui.pointOrPoiType')}</span>
        <select className="live-input" value={tipo} onChange={e => setTipo(e.target.value)}>
          {PUNTOS.map(([id, texto]) => <option key={id} value={id}>{t(texto)}</option>)}
        </select>
      </label>
      <label className="live-field">
        <span className="live-label">{t('ui.reasonQuestionExplanationToTheChair')} *</span>
        <textarea className="live-input" rows={3} placeholder={t('ui.explainYourQuestionPoiOrReasonForRaisingAPoint')} value={motivo} onChange={e => setMotivo(e.target.value)} />
      </label>
    </VentanaPeticion>
  );
}
