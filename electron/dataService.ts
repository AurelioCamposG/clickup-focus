import type {
  AppSettings,
  AuthState,
  Checklist,
  ManualTimeInput,
  TimeEntry,
  TimerState,
  CommentSummary,
  CompleteResult,
  ConnectResult,
  CreateTaskInput,
  Hierarchy,
  SyncState,
  Task,
  TaskComment,
  TaskDetail,
  TaskStatus,
  UpdateTaskInput,
} from '../src/types';
import { DEFAULT_SETTINGS } from '../src/types/settings';
import {
  ClickUpApiError,
  ClickUpClient,
  isAssignedTo,
  isOpenStatus,
  isTimeTrackingDisabledError,
  normalizeTask,
  toTaskDetail,
  type NormalizeContext,
  type RawTask,
} from './clickupClient';
import { AppError } from './errors';
import { EMPTY_TIMER, type Store } from './store';
import { startOfDay } from '../src/utils/dates';

const HIERARCHY_TTL_MS = 60 * 60 * 1000;
const STATUSES_TTL_MS = 60 * 60 * 1000;
const RETRY_DELAYS_MS = [60_000, 120_000, 300_000, 600_000];
const MAX_SEEN_IDS = 5000;
/** Ventana de la pestaña "Cerradas". */
export const CLOSED_WINDOW_MS = 7 * 86_400_000;
/** Tareas cuyos comentarios se revisan por tanda (deja margen al límite de 100 req/min). */
const COMMENT_BATCH = 30;
/** Se vuelven a revisar los comentarios de una tarea pasado este tiempo aunque no haya cambiado. */
const COMMENT_STALE_MS = 30 * 60_000;
/** Pausa entre tandas cuando quedan tareas por revisar. */
const COMMENT_BATCH_PAUSE_MS = 60_000;

export type SyncReason = 'startup' | 'manual' | 'poll' | 'retry' | 'settings' | 'connect';

export interface SyncOutcome {
  tasks: Task[];
  /** Tareas mías que no estaban vistas antes (y no fueron creadas desde la app). */
  newTasks: Task[];
}

export interface DataServiceHooks {
  onChange: () => void;
  onSynced?: (outcome: SyncOutcome) => void;
}

export class DataService {
  readonly client: ClickUpClient;
  private syncState: SyncState;
  private tokenInvalid = false;
  private syncPromise: Promise<void> | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private retryIndex = 0;
  private commentTimer: NodeJS.Timeout | null = null;
  private commentRefreshRunning = false;

  constructor(
    private readonly store: Store,
    private readonly hooks: DataServiceHooks,
  ) {
    this.client = new ClickUpClient(() => this.store.getToken());
    this.syncState = { status: 'idle', message: null, lastSyncAt: store.cache.get().lastSyncAt, retryAt: null };
  }

  // ---------------- Estado ----------------

  get auth(): AuthState {
    return {
      hasToken: this.store.getToken() !== null,
      tokenInvalid: this.tokenInvalid,
      user: this.store.session.get().user,
    };
  }

  get sync(): SyncState {
    return this.syncState;
  }

  get userId(): number | null {
    return this.store.session.get().user?.id ?? null;
  }

  get teamId(): string | null {
    return this.store.settings.get().teamId;
  }

  get settings(): AppSettings {
    return this.store.settings.get();
  }

  get tasks(): Task[] {
    return this.store.cache.get().tasks;
  }

  isReady(): boolean {
    return this.auth.hasToken && !this.tokenInvalid && this.userId !== null && this.teamId !== null;
  }

  private changed(): void {
    this.hooks.onChange();
  }

  private setSync(patch: Partial<SyncState>): void {
    this.syncState = { ...this.syncState, ...patch };
    this.changed();
  }

  protected requireContext(): { teamId: string; userId: number } {
    const teamId = this.teamId;
    const userId = this.userId;
    if (!teamId || userId === null) throw new AppError('Primero conecta tu cuenta y elige un Workspace.', 'validation');
    return { teamId, userId };
  }

  normalizeContext(): NormalizeContext {
    const hierarchy = this.store.cache.get().hierarchy;
    const spaceNames = new Map<string, string>();
    hierarchy?.spaces.forEach((s) => spaceNames.set(s.id, s.name));
    return {
      teamId: this.teamId ?? '',
      spaceNames,
      dueOverrides: this.store.cache.get().dueOverrides,
    };
  }

  // ---------------- Autenticación ----------------

