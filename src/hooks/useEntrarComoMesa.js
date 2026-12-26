import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { luaxAccess } from '../services/luaxAccess.js';
import { useLiveRoom } from '../context/LiveRoomContext';
import { useSession } from '../context/SessionContext';
import { useToast } from '../context/ToastContext';
import { dejarComite } from '../utils/almacen';

export const limpiarParametrosDeEntrada = () => {
  try {
    const url = new URL(window.location.href);
    ['mode', 'room', 'role'].forEach(name => url.searchParams.delete(name));
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  } catch { /* keep the address as it is */ }
};

// Entrar como Mesa en un comité con una sesión de Mesa ya abierta (código personal o PIN de
// Mesa): carga el comité, lleva al panel de Mesa y entra en su sala. Los mismos pasos que desde la
// conferencia: un comité de conferencia se modera Online, y lo que se hiciera antes de entrar en la sala se
// perdería al entrar, porque manda lo que tiene el servidor.
export function useEntrarComoMesa() {
  const { t } = useTranslation();
  const { setViewMode, enterRoomAsChair } = useLiveRoom();
  const { establecerEstadoComiteCompleto, cambiarTipoSesion } = useSession();
  const { addToast } = useToast();

  return useCallback(async ({ committeeId, conferenceId }) => {
    const committee = await luaxAccess.getCommittee(committeeId, conferenceId);
    dejarComite(committeeId);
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
    await enterRoomAsChair();
  }, [t, setViewMode, enterRoomAsChair, establecerEstadoComiteCompleto, cambiarTipoSesion, addToast]);
}
