import { useMemo } from 'react';
import { CheckCircle2, PartyPopper, Play, Plus, Square } from 'lucide-react';
import type { Task } from '../types';
import { useNow } from '../lib/useAppState';
import { useUi } from '../lib/ui';
import { compareDue, formatClock, formatDuration, isDueToday, isOverdue, startOfDay } from '../utils/dates';
import { todayTrackedMs } from '../utils/tasks';
import { DueBadge, PriorityIcon } from './Badges';
import { SyncIndicator } from './SyncIndicator';
import { TitleBar } from './TitleBar';

/** Widget flotante: Vencidas + Hoy con horas exactas, mini barra del timer y captura rápida. */
export function CompactModeView() {
  const ui = useUi();
  const { state } = ui;
  const now = useNow(state.timer.current ? 1000 : 30_000);
  const timerTaskId = state.timer.current?.taskId ?? null;

  const { overdue, today } = useMemo(() => {
    const o = state.tasks.filter((t) => isOverdue(t, now)).sort(compareDue);
    const overdueIds = new Set(o.map((t) => t.id));
    const t = state.tasks.filter((x) => isDueToday(x, now) && !overdueIds.has(x.id)).sort(compareDue);
    return { overdue: o, today: t };
  }, [state.tasks, now]);

  const current = state.settings.timeTrackingEnabled ? state.timer.current : null;

  return (
    <div className="flex h-full flex-col">
      <TitleBar windowState={state.window} compact title="Focus" />
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <div className="flex flex-1 items-center gap-2 text-[12px]">
          <span className={`rounded px-1.5 py-0.5 tabular-nums ${overdue.length ? 'bg-danger/15 text-danger' : 'bg-surface-2 text-faint'}`}>
            {overdue.length} {overdue.length === 1 ? 'vencida' : 'vencidas'}
          </span>
          <span className={`rounded px-1.5 py-0.5 tabular-nums ${today.length ? 'bg-warn/15 text-warn' : 'bg-surface-2 text-faint'}`}>
            {today.length} hoy
          </span>
          {ui.timeTracking && (
            <button className="text-faint hover:text-fg" onClick={ui.openTodayTime} title="Tiempo registrado hoy">
              {formatDuration(todayTrackedMs(state.timer, now, startOfDay(now)))} hoy
            </button>
          )}
        </div>
        <button className="btn-primary h-7 w-7 p-0" title="Nueva tarea (Ctrl+N)" onClick={ui.openQuickCreate}>
          <Plus size={15} />
        </button>
      </div>

      {current && (
        <div className="flex items-center gap-2 border-b border-ok/25 bg-ok/10 px-3 py-1.5">
          <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-ok" />
          <button className="min-w-0 flex-1 truncate text-left text-[12px] hover:underline" onClick={() => current.taskId && ui.openTask(current.taskId)}>
            {current.taskName ?? 'Cronómetro'}
          </button>
          <span className="font-mono text-[12px] tabular-nums text-ok">{formatClock(now - current.start)}</span>
          <button className="icon-btn h-6 w-6 text-danger hover:text-danger" title="Detener" onClick={() => void ui.stopTimer()}>
            <Square size={11} fill="currentColor" />
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        {overdue.length === 0 && today.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-muted">
            <PartyPopper size={24} className="text-faint" />
            <div className="text-[13px] text-fg/85">Nada vencido ni para hoy</div>
            <div className="text-[12px]">Disfruta el foco.</div>
          </div>
        )}
        {overdue.length > 0 && <GroupHeader label="Vencidas" tone="text-danger" />}
        {overdue.map((t) => (
          <CompactRow key={t.id} task={t} now={now} running={t.id === timerTaskId} />
        ))}
        {today.length > 0 && <GroupHeader label="Hoy" tone="text-warn" />}
        {today.map((t) => (
          <CompactRow key={t.id} task={t} now={now} running={t.id === timerTaskId} />
        ))}
      </div>

      <div className="flex items-center border-t border-line px-1.5 py-0.5">
        <SyncIndicator sync={state.sync} now={now} />
      </div>
    </div>
  );
}

function GroupHeader({ label, tone }: { label: string; tone: string }) {
  return <div className={`px-3 pb-1 pt-2.5 text-[10px] font-semibold uppercase tracking-wider ${tone}`}>{label}</div>;
}

function CompactRow({ task, now, running }: { task: Task; now: number; running: boolean }) {
  const ui = useUi();
  return (
    <div
      className={`group flex items-center gap-2 px-3 py-1.5 hover:bg-surface-2 ${running ? 'shadow-[inset_2px_0_0_0_#34d399]' : ''}`}
      onClick={() => ui.openTask(task.id)}
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: task.status.color }} title={task.status.status} />
      <PriorityIcon priority={task.priority} size={11} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px]">{task.name}</div>
        <div className="mt-0.5">
          <DueBadge due={task} timeFormat={ui.state.settings.timeFormat} now={now} />
        </div>
      </div>
      <div className={`flex shrink-0 items-center gap-0.5 ${running ? '' : 'opacity-0 group-hover:opacity-100'}`}>
        {ui.timeTracking && (
          <button
            className={`icon-btn h-7 w-7 ${running ? 'text-danger hover:text-danger' : 'hover:text-ok'}`}
            title={running ? 'Detener cronómetro' : 'Iniciar cronómetro'}
            onClick={(e) => {
              e.stopPropagation();
              void (running ? ui.stopTimer() : ui.startTimer(task));
            }}
          >
            {running ? <Square size={12} fill="currentColor" /> : <Play size={13} />}
          </button>
        )}
        <button
          className="icon-btn h-7 w-7 hover:text-ok"
          title="Completar"
          onClick={(e) => {
            e.stopPropagation();
            void ui.completeTask(task);
          }}
        >
          <CheckCircle2 size={14} />
        </button>
      </div>
    </div>
  );
}
