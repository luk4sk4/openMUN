import { useTranslation } from 'react-i18next';
import React, { useEffect, useRef, Suspense } from 'react';
import { SessionProvider } from './context/SessionContext';
import { LiveRoomProvider, useLiveRoom } from './context/LiveRoomContext';
import { AccessibilityProvider, useAccessibility } from './context/AccessibilityContext';
import { ConfirmProvider } from './context/ConfirmContext';
import { ToastProvider } from './context/ToastContext';
import NetworkCrashMonitor from './components/common/NetworkCrashMonitor';
import AvisoConexion from './components/common/AvisoConexion';
import LegalBanner from './components/common/LegalBanner';
import RootErrorBoundary from './components/common/RootErrorBoundary';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { conferenciaDeRuta, getNormalizedRoute, useRouter } from './utils/router';
import { luaxAccess } from './services/luaxAccess';
import { sesionGuardada } from './utils/salaEnVivo';
import {
  DashboardSkeleton,
  DelegateSkeleton,
  SecretariatSkeleton,
  StaffSkeleton,
  BackroomSkeleton,
  ConferenceSkeleton,
  JoinSessionSkeleton,
  PageSkeleton
} from './components/skeletons/ViewSkeletons';

const Dashboard = lazyWithRetry(() => import('./layouts/Dashboard'), 'Dashboard');
const DelegateView = lazyWithRetry(() => import('./components/views/DelegateView'), 'DelegateView');
const SecretariatView = lazyWithRetry(() => import('./components/views/SecretariatView'), 'SecretariatView');
const StaffView = lazyWithRetry(() => import('./components/views/StaffView'), 'StaffView');
const BackroomView = lazyWithRetry(() => import('./components/views/BackroomView'), 'BackroomView');
const JoinSessionView = lazyWithRetry(() => import('./components/views/JoinSessionView'), 'JoinSessionView');
const ConferenceView = lazyWithRetry(() => import('./components/views/ConferenceView'), 'ConferenceView');
const CreateConferenceView = lazyWithRetry(() => import('./components/views/CreateConferenceView'), 'CreateConferenceView');
const PrivacyPolicyPage = lazyWithRetry(() => import('./components/pages/PrivacyPolicyPage'), 'PrivacyPolicyPage');
const TermsConditionsPage = lazyWithRetry(() => import('./components/pages/TermsConditionsPage'), 'TermsConditionsPage');
const AprenderPage = lazyWithRetry(() => import('./components/pages/AprenderPage'), 'AprenderPage');
const DebatesPage = lazyWithRetry(() => import('./components/pages/DebatesPage'), 'DebatesPage');
const AdminPage = lazyWithRetry(() => import('./components/pages/AdminPage'), 'AdminPage');


