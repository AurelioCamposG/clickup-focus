import type { ClickUpUser, CommentSummary, Hierarchy, Task, TimeEntry, Workspace } from './clickup';
import type { AppSettings } from './settings';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'rate_limited' | 'error';

export interface SyncState {
  status: SyncStatus;
  message: string | null;
  lastSyncAt: number | null;
  /** Próximo reintento programado tras un error (ms epoch) o null. */
  retryAt: number | null;
}

export interface AuthState {
  hasToken: boolean;
  tokenInvalid: boolean;
  user: ClickUpUser | null;
}

export interface TimerState {
  /** false si la ClickApp de Time Tracking no está habilitada en el Workspace. */
  available: boolean;
  unavailableReason: string | null;
  current: TimeEntry | null;
  todayEntries: TimeEntry[];
  /** Total registrado hoy en ms, excluyendo el tramo en vivo del timer activo. */
  todayClosedMs: number;
  todayLoadedAt: number | null;
}

export type WindowMode = 'full' | 'compact';

export interface WindowState {
  mode: WindowMode;
  alwaysOnTop: boolean;
}

export interface AppState {
  auth: AuthState;
  settings: AppSettings;
  workspaces: Workspace[];
  hierarchy: Hierarchy | null;
  tasks: Task[];
  /** Mis tareas cerradas en los últimos 7 días. */
  closedTasks: Task[];
  /** Último comentario por tarea (etiquetas de conversación). */
  commentSummaries: Record<string, CommentSummary>;
  sync: SyncState;
  timer: TimerState;
  window: WindowState;
  appVersion: string;
}

export type ViewId = 'overdue' | 'today' | 'upcoming' | 'nodate' | 'all' | 'closed';

/** Evento de navegación enviado desde Main (tray, notificaciones, atajos). */
export interface NavigateEvent {
  view?: ViewId;
  taskId?: string;
  openQuickCreate?: boolean;
  openSettings?: boolean;
}

export interface IpcErrorInfo {
  message: string;
  status: number | null;
  code: string | null;
  kind: 'auth' | 'network' | 'rate_limit' | 'api' | 'time_tracking_disabled' | 'validation' | 'unknown';
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcErrorInfo };

export interface ConnectResult {
  user: ClickUpUser;
  workspaces: Workspace[];
}

export interface CompleteResult {
  task: Task;
  previousStatus: string;
}

export const IPC = {
  getState: 'app:getState',
  stateChanged: 'app:stateChanged',
  navigate: 'app:navigate',
  settingsUpdate: 'settings:update',
  authConnect: 'auth:connect',
  authDisconnect: 'auth:disconnect',
  hierarchyGet: 'hierarchy:get',
  listStatuses: 'list:statuses',
  syncNow: 'sync:now',
  taskGet: 'task:get',
  taskCreate: 'task:create',
  taskUpdate: 'task:update',
  taskComplete: 'task:complete',
  commentsList: 'comments:list',
  commentsAdd: 'comments:add',
  checklistCreate: 'checklist:create',
  checklistRename: 'checklist:rename',
  checklistDelete: 'checklist:delete',
  checklistItemCreate: 'checklist:item:create',
  checklistItemUpdate: 'checklist:item:update',
  checklistItemDelete: 'checklist:item:delete',
  timeRefresh: 'time:refresh',
  timeStart: 'time:start',
  timeStop: 'time:stop',
  timeTaskEntries: 'time:taskEntries',
  timeAddManual: 'time:addManual',
  timeDelete: 'time:delete',
  notifyTest: 'notify:test',
  windowToggleCompact: 'window:toggleCompact',
  windowSetAlwaysOnTop: 'window:setAlwaysOnTop',
  windowMinimize: 'window:minimize',
  windowHide: 'window:hide',
  shellOpenExternal: 'shell:openExternal',
} as const;
