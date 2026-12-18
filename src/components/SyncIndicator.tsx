import { CloudOff, Loader2, RefreshCw, ShieldAlert, Timer } from 'lucide-react';
import type { SyncState } from '../types';
import { api, call } from '../lib/api';
import { formatTime, relativeTime } from '../utils/dates';

/** Indicador discreto del estado de conexión y la última sincronización. */
export function SyncIndicator({ sync, now }: { sync: SyncState; now: number }) {
  const last = sync.lastSyncAt ? relativeTime(sync.lastSyncAt, now) : 'nunca';
  let icon = <RefreshCw size={12} />;
  let text = `Sincronizado ${last}`;
  let tone = 'text-faint hover:text-fg';
  if (sync.status === 'syncing') {
    icon = <Loader2 size={12} className="animate-spin" />;
    text = 'Sincronizando…';
  } else if (sync.status === 'offline') {
    icon = <CloudOff size={12} />;
    text = `Sin conexión · datos de ${last}`;
    tone = 'text-warn';
  } else if (sync.status === 'rate_limited') {
    icon = <Timer size={12} />;
    text = 'Límite de ClickUp · en pausa';
    tone = 'text-warn';
  } else if (sync.status === 'error') {
    icon = <ShieldAlert size={12} />;
    text = sync.message ?? 'Error al sincronizar';
    tone = 'text-danger';
  }
  const retry = sync.retryAt ? ` · reintento ${formatTime(sync.retryAt, '24h')}` : '';
  return (
    <button
      className={`no-drag flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[11px] transition-colors ${tone}`}
      title={`${sync.message ?? text}${retry}\nClic para sincronizar ahora`}
      disabled={sync.status === 'syncing'}
      onClick={() => void call(api().syncNow()).catch(() => undefined)}
    >
      {icon}
      <span className="truncate">
        {text}
        {retry}
      </span>
    </button>
  );
}
