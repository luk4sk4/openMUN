import { sessionStore as localStorage } from '../utils/sessionStorage';
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import configMaster from '../config/config_master.json';

const AccessibilityContext = createContext(null);

export const defaultDark = {
  backgroundColor: "#080b11",
  panelColor: "#0e131d",
  headerColor: "#0b0f17",
  subnavColor: "#131926",
  cardHeaderColor: "#141b29",
  textColor: "#f3f5f8",
  primaryColor: "#0072bc",
  fontFamily: "'Plus Jakarta Sans', Inter, system-ui, -apple-system, sans-serif",
  borderRadius: "8px"
};

export const defaultLight = {
  backgroundColor: "#f5f3ee",
  panelColor: "#ffffff",
  headerColor: "#faf8f5",
  subnavColor: "#ece9e2",
  cardHeaderColor: "#f7f5f0",
  textColor: "#0c1322",
  primaryColor: "#0068b5",
  fontFamily: "'Plus Jakarta Sans', Inter, system-ui, -apple-system, sans-serif",
  borderRadius: "8px"
};

const LEGACY_BG = new Set(['#0c0e14', '#f1f5f9']);
const LEGACY_PANEL = new Set(['#161922']);
const LEGACY_CARD = new Set(['#1e222f', '#f8fafc']);
const LEGACY_PRIMARY = new Set(['#3b82f6']);

