import React from 'react';
import { AlertTriangle, Download, Trash2, HelpCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const ConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  highlightText,
  submessage,
  confirmText,
  cancelText,
  type = 'info', // 'info' | 'load' | 'danger' | 'warning'
  loading = false
}) => {
  const { t } = useTranslation();
  if (!isOpen) return null;

  const displayTitle = title || t('common.areYouSure', '¿Estás seguro?');
  const displayConfirmText = confirmText || t('common.confirm', 'Aceptar');
  const displayCancelText = cancelText || t('common.cancel', 'Cancelar');

  const isDanger = type === 'danger';
  const isLoad = type === 'load';

  const iconConfig = {
    danger: {
      Icon: Trash2,
      bg: 'rgba(161, 60, 50, 0.15)',
      border: 'rgba(161, 60, 50, 0.35)',
      color: 'var(--danger-text)',
      btnBg: '#A13C32',
      btnHover: '#A13C32'
    },
    load: {
      Icon: Download,
      bg: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
      border: 'color-mix(in srgb, var(--btn-bg) 35.0%, transparent)',
      color: 'var(--info-text)',
      btnBg: 'var(--btn-bg)',
      btnHover: 'var(--btn-bg)'
    },
    warning: {
      Icon: AlertTriangle,
      bg: 'rgba(157, 114, 54, 0.15)',
      border: 'rgba(157, 114, 54, 0.35)',
      color: 'var(--warning-text)',
      btnBg: '#9D7236',
      btnHover: '#9D7236'
    },
    info: {
      Icon: HelpCircle,
      bg: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
      border: 'color-mix(in srgb, var(--btn-bg) 35.0%, transparent)',
      color: 'var(--info-text)',
      btnBg: 'var(--btn-bg)',
      btnHover: 'var(--btn-bg)'
    }
  }[type] || {
    Icon: HelpCircle,
    bg: 'color-mix(in srgb, var(--btn-bg) 15.0%, transparent)',
    border: 'color-mix(in srgb, var(--btn-bg) 35.0%, transparent)',
    color: 'var(--info-text)',
    btnBg: 'var(--btn-bg)',
    btnHover: 'var(--btn-bg)'
  };

  const { Icon, bg, border, color, btnBg } = iconConfig;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(5px)',
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        animation: 'fadeIn 0.15s ease'
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: 'var(--card-bg, #1F150C)',
          border: '1px solid var(--subborder-color, rgba(225, 220, 201, 0.12))',
          borderRadius: '14px',
          width: '100%',
          maxWidth: '430px',
          padding: '1.4rem',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(225, 220, 201, 0.05)',
          color: 'var(--text-color, #F4F0E4)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
          transform: 'scale(1)',
          animation: 'modalPop 0.15s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Encabezado con Icono */}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem' }}>
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '10px',
              backgroundColor: bg,
              border: `1px solid ${border}`,
              color: color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <Icon size={22} />
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', fontWeight: '700' }}>
              {displayTitle}
            </h3>
            <div style={{ fontSize: '0.82rem', color: 'var(--muted-text, #B9AA8D)', lineHeight: 1.45 }}>
              {message}
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--muted-text, #B9AA8D)',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
              display: 'flex',
              alignItems: 'center'
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Destacado de Archivo o Elemento */}
        {highlightText && (
          <div
            style={{
              backgroundColor: 'var(--card-sub-bg, rgba(225, 220, 201, 0.04))',
              border: '1px solid var(--subborder-color, rgba(225, 220, 201, 0.08))',
              borderRadius: '8px',
              padding: '0.65rem 0.85rem',
              fontSize: '0.82rem',
              fontWeight: '600',
              color: 'var(--text-color, #F4F0E4)',
              wordBreak: 'break-all',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem'
            }}
          >
            <span style={{ opacity: 0.6, fontSize: '0.75rem', fontWeight: 'normal' }}>{t('common.file', 'Archivo')}:</span>
            <span>{highlightText}</span>
          </div>
        )}

        {/* Submensaje de aviso */}
        {submessage && (
          <div
            style={{
              fontSize: '0.74rem',
              color: isDanger ? 'var(--danger-text)' : 'var(--muted-text, #B9AA8D)',
              backgroundColor: isDanger ? 'rgba(161, 60, 50, 0.08)' : 'transparent',
              padding: isDanger ? '0.4rem 0.6rem' : 0,
              borderRadius: '6px',
              border: isDanger ? '1px solid rgba(161, 60, 50, 0.2)' : 'none'
            }}
          >
            {submessage}
          </div>
        )}

        {/* Botones de Acción */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.2rem' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            style={{
              background: 'transparent',
              border: '1px solid var(--subborder-color, rgba(225, 220, 201, 0.15))',
              borderRadius: '7px',
              color: 'var(--text-color, #F4F0E4)',
              padding: '7px 14px',
              fontSize: '0.8rem',
              fontWeight: '500',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
          >
            {displayCancelText}
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            style={{
              backgroundColor: btnBg,
              color: '#F4F0E4',
              border: 'none',
              borderRadius: '7px',
              padding: '7px 16px',
              fontSize: '0.8rem',
              fontWeight: '600',
              cursor: 'pointer',
              boxShadow: `0 4px 12px ${bg}`,
              transition: 'all 0.15s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem'
            }}
          >
            {displayConfirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmModal;
