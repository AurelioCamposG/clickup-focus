import { CalendarClock, CalendarDays, CheckSquare, Clock, Flag, Hourglass, MessageSquareReply } from 'lucide-react';
import type { CommentSummary, PriorityLevel, TimeFormat } from '../types';
import { dueInfo, formatDuration, relativeTime, type DueFields } from '../utils/dates';
import { conversationState, priorityMeta } from '../utils/tasks';

export function PriorityIcon({ priority, size = 13, showNone = false }: { priority: PriorityLevel | null; size?: number; showNone?: boolean }) {
  if (priority === null && !showNone) return null;
  const meta = priorityMeta(priority);
  return (
    <span title={`Prioridad: ${meta.label}`} className="inline-flex shrink-0">
      <Flag size={size} style={{ color: meta.color }} fill={priority !== null ? meta.color : 'none'} fillOpacity={0.25} />
    </span>
  );
}

const TONE_CLASS: Record<string, string> = {
  overdue: 'border-danger/40 bg-danger/12 text-danger',
  today: 'border-warn/40 bg-warn/12 text-warn',
  tomorrow: 'border-accent/35 bg-accent/10 text-[#a996ff]',
  soon: 'border-line bg-surface-2 text-fg/80',
  later: 'border-line bg-surface-2 text-muted',
  none: 'border-line bg-surface-2 text-faint',
};

export function DueBadge({ due, timeFormat, now, hideNone = true }: { due: DueFields; timeFormat: TimeFormat; now: number; hideNone?: boolean }) {
  const info = dueInfo(due, timeFormat, now);
  if (info.tone === 'none' && hideNone) return null;
  const Icon = due.dueDateTime ? CalendarClock : CalendarDays;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-[1px] text-[11px] font-medium tabular-nums ${TONE_CLASS[info.tone]}`}>
      <Icon size={11} />
      {info.label}
    </span>
  );
}

export function ChecklistBadge({ done, total }: { done: number; total: number }) {
  if (total === 0) return null;
  const pct = Math.round((done / total) * 100);
  const complete = done === total;
  return (
    <span
      title={`Checklist: ${done} de ${total}`}
      className={`inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums ${complete ? 'text-ok' : 'text-muted'}`}
    >
      <CheckSquare size={11} />
      {done}/{total}
      <span className="relative h-1 w-8 overflow-hidden rounded-full bg-line">
        <span className={`absolute inset-y-0 left-0 rounded-full ${complete ? 'bg-ok' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
      </span>
    </span>
  );
}

export function TimeBadge({ spent, estimate, running }: { spent: number; estimate: number | null; running: boolean }) {
  if (!spent && !estimate && !running) return null;
  const over = estimate !== null && estimate > 0 && spent > estimate;
  return (
    <span
      title={estimate ? `Registrado ${formatDuration(spent)} de ${formatDuration(estimate)} estimado` : `Registrado ${formatDuration(spent)}`}
      className={`inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums ${running ? 'text-ok' : over ? 'text-warn' : 'text-muted'}`}
    >
      <Clock size={11} className={running ? 'animate-pulse' : ''} />
      {formatDuration(spent)}
      {estimate ? <span className="text-faint">/ {formatDuration(estimate)}</span> : null}
    </span>
  );
}

/** "Esperando" si el último comentario es mío; "Te respondieron" si alguien escribió después de mí. */
export function ConversationBadge({ summary, now }: { summary: CommentSummary | undefined; now: number }) {
  const state = conversationState(summary);
  if (!state || !summary || summary.lastAt === null) return null;
  const when = relativeTime(summary.lastAt, now);
  if (state === 'waiting') {
    return (
      <span
        title={`Tu último comentario fue ${when}. Esperando respuesta.`}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-400/30 bg-sky-400/10 px-1.5 py-[1px] text-[11px] font-medium text-sky-300"
      >
        <Hourglass size={11} />
        Esperando
      </span>
    );
  }
  return (
    <span
      title={`${summary.lastBy ?? 'Alguien'} comentó ${when}.`}
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-accent/40 bg-accent/12 px-1.5 py-[1px] text-[11px] font-medium text-[#b9a8ff]"
    >
      <MessageSquareReply size={11} />
      Te respondieron
    </span>
  );
}