  async connect(rawToken: string): Promise<ConnectResult> {
    const token = rawToken.trim();
    if (!token) throw new AppError('Introduce tu Personal API Token.', 'validation');
    if (!token.startsWith('pk_')) {
      throw new AppError('El token personal de ClickUp empieza con "pk_".', 'validation');
    }
    let user;
    let workspaces;
    try {
      user = await this.client.getUser(token);
      workspaces = await this.client.getWorkspaces(token);
    } catch (err) {
      if (err instanceof ClickUpApiError && err.kind === 'auth') {
        throw new AppError('ClickUp rechazó el token. Verifica que sea correcto y esté vigente.', 'auth', 401, err.code);
      }
      throw err;
    }
    if (workspaces.length === 0) {
      throw new AppError('Tu cuenta no tiene ningún Workspace disponible.', 'validation');
    }

    const previousUser = this.store.session.get().user;
    if (previousUser && previousUser.id !== user.id) this.resetLocalData();

    this.store.setToken(token);
    this.store.session.set({ user, workspaces });
    this.tokenInvalid = false;

    const settings = this.store.settings.get();
    const stillValidTeam = settings.teamId && workspaces.some((w) => w.id === settings.teamId);
    if (!stillValidTeam) {
      this.store.settings.update({
        teamId: workspaces.length === 1 ? workspaces[0]!.id : null,
        defaultListId: null,
        lastUsedListId: null,
        onboardingComplete: false,
      });
      this.clearWorkspaceCache();
    }
    this.changed();
    return { user, workspaces };
  }

  disconnect(): void {
    this.cancelRetry();
    this.store.clearToken();
    this.tokenInvalid = false;
    this.resetLocalData();
    this.changed();
  }

  private resetLocalData(): void {
    const keep = this.store.settings.get();
    this.store.session.set({ user: null, workspaces: [] });
    this.store.settings.set({
      ...DEFAULT_SETTINGS,
      // Preferencias de la app que no dependen de la cuenta
      syncIntervalMin: keep.syncIntervalMin,
      timeFormat: keep.timeFormat,
      globalShortcut: keep.globalShortcut,
      launchAtStartup: keep.launchAtStartup,
      alwaysCompact: keep.alwaysCompact,
      sortBy: keep.sortBy,
    });
    this.clearWorkspaceCache();
    this.store.notifications.set({ lastDailyDigestDate: null, seenTaskIds: [], seenSeededFor: null, sentKeys: {} });
    this.syncState = { status: 'idle', message: null, lastSyncAt: null, retryAt: null };
  }

  private clearWorkspaceCache(): void {
    this.cancelCommentRefresh();
    this.store.cache.set({
      teamId: this.teamId,
      tasks: [],
      closedTasks: [],
      lastSyncAt: null,
      hierarchy: null,
      listStatuses: {},
      timer: { ...EMPTY_TIMER },
      dueOverrides: {},
      commentSummaries: {},
    });
  }

  // ---------------- Ajustes ----------------

  /** Aplica cambios de ajustes y devuelve qué efectos colaterales necesita Main. */
  applySettings(patch: Partial<AppSettings>): { settings: AppSettings; teamChanged: boolean } {
    const prev = this.store.settings.get();
    this.store.settings.update(patch);
    const teamChanged = patch.teamId !== undefined && patch.teamId !== prev.teamId;
    if (teamChanged) {
      this.cancelRetry();
      this.store.settings.update({
        defaultListId: patch.defaultListId ?? null,
        lastUsedListId: null,
      });
      this.clearWorkspaceCache();
      this.syncState = { status: 'idle', message: null, lastSyncAt: null, retryAt: null };
    }
    this.changed();
    return { settings: this.store.settings.get(), teamChanged };
  }

  // ---------------- Jerarquía y estatus ----------------

  async ensureHierarchy(force = false): Promise<Hierarchy | null> {
    const teamId = this.teamId;
    if (!teamId || !this.auth.hasToken) return null;
    const cached = this.store.cache.get().hierarchy;
    if (!force && cached && cached.teamId === teamId && Date.now() - cached.fetchedAt < HIERARCHY_TTL_MS) {
      return cached;
    }
    try {
      const hierarchy = await this.client.getHierarchy(teamId);
      if (this.teamId !== teamId) return this.store.cache.get().hierarchy;
      const cache = this.store.cache.get();
      // Actualiza el nombre del Space en las tareas cacheadas
      const names = new Map(hierarchy.spaces.map((s) => [s.id, s.name] as const));
      const tasks = cache.tasks.map((t) => ({ ...t, spaceName: names.get(t.spaceId) ?? t.spaceName }));
      this.store.cache.update({
        hierarchy,
        tasks,
        listStatuses: force ? {} : cache.listStatuses,
      });
      this.changed();
      return hierarchy;
    } catch (err) {
      this.handleError(err);
      if (cached && cached.teamId === teamId) return cached;
      throw err;
    }
  }

  async getListStatuses(listId: string, force = false): Promise<TaskStatus[]> {
    const cache = this.store.cache.get();
    const entry = cache.listStatuses[listId];
    if (!force && entry && Date.now() - entry.fetchedAt < STATUSES_TTL_MS) return entry.statuses;
    try {
      const statuses = await this.client.getListStatuses(listId);
      this.store.cache.update({
        listStatuses: { ...this.store.cache.get().listStatuses, [listId]: { fetchedAt: Date.now(), statuses } },
      });
      return statuses;
    } catch (err) {
      if (entry) return entry.statuses; // datos cacheados aunque estén vencidos
      throw err;
    }
  }

