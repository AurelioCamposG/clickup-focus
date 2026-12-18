import type {
  Assignee,
  Checklist,
  ChecklistItem,
  ClickUpUser,
  FolderNode,
  Hierarchy,
  ListRef,
  PriorityLevel,
  SpaceNode,
  SubtaskRef,
  Task,
  TaskComment,
  TaskDetail,
  TaskStatus,
  TimeEntry,
  Workspace,
} from '../src/types';
import { AppError } from './errors';

const BASE_URL = 'https://api.clickup.com/api/v2';
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_REQUESTS_PER_MINUTE = 90; // ClickUp permite ~100 req/min por token

// ---------------------------------------------------------------------------
// Tipos crudos de la API (solo los campos que usamos)
// ---------------------------------------------------------------------------

type NumLike = string | number | null | undefined;

interface RawUser {
  id: number;
  username: string | null;
  email?: string | null;
  color?: string | null;
  initials?: string | null;
  profilePicture?: string | null;
}

interface RawStatus {
  status: string;
  color: string;
  type: string;
  orderindex: NumLike;
}

interface RawChecklistItem {
  id: string;
  name: string;
  orderindex: NumLike;
  resolved: boolean;
  assignee: RawUser | null;
  parent: string | null;
}

interface RawChecklist {
  id: string;
  task_id: string;
  name: string;
  orderindex: NumLike;
  resolved: NumLike;
  unresolved: NumLike;
  items: RawChecklistItem[] | null;
}

export interface RawTask {
  id: string;
  custom_id: string | null;
  name: string;
  text_content?: string | null;
  description?: string | null;
  status: RawStatus;
  date_created: NumLike;
  date_updated: NumLike;
  date_closed?: NumLike;
  date_done?: NumLike;
  assignees: RawUser[];
  checklists?: RawChecklist[] | null;
  parent: string | null;
  priority: { id?: string; priority?: string; color?: string } | null;
  due_date: NumLike;
  due_date_time?: boolean | null;
  start_date: NumLike;
  time_estimate: NumLike;
  time_spent?: NumLike;
  list: { id: string; name: string };
  folder: { id: string; name: string; hidden?: boolean };
  space: { id: string };
  url: string;
  team_id?: string;
  subtasks?: RawTask[];
}

interface RawTimeEntry {
  id: string;
  task?: { id: string; name: string } | string | null;
  user?: { id: number } | null;
  billable?: boolean;
  start: NumLike;
  end?: NumLike;
  duration: NumLike;
  description?: string | null;
  task_url?: string | null;
}

interface RawComment {
  id: string;
  comment_text: string;
  date: NumLike;
  reply_count?: NumLike;
  user: RawUser;
}

// ---------------------------------------------------------------------------
// Helpers de normalización
// ---------------------------------------------------------------------------

/** ClickUp devuelve timestamps en ms, a veces como string numérico. */
export function toMs(value: NumLike): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

function normalizeAssignee(u: RawUser): Assignee {
  const username = u.username ?? u.email ?? `Usuario ${u.id}`;
  return {
    id: Number(u.id),
    username,
    initials: u.initials ?? initialsOf(username),
    color: u.color ?? null,
    profilePicture: u.profilePicture ?? null,
  };
}

export function normalizeUser(u: RawUser): ClickUpUser {
  const a = normalizeAssignee(u);
  return { ...a, email: u.email ?? '' };
}

function normalizeStatus(s: RawStatus): TaskStatus {
  return {
    status: s.status,
    color: s.color || '#87909e',
    type: s.type,
    orderindex: Number(s.orderindex ?? 0),
  };
}

