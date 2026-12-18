import type { CommentSummary, PriorityLevel, SortBy, Task, ViewId } from '../types';
import { compareDue, isDueNext7Days, isDueToday, isOverdue } from './dates';
import { normalizeText } from './hierarchy';

export const VIEWS: Array<{ id: ViewId; label: string }> = [
  { id: 'overdue', label: 'Vencidas' },
  { id: 'today', label: 'Hoy' },
  { id: 'upcoming', label: 'Próximos 7 días' },
  { id: 'nodate', label: 'Sin fecha' },
  { id: 'all', label: 'Todas mis pendientes' },
  { id: 'closed', label: 'Cerradas (7 días)' },
];

/** Estatus de cierre (closed) o terminado (done). */
export function isClosedTask(task: Pick<Task, 'status'>): boolean {
  return task.status.type === 'closed' || task.status.type === 'done';
}

/** Momento de cierre; si ClickUp no envía date_closed/date_done se usa la última actualización. */
export function closedAt(task: Pick<Task, 'dateClosed' | 'dateUpdated'>): number {
  return task.dateClosed ?? task.dateUpdated;
}

export function matchesView(task: Task, view: ViewId, now: number): boolean {
  switch (view) {
    case 'overdue':
      return isOverdue(task, now);
    case 'today':
      return isDueToday(task, now);
    case 'upcoming':
      return isDueNext7Days(task, now);
    case 'nodate':
      return task.dueDate === null;
    case 'all':
      return !isClosedTask(task);
    case 'closed':
      return isClosedTask(task);
  }
}

/** Conteos de las vistas de pendientes; `closedCount` viene de la lista aparte de cerradas. */
export function viewCounts(tasks: Task[], now: number, closedCount = 0): Record<ViewId, number> {
  const counts: Record<ViewId, number> = { overdue: 0, today: 0, upcoming: 0, nodate: 0, all: tasks.length, closed: closedCount };
  for (const t of tasks) {
    if (isOverdue(t, now)) counts.overdue++;
    if (isDueToday(t, now)) counts.today++;
    if (isDueNext7Days(t, now)) counts.upcoming++;
    if (t.dueDate === null) counts.nodate++;
  }
  return counts;
}

const PRIORITY_RANK = (p: PriorityLevel | null) => p ?? 5;

export function sortTasks(tasks: Task[], sortBy: SortBy, view: ViewId): Task[] {
  const copy = [...tasks];
  // Cerradas: siempre la más reciente primero.
  if (view === 'closed') return copy.sort((a, b) => closedAt(b) - closedAt(a));
  const byDue = (a: Task, b: Task) => compareDue(a, b);
  if (sortBy === 'priority') {
    copy.sort((a, b) => PRIORITY_RANK(a.priority) - PRIORITY_RANK(b.priority) || byDue(a, b));
  } else if (sortBy === 'updated') {
    copy.sort((a, b) => b.dateUpdated - a.dateUpdated);
  } else {
    copy.sort((a, b) => byDue(a, b) || PRIORITY_RANK(a.priority) - PRIORITY_RANK(b.priority));
  }
  // En "Hoy" siempre van primero las de hora específica (cronológico) y luego las de solo fecha.
  if (view === 'today' && sortBy === 'due') return copy;
  if (view === 'today') {
    const timed = copy.filter((t) => t.dueDateTime).sort(byDue);
    const dateOnly = copy.filter((t) => !t.dueDateTime);
    return [...timed, ...dateOnly];
  }
  return copy;
}

export interface TaskFilters {
  search: string;
  /** "space:{id}" o "list:{id}" o "" (todos). */
  location: string;
  statuses: string[];
  /** 0 = sin prioridad. */
  priorities: Array<PriorityLevel | 0>;
  withTime: boolean;
  timerActive: boolean;
  /** Conversación: '' (todas), 'waiting' (esperando respuesta) o 'replied' (te respondieron). */
  conversation: '' | ConversationState;
}

/** waiting: el último comentario es mío. replied: comenté antes y alguien escribió después. */
export type ConversationState = 'waiting' | 'replied';

export function conversationState(summary: CommentSummary | undefined): ConversationState | null {
  if (!summary || summary.lastAt === null) return null;
  if (summary.lastByMe) return 'waiting';
  if (summary.iCommented) return 'replied';
  return null;
}

export const EMPTY_FILTERS: TaskFilters = {
  search: '',
  location: '',
  statuses: [],
  priorities: [],
  withTime: false,
  timerActive: false,
  conversation: '',
};

export function hasActiveFilters(f: TaskFilters): boolean {
  return Boolean(f.search.trim() || f.location || f.statuses.length || f.priorities.length || f.withTime || f.timerActive || f.conversation);
}

export function applyFilters(
  tasks: Task[],
  f: TaskFilters,
  timerTaskId: string | null,
  summaries: Record<string, CommentSummary> = {},
): Task[] {
  const q = normalizeText(f.search.trim());
  return tasks.filter((t) => {
    if (q && !normalizeText(`${t.name} ${t.listName} ${t.customId ?? ''}`).includes(q)) return false;
    if (f.location.startsWith('space:') && t.spaceId !== f.location.slice(6)) return false;
    if (f.location.startsWith('list:') && t.listId !== f.location.slice(5)) return false;
    if (f.statuses.length && !f.statuses.includes(t.status.status.toLowerCase())) return false;
    if (f.priorities.length && !f.priorities.includes(t.priority ?? 0)) return false;
    if (f.withTime && !(t.dueDate !== null && t.dueDateTime)) return false;
    if (f.timerActive && t.id !== timerTaskId) return false;
    if (f.conversation && conversationState(summaries[t.id]) !== f.conversation) return false;
    return true;
  });
}

export function checklistProgress(task: Pick<Task, 'checklists'>): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const c of task.checklists) {
    for (const i of c.items) {
      total++;
      if (i.resolved) done++;
    }
  }
  return { done, total };
}

export const PRIORITIES: Array<{ value: PriorityLevel | null; label: string; color: string }> = [
  { value: 1, label: 'Urgente', color: '#f43f5e' },
  { value: 2, label: 'Alta', color: '#f59e0b' },
  { value: 3, label: 'Normal', color: '#3b82f6' },
  { value: 4, label: 'Baja', color: '#9ca3af' },
  { value: null, label: 'Ninguna', color: '#5d606c' },
];

export function priorityMeta(p: PriorityLevel | null) {
  return PRIORITIES.find((x) => x.value === p) ?? PRIORITIES[4]!;
}

/** Total trabajado hoy: entradas cerradas + tramo en vivo del timer activo (recortado a hoy). */
export function todayTrackedMs(
  timer: { todayClosedMs: number; current: { start: number } | null },
  now: number,
  dayStart: number,
): number {
  const live = timer.current ? Math.max(0, now - Math.max(timer.current.start, dayStart)) : 0;
  return timer.todayClosedMs + live;
}