  /** Estatus de cierre de una lista: type "closed" o, si no existe, "done". */
  async getClosingStatus(listId: string): Promise<TaskStatus> {
    const statuses = await this.getListStatuses(listId);
    const closed = statuses.find((s) => s.type === 'closed') ?? statuses.find((s) => s.type === 'done');
    if (!closed) throw new AppError('La lista no tiene un estatus de cierre configurado.', 'validation');
    return closed;
  }

  // ---------------- Caché de tareas ----------------

  /** Solo se guardan tareas asignadas a mí y abiertas. */
  isMineAndOpen(task: Task): boolean {
    const userId = this.userId;
    return userId !== null && isAssignedTo(task, userId) && isOpenStatus(task.status);
  }

  /** Cerrada (closed/done), mía y cerrada dentro de la ventana de 7 días. */
  isMineAndRecentlyClosed(task: Task, now = Date.now()): boolean {
    const userId = this.userId;
    if (userId === null || !isAssignedTo(task, userId) || isOpenStatus(task.status)) return false;
    const closedAt = task.dateClosed ?? task.dateUpdated;
    return now - closedAt <= CLOSED_WINDOW_MS;
  }

  /** Coloca la tarea en la lista que le toca (pendientes o cerradas) y la quita de la otra. */
  upsertTask(task: Task): void {
    const cache = this.store.cache.get();
    const normalized = !isOpenStatus(task.status) && task.dateClosed == null ? { ...task, dateClosed: Date.now() } : task;
    const tasks = cache.tasks.filter((t) => t.id !== task.id);
    const closedTasks = (cache.closedTasks ?? []).filter((t) => t.id !== task.id);
    if (this.isMineAndOpen(normalized)) tasks.push(normalized);
    else if (this.isMineAndRecentlyClosed(normalized)) closedTasks.push(normalized);
    this.store.cache.update({ tasks, closedTasks });
    this.changed();
  }

  removeTask(taskId: string): void {
    const cache = this.store.cache.get();
    this.store.cache.update({
      tasks: cache.tasks.filter((t) => t.id !== taskId),
      closedTasks: (cache.closedTasks ?? []).filter((t) => t.id !== taskId),
    });
    this.changed();
  }

  patchCachedTask(taskId: string, patch: (t: Task) => Task): void {
    const cache = this.store.cache.get();
    let touched = false;
    const apply = (t: Task) => {
      if (t.id !== taskId) return t;
      touched = true;
      return patch(t);
    };
    const tasks = cache.tasks.map(apply);
    const closedTasks = (cache.closedTasks ?? []).map(apply);
    if (touched) {
      this.store.cache.update({ tasks, closedTasks });
      this.changed();
    }
  }

  normalize(raw: RawTask): Task {
    return normalizeTask(raw, this.normalizeContext());
  }

  markSeen(taskIds: string[]): void {
    const log = this.store.notifications.get();
    const set = new Set(log.seenTaskIds);
    taskIds.forEach((id) => set.add(id));
    const seenTaskIds = [...set].slice(-MAX_SEEN_IDS);
    this.store.notifications.update({ seenTaskIds });
  }

  // ---------------- Operaciones sobre tareas ----------------

  private findCached(taskId: string): Task | undefined {
    const cache = this.store.cache.get();
    return cache.tasks.find((t) => t.id === taskId) ?? (cache.closedTasks ?? []).find((t) => t.id === taskId);
  }

  /** Normaliza conservando datos que algunas respuestas (PUT) no incluyen. */
  private normalizeMerged(raw: RawTask): Task {
    const task = this.normalize(raw);
    const cached = this.findCached(raw.id);
    if (cached && raw.checklists === undefined) task.checklists = cached.checklists;
    if (cached && raw.time_spent === undefined) task.timeSpent = cached.timeSpent;
    return task;
  }

  async getTaskDetail(taskId: string): Promise<TaskDetail> {
    const { userId } = this.requireContext();
    const raw = await this.client.getTask(taskId);
    let parentName: string | null = null;
    if (raw.parent) {
      const cachedParent = this.findCached(raw.parent);
      if (cachedParent) parentName = cachedParent.name;
      else {
        try {
          parentName = (await this.client.getTask(raw.parent)).name;
        } catch {
          parentName = null;
        }
      }
    }
    const detail = toTaskDetail(raw, this.normalizeContext(), userId, parentName);
    const { subtasks: _s, parentName: _p, assignedToMe: _a, ...task } = detail;
    if (this.findCached(taskId) || this.isMineAndOpen(task) || this.isMineAndRecentlyClosed(task)) {
      this.upsertTask(task);
    }
    return detail;
  }

