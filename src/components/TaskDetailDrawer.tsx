import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  CornerDownRight,
  ExternalLink,
  GitBranch,
  Loader2,
  X,
} from 'lucide-react';
import type { TaskDetail, UpdateTaskInput } from '../types';
import { api, call, errorMessage } from '../lib/api';
import { useNow } from '../lib/useAppState';
import { useUi } from '../lib/ui';
import { buildDue, formatDuration, parseDuration, toDateInput, toTimeInput } from '../utils/dates';
import { DueBadge } from './Badges';
import { CommentsSection } from './CommentsSection';
import { DueEditor, type DueDraft } from './DueEditor';
import { PriorityPicker } from './PriorityPicker';
import { StatusPill } from './StatusPill';
import { useToast } from './Toast';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface Props {
  taskId: string;
  onClose: () => void;
  /** Secciones extra (checklists, time tracking) renderizadas con el detalle actual. */
  renderSections?: (task: TaskDetail, refresh: () => Promise<void>) => React.ReactNode;
}

function draftFromTask(t: { dueDate: number | null; dueDateTime: boolean }): DueDraft {
  return {
    date: t.dueDate !== null ? toDateInput(t.dueDate) : '',
    withTime: t.dueDate !== null && t.dueDateTime,
    time: t.dueDate !== null && t.dueDateTime ? toTimeInput(t.dueDate) : '09:00',
  };
}