function normalizeChecklist(c: RawChecklist): Checklist {
  const items: ChecklistItem[] = (c.items ?? [])
    .map((i) => ({
      id: i.id,
      name: i.name,
      orderindex: Number(i.orderindex ?? 0),
      resolved: Boolean(i.resolved),
      assignee: i.assignee ? normalizeAssignee(i.assignee) : null,
      parent: i.parent ?? null,
    }))
    .sort((a, b) => a.orderindex - b.orderindex);
  const resolved = items.filter((i) => i.resolved).length;
  return {
    id: c.id,
    taskId: c.task_id,
    name: c.name,
    orderindex: Number(c.orderindex ?? 0),
    resolved,
    unresolved: items.length - resolved,
    items,
  };
}

const PRIORITY_BY_NAME: Record<string, PriorityLevel> = { urgent: 1, high: 2, normal: 3, low: 4 };

function normalizePriority(p: RawTask['priority']): PriorityLevel | null {
  if (!p) return null;
  const byId = Number(p.id);
  if (byId >= 1 && byId <= 4) return byId as PriorityLevel;
  const byName = p.priority ? PRIORITY_BY_NAME[p.priority.toLowerCase()] : undefined;
  return byName ?? null;
}

/** Modo de hora que la app escribió para una tarea (se respeta si la fecha no cambió). */
export interface DueModeOverride {
  dueDate: number;
  dueDateTime: boolean;
}

/**
 * Determina si la fecha incluye hora exacta. Se usa `due_date_time` cuando la API lo envía;
 * si no viene, se usa lo que la app guardó; y en última instancia se infiere: ClickUp guarda
 * las fechas sin hora a medianoche o a las 04:00 locales.
 */
function resolveDueDateTime(raw: RawTask, dueDate: number | null, override?: DueModeOverride): boolean {
  if (dueDate === null) return false;
  if (typeof raw.due_date_time === 'boolean') return raw.due_date_time;
  if (override && override.dueDate === dueDate) return override.dueDateTime;
  const d = new Date(dueDate);
  const h = d.getHours();
  const m = d.getMinutes();
  const isDayMarker = m === 0 && d.getSeconds() === 0 && (h === 0 || h === 4);
  return !isDayMarker;
}

export interface NormalizeContext {
  teamId: string;
  spaceNames: Map<string, string>;
  dueOverrides: Record<string, DueModeOverride>;
}

export function normalizeTask(raw: RawTask, ctx: NormalizeContext): Task {
  const dueDate = toMs(raw.due_date);
  return {
    id: raw.id,
    customId: raw.custom_id ?? null,
    name: raw.name,
    description: raw.text_content ?? raw.description ?? '',
    status: normalizeStatus(raw.status),
    priority: normalizePriority(raw.priority),
    dueDate,
    dueDateTime: resolveDueDateTime(raw, dueDate, ctx.dueOverrides[raw.id]),
    startDate: toMs(raw.start_date),
    timeEstimate: toMs(raw.time_estimate),
    timeSpent: toMs(raw.time_spent),
    url: raw.url,
    teamId: raw.team_id ?? ctx.teamId,
    listId: raw.list.id,
    listName: raw.list.name,
    folderId: raw.folder?.id ?? null,
    folderName: raw.folder?.name ?? null,
    folderHidden: Boolean(raw.folder?.hidden),
    spaceId: raw.space.id,
    spaceName: ctx.spaceNames.get(raw.space.id) ?? '',
    parent: raw.parent ?? null,
    assignees: (raw.assignees ?? []).map(normalizeAssignee),
    checklists: (raw.checklists ?? []).map(normalizeChecklist).sort((a, b) => a.orderindex - b.orderindex),
    dateCreated: toMs(raw.date_created) ?? 0,
    dateUpdated: toMs(raw.date_updated) ?? 0,
    dateClosed: toMs(raw.date_closed) ?? toMs(raw.date_done),
  };
}

export function isAssignedTo(task: Pick<Task, 'assignees'>, userId: number): boolean {
  return task.assignees.some((a) => Number(a.id) === Number(userId));
}

/** Tarea pendiente = estatus que no es de cierre ni "done". */
export function isOpenStatus(status: TaskStatus): boolean {
  return status.type !== 'closed' && status.type !== 'done';
}

