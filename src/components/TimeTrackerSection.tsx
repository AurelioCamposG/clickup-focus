import { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, DollarSign, Info, Loader2, Play, Plus, RefreshCw, Square, Trash2 } from 'lucide-react';
import type { Task, TimeEntry } from '../types';
import { api, call, errorMessage } from '../lib/api';
import { useNow } from '../lib/useAppState';
import { useUi } from '../lib/ui';
import { formatClock, formatDuration, formatShortDate, formatTime, parseDateInput, parseDuration, todayKey } from '../utils/dates';
import { useToast } from './Toast';

export function TimeTrackerSection({ task }: { task: Task }) {
  const ui = useUi();
  const toast = useToast();
  const now = useNow(1000);
  const { settings, timer } = ui.state;
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [entries, setEntries] = useState<TimeEntry[] | null>(null);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const [loadingEntries, setLoadingEntries] = useState(false);

  const [manualDate, setManualDate] = useState(todayKey());
  const [manualDuration, setManualDuration] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [manualBillable, setManualBillable] = useState(settings.defaultBillable);
  const [savingManual, setSavingManual] = useState(false);
  const [showManual, setShowManual] = useState(false);

  const running = timer.current?.taskId === task.id ? timer.current : null;
  const otherRunning = timer.current && timer.current.taskId !== task.id ? timer.current : null;
  const elapsed = running ? now - running.start : 0;

  const loadEntries = useCallback(async () => {
    setLoadingEntries(true);
    setEntriesError(null);
    try {
      setEntries(await call(api().getTaskTimeEntries(task.id)));
    } catch (err) {
      setEntriesError(errorMessage(err));
    } finally {
      setLoadingEntries(false);
    }
  }, [task.id]);

  // Carga el historial al abrir y lo refresca cuando el timer de esta tarea arranca o se detiene.
  const runningId = running?.id ?? null;
  useEffect(() => {
    if (settings.timeTrackingEnabled && timer.available) void loadEntries();
  }, [loadEntries, settings.timeTrackingEnabled, timer.available, runningId]);

  const spent = (task.timeSpent ?? 0) + elapsed;
  const estimate = task.timeEstimate ?? 0;
  const ratio = estimate > 0 ? Math.min(1, spent / estimate) : 0;
  const over = estimate > 0 && spent > estimate;

  const manualMs = useMemo(() => (manualDuration.trim() ? parseDuration(manualDuration) : null), [manualDuration]);

  if (!settings.timeTrackingEnabled) return null;

  if (!timer.available) {
    return (
      <section>
        <h3 className="mb-2 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
          <Clock size={14} className="text-faint" /> Tiempo trabajado
        </h3>
        <div className="flex items-start gap-2 rounded-md border border-line bg-surface-2 px-3 py-2 text-[12px] text-muted">
          <Info size={13} className="mt-0.5 shrink-0" />
          <span>
            {timer.unavailableReason ?? 'Time Tracking no disponible en este Workspace.'} Actívalo en ClickUp (ClickApps → Time Tracking) para usar el
            cronómetro.
          </span>
        </div>
      </section>
    );
  }

  const toggle = async () => {
    setBusy(true);
    if (running) await ui.stopTimer();
    else if (await ui.startTimer(task, note)) setNote('');
    setBusy(false);
  };

  const addManual = async () => {
    if (manualMs === null || manualMs <= 0) {
      toast({ message: 'Duración no válida. Usa 45m o 1h 30m.', tone: 'error' });
      return;
    }
    const p = parseDateInput(manualDate);
    if (!p) {
      toast({ message: 'Fecha no válida.', tone: 'error' });
      return;
    }
    const isToday = manualDate === todayKey();
    const dayStart = new Date(p.y, p.m, p.d).getTime();
    if (dayStart > Date.now()) {
      toast({ message: 'No se puede registrar tiempo en una fecha futura.', tone: 'error' });
      return;
    }
    // Hoy: termina ahora. Días pasados: empieza a las 09:00 locales.
    const start = isToday ? Date.now() - manualMs : new Date(p.y, p.m, p.d, 9, 0, 0, 0).getTime();
    setSavingManual(true);
    try {
      await call(api().addManualTime({ taskId: task.id, start, duration: manualMs, description: manualNote, billable: manualBillable }));
      toast({ message: `Añadido ${formatDuration(manualMs)} a la tarea.`, tone: 'success' });
      setManualDuration('');
      setManualNote('');
      void loadEntries();
    } catch (err) {
      toast({ message: errorMessage(err), tone: 'error' });
    } finally {
      setSavingManual(false);
    }
  };

  const removeEntry = async (e: TimeEntry) => {
    if (!window.confirm(`¿Eliminar la entrada de ${formatDuration(e.duration)} del ${formatShortDate(e.start)}?`)) return;
    try {
      await call(api().deleteTimeEntry({ id: e.id, taskId: task.id, duration: e.duration }));
      setEntries((list) => list?.filter((x) => x.id !== e.id) ?? null);
      toast({ message: 'Entrada eliminada.', tone: 'info' });
    } catch (err) {
      toast({ message: errorMessage(err), tone: 'error' });
    }
  };

  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-muted">
        <Clock size={14} className="text-faint" /> Tiempo trabajado
      </h3>
      <div className="card space-y-3 p-3">
        <div className="flex items-center gap-3">
          <button
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-60 ${
              running ? 'bg-danger text-white hover:bg-danger/85' : 'bg-ok text-bg hover:bg-ok/85'
            }`}
            onClick={() => void toggle()}
            disabled={busy}
            title={running ? 'Detener cronómetro' : 'Iniciar cronómetro'}
          >
            {busy ? <Loader2 size={18} className="animate-spin" /> : running ? <Square size={16} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
          </button>
          <div className="min-w-0 flex-1">
            <div className={`font-mono text-[22px] leading-none tabular-nums ${running ? 'text-ok' : 'text-fg/80'}`}>{formatClock(elapsed)}</div>
            {running ? (
              <div className="mt-1 truncate text-[12px] text-muted">
                Desde {formatTime(running.start, settings.timeFormat)}
                {running.description ? ` · ${running.description}` : ''}
              </div>
            ) : (
              <input
                className="mt-1.5 w-full bg-transparent text-[12px] outline-none placeholder:text-faint"
                placeholder="Nota para esta sesión (opcional)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void toggle()}
              />
            )}
          </div>
        </div>
        {otherRunning && (
          <div className="text-[11px] text-warn">
            Hay un cronómetro en «{otherRunning.taskName ?? 'otra tarea'}». Iniciar aquí lo detendrá automáticamente.
          </div>
        )}

        <div>
          <div className="mb-1 flex items-baseline justify-between text-[12px]">
            <span className="text-muted">
              Registrado <b className={`font-semibold ${over ? 'text-warn' : 'text-fg'}`}>{formatDuration(spent)}</b>
            </span>
            <span className="text-faint">{estimate > 0 ? `Estimado ${formatDuration(estimate)}` : 'Sin estimación'}</span>
          </div>
          {estimate > 0 && (
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div className={`h-full rounded-full ${over ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${Math.round(ratio * 100)}%` }} />
            </div>
          )}
        </div>

        <div className="border-t border-line/70 pt-2">
          <button className="btn-ghost -ml-1.5 px-1.5 py-0.5 text-[12px]" onClick={() => setShowManual((s) => !s)}>
            <Plus size={12} /> Añadir tiempo manual
          </button>
          {showManual && (
            <div className="mt-2 space-y-2">
              <div className="grid grid-cols-[140px_110px_1fr] gap-2">
                <input type="date" className="input h-8 py-1" value={manualDate} max={todayKey()} onChange={(e) => setManualDate(e.target.value)} />
                <input
                  className={`input h-8 py-1 ${manualDuration && manualMs === null ? 'border-danger/70' : ''}`}
                  placeholder="45m / 1h 30m"
                  value={manualDuration}
                  onChange={(e) => setManualDuration(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void addManual()}
                />
                <input
                  className="input h-8 py-1"
                  placeholder="Descripción (opcional)"
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void addManual()}
                />
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-[12px] text-muted">
                  <input type="checkbox" className="accent-[#7c5cff]" checked={manualBillable} onChange={(e) => setManualBillable(e.target.checked)} />
                  <DollarSign size={12} /> Facturable
                </label>
                <span className="flex-1 text-[11px] text-faint">
                  {manualMs ? (manualDate === todayKey() ? `Termina ahora · ${formatDuration(manualMs)}` : `Desde las 09:00 · ${formatDuration(manualMs)}`) : ''}
                </span>
                <button className="btn-primary h-8" disabled={savingManual || !manualMs} onClick={() => void addManual()}>
                  {savingManual ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Añadir
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-line/70 pt-2">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wide text-faint">Entradas recientes (90 días)</span>
            <button className="icon-btn h-6 w-6" onClick={() => void loadEntries()} disabled={loadingEntries} title="Recargar">
              <RefreshCw size={11} className={loadingEntries ? 'animate-spin' : ''} />
            </button>
          </div>
          {entriesError && <div className="text-[12px] text-danger">{entriesError}</div>}
          {entries && entries.length === 0 && <div className="text-[12px] text-faint">Aún no hay tiempo registrado.</div>}
          <div className="max-h-48 overflow-y-auto">
            {entries?.map((e) => (
              <div key={e.id} className="group flex items-center gap-2 rounded px-1 py-1 text-[12px] hover:bg-surface-2">
                <span className="w-[52px] shrink-0 text-faint">{formatShortDate(e.start)}</span>
                <span className="w-[98px] shrink-0 tabular-nums text-muted">
                  {formatTime(e.start, settings.timeFormat)}–{e.end ? formatTime(e.end, settings.timeFormat) : 'ahora'}
                </span>
                <span className={`w-[58px] shrink-0 font-medium tabular-nums ${e.running ? 'text-ok' : ''}`}>
                  {e.running ? formatDuration(now - e.start) : formatDuration(e.duration)}
                </span>
                <span className="min-w-0 flex-1 truncate text-faint">{e.description}</span>
                {e.billable && <DollarSign size={11} className="shrink-0 text-ok" />}
                {!e.running && (
                  <button className="icon-btn hidden h-6 w-6 hover:text-danger group-hover:inline-flex" title="Eliminar entrada" onClick={() => void removeEntry(e)}>
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
