import React, { Suspense } from 'react';
import { GripVertical, X } from 'lucide-react';
import WidgetRegistry from '../widgets/WidgetRegistry';
import { WIDGET_METADATA } from '../panels/WidgetSidebar';
import WidgetSkeleton from '../skeletons/WidgetSkeleton';
import WidgetErrorBoundary from '../common/WidgetErrorBoundary';

const WidgetCard = ({
  widget,
  cellW,
  cellH,
  gap,
  isLight,
  isEditMode = false,
  isInteracting,
  isFocused,
  isDraggingThis,
  isResizingThis,
  onFocus,
  onStartDrag,
  onStartResize,
  onRemove
}) => {
  const { i: id, col, row, colSpan, rowSpan } = widget;
  const x = gap + col * (cellW + gap);
  const y = gap + row * (cellH + gap);
  const width = colSpan * cellW + (colSpan - 1) * gap;
  const height = rowSpan * cellH + (rowSpan - 1) * gap;

  const WidgetComponent = WidgetRegistry[id];
  const meta = WIDGET_METADATA[id] || { title: id, category: 'Módulo' };

  const computedZIndex = isInteracting ? 100 : (isFocused ? 50 : 1);

  return (
    <div
      className={`widget-card tactile-card ${isInteracting ? 'is-interacting' : ''}`}
      onMouseDown={onFocus}
      onTouchStart={onFocus}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width,
        height,
        backgroundColor: 'var(--surface-raised)',
        borderRadius: '8px',
        boxShadow: isInteracting
          ? '0 0 0 1.5px var(--btn-bg), var(--shadow-modal)'
          : isEditMode
            ? '0 0 0 1px color-mix(in srgb, var(--btn-bg) 42%, transparent), var(--shadow-card)'
            : 'var(--shadow-card)',
        display: 'flex',
        flexDirection: 'column',
        transition: isInteracting
          ? 'none'
          : 'left 160ms var(--ease-out-strong), top 160ms var(--ease-out-strong), width 160ms var(--ease-out-strong), height 160ms var(--ease-out-strong), box-shadow 150ms var(--ease-out-strong)',
        zIndex: computedZIndex,
        transform: isDraggingThis ? 'scale(1.008)' : 'scale(1)',
        overflow: 'hidden'
      }}
    >
      {/* ── MODO EDICIÓN ("Blueprint Mode"): Barra de control táctil superior y tirador de esquina ── */}
      {isEditMode && (
        <>
          <div
            onMouseDown={onStartDrag}
            onTouchStart={onStartDrag}
            style={{
              height: '28px',
              minHeight: '28px',
              padding: '0 0.5rem',
              backgroundColor: 'color-mix(in srgb, var(--btn-bg) 10%, var(--surface-well))',
              borderBottom: '0.5px solid var(--hairline)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              cursor: isDraggingThis ? 'grabbing' : 'grab',
              userSelect: 'none',
              zIndex: 25
            }}
            title={`Arrastrar módulo: ${meta.title}`}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', minWidth: 0 }}>
              <GripVertical size={13} style={{ color: 'var(--ink-10)', flexShrink: 0 }} />
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: 'var(--ink-12)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {meta.title}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
              <span
                className="tabular-nums"
                style={{
                  fontSize: '0.65rem',
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 600,
                  color: 'var(--ink-10)',
                  backgroundColor: 'var(--surface-control)',
                  padding: '1px 5px',
                  borderRadius: '4px',
                  boxShadow: 'var(--shadow-button)'
                }}
              >
                {colSpan}×{rowSpan}
              </span>
              <button
                type="button"
                onMouseDown={e => e.stopPropagation()}
                onTouchStart={e => e.stopPropagation()}
                onClick={onRemove}
                style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '4px',
                  border: 'none',
                  backgroundColor: 'transparent',
                  color: 'var(--ink-10)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  padding: 0
                }}
                title={`Quitar módulo (${meta.title})`}
              >
                <X size={13} />
              </button>
            </div>
          </div>

          {/* Handle de Resize en la esquina inferior derecha */}
          <div
            onMouseDown={onStartResize}
            onTouchStart={onStartResize}
            style={{
              position: 'absolute',
              bottom: 0,
              right: 0,
              width: '20px',
              height: '20px',
              cursor: 'nwse-resize',
              opacity: isResizingThis ? 1 : 0.75,
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'flex-end',
              padding: '4px',
              color: 'var(--btn-bg)',
              zIndex: 30
            }}
            title="Arrastrar esquina para redimensionar módulo"
          >
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M10 2L2 10M10 6L6 10" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
          </div>
        </>
      )}

      {/* ── CONTENIDO DEL MÓDULO (Con soporte CSS @container) ── */}
      <div
        className="tactile-widget-container"
        style={{
          flex: 1,
          pointerEvents: isInteracting ? 'none' : 'auto'
        }}
      >
        {WidgetComponent ? (
          <WidgetErrorBoundary widgetId={id} widgetTitle={meta.title} isLight={isLight}>
            <Suspense fallback={<WidgetSkeleton widgetId={id} meta={meta} isLight={isLight} />}>
              <WidgetComponent isLight={isLight} />
            </Suspense>
          </WidgetErrorBoundary>
        ) : (
          <div style={{ padding: '1rem', color: 'var(--ink-10)', textAlign: 'center', fontSize: '0.8125rem' }}>
            Módulo: {id}
          </div>
        )}
      </div>
    </div>
  );
};

export default React.memo(WidgetCard);
