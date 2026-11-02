import React from 'react';
import { Landmark, Scroll } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const DashboardSubheader = ({
  nombreComite,
  agendaSesion,
  tipoSesion = 'formal',
  cambiarTipoSesion,
  isLight = false
}) => {
  const { t } = useTranslation();

  return (
    <div style={{
      position: 'relative',
      zIndex: 900,
      backgroundColor: 'var(--card-header-bg)',
      borderBottom: '1px solid var(--subborder-color)',
      padding: '0.4rem 1.25rem',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      fontSize: '0.8rem',
      color: 'var(--text-color)',
      gap: '0.75rem',
      flexWrap: 'wrap'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0, flex: 1, overflow: 'hidden' }}>
        {/* Badge Comité */}
        {nombreComite ? (
          <span
            title={nombreComite}
            style={{
              fontSize: '0.7rem',
              fontWeight: '700',
              color: 'var(--btn-text)',
              backgroundColor: 'var(--btn-bg)',
              padding: '0.2rem 0.55rem',
              borderRadius: '6px',
              letterSpacing: '0.02em',
              whiteSpace: 'nowrap',
              maxWidth: '240px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              flexShrink: 0,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              boxShadow: '0 1px 2px rgba(0,0,0,0.1)'
            }}
          >
            <Landmark size={12} style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {nombreComite}
            </span>
          </span>
        ) : (
          <span style={{
            fontSize: '0.7rem',
            fontWeight: '600',
            color: 'var(--muted-text)',
            backgroundColor: isLight ? 'rgba(0,0,0,0.04)' : 'rgba(225, 220, 201, 0.04)',
            border: '1px dashed var(--border-color)',
            padding: '0.2rem 0.55rem',
            borderRadius: '6px',
            whiteSpace: 'nowrap',
            flexShrink: 0,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem'
          }}>
            <Landmark size={12} /> {t('header.noCommittee', 'Sin comité')}
          </span>
        )}

        {/* Separador */}
        <span style={{ opacity: 0.25, flexShrink: 0 }}>·</span>

        {/* Tema de Agenda */}
        {agendaSesion?.temaActual ? (
          <>
            <Scroll size={13} style={{ opacity: 0.7, flexShrink: 0 }} />
            <span style={{ fontWeight: '600', opacity: 0.9, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {agendaSesion.temaActual}
            </span>
          </>
        ) : (
          <span style={{ fontWeight: '500', opacity: 0.4, fontStyle: 'italic', fontSize: '0.78rem' }}>
            {t('header.noAgenda', 'Agenda no establecida')}
          </span>
        )}
      </div>

      {/* Selector Rápido de Estado de Sesión (Mesa Directiva) */}
      {cambiarTipoSesion && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          backgroundColor: isLight ? '#D6CEB8' : 'rgba(225, 220, 201, 0.08)',
          borderRadius: '8px',
          padding: '2px',
          gap: '2px'
        }}>
          {[
            { id: 'formal', label: 'Formal', color: 'var(--success-text)', bg: 'rgba(96, 115, 77, 0.18)' },
            { id: 'informal', label: 'Informal', color: 'var(--warning-text)', bg: 'rgba(157, 114, 54, 0.18)' },
            { id: 'receso', label: 'Receso', color: 'var(--purple-text)', bg: 'color-mix(in srgb, var(--accent-color) 18.0%, transparent)' },
            { id: 'votacion', label: 'Votando', color: 'var(--info-text)', bg: 'color-mix(in srgb, var(--btn-bg) 18.0%, transparent)' }
          ].map(s => {
            const isActivo = (tipoSesion || 'formal') === s.id;
            return (
              <button
                key={s.id}
                onClick={() => cambiarTipoSesion(s.id)}
                style={{
                  padding: '0.25rem 0.6rem',
                  borderRadius: '6px',
                  border: isActivo ? `1px solid ${s.color}` : '1px solid transparent',
                  backgroundColor: isActivo ? (isLight ? '#F4F0E4' : s.bg) : 'transparent',
                  color: isActivo ? s.color : 'var(--muted-text)',
                  fontWeight: isActivo ? '800' : '600',
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  boxShadow: isActivo ? `0 0 8px color-mix(in srgb, ${s.color} 20.0%, transparent)` : 'none',
                  transition: 'all 0.15s ease'
                }}
                title={`Cambiar estado de sesión a ${s.label}`}
              >
                <span style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  backgroundColor: s.color,
                  boxShadow: isActivo ? `0 0 6px ${s.color}` : 'none'
                }} />
                {s.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DashboardSubheader;
