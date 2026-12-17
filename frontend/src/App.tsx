import React, { Suspense, lazy, useEffect, useState } from 'react';
import { api, getAuthToken, clearAuthToken, setAuthToken } from './api/client';
import { LoginPage } from './pages/LoginPage';
import { LandingPage } from './pages/LandingPage';
import { Skeleton, useToast } from './components/shared';
import { runCircularRevealTransition, type ThemeTransitionOrigin } from './utils/themeManager';

const loadPatientDashboard = () =>
  import('./pages/PatientDashboard').then((m) => ({ default: m.PatientDashboard }));
const loadDoctorDashboard = () =>
  import('./pages/DoctorDashboard').then((m) => ({ default: m.DoctorDashboard }));

const PatientDashboard = lazy(loadPatientDashboard);
const DoctorDashboard = lazy(loadDoctorDashboard);

function WorkspaceBootSkeleton() {
  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80" />
        </div>
        <Skeleton className="h-10 w-36 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Skeleton className="lg:col-span-8 h-64 rounded-2xl" />
        <div className="lg:col-span-4 space-y-4">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
      </div>
    </div>
  );
}

export function App() {
  const toast = useToast();
  const [currentUser, setCurrentUser] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [view, setView] = useState<'landing' | 'login' | 'register'>('login');
  const [initialRole, setInitialRole] = useState<'patient' | 'doctor'>('patient');

  useEffect(() => {
    if (window.location.hash === '#login') {
      setView('login');
    } else if (window.location.hash === '#register') {
      setView('register');
    } else if (window.location.hash === '#home') {
      setView('landing');
    }
    checkAuth();
    // Quietly preload portal chunks on idle while on Landing/Login so Login -> Dashboard is instant
    const timer = window.setTimeout(() => {
      void loadPatientDashboard().catch(() => {});
      void loadDoctorDashboard().catch(() => {});
    }, 350);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    // Only bounce to LoginPage when a live in-app session actually expired. A 401 during the
    // boot-time token check (currentUser still null) must not hijack a #register / #home deep link.
    const handleSessionExpired = () => {
      if (!currentUser) return;
      clearAuthToken();
      setInitialRole(currentUser.role === 'doctor' ? 'doctor' : 'patient');
      setCurrentUser(null);
      setView('login');
      window.location.hash = '';
      toast.warning('Session expired', 'Please sign in again to continue.');
    };

    window.addEventListener('menocare:session-expired', handleSessionExpired);
    return () => window.removeEventListener('menocare:session-expired', handleSessionExpired);
  }, [toast, currentUser]);

  const checkAuth = async () => {
    const token = getAuthToken();
    if (!token) {
      setIsLoading(false);
      return;
    }

    try {
      const user = await api.getMe();
      setCurrentUser(user);
    } catch (err) {
      console.warn('Authentication token expired or backend unavailable:', err);
      clearAuthToken();
      setCurrentUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickDemoLogin = async (email: string, role: 'patient' | 'doctor') => {
    setIsLoading(true);
    try {
      const res = await api.login({ email, password: 'Password123#' });
      setAuthToken(res.access_token);
      localStorage.setItem('menocare_user', JSON.stringify(res));
      await (res.role === 'doctor' ? loadDoctorDashboard() : loadPatientDashboard()).catch(() => {});
      runCircularRevealTransition(() => {
        setCurrentUser(res);
        window.location.hash = '';
      });
    } catch (err: any) {
      console.error('Quick demo authentication error:', err);
      toast.error(
        'Demo sign-in failed',
        err?.message || 'Unable to sign in with the demo account. Please try again or sign in manually.'
      );
      setInitialRole(role);
      setView('login');
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[var(--page-bg)] flex items-center justify-center">
        <div className="text-center space-y-3.5">
          <div className="w-10 h-10 border-[3px] border-[var(--primary)] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-[13px] text-[var(--text-secondary)] font-medium">
            Loading MenoCare…
          </p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    if (view === 'landing') {
      return (
        <LandingPage
          onGetStarted={(origin?: ThemeTransitionOrigin) => {
            runCircularRevealTransition(() => {
              setInitialRole('patient');
              setView('login');
              window.location.hash = '#login';
            }, origin);
          }}
          onSignIn={(role, origin?: ThemeTransitionOrigin) => {
            runCircularRevealTransition(() => {
              setInitialRole(role || 'patient');
              setView('login');
              window.location.hash = '#login';
            }, origin);
          }}
          onQuickDemoLogin={handleQuickDemoLogin}
        />
      );
    }

    return (
      <LoginPage
        onLoginSuccess={async (user, origin?: ThemeTransitionOrigin) => {
          await (user?.role === 'doctor' ? loadDoctorDashboard() : loadPatientDashboard()).catch(
            () => {}
          );
          runCircularRevealTransition(() => {
            setCurrentUser(user);
            window.location.hash = '';
          }, origin);
        }}
        onBackToHome={(origin?: ThemeTransitionOrigin) => {
          runCircularRevealTransition(() => {
            setView('landing');
            window.location.hash = '#home';
          }, origin);
        }}
        initialMode={view}
        initialRole={initialRole}
      />
    );
  }

  const handleLogout = (origin?: ThemeTransitionOrigin) => {
    runCircularRevealTransition(() => {
      clearAuthToken();
      setCurrentUser(null);
      setView('login');
      window.location.hash = '';
    }, origin);
  };

  return (
    <div className="min-h-screen mc-canvas-bg text-[var(--text-primary)] flex flex-col font-sans">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2 focus:rounded-full focus:bg-[var(--primary)] focus:text-[var(--text-on-accent)] focus:text-xs focus:font-semibold focus:shadow-warm-md"
      >
        Skip to main content
      </a>

      <div className="flex-1 w-full">
        <Suspense fallback={<WorkspaceBootSkeleton />}>
          {currentUser.role === 'doctor' ? (
            <DoctorDashboard user={currentUser} onLogout={handleLogout} />
          ) : (
            <PatientDashboard user={currentUser} onLogout={handleLogout} />
          )}
        </Suspense>
      </div>
    </div>
  );
}

export default App;
