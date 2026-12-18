import { useEffect, useState } from 'react';
import type { TaskStatus } from '../types';
import { api, call } from './api';

const cache = new Map<string, { at: number; statuses: TaskStatus[] }>();
const inflight = new Map<string, Promise<TaskStatus[]>>();
const TTL = 10 * 60_000;

/** Estatus reales de una lista (Main cachea 60 min; aquí se memoiza para la sesión de UI). */
export function loadListStatuses(listId: string, force = false): Promise<TaskStatus[]> {
  const hit = cache.get(listId);
  if (!force && hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.statuses);
  const pending = inflight.get(listId);
  if (pending && !force) return pending;
  const p = call(api().getListStatuses(listId, force))
    .then((statuses) => {
      cache.set(listId, { at: Date.now(), statuses });
      return statuses;
    })
    .finally(() => inflight.delete(listId));
  inflight.set(listId, p);
  return p;
}

export function clearStatusCache(): void {
  cache.clear();
}

export function useListStatuses(listId: string | null, enabled = true) {
  const [statuses, setStatuses] = useState<TaskStatus[] | null>(() => (listId ? cache.get(listId)?.statuses ?? null : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!listId || !enabled) return;
    let alive = true;
    setLoading(true);
    setError(null);
    setStatuses(cache.get(listId)?.statuses ?? null);
    loadListStatuses(listId)
      .then((s) => alive && setStatuses(s))
      .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : String(err)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [listId, enabled]);

  return { statuses, error, loading };
}
