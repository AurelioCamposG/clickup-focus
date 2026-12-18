import { memo } from 'react';
import { CheckCircle2, CornerDownRight, ExternalLink, GitBranch, List as ListIcon, Play, Square } from 'lucide-react';
import type { CommentSummary, Task, TimeFormat } from '../types';
import { useUi } from '../lib/ui';
import { closedLabel } from '../utils/dates';
import { checklistProgress, closedAt } from '../utils/tasks';
import { ChecklistBadge, ConversationBadge, DueBadge, PriorityIcon, TimeBadge } from './Badges';
import { StatusPill } from './StatusPill';

interface Props {
  task: Task;
  now: number;
  timeFormat: TimeFormat;
  hasSubtasks: boolean;
  selected: boolean;
  /** ms transcurridos si el timer activo es de esta tarea; null si no. */
  runningMs: number | null;
  /** Fila de la pestaña "Cerradas": muestra la fecha de cierre y oculta completar/cronómetro. */
  closed?: boolean;
  /** Último comentario de la tarea (etiqueta "Esperando" / "Te respondieron"). */
  comments?: CommentSummary;
}

function TaskRowImpl({ task, now, timeFormat, hasSubtasks, selected, runningMs, closed = false, comments }: Props) {
  const ui = useUi();
  const progress = checklistProgress(task);
  const running = runningMs !== null;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => ui.openTask(task.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') ui.openTask(task.id);
      }}
      className={`group relative flex h-10 cursor-default items-center gap-2.5 border-b border-line/60 px-4 outline-none transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 ${
        selected ? 'bg-surface-2' : ''
      } ${running ? 'shadow-[inset_2px_0_0_0_#34d399]' : ''}`}
    >
      <StatusPill status={task.status} listId={task.listId} onChange={(s) => void ui.changeStatus(task, s)} />
      <PriorityIcon priority={task.priority} />
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {task.parent && <CornerDownRight size={12} className="shrink-0 text-faint" aria-label="Subtarea" />}
        <span className={`truncate text-[13px] ${closed ? 'text-muted line-through decoration-faint' : 'text-fg'}`}>{task.name}</span>
        {hasSubtasks && (
          <span title="Tiene subtareas" className="shrink-0 text-faint">
            <GitBranch size={12} />
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2.5 group-hover:opacity-0 group-focus-within:opacity-0">
        {!closed && <ConversationBadge summary={comments} now={now} />}
        <ChecklistBadge done={progress.done} total={progress.total} />
        {ui.timeTracking && <TimeBadge spent={(task.timeSpent ?? 0) + (runningMs ?? 0)} estimate={task.timeEstimate} running={running} />}
        {closed ? (
          <span className="text-[11px] tabular-nums text-ok/80">{closedLabel(closedAt(task), timeFormat, now)}</span>
        ) : (
          <DueBadge due={task} timeFormat={timeFormat} now={now} />
        )}
        <span className="hidden max-w-[140px] items-center gap-1 truncate text-[11px] text-faint lg:inline-flex" title={`${task.spaceName} / ${task.listName}`}>
          <ListIcon size={11} className="shrink-0" />
          <span className="truncate">{task.listName}</span>
        </span>
      </div>

      {/* Acciones rápidas al pasar el mouse */}
      <div className="absolute right-3 hidden items-center gap-0.5 rounded-md border border-line bg-surface-3 p-0.5 shadow-lg group-hover:flex group-focus-within:flex">
        {ui.timeTracking && !closed && (
          <button
            className={`icon-btn h-7 w-7 ${running ? 'text-danger hover:text-danger' : 'hover:text-ok'}`}
            title={running ? 'Detener cronómetro' : 'Iniciar cronómetro'}
            onClick={(e) => {
              e.stopPropagation();
              void (running ? ui.stopTimer() : ui.startTimer(task));
            }}
          >
            {running ? <Square size={13} fill="currentColor" /> : <Play size={14} />}
          </button>
        )}
        {!closed && (
          <button
            className="icon-btn h-7 w-7 hover:text-ok"
            title="Completar"
            onClick={(e) => {
              e.stopPropagation();
              void ui.completeTask(task);
            }}
          >
            <CheckCircle2 size={15} />
          </button>
        )}
        <button
          className="icon-btn h-7 w-7"
          title="Abrir en ClickUp"
          onClick={(e) => {
            e.stopPropagation();
            ui.openExternal(task.url);
          }}
        >
          <ExternalLink size={14} />
        </button>
      </div>
    </div>
  );
}

export const TaskRow = memo(TaskRowImpl);
