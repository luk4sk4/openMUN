import i18n from '../../languages/index.js';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Search,
  Play,
  SkipForward,
  RotateCcw,
  Plus,
  Minus,
  Home,
  Settings,
  Mic,
  Timer,
  Vote,
  FileSignature,
  BarChart2,
  LayoutGrid,
  Moon,
  Sun,
  Eye,
  Radio,
  Download,
  Users,
  X,
  Megaphone,
  PanelsTopLeft,
  Presentation,
  MessageSquare,
  ClipboardCheck,
  Trophy,
  Undo2,
  Redo2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAccessibility } from '../../context/AccessibilityContext';
import { useSession } from '../../context/SessionContext';
import { useDeshacer } from '../../hooks/useDeshacer';
import { useDialog } from '../../hooks/useDialog';
import { cambiarPuntuarUi } from '../../hooks/usePuntuarUi';
import { abrirMesaPrivada } from '../../services/canalLocal';

const CommandPaletteModal = ({
  isOpen,
  onClose,
  activeTab,
  isModular = false,
  setActiveTab,
  openLiveModal,
  openRoomScreen,
  openExportModal,
  openAccessModal,
  openQuickAddCountry,
  openAvisosModal,
  openPuntuar
}) => {
  const { t } = useTranslation();
  const { isLight, toggleThemeMode } = useAccessibility();
  const { controlarRelojDebate } = useSession();
  const { puede, puedeRehacer, deshacer, rehacer } = useDeshacer();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef(null);

  // Cada vez que se abre empieza vacío (el foco lo pone useDialog)
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [isOpen]);

  // Lista de todos los comandos posibles
  const allCommands = useMemo(() => {
    return [
      // ── ACCIONES DE DEBATE Y CRONÓMETROS ──
      {
        id: 'announcements-center',
        category: 'Conferencia',
        title: t('avisos.title'),
        desc: t('ui.issueAndReviewOfficialAnnouncementsBetweenChairsStaffAndOrganizers'),
        icon: Megaphone,
        action: () => {
          openAvisosModal?.();
        }
      },
      {
        id: 'country-quick-add',
        category: 'Debate',
        title: t('palette.quickAddCountry', 'Añadir País al Debate Activo'),
        desc: t('palette.quickAddCountryDesc', 'Busca y agrega una delegación directamente a la lista de oradores o caucus'),
        icon: Users,
        shortcut: 'A',
        action: () => {
          openQuickAddCountry?.();
        }
      },
      ...(puede ? [{ id: 'undo', category: 'Debate', title: t('undo.undoCommand'), desc: puede, icon: Undo2, shortcut: 'Ctrl Z', action: deshacer }] : []),
      ...(puedeRehacer ? [{ id: 'redo', category: 'Debate', title: t('undo.redoCommand'), desc: puedeRehacer, icon: Redo2, action: rehacer }] : []),
      {
        id: 'puntuar',
        category: 'Debate',
        title: t('scoring.ui.panel'),
        desc: t('scoring.ui.panelTooltip'),
        icon: ClipboardCheck,
        shortcut: 'P',
        action: () => openPuntuar?.()
      },
      {
        id: 'puntuacion',
        category: 'Debate',
        title: t('scoring.ui.title'),
        desc: t('scoring.ui.titleDesc'),
        icon: Trophy,
        action: () => { cambiarPuntuarUi({ vista: 'puntuacion' }); setActiveTab('INFO'); }
      },
      {
        id: 'room-screen',
        category: 'Debate',
        title: t('roomScreen.open'),
        desc: t('roomScreen.tooltip'),
        icon: Presentation,
        action: () => openRoomScreen?.()
      },
      {
        id: 'mesa-privada',
        category: 'Debate',
        title: t('mesaPrivada.open'),
        desc: t('mesaPrivada.tooltip'),
        icon: PanelsTopLeft,
        action: abrirMesaPrivada
      },
      {
        id: 'timer-toggle',
        category: 'Debate',
        title: t('palette.toggleTimer', 'Pausar / Reanudar Cronómetro'),
        desc: t('palette.toggleTimerDesc', 'Alterna el estado del cronómetro activo en GSL o Debate'),
        icon: Play,
        shortcut: 'Espacio',
        action: () => {
          controlarRelojDebate('toggle');
        }
      },
      {
        id: 'timer-next',
        category: 'Debate',
        title: t('palette.nextSpeaker', 'Siguiente Orador'),
        desc: t('palette.nextSpeakerDesc', 'Pasa el turno a la siguiente delegación en cola'),
        icon: SkipForward,
        shortcut: 'N',
        action: () => {
          controlarRelojDebate('next_speaker');
        }
      },
      {
        id: 'timer-reset',
        category: 'Debate',
        title: t('palette.resetTimer', 'Reiniciar Tiempo de Cronómetro'),
        desc: t('palette.resetTimerDesc', 'Restablece el tiempo del orador o caucus'),
        icon: RotateCcw,
        shortcut: 'R',
        action: () => {
          controlarRelojDebate('reset');
        }
      },
      {
        id: 'timer-add-15',
        category: 'Debate',
        title: t('palette.add15Sec', 'Añadir +15 Segundos'),
        desc: t('palette.add15SecDesc', 'Suma 15 segundos al cronómetro activo'),
        icon: Plus,
        shortcut: '+15s',
        action: () => {
          controlarRelojDebate('adjust', { delta: 15 });
        }
      },
      {
        id: 'timer-sub-15',
        category: 'Debate',
        title: t('palette.sub15Sec', 'Restar -15 Segundos'),
        desc: t('palette.sub15SecDesc', 'Resta 15 segundos al cronómetro activo'),
        icon: Minus,
        shortcut: '-15s',
        action: () => {
          controlarRelojDebate('adjust', { delta: -15 });
        }
      },
      {
        id: 'analytics-view',
        category: i18n.t('ui.analytics'),
        title: t('ui.viewParticipationAnalyticsAndCharts'),
        desc: t('ui.viewTheSpeakerPodiumGslCaucusBalanceAndSilentDelegations'),
        icon: BarChart2,
        shortcut: 'Alt + 6',
        action: () => setActiveTab('INFO')
      },

      // ── NAVEGACIÓN DE PESTAÑAS ──
      {
        id: 'tab-home',
        category: i18n.t('ui.navigation'),
        title: t('tabs.home', 'Ir a Inicio / Menú Principal'),
        desc: t('palette.tabHomeDesc', 'Página principal de bienvenida y acceso general'),
        icon: Home,
        action: () => setActiveTab('HOME')
      },
      {
        id: 'tab-setup',
        category: i18n.t('ui.navigation'),
        title: t('tabs.setup', 'Ir a Comienzo y Agenda'),
        desc: t('palette.tabSetupDesc', 'Matriz de asistencia, agenda e importación'),
        icon: Settings,
        shortcut: 'Alt + 1',
        action: () => setActiveTab('COMIENZO')
      },
      {
        id: 'tab-gsl',
        category: i18n.t('ui.navigation'),
        title: t('tabs.gsl', 'Ir a Lista General de Oradores (GSL)'),
        desc: t('palette.tabGslDesc', 'Cronómetro principal y cola de discursos'),
        icon: Mic,
        shortcut: 'Alt + 2',
        action: () => setActiveTab('GSL')
      },
      {
        id: 'tab-debate',
        category: i18n.t('ui.navigation'),
        title: t('tabs.debate', 'Ir a Debate y Mociones'),
        desc: t('palette.tabDebateDesc', 'Pizarra de mociones y cronómetro de caucus'),
        icon: Timer,
        shortcut: 'Alt + 3 / M',
        action: () => setActiveTab('DEBATE')
      },
      {
        id: 'tab-voting',
        category: i18n.t('ui.navigation'),
        title: t('tabs.voting', 'Ir a Votación Oficial'),
        desc: t('palette.tabVotingDesc', 'Votación nominal, mapa de votos y quórum'),
        icon: Vote,
        shortcut: 'Alt + 4 / V',
        action: () => setActiveTab('VOTING')
      },
      {
        id: 'tab-amendments',
        category: i18n.t('ui.navigation'),
        title: t('tabs.amendments', 'Ir a Enmiendas y Resolución'),
        desc: t('palette.tabAmendmentsDesc', 'Controlador de enmiendas y proyecto de resolución'),
        icon: FileSignature,
        shortcut: 'Alt + 5',
        action: () => setActiveTab('ENMIENDAS')
      },
      {
        id: 'tab-info',
        category: i18n.t('ui.navigation'),
        title: t('tabs.info', 'Ir a Información y Quórum'),
        desc: t('palette.tabInfoDesc', 'Histórico de oradores y matriz de países'),
        icon: BarChart2,
        shortcut: 'Alt + 6',
        action: () => setActiveTab('INFO')
      },
      {
        id: 'tab-custom',
        category: i18n.t('ui.navigation'),
        title: isModular ? t('tabs.custom', 'Ir a Panel Libre') : t('tabs.crisis', 'Crisis'),
        desc: isModular ? t('palette.tabCustomDesc', 'Tablero personalizado de widgets') : i18n.t('ui.manageCrisesNewsAndWhiteboard'),
        icon: LayoutGrid,
        shortcut: 'Alt + 7',
        action: () => setActiveTab(isModular ? 'LIBRE' : 'CRISIS')
      },

      // ── AJUSTES Y PREFERENCIAS ──
      {
        id: 'pref-theme',
        category: 'Preferencias',
        title: isLight ? t('palette.themeDark', 'Cambiar a Modo Oscuro') : t('palette.themeLight', 'Cambiar a Modo Claro'),
        desc: t('palette.themeDesc', 'Alterna el contraste de color de la interfaz'),
        icon: isLight ? Moon : Sun,
        shortcut: '',
        action: () => toggleThemeMode()
      },
      {
        id: 'pref-access',
        category: 'Preferencias',
        title: t('accessibility.title', 'Abrir Accesibilidad y Tema'),
        desc: t('palette.accessDesc', 'Modo dislexia, daltonismo, tamaño de letra y colores'),
        icon: Eye,
        shortcut: '',
        action: () => openAccessModal?.()
      },
      {
        id: 'session-live',
        category: i18n.t('ui.session'),
        title: t('header.liveSession'),
        desc: t('palette.liveDesc'),
        icon: Radio,
        shortcut: '',
        action: () => openLiveModal?.()
      },
      {
        id: 'session-requests',
        category: i18n.t('ui.session'),
        title: t('header.requests', 'Solicitudes'),
        desc: t('header.requestsTooltip', 'Solicitudes de delegaciones y mociones pendientes'),
        icon: MessageSquare,
        shortcut: '',
        action: () => openLiveModal?.('SOLICITUDES')
      },
      {
        id: 'session-export',
        category: i18n.t('ui.session'),
        title: t('header.exportSession', 'Exportar / Guardar Sesión'),
        desc: t('palette.exportDesc'),
        icon: Download,
        shortcut: '',
        action: () => openExportModal?.()
      }
    ];
  }, [t, isModular, setActiveTab, toggleThemeMode, isLight, openAccessModal, openLiveModal, openRoomScreen, openExportModal, openPuntuar, puede, puedeRehacer, deshacer, rehacer]);

  // Filtrar comandos según texto de búsqueda
  const filteredCommands = useMemo(() => {
    if (!query.trim()) return allCommands;
    const q = query.toLowerCase().trim();
    return allCommands.filter(cmd =>
      cmd.title.toLowerCase().includes(q) ||
      cmd.desc.toLowerCase().includes(q) ||
      cmd.category.toLowerCase().includes(q) ||
      (cmd.shortcut && cmd.shortcut.toLowerCase().includes(q))
    );
  }, [allCommands, query]);

  // Manejar navegación con flechas y enter
  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < filteredCommands.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : filteredCommands.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        executeCommand(filteredCommands[selectedIndex]);
      }
    }
  };

  const executeCommand = (cmd) => {
    onClose();
    if (cmd.id === 'room-screen') return cmd.action(); // a window opens only straight from the click or key
    setTimeout(() => {
      cmd.action();
    }, 50);
  };

  const dialogRef = useDialog(isOpen, onClose);

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(6px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '12vh',
        paddingLeft: '1rem',
        paddingRight: '1rem'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('palette.buttonTooltip')}
        className="anim-fade-scale"
        style={{
          width: '100%',
          maxWidth: '620px',
          backgroundColor: 'var(--panel-color)',
          border: '1px solid var(--border-color)',
          borderRadius: '12px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '70vh'
        }}
      >
        {/* Barra de Búsqueda Superior */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '0.85rem 1.1rem',
            borderBottom: '1px solid var(--subborder-color)',
            gap: '0.75rem',
            backgroundColor: 'var(--card-header-bg)'
          }}
        >
          <Search size={18} style={{ color: 'var(--muted-text)', flexShrink: 0 }} />
          <input
            data-autofocus
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('palette.searchPlaceholder', 'Escribe un comando o busca una acción... (ej. "orador", "debate", "tema")')}
            style={{
              flex: 1,
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-color)',
              fontSize: '0.95rem',
              fontFamily: 'inherit'
            }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span
              style={{
                fontSize: '0.7rem',
                padding: '2px 6px',
                borderRadius: '4px',
                backgroundColor: 'var(--card-header-bg)',
                border: '1px solid var(--border-color)',
                color: 'var(--muted-text)',
                fontWeight: '600'
              }}
            >
              ESC
            </span>
            <button
              onClick={onClose}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--muted-text)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                padding: '2px'
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Lista de Resultados de Comandos */}
        <div
          ref={listRef}
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0.5rem'
          }}
        >
          {filteredCommands.length === 0 ? (
            <div
              style={{
                textAlign: 'center',
                padding: '2.5rem 1rem',
                color: 'var(--muted-text)',
                fontSize: '0.85rem'
              }}
            >
              {t('palette.noResults', 'No se encontraron acciones que coincidan con')} "{query}"
            </div>
          ) : (
            filteredCommands.map((cmd, idx) => {
              const isSelected = selectedIndex === idx;
              const Icon = cmd.icon;

              return (
                <div
                  key={cmd.id}
                  onClick={() => executeCommand(cmd)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.65rem 0.85rem',
                    borderRadius: '8px',
                    backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                    border: isSelected ? '1px solid var(--accent-color)' : '1px solid transparent',
                    cursor: 'pointer',
                    transition: 'all 0.1s ease',
                    marginBottom: '2px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '6px',
                        backgroundColor: isSelected ? 'var(--btn-bg)' : 'var(--card-header-bg)',
                        color: isSelected ? 'var(--btn-text)' : 'var(--text-color)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        transition: 'background-color 0.1s ease'
                      }}
                    >
                      <Icon size={16} />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span
                        style={{
                          fontSize: '0.88rem',
                          fontWeight: isSelected ? '700' : '600',
                          color: 'var(--text-color)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {cmd.title}
                      </span>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          color: 'var(--muted-text)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {cmd.desc}
                      </span>
                    </div>
                  </div>

                  {/* Lado derecho: Categoría o Atajo de Teclado */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                    <span
                      style={{
                        fontSize: '0.68rem',
                        color: 'var(--muted-text)',
                        opacity: 0.7,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em'
                      }}
                    >
                      {cmd.category}
                    </span>
                    {cmd.shortcut && (
                      <kbd
                        style={{
                          fontSize: '0.7rem',
                          padding: '2px 7px',
                          borderRadius: '4px',
                          backgroundColor: isSelected ? 'var(--card-header-bg)' : 'var(--panel-color)',
                          border: isSelected ? '1px solid var(--accent-color)' : '1px solid var(--border-color)',
                          color: isSelected ? 'var(--accent-color)' : 'var(--text-color)',
                          fontWeight: '700',
                          fontFamily: 'inherit'
                        }}
                      >
                        {cmd.shortcut}
                      </kbd>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer con Ayuda de Teclado */}
        <div
          style={{
            padding: '0.6rem 1rem',
            borderTop: '1px solid var(--subborder-color)',
            backgroundColor: 'var(--card-header-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.72rem',
            color: 'var(--muted-text)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span><kbd style={{ padding: '1px 4px', borderRadius: '3px', border: '1px solid var(--border-color)' }}>↑↓</kbd> {t('ui.navigate')}</span>
            <span><kbd style={{ padding: '1px 4px', borderRadius: '3px', border: '1px solid var(--border-color)' }}>↵</kbd> {t('ui.run')}</span>
            <span><kbd style={{ padding: '1px 4px', borderRadius: '3px', border: '1px solid var(--border-color)' }}>esc</kbd> {t('ui.close')}</span>
          </div>
          <span style={{ opacity: 0.6 }}>OpenMUN Command Center</span>
        </div>
      </div>
    </div>
  );
};

export default CommandPaletteModal;
