import type { NavigateEvent, Task } from '../src/types';
import { calendarDayDiff, formatTime, isDueToday, isOverdue, parseTimeInput, todayKey } from '../src/utils/dates';
import type { DataService, SyncOutcome } from './dataService';
import type { Store } from './store';

const TICK_MS = 60_000;
/** Ventana tras el vencimiento en la que aún se envía la alerta "a la hora exacta" (tolera suspensión del equipo). */
const DUE_NOW_GRACE_MS = 10 * 60_000;
const SENT_KEY_TTL_MS = 14 * 86_400_000;

export interface NotificationSpec {
  title: string;
  body: string;
  navigate: NavigateEvent;
}

export interface SchedulerDeps {
  store: Store;
  data: DataService;
  notify: (spec: NotificationSpec) => void;
  onTick?: () => void;
}

/**
 * - Polling periódico (5/10/15/30 min) de tareas + timer + tiempo de hoy.
 * - Ticker local cada 60 s SIN llamadas a la API: recordatorio previo, alerta a la hora exacta y resumen diario.
 * - Anti-spam persistido: lastDailyDigestDate, seenTaskIds y llaves `upcoming:{id}:{due}` / `dueNow:{id}:{due}`.
 */
export class Scheduler {
  private pollTimer: NodeJS.Timeout | null = null;
  private tickTimer: NodeJS.Timeout | null = null;
  private alignTimer: NodeJS.Timeout | null = null;
  private pollIntervalMin = 0;

  constructor(private readonly deps: SchedulerDeps) {}

  start(): void {
    this.restartPolling();
    // Alinea el ticker al inicio de cada minuto para que las alertas lleguen puntuales.
    const msToNextMinute = TICK_MS - (Date.now() % TICK_MS) + 250;
    this.alignTimer = setTimeout(() => {
      this.tick();
      this.tickTimer = setInterval(() => this.tick(), TICK_MS);
    }, msToNextMinute);
    this.tick();
  }

