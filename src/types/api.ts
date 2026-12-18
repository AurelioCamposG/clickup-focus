import type { AppSettings } from './settings';
import type {
  Checklist,
  CreateTaskInput,
  Hierarchy,
  ManualTimeInput,
  Task,
  TaskComment,
  TaskDetail,
  TaskStatus,
  TimeEntry,
  UpdateTaskInput,
} from './clickup';
import type { AppState, CompleteResult, ConnectResult, IpcResult, NavigateEvent, TimerState, WindowState } from './ipc';

/** API expuesta al Renderer vía contextBridge (window.api). El token nunca cruza este puente. */
export interface FocusApi {
  getState(): Promise<IpcResult<AppState>>;
  onStateChanged(listener: (state: AppState) => void): () => void;
  onNavigate(listener: (event: NavigateEvent) => void): () => void;

  updateSettings(patch: Partial<AppSettings>): Promise<IpcResult<AppSettings>>;

  /** Valida el token con GET /user y GET /team y lo guarda cifrado en Main. */
  connect(token: string): Promise<IpcResult<ConnectResult>>;
  disconnect(): Promise<IpcResult<null>>;
  getHierarchy(force?: boolean): Promise<IpcResult<Hierarchy | null>>;
  getListStatuses(listId: string, force?: boolean): Promise<IpcResult<TaskStatus[]>>;
  syncNow(): Promise<IpcResult<null>>;

  getTask(taskId: string): Promise<IpcResult<TaskDetail>>;
  createTask(input: CreateTaskInput): Promise<IpcResult<Task>>;
  updateTask(taskId: string, patch: UpdateTaskInput): Promise<IpcResult<Task>>;
  /** Mueve la tarea al estatus de cierre de su lista y devuelve el estatus previo (para "Deshacer"). */
  completeTask(taskId: string): Promise<IpcResult<CompleteResult>>;
  getComments(taskId: string): Promise<IpcResult<TaskComment[]>>;
  addComment(taskId: string, text: string): Promise<IpcResult<TaskComment[]>>;

  // Checklists internos (devuelven el checklist actualizado; null si ya no existe)
  createChecklist(taskId: string, name: string): Promise<IpcResult<Checklist>>;
  renameChecklist(taskId: string, checklistId: string, name: string): Promise<IpcResult<Checklist | null>>;
  deleteChecklist(taskId: string, checklistId: string): Promise<IpcResult<null>>;
  createChecklistItem(taskId: string, checklistId: string, name: string): Promise<IpcResult<Checklist>>;
  updateChecklistItem(
    taskId: string,
    checklistId: string,
    itemId: string,
    patch: { name?: string; resolved?: boolean },
  ): Promise<IpcResult<Checklist | null>>;
  deleteChecklistItem(taskId: string, checklistId: string, itemId: string): Promise<IpcResult<Checklist | null>>;

  // Time tracking (usa `tid` en Main)
  refreshTimer(): Promise<IpcResult<TimerState>>;
  startTimer(taskId: string, description?: string): Promise<IpcResult<TimerState>>;
  stopTimer(): Promise<IpcResult<TimerState>>;
  getTaskTimeEntries(taskId: string): Promise<IpcResult<TimeEntry[]>>;
  addManualTime(input: ManualTimeInput): Promise<IpcResult<TimerState>>;
  deleteTimeEntry(entry: Pick<TimeEntry, 'id' | 'taskId' | 'duration'>): Promise<IpcResult<TimerState>>;

  /** Envía una notificación nativa de prueba. */
  testNotification(): Promise<IpcResult<null>>;

  toggleCompact(): Promise<IpcResult<WindowState>>;
  setAlwaysOnTop(value: boolean): Promise<IpcResult<WindowState>>;
  minimizeWindow(): Promise<IpcResult<null>>;
  hideWindow(): Promise<IpcResult<null>>;
  openExternal(url: string): Promise<IpcResult<null>>;
}
