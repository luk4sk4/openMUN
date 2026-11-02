import React from 'react';

const FeatureCard = ({
  icon: IconComponent,
  title,
  desc,
  surfaceBg,
  borderColor,
  textPrimary,
  accentColor,
  isLight,
}) => (
  <div
    style={{
      backgroundColor: surfaceBg,
      border: `1px solid ${borderColor}`,
      borderRadius: 'var(--card-radius, 16px)',
      boxShadow: 'var(--card-shadow)',
      padding: '1.25rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '1rem',
    }}
  >
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: '38px',
        height: '38px',
        borderRadius: 'var(--card-inner-radius, 8px)',
        backgroundColor: isLight ? 'color-mix(in srgb, var(--btn-bg) 10.0%, transparent)' : 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
        color: accentColor,
      }}
    >
      <IconComponent size={20} />
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
      <h3
        style={{
          fontSize: '1rem',
          fontWeight: '700',
          margin: 0,
          color: textPrimary,
        }}
      >
        {title}
      </h3>
      <p
        style={{
          fontSize: '0.86rem',
          lineHeight: '1.5',
          color: 'var(--muted-text)',
          margin: 0,
        }}
      >
        {desc}
      </p>
    </div>
  </div>
);

export default FeatureCard;
