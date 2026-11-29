import { useEffect } from 'react';

// Cada estado del comité que manda el servidor llega aquí y se aplica a la sesión que muestra esta
// pestaña (aplicarEstadoExterno corrige la copia local con lo que el servidor confirma).
export function useLiveRoomState({ session, liveRoom }) {
  const { aplicarEstadoExterno } = session;
  const { setStateReceiver } = liveRoom;
  useEffect(() => {
    if (!setStateReceiver) return undefined;
    setStateReceiver((state, meta) => aplicarEstadoExterno(state, meta));
    return () => setStateReceiver(null);
  }, [setStateReceiver, aplicarEstadoExterno]);
}

export default useLiveRoomState;
