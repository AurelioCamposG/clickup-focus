import { useEffect, useState } from 'react';
import { DollarSign, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import type { TimeEntry } from '../types';
import { api, call, errorMessage } from '../lib/api';
import { useNow } from '../lib/useAppState';
import { useUi } from '../lib/ui';
import { formatDuration, formatLongDate, formatTime, startOfDay } from '../utils/dates';
import { todayTrackedMs } from '../utils/tasks';
import { Modal } from './Modal';
import { useToast } from './Toast';

/** Desglose de las entradas de tiempo de hoy (solo mías). */
export function TodayTimeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ui = useUi();
  const toast = useToast();
  const now = useNow(1000);
  const { timer, settings } = ui.state;
  const [refreshing, setRefreshing] = useState(false);
  const dayStart = startOfDay(now);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await call(api().refreshTimer());
    } catch (err) {
      toast({ message: errorMessage(err), tone: 'error' });
    } finally {
      setRefreshing(false);
    }
  };

  // Refresca al abrir el modal.
  useEffect(() => {
    if (open) void refresh();
  }, [open]);

  const entries: TimeEntry[] = [...timer.todayEntries];
  if (timer.current && !entries.some((e) => e.id === timer.current?.id)) entries.unshift(timer.current);
  entries.sort((a, b) => b.start - a.start);

  const remove = async (e: TimeEntry) => {
    if (!window.confirm(`¿Eliminar la entrada de ${formatDuration(e.duration)}?`)) return;
    try {
      await call(api().deleteTimeEntry({ id: e.id, taskId: e.taskId, duration: e.duration }));
    } catch (err) {
      toast({ message: errorMessage(err), tone: 'error' });
    }
  };

  const total = todayTrackedMs(timer, now, dayStart);

  return (
    <Modal open={open} onClose={onClose} title={`Tiempo de hoy · ${formatLongDate(now)}`} width={600}>
      <div className="mb-3 flex items-center gap-3">
        <div className="font-mono text-[26px] tabular-nums">{formatDuration(total)}</div>
        <div className="flex-1 text-[12px] text-muted">
          {entries.length} {entries.length === 1 ? 'entrada' : 'entradas'} registradas hoy
        </div>
        <button className="btn-outline h-8" onClick={() => void refresh()} disabled={refreshing}>
          {refreshing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Actualizar
        </button>
      </div>
      {!timer.available && <div className="text-[12px] text-muted">{timer.unavailableReason}</div>}
      {timer.available && entries.length === 0 && <div className="py-6 text-center text-muted">Aún no registras tiempo hoy.</div>}
      <div className="card divide-y divide-line/70">
        {entries.map((e) => {
          const dur = e.running ? now - e.start : (e.duration ?? 0);
          return (
            <div key={e.id} className="group flex items-center gap-3 px-3 py-2">
              <span className="w-[104px] shrink-0 text-[12px] tabular-nums text-muted">
                {formatTime(e.start, settings.timeFormat)}–{e.end ? formatTime(e.end, settings.timeFormat) : 'ahora'}
              </span>
              <button
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  if (e.taskId) {
                    onClose();
                    ui.openTask(e.taskId);
                  }
                }}
              >
                <div className="truncate text-[13px] hover:underline">{e.taskName ?? 'Sin tarea'}</div>
                {e.description && <div className="truncate text-[11px] text-faint">{e.description}</div>}
              </button>
              {e.billable && <DollarSign size={12} className="shrink-0 text-ok" />}
              <span className={`w-[64px] shrink-0 text-right font-medium tabular-nums ${e.running ? 'text-ok' : ''}`}>{formatDuration(dur)}</span>
              {!e.running && (
                <button className="icon-btn hidden h-6 w-6 hover:text-danger group-hover:inline-flex" title="Eliminar entrada" onClick={() => void remove(e)}>
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </Modal>
  );
}
