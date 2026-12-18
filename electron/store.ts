import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AppSettings,
  ClickUpUser,
  CommentSummary,
  Hierarchy,
  Task,
  TaskStatus,
  TimeEntry,
  WindowMode,
  Workspace,
} from '../src/types';
import { DEFAULT_SETTINGS } from '../src/types/settings';
import type { DueModeOverride } from './clickupClient';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SessionData {
  user: ClickUpUser | null;
  workspaces: Workspace[];
}

export interface ListStatusesCacheEntry {
  fetchedAt: number;
  statuses: TaskStatus[];
}

export interface TimerCache {
  available: boolean;
  unavailableReason: string | null;
  current: TimeEntry | null;
  todayEntries: TimeEntry[];
  todayClosedMs: number;
  todayLoadedAt: number | null;
}

export interface CacheData {
  teamId: string | null;
  tasks: Task[];
  /** Mis tareas cerradas en los últimos 7 días (pestaña "Cerradas"). */
  closedTasks: Task[];
  lastSyncAt: number | null;
  hierarchy: Hierarchy | null;
  listStatuses: Record<string, ListStatusesCacheEntry>;
  timer: TimerCache;
  /** Modo de hora escrito por la app para cada tarea (respaldo si la API no envía due_date_time). */
  dueOverrides: Record<string, DueModeOverride>;
  /** Último comentario por tarea (etiquetas "Esperando" / "Te respondieron"). */
  commentSummaries: Record<string, CommentSummary>;
}

export interface NotificationLog {
  lastDailyDigestDate: string | null;
  seenTaskIds: string[];
  /** Workspace para el que ya se sembraron los seenTaskIds (sin notificar). */
  seenSeededFor: string | null;
  /** Llaves de alertas enviadas (`upcoming:{id}:{due}` / `dueNow:{id}:{due}`) → ms de envío. */
  sentKeys: Record<string, number>;
}

export interface WindowData {
  mode: WindowMode;
  alwaysOnTop: boolean;
  full: Bounds | null;
  compact: Bounds | null;
  fullMaximized: boolean;
}

export const EMPTY_TIMER: TimerCache = {
  available: true,
  unavailableReason: null,
  current: null,
  todayEntries: [],
  todayClosedMs: 0,
  todayLoadedAt: null,
};

/** Archivo JSON persistente con escritura atómica y guardado diferido. */
class JsonFile<T extends object> {
  private data: T;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly filePath: string,
    private readonly defaults: () => T,
  ) {
    this.data = this.read();
  }

  private read(): T {
    try {
      if (!fs.existsSync(this.filePath)) return this.defaults();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<T>;
      return { ...this.defaults(), ...parsed };
    } catch (err) {
      console.warn(`[store] No se pudo leer ${path.basename(this.filePath)}; se usan valores por defecto.`, err);
      return this.defaults();
    }
  }

  get(): T {
    return this.data;
  }

  set(next: T): void {
    this.data = next;
    this.scheduleSave();
  }

  update(patch: Partial<T>): T {
    this.data = { ...this.data, ...patch };
    this.scheduleSave();
    return this.data;
  }

  reset(): void {
    this.data = this.defaults();
    this.flush();
  }

  private scheduleSave(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data), 'utf8');
      fs.renameSync(tmp, this.filePath);
    } catch (err) {
      console.error(`[store] Error al guardar ${path.basename(this.filePath)}`, err);
    }
  }
}

const TOKEN_FILE = 'token.bin';
const ENC_PREFIX = Buffer.from('CUF1:'); // cifrado con safeStorage
const PLAIN_PREFIX = Buffer.from('CUF0:'); // fallback restringido (solo Main, permisos 0600)

export class Store {
  readonly dir: string;
  readonly settings: JsonFile<AppSettings>;
  readonly session: JsonFile<SessionData>;
  readonly cache: JsonFile<CacheData>;
  readonly notifications: JsonFile<NotificationLog>;
  readonly window: JsonFile<WindowData>;
  private tokenMemo: string | null | undefined;

  constructor() {
    this.dir = app.getPath('userData');
    fs.mkdirSync(this.dir, { recursive: true });
    const file = (name: string) => path.join(this.dir, name);
    this.settings = new JsonFile<AppSettings>(file('settings.json'), () => ({ ...DEFAULT_SETTINGS }));
    this.session = new JsonFile<SessionData>(file('session.json'), () => ({ user: null, workspaces: [] }));
    this.cache = new JsonFile<CacheData>(file('cache.json'), () => ({
      teamId: null,
      tasks: [],
      closedTasks: [],
      lastSyncAt: null,
      hierarchy: null,
      listStatuses: {},
      timer: { ...EMPTY_TIMER },
      dueOverrides: {},
      commentSummaries: {},
    }));
    this.notifications = new JsonFile<NotificationLog>(file('notifications.json'), () => ({
      lastDailyDigestDate: null,
      seenTaskIds: [],
      seenSeededFor: null,
      sentKeys: {},
    }));
    this.window = new JsonFile<WindowData>(file('window.json'), () => ({
      mode: 'full',
      alwaysOnTop: false,
      full: null,
      compact: null,
      fullMaximized: false,
    }));
  }

  // ---------- Token (solo proceso Main) ----------

  getToken(): string | null {
    if (this.tokenMemo !== undefined) return this.tokenMemo;
    const p = path.join(this.dir, TOKEN_FILE);
    try {
      if (!fs.existsSync(p)) {
        this.tokenMemo = null;
        return null;
      }
      const buf = fs.readFileSync(p);
      if (buf.subarray(0, ENC_PREFIX.length).equals(ENC_PREFIX)) {
        if (!safeStorage.isEncryptionAvailable()) {
          console.warn('[store] safeStorage no disponible para descifrar el token.');
          this.tokenMemo = null;
          return null;
        }
        this.tokenMemo = safeStorage.decryptString(buf.subarray(ENC_PREFIX.length));
      } else if (buf.subarray(0, PLAIN_PREFIX.length).equals(PLAIN_PREFIX)) {
        this.tokenMemo = Buffer.from(buf.subarray(PLAIN_PREFIX.length).toString('utf8'), 'base64').toString('utf8');
      } else {
        this.tokenMemo = null;
      }
    } catch (err) {
      console.error('[store] No se pudo leer el token.', err);
      this.tokenMemo = null;
    }
    return this.tokenMemo;
  }

  setToken(token: string): void {
    const p = path.join(this.dir, TOKEN_FILE);
    let payload: Buffer;
    if (safeStorage.isEncryptionAvailable()) {
      payload = Buffer.concat([ENC_PREFIX, safeStorage.encryptString(token)]);
    } else {
      payload = Buffer.concat([PLAIN_PREFIX, Buffer.from(Buffer.from(token, 'utf8').toString('base64'), 'utf8')]);
    }
    fs.writeFileSync(p, payload, { mode: 0o600 });
    this.tokenMemo = token;
  }

  clearToken(): void {
    const p = path.join(this.dir, TOKEN_FILE);
    try {
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch (err) {
      console.error('[store] No se pudo borrar el token.', err);
    }
    this.tokenMemo = null;
  }

  isTokenEncrypted(): boolean {
    return safeStorage.isEncryptionAvailable();
  }

  flushAll(): void {
    this.settings.flush();
    this.session.flush();
    this.cache.flush();
    this.notifications.flush();
    this.window.flush();
  }
}
