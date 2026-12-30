import React from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck } from 'lucide-react';
import FullscreenButtonDropdown from '../common/FullscreenButtonDropdown';
import { useLiveRoomOptional } from '../../context/LiveRoomContext';

const DashboardSubheader = ({
  nombreComite,
  agendaSesion,
  quorum,
  tipoSesion = 'formal',
  cambiarTipoSesion,
  roleBadge,
  roomId,
  liveRoom = true,
  activeTab,
  deshacer = null, // the chair's undo button (BotonDeshacer)
  reloj = null, // the clock that runs out of sight (RelojEnCurso)
  togglePuntuar,
  isPuntuarOpen = false,
  isMaximized = false,
  fullscreenMode = 'with_left',
  setFullscreenMode,
  toggleMaximize
}) => {
  const { t } = useTranslation();
  // El punto verde dice «en la sala»: sin conexión se muestra con su palabra, no solo con un color.
  const sala = useLiveRoomOptional();
  // Fuera de un LiveRoomProvider (vista previa, pruebas) no hay estado de conexión que mostrar.
  const enSala = !liveRoom || !sala || sala.connectionStatus === 'connected';
  const committee = nombreComite || t('header.noCommittee', 'Sin comité');
  // Con temas en la lista y ninguno activo, se dice cuántos esperan: cuál se debate lo decide el comité.
  const pendientes = (agendaSesion?.temasPropuestos || []).filter(tema => tema?.estado === 'Pendiente').length;
  const agenda = agendaSesion?.temaActual || (typeof agendaSesion === 'string' ? agendaSesion : null)
    || (pendientes ? t('header.pendingTopics', { count: pendientes }) : '') || t('header.noAgenda', 'Agenda no establecida');

  return (
    <div className="dashboard-committee-context">
      <span className="dashboard-committee-name" title={committee}><span>{committee}</span></span>
      {roleBadge && <span className="dashboard-role-badge"><span>{roleBadge}</span></span>}
      {roomId && (
        <span className="dashboard-room-badge" title={`${t('liveSession.roomCode', 'Sala')}: ${roomId}${enSala ? '' : ` · ${t('connection.notConnectedBadge')}`}`}>
          <span className={`dashboard-room-dot${enSala ? '' : ' is-offline'}`} />
          <span>{roomId}{enSala ? '' : ` · ${t('connection.notConnectedBadge')}`}</span>
        </span>
      )}
      <span className="dashboard-agenda" title={agenda}><span>{agenda}</span></span>
      {reloj}
      {quorum && quorum.total > 0 && (
        <span className="dashboard-quorum" title={t('flow.quorumTooltip', 'Delegaciones presentes y mayorías necesarias')}>
          <span><b>{quorum.present}</b>/{quorum.total} {t('flow.quorumPresent', 'presentes')}</span>
          {quorum.present > 0 ? (
            <>
              <span>{t('flow.quorumSimple', 'Simple')} <b>{quorum.simple}</b></span>
              <span>2/3 <b>{quorum.twoThirds}</b></span>
            </>
          ) : (
            <span className="dashboard-quorum-hint">{t('flow.quorumRollCallHint', 'Pasa lista en Comienzo')}</span>
          )}
        </span>
      )}
      {cambiarTipoSesion && <div className="dashboard-session-states" role="group" aria-label={t('header.sessionState', 'Estado de sesión')}>
        {[
          ['formal', t('header.stateFormal', 'Formal')],
          ['informal', t('header.stateInformal', 'Informal')],
          ['receso', t('header.stateRecess', 'Receso')],
          ['votacion', t('header.stateVoting', 'Votando')]
        ].map(([state, label]) => <button
          key={state}
          type="button"
          className="dashboard-session-state"
          aria-pressed={(tipoSesion || 'formal') === state}
          onClick={() => cambiarTipoSesion(state)}
        >{label}</button>)}
      </div>}
      {deshacer}
      {togglePuntuar && (
        <button type="button" className="dashboard-puntuar" aria-pressed={isPuntuarOpen} title={t('scoring.ui.panelTooltip')} onClick={togglePuntuar}>
          <ClipboardCheck size={14} aria-hidden="true" /><span>{t('scoring.ui.panel')}</span>
        </button>
      )}
      {toggleMaximize && (activeTab === 'GSL' || activeTab === 'DEBATE') && (
        <FullscreenButtonDropdown
          activeTab={activeTab}
          isMaximized={isMaximized}
          fullscreenMode={fullscreenMode}
          setFullscreenMode={setFullscreenMode}
          toggleMaximize={toggleMaximize}
          style={{ marginLeft: '8px' }}
        />
      )}
    </div>
  );
};

export default DashboardSubheader;
