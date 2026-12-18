/** Tipos de dominio normalizados (compartidos entre Main y Renderer). */

export type PriorityLevel = 1 | 2 | 3 | 4;

export interface ClickUpUser {
  id: number;
  username: string;
  email: string;
  color: string | null;
  initials: string;
  profilePicture: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  color: string | null;
  avatar: string | null;
}

export type StatusType = 'open' | 'custom' | 'done' | 'closed' | string;

export interface TaskStatus {
  status: string;
  color: string;
  type: StatusType;
  orderindex: number;
}

export interface Assignee {
  id: number;
  username: string;
  initials: string;
  color: string | null;
  profilePicture: string | null;
}

export interface ChecklistItem {
  id: string;
  name: string;
  orderindex: number;
  resolved: boolean;
  assignee: Assignee | null;
  parent: string | null;
}

export interface Checklist {
  id: string;
  taskId: string;
  name: string;
  orderindex: number;
  resolved: number;
  unresolved: number;
  items: ChecklistItem[];
}

export interface Task {
  id: string;
  customId: string | null;
  name: string;
  description: string;
  status: TaskStatus;
  priority: PriorityLevel | null;
  /** Timestamp en ms o null si no tiene fecha límite. */
  dueDate: number | null;
  /** true = fecha + hora exacta; false = solo fecha (calendario local). */
  dueDateTime: boolean;
  startDate: number | null;
  timeEstimate: number | null;
  timeSpent: number | null;
  url: string;
  teamId: string;
  listId: string;
  listName: string;
  folderId: string | null;
  folderName: string | null;
  folderHidden: boolean;
  spaceId: string;
  spaceName: string;
  parent: string | null;
  assignees: Assignee[];
  checklists: Checklist[];
  dateCreated: number;
  dateUpdated: number;
  /** Fecha de cierre (date_closed o date_done) en ms; null si está abierta. */
  dateClosed: number | null;
}

export interface SubtaskRef {
  id: string;
  name: string;
  status: TaskStatus;
  assignedToMe: boolean;
  dueDate: number | null;
  dueDateTime: boolean;
}

export interface TaskDetail extends Task {
  subtasks: SubtaskRef[];
  parentName: string | null;
  assignedToMe: boolean;
}

export interface TaskComment {
  id: string;
  text: string;
  date: number;
  /** Respuestas en el hilo de este comentario. */
  replyCount: number;
  user: {
    id: number;
    username: string;
    initials: string;
    color: string | null;
    profilePicture: string | null;
  };
}

/** Resumen de la conversación de una tarea: quién comentó por última vez. */
export interface CommentSummary {
  /** `dateUpdated` de la tarea cuando se revisaron sus comentarios. */
  checkedUpdated: number;
  checkedAt: number;
  /** Fecha del último comentario (incluye respuestas del hilo); null si no hay comentarios. */
  lastAt: number | null;
  lastByMe: boolean;
  lastBy: string | null;
  /** Comenté alguna vez en la tarea (entre los comentarios recientes). */
  iCommented: boolean;
}

export interface ListRef {
  id: string;
  name: string;
}

export interface FolderNode {
  id: string;
  name: string;
  hidden: boolean;
  lists: ListRef[];
}

export interface SpaceNode {
  id: string;
  name: string;
  color: string | null;
  folders: FolderNode[];
  lists: ListRef[];
}

export interface Hierarchy {
  teamId: string;
  fetchedAt: number;
  spaces: SpaceNode[];
}

/** Lista "aplanada" con su ruta, útil para buscadores y selectores. */
export interface ListOption {
  id: string;
  name: string;
  spaceId: string;
  spaceName: string;
  folderId: string | null;
  folderName: string | null;
}

export interface TimeEntry {
  id: string;
  taskId: string | null;
  taskName: string | null;
  taskUrl: string | null;
  description: string;
  billable: boolean;
  /** Inicio en ms. */
  start: number;
  /** Fin en ms (null si está corriendo). */
  end: number | null;
  /** Duración en ms (negativa en ClickUp si está corriendo; aquí se normaliza a null). */
  duration: number | null;
  running: boolean;
  userId: number | null;
}

export interface CreateTaskInput {
  listId: string;
  name: string;
  description?: string;
  status?: string;
  priority: PriorityLevel | null;
  dueDate: number | null;
  dueDateTime: boolean;
  timeEstimate: number | null;
  assignToMe: boolean;
  checklistItems?: string[];
  rememberList?: boolean;
}

export interface UpdateTaskInput {
  name?: string;
  description?: string;
  status?: string;
  priority?: PriorityLevel | null;
  /** Si se incluye `due`, se actualiza fecha y modo de hora. dueDate null elimina la fecha. */
  due?: { dueDate: number | null; dueDateTime: boolean };
  timeEstimate?: number | null;
}

export interface ManualTimeInput {
  taskId: string;
  start: number;
  duration: number;
  description?: string;
  billable: boolean;
}
