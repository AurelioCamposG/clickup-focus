import { Loader2 } from 'lucide-react';
import { useAppState } from './lib/useAppState';
import { TitleBar } from './components/TitleBar';
import { Onboarding } from './components/Onboarding';
import { AppShell } from './components/AppShell';
import { ToastProvider } from './components/Toast';
import type { AppState } from './types';

function needsOnboarding(state: AppState): boolean {
  return (
    !state.auth.hasToken ||
    state.auth.tokenInvalid ||
    !state.auth.user ||
    !state.settings.teamId ||
    !state.settings.onboardingComplete
  );
}

export default function App() {
  const { state, error } = useAppState();

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center text-muted">
        {error ? <span className="text-danger">{error}</span> : <Loader2 className="animate-spin" size={20} />}
      </div>
    );
  }

  return (
    <ToastProvider>
      {needsOnboarding(state) ? (
        <div className="flex h-full flex-col">
          <TitleBar windowState={state.window} compact={state.window.mode === 'compact'} />
          <Onboarding state={state} />
        </div>
      ) : (
        <AppShell state={state} />
      )}
    </ToastProvider>
  );
}
