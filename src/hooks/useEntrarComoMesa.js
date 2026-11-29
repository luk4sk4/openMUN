import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { luaxAccess } from '../services/luaxAccess.js';
import { useLiveRoom } from '../context/LiveRoomContext';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import { SESSION_STORAGE_KEYS } from '../utils/sessionValidator';

export const limpiarParametrosDeEntrada = () => {
  try {
    const url = new URL(window.location.href);
    ['mode', 'room', 'role'].forEach(name => url.searchParams.delete(name));
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  } catch { /* keep the address as it is */ }
};

// Entrar como Mesa en un comité con una sesión de Mesa ya abierta (código personal o PIN de
// Mesa): carga el comité y lleva al panel de Mesa. Los mismos pasos que desde la conferencia.
export function useEntrarComoMesa() {
  const { t } = useTranslation();
  const { setViewMode } = useLiveRoom();
  const { establecerEstadoComiteCompleto, cambiarTipoSesion } = useSession();
  const { addToast } = useToast();

  return useCallback(async ({ committeeId, conferenceId }) => {
    const committee = await luaxAccess.getCommittee(committeeId, conferenceId);
    const previous = localStorage.getItem('openmun_current_comite_id') || localStorage.getItem('openmun_last_room_id');
    if (previous && previous.toLowerCase() !== committeeId) {
      SESSION_STORAGE_KEYS.forEach(key => { try { localStorage.removeItem(key); } catch { /* storage unavailable */ } });
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('openmun_session_cleared'));
    }
    localStorage.setItem('openmun_current_comite_id', committeeId);
    localStorage.setItem('openmun_current_conf_id', conferenceId);
    localStorage.setItem('openmun_mesa_activa', 'true');
    localStorage.setItem('openmun_user_role', 'chair');
    localStorage.setItem('openmun_last_room_id', committeeId);

    let data = committee?.datos_json;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch { data = null; }
    }
    const name = committee?.nombre || committeeId;
    establecerEstadoComiteCompleto(data && Object.keys(data).length ? data : {
      comision: name,
      nombreComite: name,
      paises: [],
      agendaSesion: {},
      tipoSesion: committee?.tipo_sesion || 'formal'
    }, name);
    if (committee?.tipo_sesion) cambiarTipoSesion(committee.tipo_sesion, false);

    localStorage.setItem('openmun_pending_nav_tab', 'COMIENZO');
    limpiarParametrosDeEntrada();
    addToast({ type: 'success', title: t('ui.sessionLoadedSuccessfully'), message: t('ui.youHaveJoinedTheChairOf', { v0: name }), duration: 4000 });
    setViewMode('chair');
  }, [t, setViewMode, establecerEstadoComiteCompleto, cambiarTipoSesion, addToast]);
}