export function normalizeTimeEntry(raw: RawTimeEntry): TimeEntry {
  const start = toMs(raw.start) ?? Date.now();
  const rawDuration = toMs(raw.duration);
  const running = rawDuration === null || rawDuration < 0;
  const task = raw.task && typeof raw.task === 'object' ? raw.task : null;
  return {
    id: String(raw.id),
    taskId: task?.id ?? null,
    taskName: task?.name ?? null,
    taskUrl: raw.task_url ?? null,
    description: raw.description ?? '',
    billable: Boolean(raw.billable),
    start,
    end: running ? null : (toMs(raw.end) ?? start + (rawDuration ?? 0)),
    duration: running ? null : rawDuration,
    running,
    userId: raw.user?.id ?? null,
  };
}

function normalizeComment(raw: RawComment): TaskComment {
  const user = normalizeAssignee(raw.user);
  return { id: String(raw.id), text: raw.comment_text ?? '', date: toMs(raw.date) ?? 0, replyCount: Number(raw.reply_count ?? 0) || 0, user };
}

// ---------------------------------------------------------------------------
// Errores
// ---------------------------------------------------------------------------

export class ClickUpApiError extends AppError {}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** ¿El error indica que la ClickApp de Time Tracking no está habilitada? */
export function isTimeTrackingDisabledError(err: unknown, probe = false): boolean {
  if (!(err instanceof ClickUpApiError)) return false;
  if (err.status === null || ![400, 403, 404].includes(err.status)) return false;
  if (probe) return true;
  const haystack = `${err.code ?? ''} ${err.message}`;
  return err.status === 403 || /time.?track|timetrack|clickapp|feature|not enabled|disabled/i.test(haystack);
}

// ---------------------------------------------------------------------------
// Limitador simple de ventana deslizante (rate limit ~100 req/min)
// ---------------------------------------------------------------------------

class RateLimiter {
  private stamps: number[] = [];

  async acquire(): Promise<void> {
    for (;;) {
      const now = Date.now();
      this.stamps = this.stamps.filter((t) => now - t < 60_000);
      if (this.stamps.length < MAX_REQUESTS_PER_MINUTE) {
        this.stamps.push(now);
        return;
      }
      const wait = 60_000 - (now - this.stamps[0]!) + 50;
      await sleep(wait);
    }
  }
}

type QueryValue = string | number | boolean | null | undefined | Array<string | number>;

interface RequestOptions {
  query?: Record<string, QueryValue>;
  body?: unknown;
  /** Token explícito (para validar antes de guardarlo). */
  token?: string;
}

// ---------------------------------------------------------------------------
// Cliente
// ---------------------------------------------------------------------------

export class ClickUpClient {
  private readonly limiter = new RateLimiter();

  constructor(private readonly getToken: () => string | null) {}

