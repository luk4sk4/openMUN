import { useCallback, useEffect, useRef, useState } from 'react';
import { useSession } from '../context/SessionContext';

// All timer entry points (buttons, hotkeys and PiP) share the same session check. A clock started
// on another device (remoto) just runs here: only the person who pressed start is asked whether a
// new debate session begins.
export function useDebateRunning() {
  const { iniciarActividadDebate, registrarActividadDebate } = useSession();
  const [running, setRunning] = useState(false);
  const requested = useRef(false);
  const revision = useRef(0);
  const setDebateRunning = useCallback((value, remoto = false) => {
    const wasRunning = requested.current;
    const next = typeof value === 'function' ? value(requested.current) : value;
    requested.current = next;
    const current = ++revision.current;
    if (!next) {
      setRunning(false);
      if (wasRunning && !remoto) registrarActividadDebate();
      return;
    }
    if (remoto) {
      setRunning(true);
      return;
    }
    iniciarActividadDebate().then(() => {
      if (current === revision.current) setRunning(true);
    });
  }, [iniciarActividadDebate, registrarActividadDebate]);
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(registrarActividadDebate, 60000);
    return () => clearInterval(timer);
  }, [running, registrarActividadDebate]);
  useEffect(() => () => {
    revision.current++;
    if (requested.current) registrarActividadDebate();
  }, [registrarActividadDebate]);
  return [running, setDebateRunning];
}