export const getThemeCssVars = (theme, accessibility) => {
  const isLight = accessibility?.themeMode === 'light';
  const base = isLight ? defaultLight : defaultDark;
  const raw = theme || base;

  const bg = (!raw.backgroundColor || LEGACY_BG.has(raw.backgroundColor.toLowerCase()))
    ? base.backgroundColor
    : raw.backgroundColor;
  const panel = (!raw.panelColor || LEGACY_PANEL.has(raw.panelColor.toLowerCase()))
    ? base.panelColor
    : raw.panelColor;
  const cardHdr = (!raw.cardHeaderColor || LEGACY_CARD.has(raw.cardHeaderColor.toLowerCase()))
    ? base.cardHeaderColor
    : raw.cardHeaderColor;
  const primary = (!raw.primaryColor || LEGACY_PRIMARY.has(raw.primaryColor.toLowerCase()))
    ? base.primaryColor
    : raw.primaryColor;

  // ponytail: 12-step tactile-design neutral (ink-1..12) + diplomatic hues mapped directly to CSS vars
  const ink = isLight
    ? {
        1: '#ffffff',
        2: '#f5f3ee',
        3: '#ece9e1',
        4: '#e2ded4',
        5: '#d5d0c4',
        6: '#c6c0b2',
        7: '#b2ab9b',
        8: '#968e7e',
        9: '#787062',
        10: '#5c5549',
        11: '#3b362e',
        12: '#0c1322'
      }
    : {
        1: '#0e131d',
        2: '#131926',
        3: '#182030',
        4: '#1e283b',
        5: '#253148',
        6: '#2c3a54',
        7: '#3a4b6b',
        8: '#506488',
        9: '#6d82a6',
        10: '#8da0c0',
        11: '#b8c6dc',
        12: '#f3f5f8'
      };

  const dyslexiaFont = "'OpenDyslexic', 'Atkinson Hyperlegible', 'Lexend', 'Comic Sans MS', sans-serif";

  return {
    '--ink-1': ink[1],
    '--ink-2': ink[2],
    '--ink-3': ink[3],
    '--ink-4': ink[4],
    '--ink-5': ink[5],
    '--ink-6': ink[6],
    '--ink-7': ink[7],
    '--ink-8': ink[8],
    '--ink-9': ink[9],
    '--ink-10': ink[10],
    '--ink-11': ink[11],
    '--ink-12': ink[12],

    '--ground': bg,
    '--surface-panel': panel,
    '--surface-raised': isLight ? '#ffffff' : ink[2],
    '--surface-control': isLight ? '#ffffff' : ink[3],
    '--surface-well': ink[3],
    '--surface-well-focus': ink[4],
    '--hairline': isLight ? 'rgba(12, 19, 34, 0.09)' : 'rgba(255, 255, 255, 0.08)',
    '--hairline-strong': isLight ? 'rgba(12, 19, 34, 0.14)' : 'rgba(255, 255, 255, 0.13)',
    '--accent-gold': isLight ? '#b5850b' : '#d4af37',
    '--accent-gold-tint': isLight ? 'rgba(181, 133, 11, 0.10)' : 'rgba(212, 175, 55, 0.14)',

    '--shadow-button': isLight
      ? '0 0 0 1px rgba(12, 19, 34, 0.08), 0 1px 2px 0 rgba(12, 19, 34, 0.10)'
      : '0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 1px 2px 0 rgba(0, 0, 0, 0.55)',
    '--shadow-card': isLight
      ? '0 0 0 1px rgba(12, 19, 34, 0.07), 0 1px 2px 0 rgba(12, 19, 34, 0.08), 0 3px 4px -2px rgba(12, 19, 34, 0.05)'
      : '0 0 0 0.5px rgba(255, 255, 255, 0.09), 0 1px 2px 0 rgba(0, 0, 0, 0.55), 0 3px 4px -2px rgba(0, 0, 0, 0.4)',
    '--shadow-table': isLight
      ? '0 0 0 0.5px rgba(12, 19, 34, 0.11), 0 1px 2px 0 rgba(12, 19, 34, 0.06)'
      : '0 0 0 0.5px rgba(255, 255, 255, 0.09), 0 1px 2px 0 rgba(0, 0, 0, 0.5)',
    '--shadow-menu': isLight
      ? '0 0 0 1px rgba(12, 19, 34, 0.08), 0 4px 8px -4px rgba(12, 19, 34, 0.14), 0 1px 2px 0 rgba(12, 19, 34, 0.10)'
      : '0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 4px 8px -4px rgba(0, 0, 0, 0.7), 0 1px 2px 0 rgba(0, 0, 0, 0.6)',
    '--shadow-modal': isLight
      ? '0 0 0 1px rgba(12, 19, 34, 0.08), 0 6px 8px -4px rgba(12, 19, 34, 0.16), 0 1px 2px 0 rgba(12, 19, 34, 0.10)'
      : '0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 6px 8px -4px rgba(0, 0, 0, 0.75), 0 1px 2px 0 rgba(0, 0, 0, 0.6)',
    '--focus-ring': ink[10],

    '--bg-color': bg,
    '--panel-color': panel,
    '--panel-bg': panel,
    '--card-header-bg': cardHdr,
    '--card-hover': isLight ? 'rgba(12, 19, 34, 0.035)' : 'rgba(255, 255, 255, 0.035)',
    '--input-bg': ink[3],
    '--header-bg': raw.headerColor || base.headerColor,
    '--subnav-bg': ink[3],
    '--text-color': raw.textColor && !LEGACY_BG.has(raw.textColor) ? raw.textColor : base.textColor,
    '--muted-text': ink[10],
    '--border-color': isLight ? '#dbd6ca' : '#222c40',
    '--subborder-color': isLight ? '#e6e2d8' : '#192131',
    '--btn-bg': primary,
    '--btn-text': '#ffffff',
    '--grid-line': isLight ? '#d5d0c4' : '#1e283b',
    '--timer-display-bg': isLight ? '#faf8f4' : '#090d14',
    '--timer-display-border': isLight ? '#dbd6ca' : '#222c40',
    '--timer-display-shadow': isLight
      ? '0 0 0 1px rgba(12, 19, 34, 0.06), 0 1px 2px 0 rgba(12, 19, 34, 0.06)'
      : '0 0 0 0.5px rgba(255, 255, 255, 0.08), 0 1px 2px 0 rgba(0, 0, 0, 0.6)',
    '--timer-digits-shadow': 'none',
    '--timer-orange-bg': isLight ? '#fffbeb' : '#2b1608',
    '--timer-orange-color': isLight ? '#d97706' : '#f59e0b',
    '--timer-orange-border': isLight ? '#f59e0b' : '#b45309',
    '--timer-negative-bg': isLight ? '#fef2f2' : '#2d0c10',
    '--timer-negative-color': isLight ? '#dc2626' : '#f87171',
    '--timer-negative-border': isLight ? '#ef4444' : '#b91c1c',
    '--border-radius': '8px',
    '--scrollbar-thumb': isLight ? 'rgba(92, 85, 73, 0.28)' : 'rgba(141, 160, 192, 0.22)',
    '--scrollbar-thumb-hover': isLight ? 'rgba(92, 85, 73, 0.5)' : 'rgba(141, 160, 192, 0.45)',
    '--slider-track-bg': ink[3],
    '--slider-track-hover': ink[4],
    '--font-family': accessibility?.dyslexiaMode
      ? dyslexiaFont
      : (raw.fontFamily || base.fontFamily),
    '--font-serif': accessibility?.dyslexiaMode
      ? dyslexiaFont
      : "'Instrument Serif', 'Newsreader', Georgia, serif",
    '--font-mono': accessibility?.dyslexiaMode
      ? dyslexiaFont
      : "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"
  };
};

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
    theme: (raw.theme && typeof raw.theme === 'object' && !Array.isArray(raw.theme)) 
      ? { ...configMaster.theme, ...raw.theme } 
      : configMaster.theme,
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