  stop(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.alignTimer) clearTimeout(this.alignTimer);
    this.pollTimer = this.tickTimer = this.alignTimer = null;
  }

  restartPolling(): void {
    const minutes = this.deps.store.settings.get().syncIntervalMin;
    if (this.pollTimer && minutes === this.pollIntervalMin) return;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollIntervalMin = minutes;
    this.pollTimer = setInterval(() => {
      if (this.deps.data.isReady() && this.deps.store.settings.get().onboardingComplete) void this.deps.data.syncAll('poll');
    }, minutes * 60_000);
  }

  /** Llamado por DataService tras cada sync exitoso. */
  handleSynced(outcome: SyncOutcome): void {
    const settings = this.deps.store.settings.get();
    if (settings.newTaskAlerts && outcome.newTasks.length > 0) this.notifyNewTasks(outcome.newTasks);
    this.tick();
  }

  tick(now = Date.now()): void {
    const { data, store } = this.deps;
    if (!data.isReady() || !store.settings.get().onboardingComplete) return;
    const tasks = data.tasks;
    this.checkTimedTasks(tasks, now);
    this.checkDailyDigest(tasks, now);
    this.pruneSentKeys(now);
    this.deps.onTick?.();
  }

  // ---------------------------------------------------------------------------

  private wasSent(key: string): boolean {
    return key in this.deps.store.notifications.get().sentKeys;
  }

  private markSent(key: string, now: number): void {
    const log = this.deps.store.notifications.get();
    this.deps.store.notifications.update({ sentKeys: { ...log.sentKeys, [key]: now } });
  }

  private checkTimedTasks(tasks: Task[], now: number): void {
    const settings = this.deps.store.settings.get();
    const fmt = settings.timeFormat;
    const leadMs = settings.reminderLeadMin * 60_000;

    for (const task of tasks) {
      if (task.dueDate === null || !task.dueDateTime) continue;
      const due = task.dueDate;
      const where = task.listName ? ` · ${task.listName}` : '';

      if (leadMs > 0 && now < due && now >= due - leadMs) {
        const key = `upcoming:${task.id}:${due}`;
        if (!this.wasSent(key)) {
          const mins = Math.max(1, Math.round((due - now) / 60_000));
          this.deps.notify({
            title: `⏰ En ${mins} min: ${task.name}`,
            body: `Vence a las ${formatTime(due, fmt)}${where}`,
            navigate: { taskId: task.id, view: 'today' },
          });
          this.markSent(key, now);
        }
      }

      if (settings.dueNowAlerts && now >= due && now < due + DUE_NOW_GRACE_MS) {
        const key = `dueNow:${task.id}:${due}`;
        if (!this.wasSent(key)) {
          this.deps.notify({
            title: `🔔 Vence ahora: ${task.name}`,
            body: `Hora límite ${formatTime(due, fmt)}${where}. La tarea sigue abierta.`,
            navigate: { taskId: task.id, view: 'overdue' },
          });
          this.markSent(key, now);
        }
      }
    }
  }

  private checkDailyDigest(tasks: Task[], now: number): void {
    const { store, data } = this.deps;
    const settings = store.settings.get();
    if (!settings.dailyDigestEnabled) return;
    const today = todayKey(now);
    if (store.notifications.get().lastDailyDigestDate === today) return;
    const time = parseTimeInput(settings.dailyDigestTime);
    if (!time) return;
    const d = new Date(now);
    const scheduled = new Date(d.getFullYear(), d.getMonth(), d.getDate(), time.h, time.min, 0, 0).getTime();
    if (now < scheduled) return;
    // Requiere datos sincronizados al menos una vez (se usan los cacheados si no hay conexión).
    if (data.sync.lastSyncAt === null) return;

    const overdue = tasks.filter((t) => isOverdue(t, now));
    const todays = tasks.filter((t) => isDueToday(t, now));
    const timed = todays.filter((t) => t.dueDateTime);
    const pendingTimed = timed.filter((t) => (t.dueDate ?? 0) >= now);

    let body: string;
    if (overdue.length === 0 && todays.length === 0) {
      body = 'Nada vencido ni con entrega hoy. ¡Buen día!';
    } else {
      const parts = [`${overdue.length} ${overdue.length === 1 ? 'vencida' : 'vencidas'}`, `${todays.length} para hoy`];
      body = parts.join(' • ');
      if (timed.length > 0) {
        const next = pendingTimed.sort((a, b) => (a.dueDate ?? 0) - (b.dueDate ?? 0))[0];
        body += ` (${timed.length} con hora fija${next ? `; la próxima a las ${formatTime(next.dueDate!, settings.timeFormat)}` : ''})`;
      }
    }
    this.deps.notify({
      title: '☀️ Resumen del día',
      body,
      navigate: { view: overdue.length > 0 ? 'overdue' : 'today' },
    });
    store.notifications.update({ lastDailyDigestDate: today });
  }

  private notifyNewTasks(tasks: Task[]): void {
    const fmt = this.deps.store.settings.get().timeFormat;
    const now = Date.now();
    if (tasks.length > 3) {
      this.deps.notify({
        title: `📥 ${tasks.length} tareas nuevas asignadas`,
        body: tasks
          .slice(0, 3)
          .map((t) => `• ${t.name}`)
          .join('\n'),
        navigate: { view: 'all' },
      });
      return;
    }
    for (const t of tasks) {
      let when = 'Sin fecha';
      if (t.dueDate !== null) {
        const diff = calendarDayDiff(t.dueDate, now);
        const day = diff === 0 ? 'hoy' : diff === 1 ? 'mañana' : diff < 0 ? 'vencida' : `en ${diff} días`;
        when = `Entrega ${day}${t.dueDateTime ? ` a las ${formatTime(t.dueDate, fmt)}` : ''}`;
      }
      this.deps.notify({
        title: `📥 Nueva tarea asignada: ${t.name}`,
        body: `${when} · ${t.listName}`,
        navigate: { taskId: t.id },
      });
    }
  }

  private pruneSentKeys(now: number): void {
    const log = this.deps.store.notifications.get();
    const entries = Object.entries(log.sentKeys);
    const fresh = entries.filter(([, at]) => now - at < SENT_KEY_TTL_MS);
    if (fresh.length !== entries.length) {
      this.deps.store.notifications.update({ sentKeys: Object.fromEntries(fresh) });
    }
  }
}
