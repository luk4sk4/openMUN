import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, BellOff } from 'lucide-react';
import { useSession } from '../../context/SessionContext';
import { useReloj } from '../../hooks/useRelojDebate';
import { cuentaAtras, resumenSala } from '../../utils/estadoSala';
import { alCambiarCampana, campanaActiva, playTimerAlarm, ponerCampana } from '../../utils/audioAlerts';

const AVISO = 10; // segundos

// Toca al llegar el reloj del debate a 10 segundos y a 0, en cualquier pestaña de la Mesa: hay una sola
// por pantalla. No dibuja nada.
export default function Campana() {
  const session = useSession();
  const sala = resumenSala(session);
  const reloj = useReloj(sala.reloj, sala.modo);
  const segundos = cuentaAtras(sala.modo, session.caucusActivo, reloj);
  const antes = useRef(null);
  useEffect(() => {
    // Solo cuenta lo que se ha visto bajar: un tiempo puesto a mano o un reloj parado no tocan.
    const previo = antes.current;
    antes.current = reloj.corriendo ? segundos : null;
    if (previo === null || !reloj.corriendo || segundos >= previo || previo - segundos > 5) return;
    if (previo > 0 && segundos <= 0) playTimerAlarm(2);
    else if (previo > AVISO && segundos <= AVISO) playTimerAlarm(1);
  }, [segundos, reloj.corriendo]);
  return null;
}

// Enciende o apaga la campana en este navegador.
export function BotonCampana() {
  const { t } = useTranslation();
  const activa = useSyncExternalStore(alCambiarCampana, campanaActiva);
  const texto = activa ? t('bell.on') : t('bell.off');
  return (
    <button type="button" className="boton-campana" role="switch" aria-checked={activa} aria-label={t('bell.label')} title={texto}
      onClick={() => { ponerCampana(!activa); if (!activa) playTimerAlarm(1); }}>
      {activa ? <Bell size={14} aria-hidden="true" /> : <BellOff size={14} aria-hidden="true" />}
    </button>
  );
}
