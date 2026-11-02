import React, { useState, useEffect } from 'react';
import { X, Type, Eye, Palette, Sun, Moon, RotateCcw, Flame, Globe, Minimize2, LayoutGrid, Monitor } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAccessibility, defaultDark, defaultLight } from '../../context/AccessibilityContext';
import LanguageSelector from '../common/LanguageSelector';

const ToggleSwitch = ({ checked, onChange, activeColor = 'var(--btn-bg)', label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={onChange}
    style={{
      position: 'relative',
      width: '40px',
      height: '22px',
      borderRadius: '999px',
      backgroundColor: checked ? activeColor : 'rgba(102, 83, 61, 0.28)',
      border: '1px solid transparent',
      cursor: 'pointer',
      padding: 0,
      flexShrink: 0,
      transition: 'background-color 0.2s ease'
    }}
  >
    <span
      style={{
        position: 'absolute',
        top: '2px',
        left: checked ? '20px' : '2px',
        width: '16px',
        height: '16px',
        borderRadius: '50%',
        backgroundColor: '#F4F0E4',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.3)',
        transition: 'left 0.18s cubic-bezier(0.16, 1, 0.3, 1)'
      }}
    />
  </button>
);

const AccessibilityModal = ({
  isOpen: propIsOpen,
  onClose: propOnClose,
  config: propConfig,
  setConfig: propSetConfig
}) => {
  const { t } = useTranslation();
  const context = useAccessibility();
  const isOpen = propIsOpen !== undefined ? propIsOpen : context?.isAccessOpen;
  const onClose = propOnClose || context?.closeAccessibilityModal;
  const config = propConfig || context?.config;
  const setConfig = propSetConfig || context?.setConfig;

  const [bannerCrisisHabilitado, setBannerCrisisHabilitado] = useState(() => {
    const saved = localStorage.getItem('openmun_permanent_banner_enabled');
    return saved !== null ? saved === 'true' : true;
  });

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !config) return null;

  const handleToggleBannerCrisis = () => {
    const nuevoValor = !bannerCrisisHabilitado;
    setBannerCrisisHabilitado(nuevoValor);
    localStorage.setItem('openmun_permanent_banner_enabled', String(nuevoValor));
    window.dispatchEvent(new CustomEvent('openmun_crisis_update'));
  };

  const accConfig = config.accessibility || {
    dyslexiaMode: false,
    fontSizeScale: 1,
    colorblindMode: 'none',
    themeMode: 'dark',
    densityMode: 'standard'
  };
  const isLight = accConfig.themeMode === 'light';
  const densityMode = accConfig.densityMode || 'standard';
  const currentTheme = config.theme || (isLight ? defaultLight : defaultDark);

  const handleDensityModeChange = (mode) => {
    setConfig(prev => ({
      ...prev,
      accessibility: {
        ...prev.accessibility,
        densityMode: mode
      }
    }));
  };

  const handleToggleDyslexia = () => {
    setConfig(prev => ({
      ...prev,
      accessibility: {
        ...prev.accessibility,
        dyslexiaMode: !prev.accessibility?.dyslexiaMode
      }
    }));
  };

  const handleFontSizeChange = (e) => {
    setConfig(prev => ({
      ...prev,
      accessibility: {
        ...prev.accessibility,
        fontSizeScale: parseFloat(e.target.value)
      }
    }));
  };

  const handleResetFontSize = () => {
    setConfig(prev => ({
      ...prev,
      accessibility: {
        ...prev.accessibility,
        fontSizeScale: 1
      }
    }));
  };

  const handleColorblindChange = (e) => {
    setConfig(prev => ({
      ...prev,
      accessibility: {
        ...prev.accessibility,
        colorblindMode: e.target.value
      }
    }));
  };

  const handleThemeModeChange = (mode) => {
    const isNowLight = mode === 'light';
    const newTheme = isNowLight ? { ...defaultLight } : { ...defaultDark };

    setConfig(prev => ({
      ...prev,
      theme: newTheme,
      accessibility: {
        ...prev.accessibility,
        themeMode: mode
      }
    }));
  };

  const handleColorChange = (key, value) => {
    setConfig(prev => ({
      ...prev,
      theme: {
        ...(prev.theme || (isLight ? defaultLight : defaultDark)),
        [key]: value
      }
    }));
  };

  const handleResetColors = () => {
    const baseTheme = isLight ? { ...defaultLight } : { ...defaultDark };
    setConfig(prev => ({
      ...prev,
      theme: baseTheme
    }));
  };

  const colorItems = [
    { key: 'backgroundColor', label: t('accessibility.colorMainBg', 'Fondo Principal') },
    { key: 'panelColor', label: t('accessibility.colorPanels', 'Paneles y Widgets') },
    { key: 'cardHeaderColor', label: t('accessibility.colorWidgetHeader', 'Cabecera Widgets') },
    { key: 'headerColor', label: t('accessibility.colorTopBar', 'Barra Superior') },
    { key: 'subnavColor', label: t('accessibility.colorTabMenu', 'Menú de Pestañas') },
    { key: 'primaryColor', label: t('accessibility.colorPrimary', 'Color Primario') },
    { key: 'textColor', label: t('accessibility.colorText', 'Color de Texto') }
  ];

  const cardStyle = {
    padding: '0.9rem 1rem',
    backgroundColor: 'var(--card-header-bg)',
    border: '1px solid var(--subborder-color)',
    borderRadius: '10px'
  };

  const segmentedTrackStyle = {
    display: 'grid',
    backgroundColor: 'var(--bg-color)',
    border: '1px solid var(--subborder-color)',
    borderRadius: '8px',
    padding: '3px',
    gap: '3px'
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(5px)',
        WebkitBackdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10000,
        padding: '1.25rem'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          backgroundColor: 'var(--panel-color)',
          border: '1px solid var(--border-color)',
          color: 'var(--text-color)',
          borderRadius: '14px',
          width: '100%',
          maxWidth: '620px',
          maxHeight: 'calc(100vh - 2.5rem)',
          boxShadow: isLight
            ? '0 20px 45px color-mix(in srgb, var(--panel-color) 16.0%, transparent)'
            : '0 24px 50px rgba(0, 0, 0, 0.65)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          animation: 'fadeScaleIn 0.16s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      >
        {/* Cabecera */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '1rem 1.25rem',
          borderBottom: '1px solid var(--subborder-color)',
          backgroundColor: 'var(--card-header-bg)',
          flexShrink: 0
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div style={{
              width: '34px',
              height: '34px',
              borderRadius: '8px',
              backgroundColor: 'color-mix(in srgb, var(--btn-bg) 14.0%, transparent)',
              color: 'var(--btn-bg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <Eye size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: '700', lineHeight: 1.2 }}>
                {t('accessibility.title', 'Accesibilidad y Tema')}
              </h2>
              <div style={{ fontSize: '0.74rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                {t('accessibility.subtitle', 'Apariencia, escala visual, lectura e idioma')}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Cerrar"
            style={{
              background: 'transparent',
              border: '1px solid transparent',
              color: 'var(--muted-text)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '6px',
              borderRadius: '7px',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={e => {
              e.currentTarget.style.color = 'var(--text-color)';
              e.currentTarget.style.backgroundColor = 'var(--bg-color)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.color = 'var(--muted-text)';
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Contenido */}
        <div style={{
          padding: '1.15rem 1.25rem',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem'
        }}>
          {/* FILA 1: TEMA VISUAL + IDIOMA */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '0.75rem'
          }}>
            {/* Tema Visual */}
            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.6rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '600', fontSize: '0.86rem' }}>
                {isLight ? <Sun size={15} style={{ color: 'var(--warning-text)' }} /> : <Moon size={15} style={{ color: 'var(--info-text)' }} />}
                <span>{t('accessibility.themeMode', 'Tema Visual')}</span>
              </div>
              <div style={{ ...segmentedTrackStyle, gridTemplateColumns: '1fr 1fr' }}>
                <button
                  type="button"
                  onClick={() => handleThemeModeChange('dark')}
                  style={{
                    padding: '0.42rem 0.6rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    backgroundColor: !isLight ? 'var(--btn-bg)' : 'transparent',
                    color: !isLight ? 'var(--btn-text)' : 'var(--muted-text)',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontWeight: '600',
                    fontSize: '0.8rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Moon size={14} /> {t('accessibility.dark', 'Oscuro')}
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeModeChange('light')}
                  style={{
                    padding: '0.42rem 0.6rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    backgroundColor: isLight ? 'var(--btn-bg)' : 'transparent',
                    color: isLight ? 'var(--btn-text)' : 'var(--muted-text)',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontWeight: '600',
                    fontSize: '0.8rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Sun size={14} /> {t('accessibility.light', 'Claro')}
                </button>
              </div>
            </div>

            {/* Idioma */}
            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.6rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '600', fontSize: '0.86rem' }}>
                  <Globe size={15} style={{ color: 'var(--btn-bg)' }} />
                  <span>{t('accessibility.languageSelect', 'Idioma de la Aplicación')}</span>
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                  {t('accessibility.languageSelectDesc', 'Idioma principal de la interfaz')}
                </div>
              </div>
              <LanguageSelector showIcon={false} style={{ width: '100%' }} />
            </div>
          </div>

          {/* FILA 2: DENSIDAD + TAMAÑO DE LETRA */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '0.75rem'
          }}>
            {/* Densidad de Interfaz */}
            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.6rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '600', fontSize: '0.86rem' }}>
                  <LayoutGrid size={15} style={{ color: 'var(--btn-bg)' }} />
                  <span>{t('accessibility.densityMode', 'Densidad de Interfaz')}</span>
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                  {t('accessibility.densityModeDesc', 'Espaciado para portátil, monitor o proyector')}
                </div>
              </div>

              <div style={{ ...segmentedTrackStyle, gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {[
                  { id: 'compact', label: t('accessibility.densityCompact', 'Compacta'), Icon: Minimize2 },
                  { id: 'standard', label: t('accessibility.densityStandard', 'Estándar'), Icon: LayoutGrid },
                  { id: 'projector', label: t('accessibility.densityProjector', 'Proyector'), Icon: Monitor }
                ].map(({ id, label, Icon }) => {
                  const active = densityMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleDensityModeChange(id)}
                      style={{
                        padding: '0.4rem 0.35rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.3rem',
                        backgroundColor: active ? 'var(--btn-bg)' : 'transparent',
                        color: active ? 'var(--btn-text)' : 'var(--muted-text)',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontWeight: '600',
                        fontSize: '0.75rem',
                        transition: 'all 0.15s ease',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <Icon size={12} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tamaño de Letra */}
            <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '0.45rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '600', fontSize: '0.86rem' }}>
                  <Type size={15} style={{ color: 'var(--btn-bg)' }} />
                  <span>{t('accessibility.fontSize', 'Tamaño de Letra')}</span>
                </div>
                <button
                  type="button"
                  onClick={handleResetFontSize}
                  title="Restablecer a 1.0x"
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: '700',
                    padding: '2px 7px',
                    borderRadius: '5px',
                    backgroundColor: 'var(--bg-color)',
                    border: '1px solid var(--subborder-color)',
                    color: 'var(--text-color)',
                    cursor: 'pointer'
                  }}
                >
                  {Number(accConfig.fontSizeScale || 1).toFixed(2).replace(/\.00$/, '.0')}x
                </button>
              </div>

              <div>
                <input
                  type="range"
                  min="0.8"
                  max="1.5"
                  step="0.05"
                  value={accConfig.fontSizeScale || 1}
                  onChange={handleFontSizeChange}
                  style={{ width: '100%', cursor: 'pointer', accentColor: 'var(--btn-bg)' }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.7rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                  <span>0.8x</span>
                  <span>1.0x</span>
                  <span>1.5x</span>
                </div>
              </div>
            </div>
          </div>

          {/* FILA 3: LECTURA, VISIÓN Y ALERTAS */}
          <div style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* Modo Dislexia */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '600', fontSize: '0.86rem' }}>
                  <Type size={15} style={{ color: 'var(--btn-bg)' }} />
                  <span>{t('accessibility.dyslexiaMode', 'Modo Dislexia')}</span>
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                  {t('accessibility.dyslexiaDesc', 'Tipografía OpenDyslexic con espaciado optimizado para lectura')}
                </div>
              </div>
              <ToggleSwitch
                checked={!!accConfig.dyslexiaMode}
                onChange={handleToggleDyslexia}
                label={t('accessibility.dyslexiaMode', 'Modo Dislexia')}
              />
            </div>

            <div style={{ height: '1px', backgroundColor: 'var(--subborder-color)' }} />

            {/* Filtro de Daltonismo */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 200px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '600', fontSize: '0.86rem' }}>
                  <Eye size={15} style={{ color: 'var(--btn-bg)' }} />
                  <span>{t('accessibility.colorblind', 'Filtro de Daltonismo')}</span>
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                  {t('accessibility.colorblindDesc', 'Adapta el contraste cromático de toda la plataforma')}
                </div>
              </div>
              <select
                value={accConfig.colorblindMode || 'none'}
                onChange={handleColorblindChange}
                style={{
                  padding: '0.42rem 0.65rem',
                  backgroundColor: 'var(--bg-color)',
                  color: 'var(--text-color)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '7px',
                  cursor: 'pointer',
                  fontSize: '0.8rem',
                  fontWeight: '600',
                  outline: 'none',
                  minWidth: '190px'
                }}
              >
                <option value="none">{t('accessibility.colorblindNone', 'Ninguno (Normal)')}</option>
                <option value="protanopia">{t('accessibility.colorblindProtanopia', 'Protanopía (Rojo-Verde)')}</option>
                <option value="deuteranopia">{t('accessibility.colorblindDeuteranopia', 'Deuteranopía (Verde-Rojo)')}</option>
                <option value="tritanopia">{t('accessibility.colorblindTritanopia', 'Tritanopía (Azul-Amarillo)')}</option>
                <option value="achromatopsia">{t('accessibility.colorblindAchromatopsia', 'Acromatopsia (Escala de grises)')}</option>
              </select>
            </div>

            <div style={{ height: '1px', backgroundColor: 'var(--subborder-color)' }} />

            {/* Banner Permanente de Crisis */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '600', fontSize: '0.86rem' }}>
                  <Flame size={15} color="var(--danger-text)" />
                  <span>{t('accessibility.crisisBanner', 'Banner Permanente de Crisis')}</span>
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                  {t('accessibility.crisisBannerDesc', 'Muestra la alerta activa en la parte superior de las pantallas de la Mesa')}
                </div>
              </div>
              <ToggleSwitch
                checked={bannerCrisisHabilitado}
                onChange={handleToggleBannerCrisis}
                activeColor="#A13C32"
                label={t('accessibility.crisisBanner', 'Banner Permanente de Crisis')}
              />
            </div>
          </div>

          {/* FILA 4: PALETA DE COLORES PERSONALIZADA */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: '600', fontSize: '0.86rem' }}>
                  <Palette size={15} style={{ color: 'var(--btn-bg)' }} />
                  <span>{t('accessibility.colorControls', 'Paleta de Colores')}</span>
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--muted-text)', marginTop: '2px' }}>
                  {t('accessibility.colorControlsDesc', 'Personaliza los tonos del tema actual')}
                </div>
              </div>
              <button
                type="button"
                onClick={handleResetColors}
                title="Restablecer a colores predeterminados"
                style={{
                  background: 'var(--bg-color)',
                  border: '1px solid var(--border-color)',
                  color: 'var(--text-color)',
                  cursor: 'pointer',
                  padding: '0.35rem 0.65rem',
                  borderRadius: '6px',
                  fontSize: '0.73rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontWeight: '600',
                  transition: 'all 0.15s ease'
                }}
              >
                <RotateCcw size={12} /> {t('common.reset', 'Restablecer')}
              </button>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(165px, 1fr))',
              gap: '0.5rem'
            }}>
              {colorItems.map(({ key, label }) => {
                const colorValue = currentTheme[key] || (isLight ? defaultLight[key] : defaultDark[key]);
                return (
                  <label
                    key={key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.55rem',
                      padding: '0.45rem 0.6rem',
                      backgroundColor: 'var(--bg-color)',
                      border: '1px solid var(--subborder-color)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      transition: 'border-color 0.15s ease'
                    }}
                  >
                    <span style={{
                      position: 'relative',
                      width: '24px',
                      height: '24px',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      border: '1px solid var(--border-color)',
                      flexShrink: 0,
                      boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.1)'
                    }}>
                      <input
                        type="color"
                        value={colorValue}
                        onChange={(e) => handleColorChange(key, e.target.value)}
                        style={{
                          position: 'absolute',
                          top: '-50%',
                          left: '-50%',
                          width: '200%',
                          height: '200%',
                          cursor: 'pointer',
                          border: 'none',
                          padding: 0
                        }}
                      />
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{
                        fontSize: '0.76rem',
                        fontWeight: '600',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}>
                        {label}
                      </div>
                      <div style={{
                        fontSize: '0.68rem',
                        color: 'var(--muted-text)',
                        fontFamily: 'monospace',
                        textTransform: 'uppercase'
                      }}>
                        {colorValue}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AccessibilityModal;
