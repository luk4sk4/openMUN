import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import configMaster from '../config/config_master.json';

import { defaultDark, defaultLight, getThemeCssVars, migrateTheme } from '../utils/theme';

const AccessibilityContext = createContext(null);
export { defaultDark, defaultLight, getThemeCssVars } from '../utils/theme';

export const sanitizeConfig = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return configMaster;

  const validLayouts = (raw.layouts && typeof raw.layouts === 'object' && !Array.isArray(raw.layouts))
    ? { ...configMaster.layouts, ...raw.layouts }
    : configMaster.layouts;

  if (validLayouts.LAB !== undefined && validLayouts.LIBRE === undefined) {
    delete validLayouts.LAB;
    validLayouts.LIBRE = [];
  }


  return {
    theme: migrateTheme(raw.theme, raw.accessibility?.themeMode),
    accessibility: (raw.accessibility && typeof raw.accessibility === 'object' && !Array.isArray(raw.accessibility)) 
      ? { ...configMaster.accessibility, ...raw.accessibility } 
      : configMaster.accessibility,
    layouts: validLayouts
  };
};

export const AccessibilityProvider = ({ children }) => {
  // Cargar configuración desde localStorage si existe, o usar configMaster por defecto
  const [config, setConfigState] = useState(() => {
    try {
      const saved = localStorage.getItem('openmun_config');
      if (saved) {
        return sanitizeConfig(JSON.parse(saved));
      }
    } catch (err) {
      console.error('Error al leer config de localStorage:', err);
    }
    return configMaster;
  });

  const setConfig = useCallback((updater) => {
    setConfigState(prev => {
      const nextVal = typeof updater === 'function' ? updater(prev) : updater;
      return sanitizeConfig(nextVal);
    });
  }, []);

  const [isAccessOpen, setIsAccessOpen] = useState(false);

  const acc = config.accessibility || { dyslexiaMode: false, fontSizeScale: 1, colorblindMode: 'none', themeMode: 'dark', densityMode: 'standard' };
  const isLight = acc.themeMode === 'light';
  const densityMode = acc.densityMode || 'standard';

  // Alternar entre modo claro y oscuro
  const toggleThemeMode = useCallback(() => {
    const nextMode = isLight ? 'dark' : 'light';
    const newTheme = nextMode === 'light' ? { ...defaultLight } : { ...defaultDark };

    setConfig(prev => ({
      ...prev,
      theme: newTheme,
      accessibility: {
        ...prev.accessibility,
        themeMode: nextMode
      }
    }));
  }, [isLight, setConfig]);

  // Cambiar modo de densidad ('compact' | 'standard' | 'projector')
  const setDensityMode = useCallback((mode) => {
    const validMode = ['compact', 'standard', 'projector'].includes(mode) ? mode : 'standard';
    setConfig(prev => ({
      ...prev,
      accessibility: {
        ...prev.accessibility,
        densityMode: validMode
      }
    }));
  }, [setConfig]);

  // Ciclar entre densidades (Compacta -> Estándar -> Proyección -> Compacta)
  const cycleDensityMode = useCallback(() => {
    const modes = ['compact', 'standard', 'projector'];
    const currentIndex = modes.indexOf(densityMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    setDensityMode(modes[nextIndex]);
  }, [densityMode, setDensityMode]);

  // Aplicar variables CSS, filtro de daltonismo, modo dislexia, densidad y tamaño de fuente al elemento raíz
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const root = document.documentElement;
    const body = document.body;
    const currentAcc = config?.accessibility || { dyslexiaMode: false, fontSizeScale: 1, colorblindMode: 'none', themeMode: 'dark', densityMode: 'standard' };
    const currentTheme = config?.theme;
    const currentDensity = currentAcc.densityMode || 'standard';

    // 1. Establecer variables CSS del tema en :root
    const vars = getThemeCssVars(currentTheme, currentAcc);
    Object.entries(vars).forEach(([key, val]) => {
      root.style.setProperty(key, val);
    });

    // 2. Escalado proporcional de tamaño de letra en :root (html) considerando modo de densidad
    const densityFactor = currentDensity === 'compact' ? 0.88 : (currentDensity === 'projector' ? 1.20 : 1.0);
    const scale = (currentAcc.fontSizeScale || 1) * densityFactor;
    root.style.fontSize = `${scale * 100}%`;

    // 3. Modo Dislexia
    const isDyslexia = !!currentAcc.dyslexiaMode;
    body.classList.toggle('dyslexia-mode', isDyslexia);
    root.classList.toggle('dyslexia-mode', isDyslexia);

    // 4. Modo de Densidad (compact, standard, projector)
    ['density-compact', 'density-standard', 'density-projector'].forEach(cls => {
      root.classList.remove(cls);
      body.classList.remove(cls);
    });
    root.classList.add(`density-${currentDensity}`);
    body.classList.add(`density-${currentDensity}`);

    // 5. Clase y atributo de tema claro/oscuro
    root.classList.toggle('light-theme', isLight);
    body.classList.toggle('light-theme', isLight);
    root.setAttribute('data-theme', isLight ? 'light' : 'dark');

    // 6. Filtro de Daltonismo
    let filterString = 'none';
    if (currentAcc.colorblindMode === 'protanopia') filterString = 'contrast(90%) hue-rotate(15deg)';
    if (currentAcc.colorblindMode === 'deuteranopia') filterString = 'contrast(90%) hue-rotate(-15deg)';
    if (currentAcc.colorblindMode === 'tritanopia') filterString = 'sepia(50%) hue-rotate(180deg)';
    if (currentAcc.colorblindMode === 'achromatopsia') filterString = 'grayscale(100%)';
    root.style.filter = filterString;
  }, [config]);

  // Guardar en localStorage con debounce ligero (200ms) para no bloquear el hilo principal durante drags/resizes
  const saveTimeoutRef = useRef(null);
  useEffect(() => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      try {
        localStorage.setItem('openmun_config', JSON.stringify(config));
      } catch (err) {
        console.error('Error guardando config en localStorage:', err);
      }
    }, 200);
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [config]);

  // Escuchar cambios de almacenamiento para sincronizar entre pestañas/ventanas abiertas
  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === 'openmun_config' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed) {
            setConfig(parsed);
          }
        } catch (err) {
          console.error('Error parseando config de storage:', err);
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
    };
  }, [setConfig]);

  const openAccessibilityModal = useCallback(() => setIsAccessOpen(true), []);
  const closeAccessibilityModal = useCallback(() => setIsAccessOpen(false), []);

  const contextValue = useMemo(() => ({
    config,
    setConfig,
    accessibility: acc,
    theme: config.theme || (isLight ? defaultLight : defaultDark),
    isLight,
    toggleThemeMode,
    densityMode,
    setDensityMode,
    cycleDensityMode,
    isAccessOpen,
    setIsAccessOpen,
    openAccessibilityModal,
    closeAccessibilityModal
  }), [
    config,
    setConfig,
    acc,
    isLight,
    toggleThemeMode,
    densityMode,
    setDensityMode,
    cycleDensityMode,
    isAccessOpen,
    openAccessibilityModal,
    closeAccessibilityModal
  ]);

  return (
    <AccessibilityContext.Provider value={contextValue}>
      {children}
    </AccessibilityContext.Provider>
  );
};

export const useAccessibility = () => {
  const context = useContext(AccessibilityContext);
  if (!context) {
    throw new Error('useAccessibility debe ser usado dentro de un AccessibilityProvider');
  }
  return context;
};
