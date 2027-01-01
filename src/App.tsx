import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import type { PublicConfig, User } from './types';
import { apiRequest, setAuthToken, setTokenProvider } from './lib/api';
import { auth } from './lib/firebase';
import { syncFirebaseUserProfile } from './lib/firestore-data';
import { LandingPage } from './components/LandingPage';
import { AuthScreen, type AuthMode } from './components/AuthScreen';
import { CustomerDashboard } from './components/CustomerDashboard';
import { AdminDashboard } from './components/AdminDashboard';

type AppRoute = 'landing' | 'auth' | 'customer' | 'admin';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('landing');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      const res = await apiRequest<PublicConfig>('/api/public/config');
      setConfig(res);
    } catch {
      // ignore initial network retry
    }
  }, []);

  useEffect(() => {
    setTokenProvider(async () => {
      if (!auth.currentUser) return null;
      try {
        return await auth.currentUser.getIdToken();
      } catch {
        return null;
      }
    });

    loadConfig();
    const params = new URLSearchParams(window.location.search);
    if (params.get('ref')) {
      setAuthMode('register');
      setRoute('auth');
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && fbUser.emailVerified) {
        try {
          const profile = await syncFirebaseUserProfile(fbUser);
          setUser(profile);
          setRoute((prev) =>
            prev === 'landing' || prev === 'auth'
              ? profile.role === 'admin'
                ? 'admin'
                : 'customer'
              : prev,
          );
        } catch (err) {
          console.error('Gagal sinkronisasi profil Firestore:', err);
          setUser(null);
        }
      } else if (!fbUser) {
        setUser(null);
      }
      setAuthReady(true);
    });

    return () => {
      unsubscribe();
      setTokenProvider(null);
    };
  }, [loadConfig]);

  const handleNavigateAuth = (mode: 'login' | 'register' | 'admin-setup') => {
    setAuthMode(mode === 'admin-setup' ? 'login' : mode);
    setRoute('auth');
  };

  const handleAuthenticated = (loggedInUser: User) => {
    setUser(loggedInUser);
    setRoute(loggedInUser.role === 'admin' ? 'admin' : 'customer');
  };

  const handleUserUpdated = useCallback((updated: User) => {
    setUser(updated);
  }, []);

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch {
      // ignore signOut errors
    }
    setAuthToken(null);
    setUser(null);
    setRoute('landing');
    loadConfig();
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#07080B] flex items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#E2E6EE] dark:border-[#232A38] border-t-[#F7931A]" />
      </div>
    );
  }

  if (route === 'auth') {
    return (
      <div key="auth" className="anim-panel">
        <AuthScreen
          initialMode={authMode}
          config={config}
          onBackHome={() => setRoute('landing')}
          onAuthenticated={handleAuthenticated}
          onConfigRefresh={loadConfig}
        />
      </div>
    );
  }

  if (route === 'admin' && user?.role === 'admin') {
    return (
      <AdminDashboard
        user={user}
        onBackCustomer={() => setRoute('customer')}
        onLogout={handleLogout}
      />
    );
  }

  if (route === 'customer' && user) {
    return (
      <CustomerDashboard
        user={user}
        onUserUpdated={handleUserUpdated}
        onOpenAdmin={() => {
          if (user.role === 'admin') setRoute('admin');
        }}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <LandingPage
      config={config}
      onNavigateAuth={handleNavigateAuth}
    />
  );
}