  async createTask(input: CreateTaskInput): Promise<Task> {
    const { userId } = this.requireContext();
    const name = input.name.trim();
    if (!name) throw new AppError('El título es obligatorio.', 'validation');
    const body: Record<string, unknown> = {
      name,
      assignees: input.assignToMe ? [userId] : [],
    };
    if (input.description?.trim()) body.description = input.description.trim();
    if (input.status) body.status = input.status;
    if (input.priority !== null) body.priority = input.priority;
    if (input.dueDate !== null) {
      body.due_date = input.dueDate;
      body.due_date_time = input.dueDateTime;
    }
    if (input.timeEstimate !== null && input.timeEstimate > 0) body.time_estimate = input.timeEstimate;

    const raw = await this.client.createTask(input.listId, body);
    // Creada desde la app: nunca notificar como "nueva asignada".
    this.markSeen([raw.id]);
    if (input.dueDate !== null) this.setDueOverride(raw.id, input.dueDate, input.dueDateTime);
    let task = this.normalize(raw);
    if (input.dueDate !== null) task = { ...task, dueDate: input.dueDate, dueDateTime: input.dueDateTime };

    const items = (input.checklistItems ?? []).map((i) => i.trim()).filter(Boolean);
    if (items.length > 0) {
      let checklist = await this.client.createChecklist(raw.id, 'Checklist');
      for (const item of items) checklist = await this.client.createChecklistItem(checklist.id, item);
      task = { ...task, checklists: [checklist] };
    }

    if (input.rememberList !== undefined) {
      this.store.settings.update({
        rememberLastList: input.rememberList,
        lastUsedListId: input.rememberList ? input.listId : this.settings.lastUsedListId,
      });
    }
    this.upsertTask(task);
    return task;
  }