export function TaskDetailDrawer({ taskId, onClose, renderSections }: Props) {
  const ui = useUi();
  const toast = useToast();
  const now = useNow(30_000);
  const { settings } = ui.state;
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [due, setDue] = useState<DueDraft>({ date: '', withTime: false, time: '09:00' });
  const [estimate, setEstimate] = useState('');
  const dueTimer = useRef<number | null>(null);
  const descTimer = useRef<number | null>(null);

  // La versión "viva" desde la caché de Main (refleja cambios de sync, checklists y timer).
  const live = ui.state.tasks.find((t) => t.id === taskId) ?? ui.state.closedTasks.find((t) => t.id === taskId) ?? null;
  const task = useMemo<TaskDetail | null>(() => (detail ? (live ? { ...detail, ...live } : detail) : null), [detail, live]);

  const hydrate = useCallback((d: TaskDetail) => {
    setDetail(d);
    setTitle(d.name);
    setDescription(d.description);
    setDue(draftFromTask(d));
    setEstimate(d.timeEstimate ? formatDuration(d.timeEstimate) : '');
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await call(api().getTask(taskId));
      hydrate(d);
      setLoadError(null);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [taskId, hydrate]);

  useEffect(() => {
    setDetail(null);
    setLoadError(null);
    setSaveState('idle');
    void load();
    return () => {
      if (dueTimer.current) window.clearTimeout(dueTimer.current);
      if (descTimer.current) window.clearTimeout(descTimer.current);
    };
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[data-modal-open]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const save = useCallback(
    async (patch: UpdateTaskInput) => {
      setSaveState('saving');
      setSaveError(null);
      try {
        const updated = await call(api().updateTask(taskId, patch));
        setDetail((prev) => (prev ? { ...prev, ...updated } : prev));
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        setSaveError(errorMessage(err));
        toast({ message: `No se pudo guardar: ${errorMessage(err)}`, tone: 'error' });
        void load();
      }
    },
    [taskId, toast, load],
  );

  const commitTitle = () => {
    if (!task) return;
    const clean = title.trim();
    if (!clean) {
      setTitle(task.name);
      return;
    }
    if (clean !== task.name) void save({ name: clean });
  };

  const commitDescription = (value: string) => {
    if (!task || value === task.description) return;
    void save({ description: value });
  };

  const onDescriptionChange = (value: string) => {
    setDescription(value);
    if (descTimer.current) window.clearTimeout(descTimer.current);
    descTimer.current = window.setTimeout(() => commitDescription(value), 1500);
  };

  const onDueChange = (draft: DueDraft) => {
    setDue(draft);
    if (dueTimer.current) window.clearTimeout(dueTimer.current);
    if (draft.withTime && !draft.time) return;
    dueTimer.current = window.setTimeout(() => {
      const d = buildDue(draft.date || null, draft.withTime ? draft.time : null);
      if (task && d.dueDate === task.dueDate && d.dueDateTime === task.dueDateTime) return;
      void save({ due: d });
    }, 600);
  };

  const commitEstimate = () => {
    if (!task) return;
    const text = estimate.trim();
    if (!text) {
      if (task.timeEstimate) void save({ timeEstimate: null });
      return;
    }
    const ms = parseDuration(text);
    if (ms === null) {
      toast({ message: 'Estimación no válida. Usa 30m, 1h o 2h 30m.', tone: 'error' });
      setEstimate(task.timeEstimate ? formatDuration(task.timeEstimate) : '');
      return;
    }
    setEstimate(formatDuration(ms));
    if (ms !== task.timeEstimate) void save({ timeEstimate: ms });
  };

  const workspaceName = ui.state.workspaces.find((w) => w.id === settings.teamId)?.name ?? 'Workspace';
  const path = task
    ? [workspaceName, task.spaceName || 'Espacio', task.folderHidden ? null : task.folderName, task.listName].filter(
        (p): p is string => Boolean(p),
      )
    : [];

  return createPortal(
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/35 animate-fade-in" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex h-full w-full max-w-[560px] flex-col border-l border-line bg-surface shadow-2xl shadow-black/70 animate-slide-in">
        <div className="flex items-center gap-1 border-b border-line px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-1 text-[11px] text-faint">
            {path.map((p, i) => (
              <span key={`${p}-${i}`} className="flex min-w-0 items-center gap-1">
                {i > 0 && <ChevronRight size={11} className="shrink-0" />}
                <span className="truncate">{p}</span>
              </span>
            ))}
          </div>
          <SaveIndicator state={saveState} error={saveError} />
          {task && (
            <>
              <button className="icon-btn hover:text-ok" title="Completar" onClick={() => void ui.completeTask(task)}>
                <CheckCircle2 size={16} />
              </button>
              <button className="icon-btn" title="Abrir en ClickUp" onClick={() => ui.openExternal(task.url)}>
                <ExternalLink size={15} />
              </button>
            </>
          )}
          <button className="icon-btn" title="Cerrar (Esc)" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {!task && !loadError && (
          <div className="flex flex-1 items-center justify-center text-muted">
            <Loader2 size={18} className="animate-spin" />
          </div>
        )}
        {loadError && !task && (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
            <AlertCircle size={22} className="text-danger" />
            <div className="text-[13px]">{loadError}</div>
            <button className="btn-outline" onClick={() => void load()}>
              Reintentar
            </button>
          </div>
        )}

        {task && (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {task.parent && (
              <button className="flex items-center gap-1.5 text-[12px] text-muted hover:text-fg" onClick={() => ui.openTask(task.parent!)}>
                <CornerDownRight size={12} /> Subtarea de <span className="truncate font-medium">{task.parentName ?? 'tarea padre'}</span>
              </button>
            )}
            <textarea
              className="w-full resize-none bg-transparent text-[18px] font-semibold leading-snug outline-none"
              rows={Math.min(4, Math.max(1, Math.ceil(title.length / 42)))}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  (e.target as HTMLTextAreaElement).blur();
                }
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setTitle(task.name);
                }
              }}
            />
            {!task.assignedToMe && (
              <div className="rounded-md border border-warn/30 bg-warn/10 px-3 py-1.5 text-[12px] text-warn">
                Esta tarea no está asignada a ti; no aparece en tus vistas.
              </div>
            )}

            <div className="grid grid-cols-[96px_1fr] items-start gap-x-3 gap-y-3.5">
              <span className="pt-1 text-[12px] text-faint">Estatus</span>
              <div>
                <StatusPill
                  size="md"
                  status={task.status}
                  listId={task.listId}
                  onChange={(s) => {
                    void ui.changeStatus(task, s).then((ok) => ok && setDetail((p) => (p ? { ...p, status: s } : p)));
                  }}
                />
              </div>

              <span className="pt-1.5 text-[12px] text-faint">Prioridad</span>
              <PriorityPicker
                value={task.priority}
                onChange={(p) => {
                  if (p !== task.priority) void save({ priority: p });
                }}
              />

              <span className="pt-1.5 text-[12px] text-faint">Entrega</span>
              <div className="space-y-1.5">
                <DueBadge due={task} timeFormat={settings.timeFormat} now={now} hideNone={false} />
                <DueEditor value={due} onChange={onDueChange} showClearButtons />
              </div>

              <span className="pt-1.5 text-[12px] text-faint">Estimación</span>
              <div className="flex items-center gap-2">
                <input
                  className="input h-8 w-[140px] py-1"
                  placeholder="Ej. 1h 30m"
                  value={estimate}
                  onChange={(e) => setEstimate(e.target.value)}
                  onBlur={commitEstimate}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                  }}
                />
                {task.timeSpent ? <span className="text-[12px] text-muted">Registrado: {formatDuration(task.timeSpent)}</span> : null}
              </div>
            </div>

            <section>
              <h3 className="mb-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted">Descripción</h3>
              <textarea
                className="input min-h-[90px] resize-y leading-relaxed"
                placeholder="Añade una descripción…"
                value={description}
                onChange={(e) => onDescriptionChange(e.target.value)}
                onBlur={() => {
                  if (descTimer.current) window.clearTimeout(descTimer.current);
                  commitDescription(description);
                }}
              />
            </section>

            {task.subtasks.length > 0 && (
              <section>
                <h3 className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted">
                  <GitBranch size={13} /> Subtareas <span className="text-faint">({task.subtasks.length})</span>
                </h3>
                <div className="card divide-y divide-line/70">
                  {task.subtasks.map((s) => (
                    <button
                      key={s.id}
                      className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-surface-2"
                      onClick={() => ui.openTask(s.id)}
                    >
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.status.color }} />
                      <span className={`flex-1 truncate ${s.status.type === 'closed' || s.status.type === 'done' ? 'text-faint line-through' : ''}`}>
                        {s.name}
                      </span>
                      {s.dueDate !== null && <DueBadge due={s} timeFormat={settings.timeFormat} now={now} />}
                      {!s.assignedToMe && <span className="text-[10px] text-faint">otro</span>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {renderSections?.(task, load)}

            <CommentsSection taskId={task.id} timeFormat={settings.timeFormat} />

            <button className="btn-outline w-full" onClick={() => ui.openExternal(task.url)}>
              <ExternalLink size={14} /> Abrir en ClickUp (adjuntos y menciones)
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function SaveIndicator({ state, error }: { state: SaveState; error: string | null }) {
  if (state === 'idle') return null;
  if (state === 'saving')
    return (
      <span className="mr-1 flex items-center gap-1 text-[11px] text-muted">
        <Loader2 size={11} className="animate-spin" /> Guardando…
      </span>
    );
  if (state === 'error')
    return (
      <span className="mr-1 flex items-center gap-1 text-[11px] text-danger" title={error ?? ''}>
        <AlertCircle size={11} /> Error
      </span>
    );
  return (
    <span className="mr-1 flex items-center gap-1 text-[11px] text-ok">
      <Check size={11} /> Guardado
    </span>
  );
}