function AppContent() {
  const { t } = useTranslation();
  const { viewMode, setViewMode, joinRoom } = useLiveRoom();
  const { isLight } = useAccessibility();
  const { route, navigateTo } = useRouter();
  const [conferenceParams, setConferenceParams] = React.useState({ confId: '', mode: 'explore' });

  useEffect(() => {
    const handleNavigateView = (e) => {
      if (e.detail?.view === 'conference') {
        setConferenceParams({
          confId: e.detail.confId || '',
          mode: e.detail.mode || 'explore'
        });
        setViewMode('conference');
        // La página de crear conferencia tiene su propia dirección: sin salir de ella, seguiría encima.
        if (getNormalizedRoute() === 'create-conference') navigateTo('/');
      } else if (e.detail?.view === 'create-conference') {
        setViewMode('create-conference');
      }
    };
    window.addEventListener('openmun_navigate_view', handleNavigateView);
    return () => window.removeEventListener('openmun_navigate_view', handleNavigateView);
  }, [setViewMode, navigateTo]);

  // index.html says canonical "/"; the pages in sitemap.xml with their own content point to themselves.
  useEffect(() => {
    const link = document.querySelector('link[rel="canonical"]');
    if (!link) return;
    const own = { privacy: '/privacy', terms: '/terms', 'create-conference': '/create-conference', debates: '/debates', aprender: '/aprender' };
    link.href = 'https://openmun.app' + (own[route] || '/');
  }, [route]);

  useEffect(() => {
    if (route === 'privacy') return;
    if (['terms', 'debates', 'aprender'].includes(route)) return; // these pages set their own title
    if (route === 'create-conference' || viewMode === 'create-conference') {
      document.title = t('pageTitles.createConference');
      return;
    }

    switch (viewMode) {
      case 'create-conference':
        document.title = t('pageTitles.createConference');
        break;
      case 'conference':
        document.title = t('pageTitles.conference');
        break;
      case 'backroom':
        document.title = 'OpenMUN - Backroom';
        break;
      case 'staff':
        document.title = 'OpenMUN - Staff';
        break;
      case 'secretariat':
        document.title = t('pageTitles.secretariat');
        break;
      case 'delegate':
        document.title = t('pageTitles.delegate');
        break;
      case 'join':
        document.title = t('pageTitles.join');
        break;
      case 'chair':
      default:
        document.title = 'OpenMUN';
        break;
    }
  }, [viewMode, route, t]);

  // The address only chooses the starting screen. Joining a room rewrites it and changes joinRoom,
  // which would otherwise run this again and join the same room a second time.
  const startedFromAddress = useRef(false);
  useEffect(() => {
    if (startedFromAddress.current) return;
    startedFromAddress.current = true;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const isLocal = params.get('local') === 'true';
      const mode = params.get('mode');
      const confDeRuta = conferenciaDeRuta(window.location.pathname);
      // Ya se sabe cuál es: la dirección vuelve a la raíz, que es donde el resto de la aplicación escribe la suya.
      if (confDeRuta) window.history.replaceState({}, document.title, `/?mode=conference&conf=${confDeRuta}`);

      if (mode === 'conference' || (!mode && params.get('conf')) || confDeRuta) {
        setConferenceParams({
          confId: confDeRuta || params.get('conf') || '',
          mode: params.get('admin') === 'true' ? 'admin' : 'explore'
        });
        setViewMode('conference');
      } else if (mode === 'create-conference' || mode === 'crear-conferencia') {
        setViewMode('create-conference');
      } else if (isLocal && mode === 'secretariat') {
        // «Mesa privada» en este navegador: LiveRoomContext la lleva a donde esté la Mesa, en Local o en la sala.
      } else if (isLocal && mode === 'staff') {
        // Pestaña de Staff abierta por la Mesa desde «Sala en vivo»: entra por el servidor en el comité
        // de la Mesa con la contraseña que esta guardó en el navegador.
        joinRoom({ targetRole: mode, sameBrowser: true });
      } else if ((mode === 'secretariat' || mode === 'staff') && viewMode === mode) {
        // Reloaded: LiveRoomContext kept this screen because the tab still holds this role's session.
        joinRoom({ targetRoomId: params.get('room'), targetRole: mode });
      } else if (mode === 'delegate') {
        const savedRoom = params.get('room') || (typeof window !== 'undefined' ? localStorage.getItem('openmun_last_room_id') : '');
        const savedCountry = typeof window !== 'undefined' ? (localStorage.getItem('openmun_last_country') || '') : '';
        if (savedRoom) {
          joinRoom({
            targetRoomId: savedRoom,
            targetRole: 'delegate',
            country: savedCountry
          });
        }
      } else if (mode === 'backroom') {
        const savedRoom = params.get('room') || (typeof window !== 'undefined' ? localStorage.getItem('openmun_last_room_id') : '');
        // Reloading keeps the session this tab already has; the Mesa's own browser opens it with the stored password.
        const pass = sesionGuardada(luaxAccess, savedRoom, 'backroom', localStorage.getItem('openmun_current_conf_id')) ? '' : (localStorage.getItem('openmun_backroom_pass') || '');
        if (savedRoom) {
          joinRoom({
            targetRoomId: savedRoom,
            targetRole: 'backroom',
            password: pass
          });
        }
      }
    }
  }, [joinRoom, setViewMode, viewMode]);

  // Al salir de la conferencia, su dirección se va con ella: recargar no vuelve a abrirla.
  const vistaAnterior = useRef(viewMode);
  useEffect(() => {
    const salia = vistaAnterior.current === 'conference' && viewMode !== 'conference';
    vistaAnterior.current = viewMode;
    const url = new URL(window.location.href);
    if (!salia || !url.searchParams.has('conf')) return;
    url.searchParams.delete('conf');
    if (url.searchParams.get('mode') === 'conference') url.searchParams.delete('mode');
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  }, [viewMode]);

  // Si la ruta solicitada es Privacidad o Términos, renderizamos su página específica
  if (route === 'privacy') {
    return (
      <Suspense fallback={<PageSkeleton isLight={isLight} />}>
        <PrivacyPolicyPage isLight={isLight} onBack={() => navigateTo('/')} />
      </Suspense>
    );
  }

  if (route === 'terms') {
    return (
      <Suspense fallback={<PageSkeleton isLight={isLight} />}>
        <TermsConditionsPage isLight={isLight} onBack={() => navigateTo('/')} />
      </Suspense>
    );
  }

  if (route === 'aprender') {
    return (
      <Suspense fallback={<PageSkeleton isLight={isLight} />}>
        <AprenderPage onBack={() => navigateTo('/')} />
      </Suspense>
    );
  }

  if (route === 'debates') {
    return (
      <Suspense fallback={<PageSkeleton isLight={isLight} />}>
        <DebatesPage onBack={() => navigateTo('/')} />
      </Suspense>
    );
  }

  if (route === 'admin') {
    return (
      <Suspense fallback={<PageSkeleton isLight={isLight} />}>
        <AdminPage />
      </Suspense>
    );
  }

  if (route === 'create-conference') {
    return (
      <Suspense fallback={<PageSkeleton isLight={isLight} />}>
        <CreateConferenceView isLight={isLight} onBack={() => navigateTo('/')} />
      </Suspense>
    );
  }

  const handleExitStaffOrSecretariat = () => {
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      let changed = false;
      ['mode', 'local'].forEach(p => {
        if (url.searchParams.has(p)) {
          url.searchParams.delete(p);
          changed = true;
        }
      });
      if (changed) {
        window.history.replaceState({}, document.title, url.pathname + (url.search ? url.search : '') + url.hash);
      }
    }
    const confId = typeof window !== 'undefined' ? localStorage.getItem('openmun_current_conf_id') : null;
    if (confId) {
      setConferenceParams({ confId, mode: 'explore' });
      setViewMode('conference');
    } else {
      setViewMode('chair');
    }
  };

  let currentView;
  let viewFallback;

  if (viewMode === 'conference') {
    currentView = (
      <ConferenceView
        initialConfId={conferenceParams.confId}
        initialMode={conferenceParams.mode}
        isLight={isLight}
        onExit={() => setViewMode('chair')}
      />
    );
    viewFallback = <ConferenceSkeleton isLight={isLight} />;
  } else if (viewMode === 'delegate') {
    currentView = <DelegateView isLight={isLight} onExit={() => setViewMode('chair')} />;
    viewFallback = <DelegateSkeleton isLight={isLight} />;
  } else if (viewMode === 'secretariat') {
    currentView = <SecretariatView isLight={isLight} onExit={handleExitStaffOrSecretariat} />;
    viewFallback = <SecretariatSkeleton isLight={isLight} />;
  } else if (viewMode === 'staff') {
    currentView = <StaffView isLight={isLight} onExit={handleExitStaffOrSecretariat} />;
    viewFallback = <StaffSkeleton isLight={isLight} />;
  } else if (viewMode === 'backroom') {
    currentView = <BackroomView isLight={isLight} onExit={() => setViewMode('chair')} />;
    viewFallback = <BackroomSkeleton isLight={isLight} />;
  } else if (viewMode === 'create-conference') {
    currentView = <CreateConferenceView isLight={isLight} onBack={() => setViewMode('chair')} />;
    viewFallback = <PageSkeleton isLight={isLight} />;
  } else if (viewMode === 'join') {
    currentView = <JoinSessionView isLight={isLight} onBackToChair={() => setViewMode('chair')} />;
    viewFallback = <JoinSessionSkeleton isLight={isLight} />;
  } else {
    currentView = <Dashboard />;
    viewFallback = <DashboardSkeleton isLight={isLight} />;
  }

  return (
    <>
      <NetworkCrashMonitor />
      <AvisoConexion />
      <Suspense fallback={viewFallback}>
        {currentView}
        <LegalBanner isLight={isLight} />
      </Suspense>
    </>
  );
}

function App() {
  return (
    <RootErrorBoundary>
      <AccessibilityProvider>
        <ConfirmProvider>
          <ToastProvider>
            <SessionProvider>
              <LiveRoomProvider>
                <AppContent />
              </LiveRoomProvider>
            </SessionProvider>
          </ToastProvider>
        </ConfirmProvider>
      </AccessibilityProvider>
    </RootErrorBoundary>
  );
}

export default App;
