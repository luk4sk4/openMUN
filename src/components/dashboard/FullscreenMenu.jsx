import React, { useState, useRef } from 'react';
import { Minimize2, ChevronDown, Home, Sun, Moon, Users, Scale } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { TAB_CONFIG } from '../../utils/dashboardTabs';
import OpenMunLogo from '../common/OpenMunLogo';

const FullscreenMenu = ({
  activeTab,
  setActiveTab,
  tabs,
  toggleMaximize,
  isLight,
  toggleThemeMode,
  nombreComite,
  agendaSesion,
  tipoSesion = 'formal',
  paises = []
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const closeTimer = useRef(null);

  const startClose = () => {
    closeTimer.current = setTimeout(() => setOpen(false), 160);
  };

  const cancelClose = () => {
    clearTimeout(closeTimer.current);
  };

  const ActiveIcon = TAB_CONFIG[activeTab]?.Icon || Home;
  const currentTabLabel = t(TAB_CONFIG[activeTab]?.labelKey, TAB_CONFIG[activeTab]?.label || activeTab);

  const totalPaises = paises.length;
  const totalAsistentes = paises.filter(p => p.estatus === 'Presente' || p.estatus === 'Presente y Votando').length;
  const mayoriaSimple = totalAsistentes > 0 ? Math.floor(totalAsistentes / 2) + 1 : 0;

  const sessionLabels = {
    formal: { label: t('subheader.formal', 'Debate Formal'), dot: '#10b981' },
    informal: { label: t('subheader.informal', 'Caucus Informal'), dot: '#f59e0b' },
    receso: { label: t('subheader.recess', 'En Receso'), dot: '#a855f7' },
    votacion: { label: t('subheader.voting', 'En Votación Oficial'), dot: '#3b82f6' }
  };
  const currentSessionMeta = sessionLabels[tipoSesion] || sessionLabels.formal;

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 9500,
        height: '54px',
        padding: '0 1.5rem',
        backgroundColor: 'var(--surface-panel)',
        borderBottom: '0.5px solid var(--hairline)',
        boxShadow: 'var(--shadow-card)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
        userSelect: 'none'
      }}
    >
      {/* ── IZQUIERDA: Identidad de Retransmisión Oficial (Emblema + Comité en Serif + Tema) ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0, flex: 1 }}>
        <OpenMunLogo height={26} isLight={isLight} showText={false} />
        <div style={{ width: '0.5px', height: '22px', backgroundColor: 'var(--hairline-strong)' }} />
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.75rem', minWidth: 0, overflow: 'hidden' }}>
          <span
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '1.3rem',
              fontWeight: 400,
              letterSpacing: '0.01em',
              color: 'var(--ink-12)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis'
            }}
          >
            {nombreComite || t('header.noCommittee', 'Asamblea General · Naciones Unidas')}
          </span>
          {agendaSesion?.temaActual && (
            <span
              style={{
                fontSize: '0.84rem',
                fontWeight: 500,
                color: 'var(--ink-10)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              — {agendaSesion.temaActual}
            </span>
          )}
        </div>
      </div>

      {/* ── DERECHA: Marcadores de Sala en Vivo + Selector Táctil de Vista ── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexShrink: 0, position: 'relative' }}>
        {/* Píldora de Estado Parlamentario */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            height: '30px',
            padding: '0 0.7rem',
            borderRadius: '9999px',
            backgroundColor: 'var(--surface-well)',
            color: 'var(--ink-12)',
            fontSize: '0.76rem',
            fontWeight: 600
          }}
        >
          <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: currentSessionMeta.dot }} />
          <span>{currentSessionMeta.label}</span>
        </div>

        {/* Píldora de Quórum y Mayoría para Delegados */}
        {totalPaises > 0 && (
          <div
            className="tabular-nums"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.65rem',
              height: '30px',
              padding: '0 0.75rem',
              borderRadius: '9999px',
              backgroundColor: 'var(--surface-control)',
              boxShadow: 'var(--shadow-button)',
              fontSize: '0.76rem',
              fontWeight: 500,
              color: 'var(--ink-11)'
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <Users size={13} style={{ color: 'var(--ink-9)' }} />
              <strong style={{ color: 'var(--ink-12)' }}>{totalAsistentes}</strong>/{totalPaises}
            </span>
            <span style={{ width: '0.5px', height: '12px', backgroundColor: 'var(--hairline-strong)' }} />
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <Scale size={13} style={{ color: 'var(--accent-gold)' }} />
              <span>May: <strong style={{ color: 'var(--ink-12)' }}>{mayoriaSimple}</strong></span>
            </span>
          </div>
        )}

        {/* Botón Modo Claro / Oscuro para adaptar al Proyector al instante */}
        {toggleThemeMode && (
          <button
            type="button"
            onClick={toggleThemeMode}
            className="tactile-btn-secondary"
            style={{ width: '30px', height: '30px', padding: 0 }}
            title={isLight ? 'Modo Oscuro' : 'Modo Claro (Proyector)'}
          >
            {isLight ? <Moon size={14} /> : <Sun size={14} />}
          </button>
        )}

        {/* Selector de Fase y Salida de Proyector */}
        <div
          onMouseEnter={() => { cancelClose(); setOpen(true); }}
          onMouseLeave={startClose}
          style={{ position: 'relative' }}
        >
          <button
            type="button"
            onClick={() => setOpen(prev => !prev)}
            className="tactile-btn-secondary"
            style={{ height: '30px', padding: '0 0.65rem', gap: '0.4rem' }}
          >
            <ActiveIcon size={13} />
            <span>{currentTabLabel}</span>
            <ChevronDown
              size={13}
              style={{
                color: 'var(--ink-9)',
                transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 150ms var(--ease-out-strong)'
              }}
            />
          </button>

          {/* Menú Desplegable Táctil */}
          <div
            style={{
              position: 'absolute',
              top: 'calc(100% + 6px)',
              right: 0,
              minWidth: '190px',
              backgroundColor: 'var(--surface-raised)',
              borderRadius: '8px',
              boxShadow: 'var(--shadow-menu)',
              padding: '4px',
              opacity: open ? 1 : 0,
              transform: open ? 'scale(1)' : 'scale(0.97)',
              transformOrigin: 'top right',
              transition: open
                ? 'opacity 150ms var(--ease-out-strong), transform 150ms var(--ease-out-strong)'
                : 'opacity 120ms var(--ease-out-strong), transform 120ms var(--ease-out-strong)',
              pointerEvents: open ? 'auto' : 'none',
              zIndex: 9999
            }}
          >
            {tabs.map(tab => {
              const isActive = activeTab === tab;
              const TabIcon = TAB_CONFIG[tab]?.Icon || Home;
              const tabLabel = t(TAB_CONFIG[tab]?.labelKey, TAB_CONFIG[tab]?.label || tab);
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => { setActiveTab(tab); setOpen(false); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    width: '100%',
                    height: '34px',
                    padding: '0 0.65rem',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: isActive ? 'var(--surface-well-focus)' : 'transparent',
                    color: isActive ? 'var(--ink-12)' : 'var(--ink-11)',
                    fontWeight: isActive ? 600 : 500,
                    fontSize: '0.8125rem',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <TabIcon size={14} />
                  <span>{tabLabel}</span>
                </button>
              );
            })}

            <div style={{ height: '0.5px', backgroundColor: 'var(--hairline)', margin: '4px 0' }} />

            <button
              type="button"
              onClick={() => { toggleMaximize(); setOpen(false); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                width: '100%',
                height: '34px',
                padding: '0 0.65rem',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: 'transparent',
                color: '#ef4444',
                fontWeight: 500,
                fontSize: '0.8125rem',
                cursor: 'pointer',
                textAlign: 'left'
              }}
            >
              <Minimize2 size={14} />
              <span>{t('header.exitFullscreen', 'Salir de Modo Proyector')}</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default FullscreenMenu;
