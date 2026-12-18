import { Square } from 'lucide-react';
import { useNow } from '../lib/useAppState';
import { useUi } from '../lib/ui';
import { formatClock } from '../utils/dates';

/** Barra persistente del cronómetro activo (visible en cualquier vista). */
export function ActiveTimerBar({ compact = false }: { compact?: boolean }) {
  const ui = useUi();
  const now = useNow(1000);
  const current = ui.state.timer.current;
  if (!ui.state.settings.timeTrackingEnabled || !current) return null;
  const elapsed = now - current.start;
  const name = current.taskName ?? 'Tarea sin nombre';

  return (
    <div
      className={`flex shrink-0 items-center gap-3 border-t border-ok/25 bg-gradient-to-r from-ok/12 via-surface to-surface ${
        compact ? 'px-3 py-1.5' : 'px-4 py-2'
      }`}
    >
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-ok" />
      </span>
      <button
        className="min-w-0 flex-1 truncate text-left text-[13px] hover:underline"
        title="Abrir tarea"
        onClick={() => current.taskId && ui.openTask(current.taskId)}
      >
        {name}
        {current.description && !compact && <span className="ml-2 text-faint">· {current.description}</span>}
      </button>
      <span className={`font-mono tabular-nums text-ok ${compact ? 'text-[13px]' : 'text-[15px]'}`}>{formatClock(elapsed)}</span>
      <button className="btn border border-danger/40 bg-danger/10 px-2 py-1 text-[12px] text-danger hover:bg-danger/20" onClick={() => void ui.stopTimer()}>
        <Square size={11} fill="currentColor" /> {compact ? '' : 'Detener'}
      </button>
    </div>
  );
}
