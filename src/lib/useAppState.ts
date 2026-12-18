import { useEffect, useState } from 'react';
import type { AppState } from '../types';
import { api, call, errorMessage } from './api';

/** Suscribe el Renderer al estado autoritativo que mantiene el proceso Main. */
export function useAppState(): { state: AppState | null; error: string | null } {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const off = api().onStateChanged((next) => {
      if (alive) setState(next);
    });
    call(api().getState())
      .then((s) => {
        if (alive) setState((prev) => prev ?? s);
      })
      .catch((err: unknown) => {
        if (alive) setError(errorMessage(err));
      });
    return () => {
      alive = false;
      off();
    };
  }, []);

  return { state, error };
}

/** Re-render periódico para relojes en vivo y etiquetas relativas. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
