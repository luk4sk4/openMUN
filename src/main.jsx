import { StrictMode, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { RefreshCw } from 'lucide-react'
import i18n from './languages'
import { registerSW } from 'virtual:pwa-register'
import App from './App.jsx'
import { MAINTENANCE } from './maintenance'
import { getNormalizedRoute } from './utils/router'
import { crearVersionNueva, seguirEscritura } from './utils/versionNueva'
import { hayVentanaAbierta } from './utils/ventana'
import { AccessibilityProvider } from './context/AccessibilityContext'
import MaintenancePage from './components/pages/MaintenancePage.jsx'

// During maintenance (src/maintenance.js) only the owner's /admin panel opens the app; every other
// address shows the maintenance notice. The service worker below still registers, so browsers
// holding an older build update to this one.
const showMaintenance = MAINTENANCE && getNormalizedRoute() !== 'admin';

// A new version never reloads a page someone is using (src/utils/versionNueva.js).
const isWriting = seguirEscritura(document);
// The floating timer and the room screen on the projector close with the page.
const isBusy = () => isWriting() || hayVentanaAbierta();
let acceptedVersion = false;
const reload = () => window.location.reload();
const newVersion = crearVersionNueva({
  // With registerType 'prompt' the new service worker is still waiting: updateSW() lets it in and
  // onNeedReload comes next. With 'autoUpdate' it is already in and only the page is missing.
  recargar: loadNewVersion,
  avisar() {
    if (showMaintenance) return loadNewVersion(); // nothing to lose on that page
    window.dispatchEvent(new CustomEvent('openmun_toast', { detail: {
      id: 'openmun_new_version',
      type: 'info',
      title: i18n.t('toast.newVersionTitle'),
      message: i18n.t('toast.newVersionMessage'),
      duration: 0,
      action: { label: i18n.t('toast.newVersionReload'), icon: createElement(RefreshCw, { size: 13, 'aria-hidden': true }), onClick: loadNewVersion }
    } }));
  },
  oculta: () => document.visibilityState === 'hidden',
  ocupada: isBusy,
  alOcultarse: listener => document.addEventListener('visibilitychange', listener)
});
let waiting = false;
function loadNewVersion() {
  acceptedVersion = true;
  if (waiting) updateSW(); else reload();
}

// Register Service Worker for offline capability
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    waiting = true;
    newVersion();
  },
  onNeedReload() {
    waiting = false;
    if (acceptedVersion) reload(); else newVersion();
  },
  onOfflineReady() {
    console.log('[OpenMUN PWA] App ready to work offline');
  }
});

// Handle Vite dynamic import chunk loading errors (e.g. after a new deployment)
window.addEventListener('vite:preloadError', (event) => {
  // CRITICAL: If the user is offline, DO NOT trigger a page reload!
  // A reload while offline forces the browser to request openmun.app from network,
  // crashing the active session with the browser's "Unable to connect" screen.
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    console.warn('[OpenMUN] Preload chunk error ignored because user is offline. Preserving session.');
    event.preventDefault();
    return;
  }

  // The piece belongs to an older version. What is being written is worth more than the piece.
  if (isBusy()) {
    newVersion();
    return;
  }

  console.warn('[OpenMUN] Detected chunk preload error, refreshing application...', event);
  const lastReload = parseInt(sessionStorage.getItem('openmun_last_preload_reload') || '0', 10);
  const now = Date.now();
  if (now - lastReload > 8000) {
    sessionStorage.setItem('openmun_last_preload_reload', now.toString());
    window.location.reload();
  }
});

// lazyWithRetry asks before it reloads the page for a missing piece.
window.addEventListener('openmun_missing_chunk', event => {
  if (!isBusy()) return;
  event.preventDefault();
  newVersion();
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {showMaintenance ? (
      <AccessibilityProvider>
        <MaintenancePage />
      </AccessibilityProvider>
    ) : (
      <App />
    )}
  </StrictMode>,
)

