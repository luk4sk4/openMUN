import { useEffect } from 'react';

// Mientras la vista está abierta, el móvil o la tablet no apaga la pantalla por no tocarla: un discurso dura
// más que el apagado automático. El sistema retira el permiso al ocultar la página, así que se pide otra vez
// al volver. Sin soporte, o con poca batería, el navegador lo niega y todo sigue como siempre.
export function usePantallaEncendida() {
  useEffect(() => {
    if (!navigator.wakeLock) return undefined;
    let permiso = null;
    let montada = true;
    const pedir = async () => {
      if (document.visibilityState !== 'visible' || (permiso && !permiso.released)) return;
      try {
        const nuevo = await navigator.wakeLock.request('screen');
        if (montada) permiso = nuevo; else nuevo.release();
      } catch { /* negado */ }
    };
    pedir();
    document.addEventListener('visibilitychange', pedir);
    return () => {
      montada = false;
      document.removeEventListener('visibilitychange', pedir);
      permiso?.release().catch(() => {});
    };
  }, []);
}