  private buildUrl(path: string, query?: Record<string, QueryValue>): string {
    const params = new URLSearchParams();
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null) continue;
        if (Array.isArray(value)) value.forEach((v) => params.append(key, String(v)));
        else params.append(key, String(value));
      }
    }
    const qs = params.toString();
    return `${BASE_URL}${path}${qs ? `?${qs}` : ''}`;
  }

  async request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, opts: RequestOptions = {}): Promise<T> {
    const token = opts.token ?? this.getToken();
    if (!token) throw new ClickUpApiError('No hay un token de ClickUp configurado.', 'auth', 401, null);
    const url = this.buildUrl(path, opts.query);
    const maxAttempts = 4;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      await this.limiter.acquire();
      let res: Response;
      try {
        res = await fetch(url, {
          method,
          headers: {
            // ClickUp v2 con token personal: SIN prefijo "Bearer".
            Authorization: token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (err) {
        if (attempt < 2) {
          await sleep(1000 * 2 ** attempt);
          continue;
        }
        const detail = err instanceof Error ? err.message : String(err);
        throw new ClickUpApiError(`No se pudo conectar con ClickUp (${detail}).`, 'network', null, null);
      }

      if (res.status === 429) {
        const resetHeader = res.headers.get('x-ratelimit-reset');
        const retryAfter = res.headers.get('retry-after');
        let waitMs = 2000 * 2 ** attempt;
        if (resetHeader) {
          const resetMs = Number(resetHeader) * 1000 - Date.now();
          if (Number.isFinite(resetMs) && resetMs > 0) waitMs = resetMs + 250;
        } else if (retryAfter && Number.isFinite(Number(retryAfter))) {
          waitMs = Number(retryAfter) * 1000;
        }
        if (attempt < maxAttempts - 1 && waitMs <= 65_000) {
          await sleep(waitMs);
          continue;
        }
        throw new ClickUpApiError('Límite de peticiones de ClickUp alcanzado. Reintentando más tarde.', 'rate_limit', 429, null);
      }

      if (res.status >= 500 && attempt < 2) {
        await sleep(1500 * 2 ** attempt);
        continue;
      }

      const text = await res.text();
      let json: unknown = null;
      if (text) {
        try {
          json = JSON.parse(text);
        } catch {
          json = null;
        }
      }

      if (!res.ok) {
        const body = (json ?? {}) as { err?: string; ECODE?: string; error?: string };
        const message = body.err ?? body.error ?? `Error ${res.status} de ClickUp`;
        const kind = res.status === 401 ? 'auth' : 'api';
        throw new ClickUpApiError(message, kind, res.status, body.ECODE ?? null);
      }
      return (json ?? {}) as T;
    }
    throw new ClickUpApiError('No se pudo completar la petición a ClickUp.', 'network', null, null);
  }

  // ---------------- Usuario y estructura ----------------

  async getUser(token?: string): Promise<ClickUpUser> {
    const res = await this.request<{ user: RawUser }>('GET', '/user', { token });
    return normalizeUser(res.user);
  }

  async getWorkspaces(token?: string): Promise<Workspace[]> {
    const res = await this.request<{ teams: Array<{ id: string; name: string; color?: string; avatar?: string | null }> }>(
      'GET',
      '/team',
      { token },
    );
    return (res.teams ?? []).map((t) => ({ id: String(t.id), name: t.name, color: t.color ?? null, avatar: t.avatar ?? null }));
  }

  async getHierarchy(teamId: string): Promise<Hierarchy> {
    const spacesRes = await this.request<{ spaces: Array<{ id: string; name: string; color?: string | null }> }>(
      'GET',
      `/team/${teamId}/space`,
      { query: { archived: false } },
    );
    const spaces: SpaceNode[] = [];
    for (const space of spacesRes.spaces ?? []) {
      const [foldersRes, listsRes] = await Promise.all([
        this.request<{ folders: Array<{ id: string; name: string; hidden?: boolean; lists?: ListRef[] }> }>(
          'GET',
          `/space/${space.id}/folder`,
          { query: { archived: false } },
        ),
        this.request<{ lists: ListRef[] }>('GET', `/space/${space.id}/list`, { query: { archived: false } }),
      ]);
      const folders: FolderNode[] = [];
      for (const folder of foldersRes.folders ?? []) {
        let lists = folder.lists;
        if (!lists) {
          const res = await this.request<{ lists: ListRef[] }>('GET', `/folder/${folder.id}/list`, {
            query: { archived: false },
          });
          lists = res.lists ?? [];
        }
        folders.push({
          id: String(folder.id),
          name: folder.name,
          hidden: Boolean(folder.hidden),
          lists: lists.map((l) => ({ id: String(l.id), name: l.name })),
        });
      }
      spaces.push({
        id: String(space.id),
        name: space.name,
        color: space.color ?? null,
        folders,
        lists: (listsRes.lists ?? []).map((l) => ({ id: String(l.id), name: l.name })),
      });
    }
    return { teamId, fetchedAt: Date.now(), spaces };
  }

  async getListStatuses(listId: string): Promise<TaskStatus[]> {
    const res = await this.request<{ statuses?: RawStatus[] }>('GET', `/list/${listId}`);
    return (res.statuses ?? []).map(normalizeStatus).sort((a, b) => a.orderindex - b.orderindex);
  }

  // ---------------- Tareas ----------------

  /**
   * Mis tareas (paginadas hasta last_page). Por defecto solo pendientes; con `includeClosed`
   * y `updatedSince` trae también las cerradas actualizadas desde esa fecha.
   */
  async getMyTasks(
    teamId: string,
    userId: number,
    opts: { includeClosed?: boolean; updatedSince?: number } = {},
  ): Promise<RawTask[]> {
    const all: RawTask[] = [];
    for (let page = 0; page < 100; page++) {
      const res = await this.request<{ tasks: RawTask[]; last_page?: boolean }>('GET', `/team/${teamId}/task`, {
        query: {
          'assignees[]': [userId],
          include_closed: Boolean(opts.includeClosed),
          subtasks: true,
          date_updated_gt: opts.updatedSince,
          page,
        },
      });
      const tasks = res.tasks ?? [];
      all.push(...tasks);
      if (res.last_page === true || (res.last_page === undefined && tasks.length < 100) || tasks.length === 0) break;
    }
    return all;
  }

  async getTask(taskId: string): Promise<RawTask> {
    return this.request<RawTask>('GET', `/task/${taskId}`, { query: { include_subtasks: true } });
  }

  async createTask(listId: string, body: Record<string, unknown>): Promise<RawTask> {
    return this.request<RawTask>('POST', `/list/${listId}/task`, { body });
  }

  async updateTask(taskId: string, body: Record<string, unknown>): Promise<RawTask> {
    return this.request<RawTask>('PUT', `/task/${taskId}`, { body });
  }

  async getComments(taskId: string): Promise<TaskComment[]> {
    const res = await this.request<{ comments: RawComment[] }>('GET', `/task/${taskId}/comment`);
    return (res.comments ?? []).map(normalizeComment).sort((a, b) => a.date - b.date);
  }

  /** Respuestas del hilo de un comentario. */
  async getCommentReplies(commentId: string): Promise<TaskComment[]> {
    const res = await this.request<{ comments: RawComment[] }>('GET', `/comment/${commentId}/reply`);
    return (res.comments ?? []).map(normalizeComment).sort((a, b) => a.date - b.date);
  }

  async addComment(taskId: string, text: string): Promise<void> {
    await this.request('POST', `/task/${taskId}/comment`, { body: { comment_text: text, notify_all: false } });
  }

  // ---------------- Checklists ----------------

  async createChecklist(taskId: string, name: string): Promise<Checklist> {
    const res = await this.request<{ checklist: RawChecklist }>('POST', `/task/${taskId}/checklist`, { body: { name } });
    return normalizeChecklist(res.checklist);
  }

  async renameChecklist(checklistId: string, name: string): Promise<Checklist | null> {
    const res = await this.request<{ checklist?: RawChecklist }>('PUT', `/checklist/${checklistId}`, { body: { name } });
    return res.checklist ? normalizeChecklist(res.checklist) : null;
  }

  async deleteChecklist(checklistId: string): Promise<void> {
    await this.request('DELETE', `/checklist/${checklistId}`);
  }

  async createChecklistItem(checklistId: string, name: string, assignee?: number): Promise<Checklist> {
    const res = await this.request<{ checklist: RawChecklist }>('POST', `/checklist/${checklistId}/checklist_item`, {
      body: assignee ? { name, assignee } : { name },
    });
    return normalizeChecklist(res.checklist);
  }

  async updateChecklistItem(
    checklistId: string,
    itemId: string,
    patch: { name?: string; resolved?: boolean; assignee?: number | null },
  ): Promise<Checklist | null> {
    const res = await this.request<{ checklist?: RawChecklist }>(
      'PUT',
      `/checklist/${checklistId}/checklist_item/${itemId}`,
      { body: patch },
    );
    return res.checklist ? normalizeChecklist(res.checklist) : null;
  }

  async deleteChecklistItem(checklistId: string, itemId: string): Promise<Checklist | null> {
    const res = await this.request<{ checklist?: RawChecklist }>(
      'DELETE',
      `/checklist/${checklistId}/checklist_item/${itemId}`,
    );
    return res.checklist ? normalizeChecklist(res.checklist) : null;
  }

  // ---------------- Time tracking ----------------

  async getCurrentTimer(teamId: string, userId: number): Promise<TimeEntry | null> {
    const res = await this.request<{ data: RawTimeEntry | null }>('GET', `/team/${teamId}/time_entries/current`, {
      query: { assignee: userId },
    });
    if (!res.data || !res.data.id) return null;
    const entry = normalizeTimeEntry(res.data);
    return entry.running ? entry : null;
  }

  async getTimeEntries(
    teamId: string,
    userId: number,
    range: { start?: number; end?: number; taskId?: string },
  ): Promise<TimeEntry[]> {
    const res = await this.request<{ data: RawTimeEntry[] }>('GET', `/team/${teamId}/time_entries`, {
      query: {
        start_date: range.start,
        end_date: range.end,
        assignee: userId,
        task_id: range.taskId,
      },
    });
    return (res.data ?? [])
      .map(normalizeTimeEntry)
      .filter((e) => e.userId === null || Number(e.userId) === Number(userId))
      .sort((a, b) => b.start - a.start);
  }

  async startTimer(teamId: string, taskId: string, description: string, billable: boolean): Promise<TimeEntry> {
    // Ojo: ClickUp usa `tid`, no `task_id`.
    const body: Record<string, unknown> = { tid: taskId, billable };
    if (description.trim()) body.description = description.trim();
    const res = await this.request<{ data: RawTimeEntry }>('POST', `/team/${teamId}/time_entries/start`, { body });
    return normalizeTimeEntry(res.data);
  }

  async stopTimer(teamId: string): Promise<TimeEntry | null> {
    const res = await this.request<{ data?: RawTimeEntry }>('POST', `/team/${teamId}/time_entries/stop`);
    return res.data ? normalizeTimeEntry(res.data) : null;
  }

  async createTimeEntry(
    teamId: string,
    input: { taskId: string; start: number; duration: number; description?: string; billable: boolean },
  ): Promise<TimeEntry | null> {
    const body: Record<string, unknown> = {
      tid: input.taskId,
      start: Math.round(input.start),
      duration: Math.round(input.duration),
      billable: input.billable,
    };
    if (input.description?.trim()) body.description = input.description.trim();
    const res = await this.request<{ data?: RawTimeEntry }>('POST', `/team/${teamId}/time_entries`, { body });
    return res.data && res.data.id ? normalizeTimeEntry(res.data) : null;
  }

  async deleteTimeEntry(teamId: string, entryId: string): Promise<void> {
    await this.request('DELETE', `/team/${teamId}/time_entries/${entryId}`);
  }
}

export function toSubtaskRef(raw: RawTask, userId: number): SubtaskRef {
  const dueDate = toMs(raw.due_date);
  return {
    id: raw.id,
    name: raw.name,
    status: normalizeStatus(raw.status),
    assignedToMe: (raw.assignees ?? []).some((a) => Number(a.id) === Number(userId)),
    dueDate,
    dueDateTime: resolveDueDateTime(raw, dueDate),
  };
}

export function toTaskDetail(
  raw: RawTask,
  ctx: NormalizeContext,
  userId: number,
  parentName: string | null,
): TaskDetail {
  const task = normalizeTask(raw, ctx);
  return {
    ...task,
    subtasks: (raw.subtasks ?? []).map((s) => toSubtaskRef(s, userId)),
    parentName,
    assignedToMe: isAssignedTo(task, userId),
  };
}
