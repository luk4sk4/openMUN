import React, { useMemo } from 'react';
import { LayoutGrid, RotateCcw, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { COLS, GAP } from '../../utils/gridUtils';
import WidgetCard from './WidgetCard';

const WidgetGridBoard = ({
  boardRef,
  boardW,
  boardHeight,
  maxRowUsed,
  cellW,
  cellH,
  widgets,
  isLight,
  isEditMode = false,
  isSidebarOpen = false,
  handleResetDefault,
  setIsSidebarOpen,
  activeInteraction,
  focusedWidgetId,
  setFocusedWidgetId,
  handleStartDrag,
  handleStartResize,
  removeWidget
}) => {
  const { t } = useTranslation();
  const showBlueprintGrid = isEditMode || isSidebarOpen || Boolean(activeInteraction);

  const gridCells = useMemo(() => {
    if (!showBlueprintGrid || boardW <= 0 || !maxRowUsed) return null;
    return Array.from({ length: maxRowUsed }, (_, row) =>
      Array.from({ length: COLS }, (_, col) => {
        const x = GAP + col * (cellW + GAP);
        const y = GAP + row * (cellH + GAP);
        return (
          <div
            key={`cell-${col}-${row}`}
            style={{
              position: 'absolute',
              left: x,
              top: y,
              width: cellW,
              height: cellH,
              border: '0.5px dashed var(--grid-line)',
              borderRadius: '8px',
              backgroundColor: 'transparent',
              pointerEvents: 'none',
              opacity: 0.65,
              transition: 'opacity 150ms var(--ease-out-strong)'
            }}
          />
        );
      })
    );
  }, [showBlueprintGrid, boardW, maxRowUsed, cellW, cellH]);

  return (
    <main
      style={{
        flex: 1,
        padding: '0.5rem 0.85rem 1.25rem 0.85rem',
        userSelect: activeInteraction ? 'none' : 'auto',
        overflowX: 'hidden'
      }}
    >
      <div
        ref={boardRef}
        style={{
          position: 'relative',
          width: '100%',
          height: widgets.length === 0 ? '420px' : `${boardHeight}px`,
          minHeight: '420px',
          transition: 'height 180ms var(--ease-out-strong)'
        }}
      >
        {/* Rejilla Guía (Solo visible en Modo Edición / Arrastrando) */}
        {gridCells}

        {/* Estado Vacío Táctil (Cuando el usuario deja la pestaña con 0 widgets) */}
        {widgets.length === 0 && (
          <div
            style={{
              position: 'absolute',
              inset: '1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <div
              className="tactile-card"
              style={{
                maxWidth: '440px',
                width: '100%',
                padding: '2rem 1.75rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: '0.75rem',
                backgroundColor: 'var(--surface-raised)'
              }}
            >
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--surface-well)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--ink-10)'
                }}
              >
                <LayoutGrid size={18} />
              </div>

              <div>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--ink-12)' }}>
                  {t('grid.emptyTitle', 'Ningún módulo activo en esta vista')}
                </div>
                <div style={{ fontSize: '0.8125rem', color: 'var(--ink-10)', marginTop: '4px', lineHeight: 1.45 }}>
                  {t('grid.emptyDesc', 'Restaura la disposición recomendada para esta fase del debate o añade módulos libremente.')}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.35rem', flexWrap: 'wrap', justifyContent: 'center' }}>
                {handleResetDefault && (
                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="tactile-btn-primary"
                  >
                    <RotateCcw size={13} />
                    <span>{t('grid.restoreDefault', 'Restaurar disposición oficial')}</span>
                  </button>
                )}
                {setIsSidebarOpen && (
                  <button
                    type="button"
                    onClick={() => setIsSidebarOpen(true)}
                    className="tactile-btn-secondary"
                  >
                    <Plus size={13} />
                    <span>{t('grid.openCatalog', 'Catálogo de módulos')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Renderizado de Módulos */}
        {boardW > 0 &&
          widgets.map(w => {
            const isInteracting = activeInteraction?.widgetId === w.i;
            const isFocused = focusedWidgetId === w.i;
            const isDraggingThis = isInteracting && activeInteraction.type === 'drag';
            const isResizingThis = isInteracting && activeInteraction.type === 'resize';

            return (
              <WidgetCard
                key={w.i}
                widget={w}
                cellW={cellW}
                cellH={cellH}
                gap={GAP}
                isLight={isLight}
                isEditMode={isEditMode || isSidebarOpen}
                isInteracting={isInteracting}
                isFocused={isFocused}
                isDraggingThis={isDraggingThis}
                isResizingThis={isResizingThis}
                onFocus={() => setFocusedWidgetId(w.i)}
                onStartDrag={e => handleStartDrag(e, w.i)}
                onStartResize={e => handleStartResize(e, w.i)}
                onRemove={() => removeWidget(w.i)}
              />
            );
          })}
      </div>
    </main>
  );
};

export default WidgetGridBoard;
