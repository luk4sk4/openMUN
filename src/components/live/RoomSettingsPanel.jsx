import React from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Zap, Hand, Lock, Mail, Landmark, FileText, Vote, ShieldCheck, Shield, Users } from 'lucide-react';
import './live.css';

// Ajustes y permisos de la sala en vivo. Los guarda el servidor para todo el comité: los cambia la
// Mesa o la Secretaría (y la organización), y quien esté en la sala los recibe al momento.
// Lo usan el diálogo «Sala en vivo» de la Mesa y los ajustes de la Secretaría.
export default function RoomSettingsPanel({ roomSettings = {}, onChange, disabled = false }) {
  const { t } = useTranslation();

  const modos = (descKey) => [
    { value: 'direct', icon: Zap, name: t('liveSession.requestModeDirect'), desc: t(`liveSession.requestModeDirect${descKey}`) },
    { value: 'approval', icon: Hand, name: t('liveSession.requestModeApproval'), desc: t(`liveSession.requestModeApproval${descKey}`) },
    { value: 'disabled', icon: Lock, name: t('liveSession.requestModeDisabled'), desc: t(`liveSession.requestModeDisabled${descKey}`) }
  ];

  const grupo = (clave, titulo, ayuda, Icono, opciones, porDefecto) => (
    <section className="live-section" key={clave}>
      <h4 className="live-section-title"><Icono size={16} aria-hidden="true" />{titulo}</h4>
      {ayuda && <p className="live-help">{ayuda}</p>}
      <div className="live-options" role="radiogroup" aria-label={titulo}>
        {opciones.map(({ value, icon: IconoOpcion, name, desc }) => {
          const marcado = (roomSettings[clave] || porDefecto) === value;
          return (
            <button key={value} type="button" role="radio" aria-checked={marcado} className="live-option"
              disabled={disabled} onClick={() => !marcado && onChange({ [clave]: value })}>
              <span className="live-option-name"><IconoOpcion size={14} aria-hidden="true" />{name}</span>
              <span className="live-option-desc">{desc}</span>
            </button>
          );
        })}
      </div>
    </section>
  );

  const permisos = [
    { key: 'allowLiveVoting', icon: Vote, name: t('liveSession.allowLiveVoting'), desc: t('liveSession.allowLiveVotingDesc') },
    { key: 'allowMotions', icon: FileText, name: t('liveSession.allowMotions'), desc: t('liveSession.allowMotionsDesc') },
    { key: 'allowChairNotes', icon: Landmark, name: t('liveSession.allowChairNotes'), desc: t('liveSession.allowChairNotesDesc') },
    { key: 'allowDelegateNotes', icon: Mail, name: t('liveSession.allowDelegateNotes'), desc: t('liveSession.allowDelegateNotesDesc') },
    { key: 'requireStaffNoteApproval', icon: ShieldCheck, name: t('ui.requireStaffApprovalForDelegateNotes'), desc: t('liveRoom.staffApprovalDesc') }
  ];

  return (
    <div className="live-stack">
      {grupo('speakerRequestMode', t('liveSession.gslRequestMode'), t('liveSession.gslRequestModeDesc'), Zap, modos('GslDesc'), 'approval')}
      {grupo('caucusRequestMode', t('liveSession.caucusRequestMode'), t('liveSession.caucusRequestModeDesc'), Users, modos('CaucusDesc'), 'approval')}

      <section className="live-section">
        <h4 className="live-section-title"><Shield size={16} aria-hidden="true" />{t('liveSession.delegatePermissions')}</h4>
        <div className="live-toggles">
          {permisos.map(({ key, icon: Icono, name, desc }) => (
            <label key={key} className="live-toggle">
              <span className="live-toggle-text">
                <span className="live-toggle-name"><Icono size={14} aria-hidden="true" />{name}</span>
                <span className="live-help">{desc}</span>
              </span>
              <input type="checkbox" checked={Boolean(roomSettings[key])} disabled={disabled}
                onChange={e => onChange({ [key]: e.target.checked })} />
            </label>
          ))}
        </div>
      </section>

      {grupo('privacyMode', t('liveSession.privacyMode'), t('liveSession.privacyModeDesc'), Eye, [
        { value: 'normal', icon: Eye, name: t('liveSession.modeNormal'), desc: t('liveSession.modeNormalDesc') },
        { value: 'hidden', icon: EyeOff, name: t('liveSession.modeHidden'), desc: t('liveSession.modeHiddenDesc') }
      ], 'normal')}
    </div>
  );
}
