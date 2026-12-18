import { useMemo } from 'react';
import { CalendarCheck2, CheckCheck, Inbox, PartyPopper, SearchX } from 'lucide-react';
import type { CommentSummary, Task, TimeFormat, ViewId } from '../types';
import { TaskRow } from './TaskRow';

interface Props {
  tasks: Task[];
  allTasks: Task[];
  view: ViewId;
  now: number;
  timeFormat: TimeFormat;
  filtered: boolean;
  selectedId: string | null;
  loading: boolean;
  timerTaskId: string | null;
  timerStart: number | null;
  liveNow: number;
  commentSummaries: Record<string, CommentSummary>;
}

const EMPTY: Record<ViewId, { title: string; hint: string; icon: typeof Inbox }> = {
  overdue: { title: 'Nada vencido', hint: 'Estás al día. Sigue así.', icon: PartyPopper },
  today: { title: 'Nada para hoy', hint: 'No tienes tareas con fecha de hoy.', icon: CalendarCheck2 },
  upcoming: { title: 'Semana despejada', hint: 'Sin entregas en los próximos 7 días.', icon: CalendarCheck2 },
  nodate: { title: 'Todo tiene fecha', hint: 'No hay tareas pendientes sin fecha.', icon: Inbox },
  all: { title: 'Sin pendientes', hint: 'No tienes tareas abiertas asignadas.', icon: Inbox },
  closed: { title: 'Nada cerrado aún', hint: 'No cerraste tareas en los últimos 7 días.', icon: CheckCheck },
};

export function TaskList({ tasks, allTasks, view, now, timeFormat, filtered, selectedId, loading, timerTaskId, timerStart, liveNow, commentSummaries }: Props) {
  const parentIds = useMemo(() => {
    const set = new Set<string>();
    for (const t of allTasks) if (t.parent) set.add(t.parent);
    return set;
  }, [allTasks]);

  if (tasks.length === 0) {
    const empty = filtered
      ? { title: 'Sin resultados', hint: 'Ninguna tarea coincide con la búsqueda o los filtros.', icon: SearchX }
      : EMPTY[view];
    const Icon = empty.icon;
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-muted">
        <Icon size={28} className="text-faint" />
        <div className="text-[14px] font-medium text-fg/85">{loading ? 'Sincronizando…' : empty.title}</div>
        {!loading && <div className="text-[12px]">{empty.hint}</div>}
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      {tasks.map((t) => (
        <TaskRow
          key={t.id}
          task={t}
          now={now}
          timeFormat={timeFormat}
          hasSubtasks={parentIds.has(t.id)}
          selected={t.id === selectedId}
          runningMs={t.id === timerTaskId && timerStart !== null ? liveNow - timerStart : null}
          closed={view === 'closed'}
          comments={commentSummaries[t.id]}
        />
      ))}
      <div className="h-16" />
    </div>
  );
}
