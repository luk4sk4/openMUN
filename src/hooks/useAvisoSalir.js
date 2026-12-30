import { useEffect } from 'react';

/** Con cambios sin guardar, el navegador pregunta antes de cerrar la pestaña o recargarla. */
export function useAvisoSalir(hayCambios) {
  useEffect(() => {
    if (!hayCambios) return undefined;
    const avisar = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [hayCambios]);
}
