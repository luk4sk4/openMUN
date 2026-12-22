import { useCallback, useEffect, useRef, useState } from 'react';
import { prepararVentana } from '../utils/ventana';

// A window this page draws in with createPortal(…, ventana.contenedor). `crear` opens it and returns
// it (or a promise); it must run from the click itself, or the browser blocks the window.
// abrir() answers false when it was blocked. If it is open already, abrir() brings it to the front.
export function useSegundaVentana(crear, titulo) {
  const [ventana, setVentana] = useState(null);
  const actual = useRef(null);

  const cerrar = useCallback(() => actual.current?.cerrar(), []);
  const abrir = useCallback(async () => {
    if (actual.current) { actual.current.win.focus(); return true; }
    const win = await crear();
    if (!win) return false;
    actual.current = { win, ...prepararVentana(win, { titulo, alCerrar: () => { actual.current = null; setVentana(null); } }) };
    setVentana(actual.current);
    return true;
  }, [crear, titulo]);

  useEffect(() => cerrar, [cerrar]);
  return { ventana, abrir, cerrar };
}
