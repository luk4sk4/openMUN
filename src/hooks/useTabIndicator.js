import { useState, useEffect, useRef } from 'react';

/**
 * Hook para gestionar el indicador animado de la barra de pestañas.
 * Sincroniza la posición (left, width, opacity) con el botón activo marcado con aria-current="page".
 */
export function useTabIndicator(activeTab, tabs) {
  const tabsNavRef = useRef(null);
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0, opacity: 0 });

  useEffect(() => {
    const nav = tabsNavRef.current;
    if (!nav || nav.hidden) return;

    if (activeTab && window.matchMedia('(max-width: 768px), (pointer: coarse)').matches) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }

    const activeButton = nav.querySelector('button[aria-current="page"]');
    if (!activeButton) return;

    const left = activeButton.offsetLeft;
    const right = left + activeButton.offsetWidth;
    if (left < nav.scrollLeft) nav.scrollLeft = left;
    else if (right > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = right - nav.clientWidth;
  }, [activeTab]);

  useEffect(() => {
    if (!tabsNavRef.current) return;

    const updateIndicator = () => {
      const navEl = tabsNavRef.current;
      if (!navEl) return;
      const activeButton = navEl.querySelector('button[aria-current="page"]');
      if (activeButton) {
        setIndicatorStyle({
          left: activeButton.offsetLeft,
          width: activeButton.offsetWidth,
          opacity: 1
        });
      } else {
        setIndicatorStyle(prev => (prev.opacity === 0 ? prev : { ...prev, opacity: 0 }));
      }
    };

    // On a phone not every tab fits: the edge that hides more fades out (data-more in the CSS).
    const nav = tabsNavRef.current;
    const marcarResto = () => {
      const antes = nav.scrollLeft > 4;
      const despues = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4;
      nav.dataset.more = antes && despues ? 'both' : antes ? 'start' : despues ? 'end' : 'none';
    };
    nav.addEventListener('scroll', marcarResto, { passive: true });
    marcarResto();
    updateIndicator();

    let observer;
    if (typeof ResizeObserver !== 'undefined' && tabsNavRef.current) {
      observer = new ResizeObserver(() => {
        updateIndicator();
        marcarResto();
      });
      observer.observe(tabsNavRef.current);
    }

    return () => {
      if (observer) observer.disconnect();
      nav.removeEventListener('scroll', marcarResto);
    };
  }, [activeTab, tabs]);

  return { tabsNavRef, indicatorStyle };
}

export default useTabIndicator;
