import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useSegundaVentana } from './useSegundaVentana';

const ANCHO = 360;
const ALTO = 220;
const enPip = 'documentPictureInPicture' in window;
const crear = () => enPip
  ? window.documentPictureInPicture.requestWindow({ width: ANCHO, height: ALTO })
  : window.open('', 'openmun_pip_timer', `popup,width=${ANCHO},height=${ALTO},left=${window.screen.width - ANCHO - 20},top=100`);

// The floating timer: Document Picture-in-Picture (always on top) or, in browsers without it, a small window.
export function usePictureInPictureTimer() {
  const { t } = useTranslation();
  const { ventana, abrir, cerrar } = useSegundaVentana(crear, t('pageTitles.timer'));
  const togglePip = useCallback(() => ventana ? cerrar()
    : abrir().catch(error => console.error('No se pudo abrir la ventana del cronómetro:', error)), [ventana, abrir, cerrar]);

  return { isPipActive: Boolean(ventana), isSupported: enPip || typeof window.open === 'function',
    pipContainer: ventana?.contenedor ?? null, togglePip, closePip: cerrar };
}
