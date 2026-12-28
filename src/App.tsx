/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { fetchCurrentUser, logoutAccount } from './lib/api';
import type { RegisterDraft, UserProfile, ViewRoute } from './lib/types';
import { AccountPortal } from './components/AccountPortal';
import {
  ForgotPasswordView,
  LoginView,
  RegisterView,
  ResetPasswordView,
} from './components/AuthViews';
import { LegalView } from './components/LegalViews';
import { ParticleBackground } from './components/ParticleBackground';
import { ToastProvider, useToast } from './components/Toast';
import { ThemeProvider, useTheme } from './lib/theme';

function parseInitialResetToken(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('reset_token');
    return token && token.trim().length > 0 ? token.trim() : null;
  } catch {
    return null;
  }
}

function parseInitialReferralCode(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    return ref ? ref.trim().toUpperCase().slice(0, 32) : '';
  } catch {
    return '';
  }
}

function AppContent() {
  const toast = useToast();
  const { isDark } = useTheme();
  const [resetToken, setResetToken] = useState<string | null>(() => parseInitialResetToken());
  const [route, setRoute] = useState<ViewRoute>(() => {
    if (parseInitialResetToken()) return 'reset';
    if (parseInitialReferralCode()) return 'register';
    return 'login';
  });
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);

  // Preserve register draft while user clicks out to inspect Terms or Privacy
  const [registerDraft, setRegisterDraft] = useState<RegisterDraft>(() => ({
    username: '',
    password: '',
    confirmPassword: '',
    acceptedTerms: false,
    referralCode: parseInitialReferralCode(),
  }));

  useEffect(() => {
    let active = true;
    fetchCurrentUser()
      .then((res) => {
        if (!active) {
          return;
        }
        setUser(res.user);
        if (!parseInitialResetToken()) {
          setRoute('portal');
        }
      })
      .catch(() => {
        // Not signed in — stay on auth view
      })
      .finally(() => {
        if (active) {
          setBooting(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const handleNavigate = useCallback((nextRoute: ViewRoute) => {
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleAuthSuccess = useCallback((authenticatedUser: UserProfile) => {
    setUser(authenticatedUser);
    setRegisterDraft({
      username: '',
      password: '',
      confirmPassword: '',
      acceptedTerms: false,
      referralCode: '',
    });
    if (window.location.search.includes('ref=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setRoute('portal');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleSignOut = useCallback(async () => {
    await logoutAccount();
    setUser(null);
    setRoute('login');
    window.scrollTo({ top: 0, behavior: 'auto' });
    toast.success('You have been signed out.');
  }, [toast]);

  const handleResetComplete = useCallback(
    (message: string) => {
      setResetToken(null);
      if (window.location.search.includes('reset_token=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
      setRoute('login');
      toast.success(message);
    },
    [toast]
  );

  const isLegal = route === 'privacy' || route === 'terms';

  return (
    <div
      className={`relative min-h-screen w-full transition-colors duration-150 ${
        isDark ? 'bg-[#070709] text-white' : 'bg-[#f4f4f5] text-zinc-900'
      }`}
    >
      <ParticleBackground />

      {booting ? (
        <div className="relative z-10 flex min-h-screen items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-red-500" aria-label="Loading" />
        </div>
      ) : route === 'portal' && user ? (
        <AccountPortal
          user={user}
          onUserChange={setUser}
          onSignOut={() => void handleSignOut()}
          onOpenLegal={(kind) => handleNavigate(kind)}
        />
      ) : (
        <main
          className={`relative z-10 mx-auto flex min-h-screen w-full flex-col px-5 py-10 sm:px-6 ${
            isLegal ? 'max-w-[520px] justify-start pt-10 pb-14' : 'max-w-[420px] justify-center py-12'
          }`}
        >
          {route === 'login' && (
            <LoginView onSuccess={handleAuthSuccess} onNavigate={handleNavigate} />
          )}

          {route === 'register' && (
            <RegisterView
              draft={registerDraft}
              onDraftChange={setRegisterDraft}
              onSuccess={handleAuthSuccess}
              onNavigate={handleNavigate}
            />
          )}

          {route === 'forgot' && <ForgotPasswordView onNavigate={handleNavigate} />}

          {route === 'reset' && resetToken && (
            <ResetPasswordView
              token={resetToken}
              onResetComplete={handleResetComplete}
              onNavigate={handleNavigate}
            />
          )}

          {route === 'privacy' && (
            <LegalView
              kind="privacy"
              onNavigate={handleNavigate}
              onBackToPortal={user ? () => handleNavigate('portal') : undefined}
            />
          )}

          {route === 'terms' && (
            <LegalView
              kind="terms"
              onNavigate={handleNavigate}
              onBackToPortal={user ? () => handleNavigate('portal') : undefined}
            />
          )}
        </main>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </ThemeProvider>
  );
}