  async updateTask(taskId: string, patch: UpdateTaskInput): Promise<Task> {
    this.requireContext();
    const body: Record<string, unknown> = {};
    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) throw new AppError('El título no puede quedar vacío.', 'validation');
      body.name = name;
    }
    if (patch.description !== undefined) body.description = patch.description;
    if (patch.status !== undefined) body.status = patch.status;
    if (patch.priority !== undefined) body.priority = patch.priority;
    if (patch.due !== undefined) {
      body.due_date = patch.due.dueDate;
      body.due_date_time = patch.due.dueDate === null ? false : patch.due.dueDateTime;
    }
    if (patch.timeEstimate !== undefined) body.time_estimate = patch.timeEstimate;

    const raw = await this.client.updateTask(taskId, body);
    if (patch.due !== undefined) this.setDueOverride(taskId, patch.due.dueDate, patch.due.dueDateTime);
    let task = this.normalizeMerged(raw);
    if (patch.due !== undefined) {
      task = { ...task, dueDate: patch.due.dueDate, dueDateTime: patch.due.dueDate === null ? false : patch.due.dueDateTime };
    }
    this.upsertTask(task);
    return task;
  }

  async completeTask(taskId: string): Promise<CompleteResult> {
    this.requireContext();
    let task = this.findCached(taskId);
    if (!task) task = this.normalize(await this.client.getTask(taskId));
    const closing = await this.getClosingStatus(task.listId);
    const previousStatus = task.status.status;
    const updated = await this.updateTask(taskId, { status: closing.status });
    return { task: updated, previousStatus };
  }

  async getComments(taskId: string): Promise<TaskComment[]> {
    const { userId } = this.requireContext();
    const comments = await this.client.getComments(taskId);
    // Aprovecha la carga del panel para refrescar la etiqueta sin peticiones extra (salvo hilos).
    void this.storeSummaryFromComments(taskId, userId, comments).catch(() => undefined);
    return comments;
  }

  async addComment(taskId: string, text: string): Promise<TaskComment[]> {
    this.requireContext();
    const clean = text.trim();
    if (!clean) throw new AppError('El comentario está vacío.', 'validation');
    await this.client.addComment(taskId, clean);
    const comments = await this.client.getComments(taskId);
    const { userId } = this.requireContext();
    void this.storeSummaryFromComments(taskId, userId, comments).catch(() => undefined);
    return comments;
  }

  // ---------------- Conversación: quién comentó por última vez ----------------

  /** Programa una revisión de comentarios (no bloquea la sincronización). */
  scheduleCommentRefresh(delayMs = 0): void {
    if (this.commentTimer) clearTimeout(this.commentTimer);
    this.commentTimer = setTimeout(() => {
      this.commentTimer = null;
      void this.refreshCommentSummaries();
    }, delayMs);
    this.commentTimer.unref?.();
  }

  private cancelCommentRefresh(): void {
    if (this.commentTimer) clearTimeout(this.commentTimer);
    this.commentTimer = null;
  }

  /**
   * Revisa por tandas los comentarios de mis tareas pendientes: primero las nunca revisadas,
   * luego las que cambiaron desde la última revisión y por último las más antiguas.
   */
  private async refreshCommentSummaries(): Promise<void> {
    if (this.commentRefreshRunning || !this.isReady()) return;
    const { teamId, userId } = this.requireContext();
    this.commentRefreshRunning = true;
    try {
      const cache = this.store.cache.get();
      const summaries = { ...(cache.commentSummaries ?? {}) };
      // Olvida las tareas que ya no están en mis listas.
      const keep = new Set([...cache.tasks, ...(cache.closedTasks ?? [])].map((t) => t.id));
      let pruned = false;
      for (const id of Object.keys(summaries)) {
        if (!keep.has(id)) {
          delete summaries[id];
          pruned = true;
        }
      }
      if (pruned) this.store.cache.update({ commentSummaries: summaries });

      const now = Date.now();
      const rank = (t: Task): number => {
        const s = summaries[t.id];
        if (!s) return 0;
        if (s.checkedUpdated !== t.dateUpdated) return 1;
        return 2;
      };
      const pending = cache.tasks
        .filter((t) => {
          const s = summaries[t.id];
          return !s || s.checkedUpdated !== t.dateUpdated || now - s.checkedAt > COMMENT_STALE_MS;
        })
        .sort((a, b) => rank(a) - rank(b) || (summaries[a.id]?.checkedAt ?? 0) - (summaries[b.id]?.checkedAt ?? 0));

      const batch = pending.slice(0, COMMENT_BATCH);
      for (const task of batch) {
        if (this.teamId !== teamId || !this.isReady()) return;
        try {
          const comments = await this.client.getComments(task.id);
          await this.storeSummaryFromComments(task.id, userId, comments, task.dateUpdated);
        } catch (err) {
          if (err instanceof ClickUpApiError && err.kind === 'auth') {
            this.handleError(err);
            return;
          }
          if (err instanceof ClickUpApiError && (err.kind === 'rate_limit' || err.kind === 'network')) break;
          // Sin acceso a los comentarios de esa tarea (p. ej. 403/404): se marca revisada sin conversación.
          console.warn('[comments] No se pudieron leer los comentarios de', task.id, err);
          this.setCommentSummary(task.id, emptySummary(task.dateUpdated));
        }
      }
      if (pending.length > batch.length) this.scheduleCommentRefresh(COMMENT_BATCH_PAUSE_MS);
    } finally {
      this.commentRefreshRunning = false;
    }
  }

  /** Calcula el resumen a partir de los comentarios (y del hilo del último, si tiene respuestas). */
  private async storeSummaryFromComments(
    taskId: string,
    userId: number,
    comments: TaskComment[],
    checkedUpdated?: number,
  ): Promise<void> {
    const updated = checkedUpdated ?? this.findCached(taskId)?.dateUpdated;
    if (updated === undefined) return;
    if (comments.length === 0) {
      this.setCommentSummary(taskId, emptySummary(updated));
      return;
    }
    const lastTop = comments[comments.length - 1];
    let last = lastTop;
    let iCommented = comments.some((c) => c.user.id === userId);
    if (lastTop.replyCount > 0) {
      try {
        const replies = await this.client.getCommentReplies(lastTop.id);
        if (replies.some((r) => r.user.id === userId)) iCommented = true;
        const lastReply = replies[replies.length - 1];
        if (lastReply && lastReply.date >= lastTop.date) last = lastReply;
      } catch (err) {
        // Si el hilo no se puede leer se usa el último comentario principal.
        if (err instanceof ClickUpApiError && err.kind === 'auth') throw err;
      }
    }
    this.setCommentSummary(taskId, {
      checkedUpdated: updated,
      checkedAt: Date.now(),
      lastAt: last.date,
      lastByMe: last.user.id === userId,
      lastBy: last.user.username || null,
      iCommented,
    });
  }

  private setCommentSummary(taskId: string, summary: CommentSummary): void {
    const cache = this.store.cache.get();
    this.store.cache.update({ commentSummaries: { ...(cache.commentSummaries ?? {}), [taskId]: summary } });
    this.changed();
  }

  // ---------------- Checklists (actualizan la caché local al instante) ----------------

  private applyChecklist(taskId: string, checklist: Checklist): void {
    this.patchCachedTask(taskId, (t) => {
      const exists = t.checklists.some((c) => c.id === checklist.id);
      const checklists = exists
        ? t.checklists.map((c) => (c.id === checklist.id ? checklist : c))
        : [...t.checklists, checklist];
      return { ...t, checklists };
    });
  }

  private recount(c: Checklist): Checklist {
    const resolved = c.items.filter((i) => i.resolved).length;
    return { ...c, resolved, unresolved: c.items.length - resolved };
  }

  private cachedChecklist(taskId: string, checklistId: string): Checklist | undefined {
    return this.findCached(taskId)?.checklists.find((c) => c.id === checklistId);
  }

  async createChecklist(taskId: string, name: string): Promise<Checklist> {
    this.requireContext();
    const clean = name.trim();
    if (!clean) throw new AppError('El checklist necesita un nombre.', 'validation');
    const checklist = await this.client.createChecklist(taskId, clean);
    this.applyChecklist(taskId, checklist);
    return checklist;
  }

  async renameChecklist(taskId: string, checklistId: string, name: string): Promise<Checklist | null> {
    this.requireContext();
    const clean = name.trim();
    if (!clean) throw new AppError('El checklist necesita un nombre.', 'validation');
    const res = await this.client.renameChecklist(checklistId, clean);
    const base = res ?? this.cachedChecklist(taskId, checklistId);
    const next = base ? { ...base, name: clean } : null;
    if (next) this.applyChecklist(taskId, next);
    return next;
  }

  async deleteChecklist(taskId: string, checklistId: string): Promise<null> {
    this.requireContext();
    await this.client.deleteChecklist(checklistId);
    this.patchCachedTask(taskId, (t) => ({ ...t, checklists: t.checklists.filter((c) => c.id !== checklistId) }));
    return null;
  }

  async createChecklistItem(taskId: string, checklistId: string, name: string): Promise<Checklist> {
    this.requireContext();
    const clean = name.trim();
    if (!clean) throw new AppError('El ítem está vacío.', 'validation');
    const checklist = await this.client.createChecklistItem(checklistId, clean);
    this.applyChecklist(taskId, checklist);
    return checklist;
  }

  async updateChecklistItem(
    taskId: string,
    checklistId: string,
    itemId: string,
    patch: { name?: string; resolved?: boolean },
  ): Promise<Checklist | null> {
    this.requireContext();
    const body: { name?: string; resolved?: boolean } = {};
    if (patch.name !== undefined) {
      const clean = patch.name.trim();
      if (!clean) throw new AppError('El ítem no puede quedar vacío.', 'validation');
      body.name = clean;
    }
    if (patch.resolved !== undefined) body.resolved = Boolean(patch.resolved);
    const res = await this.client.updateChecklistItem(checklistId, itemId, body);
    let next = res;
    if (!next) {
      const base = this.cachedChecklist(taskId, checklistId);
      next = base ? this.recount({ ...base, items: base.items.map((i) => (i.id === itemId ? { ...i, ...body } : i)) }) : null;
    }
    if (next) this.applyChecklist(taskId, next);
    return next;
  }

  async deleteChecklistItem(taskId: string, checklistId: string, itemId: string): Promise<Checklist | null> {
    this.requireContext();
    const res = await this.client.deleteChecklistItem(checklistId, itemId);
    let next = res;
    if (!next) {
      const base = this.cachedChecklist(taskId, checklistId);
      next = base ? this.recount({ ...base, items: base.items.filter((i) => i.id !== itemId) }) : null;
    }
    if (next) this.applyChecklist(taskId, next);
    return next;
  }

  // ---------------- Time tracking ----------------

  get timer(): TimerState {
    return this.store.cache.get().timer;
  }

  private setTimer(patch: Partial<TimerState>): void {
    this.store.cache.update({ timer: { ...this.store.cache.get().timer, ...patch } });
    this.changed();
  }

  private assertTimeTracking(): { teamId: string; userId: number } {
    const ctx = this.requireContext();
    if (!this.settings.timeTrackingEnabled) {
      throw new AppError('Los controles de Time Tracking están desactivados en Ajustes.', 'time_tracking_disabled');
    }
    return ctx;
  }

  /** Convierte errores de "ClickApp deshabilitada" en un estado degradado sin bloquear la app. */
  private handleTimeError(err: unknown, probe = false): never {
    if (isTimeTrackingDisabledError(err, probe)) {
      const reason = 'El Time Tracking no está habilitado en este Workspace (ClickApp desactivada).';
      this.setTimer({ available: false, unavailableReason: reason, current: null });
      throw new AppError(reason, 'time_tracking_disabled', (err as AppError).status, (err as AppError).code);
    }
    throw err;
  }

  private withTaskName(entry: TimeEntry): TimeEntry {
    if (entry.taskName || !entry.taskId) return entry;
    const cached = this.findCached(entry.taskId);
    return cached ? { ...entry, taskName: cached.name, taskUrl: entry.taskUrl ?? cached.url } : entry;
  }

  /** Total cerrado de hoy (recortado al inicio del día local); el tramo en vivo lo suma la UI. */
  private closedTodayMs(entries: TimeEntry[], dayStart: number): number {
    let total = 0;
    for (const e of entries) {
      if (e.running || e.end === null) continue;
      const start = Math.max(e.start, dayStart);
      if (e.end > start) total += e.end - start;
    }
    return total;
  }

  /** Sincroniza el cronómetro actual y el tiempo registrado hoy (2 peticiones). */
  async refreshTimer(): Promise<TimerState> {
    if (!this.isReady() || !this.settings.timeTrackingEnabled) return this.timer;
    const { teamId, userId } = this.requireContext();
    let current: TimeEntry | null;
    try {
      current = await this.client.getCurrentTimer(teamId, userId);
    } catch (err) {
      if (isTimeTrackingDisabledError(err, true)) {
        try {
          this.handleTimeError(err, true);
        } catch {
          return this.timer;
        }
      }
      throw err;
    }
    const dayStart = startOfDay(Date.now());
    const entries = (await this.client.getTimeEntries(teamId, userId, { start: dayStart, end: Date.now() + 60_000 })).map((e) =>
      this.withTaskName(e),
    );
    this.setTimer({
      available: true,
      unavailableReason: null,
      current: current ? this.withTaskName(current) : null,
      todayEntries: entries,
      todayClosedMs: this.closedTodayMs(entries, dayStart),
      todayLoadedAt: Date.now(),
    });
    return this.timer;
  }

  private async refreshTimerQuietly(): Promise<void> {
    try {
      await this.refreshTimer();
    } catch (err) {
      console.warn('[timer] No se pudo refrescar el cronómetro', err);
    }
  }

  async startTimer(taskId: string, description: string): Promise<TimerState> {
    const { teamId } = this.assertTimeTracking();
    const previous = this.timer.current;
    let entry: TimeEntry;
    try {
      // ClickUp detiene automáticamente el timer anterior al iniciar uno nuevo.
      entry = await this.client.startTimer(teamId, taskId, description, this.settings.defaultBillable);
    } catch (err) {
      this.handleTimeError(err);
    }
    if (previous && previous.taskId && previous.taskId !== taskId) {
      const elapsed = Date.now() - previous.start;
      this.patchCachedTask(previous.taskId, (t) => ({ ...t, timeSpent: (t.timeSpent ?? 0) + Math.max(0, elapsed) }));
    }
    this.setTimer({ available: true, unavailableReason: null, current: this.withTaskName({ ...entry, running: true, end: null, duration: null }) });
    await this.refreshTimerQuietly();
    return this.timer;
  }

  async stopTimer(): Promise<TimerState> {
    const { teamId } = this.assertTimeTracking();
    const previous = this.timer.current;
    let stopped: TimeEntry | null;
    try {
      stopped = await this.client.stopTimer(teamId);
    } catch (err) {
      this.handleTimeError(err);
    }
    const taskId = stopped?.taskId ?? previous?.taskId ?? null;
    const duration = stopped?.duration ?? (previous ? Date.now() - previous.start : 0);
    if (taskId && duration > 0) this.patchCachedTask(taskId, (t) => ({ ...t, timeSpent: (t.timeSpent ?? 0) + duration }));
    this.setTimer({ current: null });
    await this.refreshTimerQuietly();
    return this.timer;
  }

  async getTaskTimeEntries(taskId: string): Promise<TimeEntry[]> {
    const { teamId, userId } = this.assertTimeTracking();
    const now = Date.now();
    try {
      const entries = await this.client.getTimeEntries(teamId, userId, {
        taskId,
        start: now - 90 * 86_400_000,
        end: now + 60_000,
      });
      return entries.map((e) => this.withTaskName(e));
    } catch (err) {
      this.handleTimeError(err);
    }
  }

  async addManualTime(input: ManualTimeInput): Promise<TimerState> {
    const { teamId } = this.assertTimeTracking();
    if (!(input.duration > 0)) throw new AppError('La duración debe ser mayor que cero.', 'validation');
    if (input.start + input.duration > Date.now() + 60_000) {
      throw new AppError('La entrada no puede terminar en el futuro.', 'validation');
    }
    try {
      await this.client.createTimeEntry(teamId, input);
    } catch (err) {
      this.handleTimeError(err);
    }
    this.patchCachedTask(input.taskId, (t) => ({ ...t, timeSpent: (t.timeSpent ?? 0) + input.duration }));
    await this.refreshTimerQuietly();
    return this.timer;
  }

  async deleteTimeEntry(entry: Pick<TimeEntry, 'id' | 'taskId' | 'duration'>): Promise<TimerState> {
    const { teamId } = this.assertTimeTracking();
    try {
      await this.client.deleteTimeEntry(teamId, entry.id);
    } catch (err) {
      this.handleTimeError(err);
    }
    if (entry.taskId && entry.duration) {
      const d = entry.duration;
      this.patchCachedTask(entry.taskId, (t) => ({ ...t, timeSpent: Math.max(0, (t.timeSpent ?? 0) - d) }));
    }
    await this.refreshTimerQuietly();
    return this.timer;
  }

  // ---------------- Sincronización ----------------

  syncAll(reason: SyncReason): Promise<void> {
    if (this.syncPromise) return this.syncPromise;
    this.syncPromise = this.runSync(reason).finally(() => {
      this.syncPromise = null;
    });
    return this.syncPromise;
  }

  private async runSync(reason: SyncReason): Promise<void> {
    if (!this.isReady()) return;
    const { teamId, userId } = this.requireContext();
    if (reason !== 'retry') this.cancelRetry();
    this.setSync({ status: 'syncing', message: null });
    try {
      await this.ensureHierarchy(false);
      const raw = await this.client.getMyTasks(teamId, userId);
      if (this.teamId !== teamId) return;
      const ctx = this.normalizeContext();
      // Filtro estricto "solo lo mío": asignada a mi user_id y abierta.
      const tasks = raw
        .map((r) => normalizeTask(r, ctx))
        .filter((t) => isAssignedTo(t, userId) && isOpenStatus(t.status));

      const newTasks = this.detectNewTasks(teamId, tasks);
      const overrides = this.pruneOverrides(tasks);
      const closedTasks = await this.fetchRecentlyClosed(teamId, userId);
      const now = Date.now();
      this.store.cache.update({ teamId, tasks, closedTasks, lastSyncAt: now, dueOverrides: overrides });
      await this.refreshTimerQuietly();

      this.retryIndex = 0;
      this.syncState = { status: 'idle', message: null, lastSyncAt: now, retryAt: null };
      this.changed();
      this.hooks.onSynced?.({ tasks, newTasks });
      this.scheduleCommentRefresh(0);
    } catch (err) {
      this.handleError(err);
      if (!(err instanceof ClickUpApiError && err.kind === 'auth')) this.scheduleRetry();
    }
  }

  /**
   * Mis tareas cerradas en los últimos 7 días. Si la consulta falla se conservan las
   * cacheadas (recortadas a la ventana) para no bloquear la sincronización de pendientes.
   */
  private async fetchRecentlyClosed(teamId: string, userId: number): Promise<Task[]> {
    const now = Date.now();
    try {
      const raw = await this.client.getMyTasks(teamId, userId, { includeClosed: true, updatedSince: now - CLOSED_WINDOW_MS });
      const ctx = this.normalizeContext();
      return raw
        .map((r) => normalizeTask(r, ctx))
        .filter((t) => isAssignedTo(t, userId) && this.isMineAndRecentlyClosed(t, now));
    } catch (err) {
      if (err instanceof ClickUpApiError && err.kind === 'auth') throw err;
      console.warn('[sync] No se pudieron cargar las tareas cerradas', err);
      return (this.store.cache.get().closedTasks ?? []).filter((t) => this.isMineAndRecentlyClosed(t, now));
    }
  }

  private detectNewTasks(teamId: string, tasks: Task[]): Task[] {
    const log = this.store.notifications.get();
    if (log.seenSeededFor !== teamId) {
      // Primera sincronización de este Workspace: sembrar sin notificar.
      this.store.notifications.update({
        seenSeededFor: teamId,
        seenTaskIds: tasks.map((t) => t.id).slice(-MAX_SEEN_IDS),
      });
      return [];
    }
    const seen = new Set(log.seenTaskIds);
    const fresh = tasks.filter((t) => !seen.has(t.id));
    if (fresh.length > 0) this.markSeen(fresh.map((t) => t.id));
    return fresh;
  }

  private pruneOverrides(tasks: Task[]): Record<string, { dueDate: number; dueDateTime: boolean }> {
    const current = this.store.cache.get().dueOverrides;
    const ids = new Set(tasks.map((t) => t.id));
    const next: Record<string, { dueDate: number; dueDateTime: boolean }> = {};
    for (const [id, value] of Object.entries(current)) if (ids.has(id)) next[id] = value;
    return next;
  }

  setDueOverride(taskId: string, dueDate: number | null, dueDateTime: boolean): void {
    const current = { ...this.store.cache.get().dueOverrides };
    if (dueDate === null) delete current[taskId];
    else current[taskId] = { dueDate, dueDateTime };
    this.store.cache.update({ dueOverrides: current });
  }

  /** Traduce errores a estado de conexión, conservando siempre los datos cacheados. */
  handleError(err: unknown): void {
    if (err instanceof ClickUpApiError) {
      if (err.kind === 'auth') {
        this.tokenInvalid = true;
        this.setSync({ status: 'error', message: 'Token inválido o revocado.' });
        return;
      }
      if (err.kind === 'network') {
        this.setSync({ status: 'offline', message: 'Sin conexión. Mostrando datos guardados.' });
        return;
      }
      if (err.kind === 'rate_limit') {
        this.setSync({ status: 'rate_limited', message: 'Límite de ClickUp alcanzado. Reintentando en breve.' });
        return;
      }
      this.setSync({ status: 'error', message: err.message });
      return;
    }
    this.setSync({ status: 'error', message: err instanceof Error ? err.message : String(err) });
  }

  private scheduleRetry(): void {
    this.cancelRetry();
    const delay = RETRY_DELAYS_MS[Math.min(this.retryIndex, RETRY_DELAYS_MS.length - 1)]!;
    const capped = Math.min(delay, this.settings.syncIntervalMin * 60_000);
    this.retryIndex++;
    const retryAt = Date.now() + capped;
    this.syncState = { ...this.syncState, retryAt };
    this.changed();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.syncAll('retry');
    }, capped);
  }

  private cancelRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.syncState.retryAt !== null) this.syncState = { ...this.syncState, retryAt: null };
  }
}

function emptySummary(checkedUpdated: number): CommentSummary {
  return { checkedUpdated, checkedAt: Date.now(), lastAt: null, lastByMe: false, lastBy: null, iCommented: false };
}
