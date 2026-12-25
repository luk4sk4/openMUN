import { DASHBOARD_TABS } from '../utils/dashboardTabs';
import { useEffect } from 'react';

// May a one-key shortcut act now? Not while someone writes, not on a held key (it would advance
// several speakers), not behind an open dialog, and Space on a focused button presses that button.
export function atajoPermitido(e, enfocado, dialogoAbierto) {
  if (e.repeat || dialogoAbierto) return false;
  const tag = enfocado?.tagName?.toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || enfocado?.isContentEditable) return false;
  const pulsable = tag === 'button' || tag === 'a' || tag === 'summary' || Boolean(enfocado?.getAttribute?.('role'));
  return !(e.code === 'Space' && pulsable);
}
const DIALOGO = '[aria-modal="true"], dialog[open]';

// Atajos globales de teclado de la Mesa.
export function useGlobalHotkeys({
  onOpenCommandPalette,
  onOpenQuickAddCountry,
  onSwitchTab,
  onTogglePuntuar,
  onUndo,
  onRedo,
  tabs = DASHBOARD_TABS
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      // 1. Abrir Command Palette (Ctrl+K o Cmd+K) - Funciona incluso dentro de inputs
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenCommandPalette?.();
        return;
      }

      // 3. Atajos con Alt + Número para cambiar de pestañas (Alt+1 .. Alt+8)
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key >= '1' && e.key <= '8') {
        const tabList = tabs;
        const targetTab = tabList[parseInt(e.key, 10) - 1];
        if (targetTab) {
          e.preventDefault();
          onSwitchTab?.(targetTab);
          return;
        }
      }

      if (!atajoPermitido(e, document.activeElement, document.querySelector(DIALOGO))) return;

      // Ctrl+Z / Ctrl+Mayús+Z (o Ctrl+Y) -> deshacer y rehacer. En un campo de texto deshace lo escrito.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && ['z', 'y'].includes(e.key.toLowerCase())) {
        const rehace = e.shiftKey || e.key.toLowerCase() === 'y';
        const orden = rehace ? onRedo : onUndo;
        if (orden) {
          e.preventDefault();
          orden();
        }
        return;
      }

      // 3.1 Tecla A -> Buscador rápido de país para añadir al debate activo
      if (e.key.toLowerCase() === 'a' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        onOpenQuickAddCountry?.();
        return;
      }

      // 3.2 Tecla P -> Panel para puntuar delegaciones
      if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey && onTogglePuntuar) {
        e.preventDefault();
        onTogglePuntuar();
        return;
      }

      // 4. Espacio -> Iniciar / Pausar Cronómetro Activo
      if (e.code === 'Space') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('openmun_hotkey_toggle_timer'));
        return;
      }

      // 5. N -> Siguiente Orador
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('openmun_hotkey_next_speaker'));
        return;
      }

      // 6. R -> Reiniciar Cronómetro
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('openmun_hotkey_reset_timer'));
        return;
      }

      // 7. M -> Ir a Pizarra de Mociones / Debate
      if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        onSwitchTab?.('DEBATE');
        return;
      }

      // 8. Alt+V o V -> Ir a Votación
      if ((e.altKey && e.key.toLowerCase() === 'v') || (e.key.toLowerCase() === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
        e.preventDefault();
        onSwitchTab?.('VOTING');
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    onOpenCommandPalette,
    onOpenQuickAddCountry,
    onSwitchTab,
    onTogglePuntuar,
    onUndo,
    onRedo,
    tabs
  ]);
}
