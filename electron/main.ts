import { Notification, app, globalShortcut, nativeImage, shell } from 'electron';
import type {
  AppSettings,
  AppState,
  CreateTaskInput,
  ManualTimeInput,
  NavigateEvent,
  TimeEntry,
  UpdateTaskInput,
} from '../src/types';
import { IPC } from '../src/types/ipc';
import { Store } from './store';
import { WindowManager, isSafeExternalUrl } from './windowManager';
import { AppError, handle } from './ipcUtil';
import { DataService } from './dataService';
import { Scheduler, type NotificationSpec } from './scheduler';
import { TrayController } from './tray';
import { renderIconPng } from './icons';

app.setAppUserModelId('com.clickupfocus.app');

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let store: Store;
let windows: WindowManager;
let data: DataService;
let scheduler: Scheduler;
let tray: TrayController;
let broadcastTimer: NodeJS.Timeout | null = null;
let registeredShortcut: string | null = null;
let quitting = false;

function buildState(): AppState {
  const cache = store.cache.get();
  const session = store.session.get();
  return {
    auth: data.auth,
    settings: store.settings.get(),
    workspaces: session.workspaces,
    hierarchy: cache.hierarchy,
    tasks: cache.tasks,
    closedTasks: cache.closedTasks ?? [],
    commentSummaries: cache.commentSummaries ?? {},
    sync: data.sync,
    timer: cache.timer,
    window: windows.state,
    appVersion: app.getVersion(),
  };
}

/** Envía el estado al Renderer agrupando cambios cercanos (evita ráfagas de IPC). */
function broadcastState(): void {
  if (!windows) return;
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    windows.send(IPC.stateChanged, buildState());
    tray?.update();
  }, 30);
}

// ---------------------------------------------------------------------------
// Navegación, notificaciones, atajo global e inicio con el sistema
// ---------------------------------------------------------------------------

function navigate(event: NavigateEvent): void {
  windows.show();
  windows.send(IPC.navigate, event);
}

const notificationIcon = () => nativeImage.createFromBuffer(renderIconPng(128));
/** Referencias vivas para que el recolector no descarte las notificaciones antes del clic. */
const liveNotifications = new Set<Notification>();

function showNotification(spec: NotificationSpec): void {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: spec.title, body: spec.body, icon: notificationIcon(), silent: false });
  liveNotifications.add(n);
  n.on('click', () => {
    liveNotifications.delete(n);
    navigate(spec.navigate);
  });
  n.on('close', () => liveNotifications.delete(n));
  n.show();
}

/** Registra el atajo global; si falla, restaura el anterior y devuelve false. */
function applyGlobalShortcut(accelerator: string): boolean {
  const previous = registeredShortcut;
  if (previous) globalShortcut.unregister(previous);
  registeredShortcut = null;
  let ok = false;
  try {
    ok = Boolean(accelerator) && globalShortcut.register(accelerator, () => windows.toggleVisibility());
  } catch {
    ok = false;
  }
  if (ok) {
    registeredShortcut = accelerator;
    return true;
  }
  if (previous) {
    try {
      if (globalShortcut.register(previous, () => windows.toggleVisibility())) registeredShortcut = previous;
    } catch {
      registeredShortcut = null;
    }
  }
  return false;
}

function applyLoginItem(enabled: boolean): void {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
    args: app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'],
  });
}

function quitApp(): void {
  quitting = true;
  app.quit();
}

function onSettingsChanged(prev: AppSettings, next: AppSettings, teamChanged: boolean): void {
  const becameReady = !prev.onboardingComplete && next.onboardingComplete;
  if (prev.launchAtStartup !== next.launchAtStartup) applyLoginItem(next.launchAtStartup);
  if (prev.syncIntervalMin !== next.syncIntervalMin) scheduler.restartPolling();
  if (
    prev.reminderLeadMin !== next.reminderLeadMin ||
    prev.dueNowAlerts !== next.dueNowAlerts ||
    prev.dailyDigestEnabled !== next.dailyDigestEnabled ||
    prev.dailyDigestTime !== next.dailyDigestTime
  ) {
    scheduler.tick();
  }
  if (!prev.timeTrackingEnabled && next.timeTrackingEnabled) void data.refreshTimer().catch(() => undefined);
  if (teamChanged) {
    void data.ensureHierarchy(true).catch(() => undefined);
  }
  if ((teamChanged && next.onboardingComplete) || becameReady) {
    void data.syncAll('settings');
  }
}

function registerIpc(): void {
  handle(IPC.getState, () => buildState());

  handle(IPC.settingsUpdate, (_e, patch: Partial<AppSettings>) => {
    const prev = store.settings.get();
    const clean = sanitizeSettingsPatch(patch);
    if (clean.globalShortcut !== undefined && clean.globalShortcut !== prev.globalShortcut) {
      if (!applyGlobalShortcut(String(clean.globalShortcut))) {
        throw new AppError(
          `No se pudo registrar el atajo "${clean.globalShortcut}". Puede que otra aplicación lo esté usando.`,
          'validation',
        );
      }
    }
    const { settings, teamChanged } = data.applySettings(clean);
    onSettingsChanged(prev, settings, teamChanged);
    return settings;
  });

  handle(IPC.authConnect, async (_e, token: string) => {
    const result = await data.connect(String(token ?? ''));
    if (data.settings.onboardingComplete) void data.syncAll('connect');
    return result;
  });
  handle(IPC.authDisconnect, () => {
    data.disconnect();
    return null;
  });
  handle(IPC.hierarchyGet, (_e, force: boolean) => data.ensureHierarchy(Boolean(force)));
  handle(IPC.listStatuses, (_e, listId: string, force: boolean) => data.getListStatuses(String(listId), Boolean(force)));
  handle(IPC.syncNow, async () => {
    await data.syncAll('manual');
    return null;
  });

  handle(IPC.taskGet, (_e, taskId: string) => data.getTaskDetail(String(taskId)));
  handle(IPC.taskCreate, (_e, input: CreateTaskInput) => data.createTask(input));
  handle(IPC.taskUpdate, (_e, taskId: string, patch: UpdateTaskInput) => data.updateTask(String(taskId), patch ?? {}));
  handle(IPC.taskComplete, (_e, taskId: string) => data.completeTask(String(taskId)));
  handle(IPC.commentsList, (_e, taskId: string) => data.getComments(String(taskId)));
  handle(IPC.commentsAdd, (_e, taskId: string, text: string) => data.addComment(String(taskId), String(text ?? '')));

  const str = (v: unknown) => String(v ?? '');
  handle(IPC.checklistCreate, (_e, taskId: string, name: string) => data.createChecklist(str(taskId), str(name)));
  handle(IPC.checklistRename, (_e, taskId: string, checklistId: string, name: string) =>
    data.renameChecklist(str(taskId), str(checklistId), str(name)),
  );
  handle(IPC.checklistDelete, (_e, taskId: string, checklistId: string) => data.deleteChecklist(str(taskId), str(checklistId)));
  handle(IPC.checklistItemCreate, (_e, taskId: string, checklistId: string, name: string) =>
    data.createChecklistItem(str(taskId), str(checklistId), str(name)),
  );
  handle(
    IPC.checklistItemUpdate,
    (_e, taskId: string, checklistId: string, itemId: string, patch: { name?: string; resolved?: boolean }) =>
      data.updateChecklistItem(str(taskId), str(checklistId), str(itemId), patch ?? {}),
  );
  handle(IPC.checklistItemDelete, (_e, taskId: string, checklistId: string, itemId: string) =>
    data.deleteChecklistItem(str(taskId), str(checklistId), str(itemId)),
  );

  handle(IPC.timeRefresh, () => data.refreshTimer());
  handle(IPC.timeStart, (_e, taskId: string, description: string) => data.startTimer(str(taskId), str(description)));
  handle(IPC.timeStop, () => data.stopTimer());
  handle(IPC.timeTaskEntries, (_e, taskId: string) => data.getTaskTimeEntries(str(taskId)));
  handle(IPC.timeAddManual, (_e, input: ManualTimeInput) =>
    data.addManualTime({
      taskId: str(input?.taskId),
      start: Number(input?.start),
      duration: Number(input?.duration),
      description: input?.description ? str(input.description) : undefined,
      billable: Boolean(input?.billable),
    }),
  );
  handle(IPC.timeDelete, (_e, entry: Pick<TimeEntry, 'id' | 'taskId' | 'duration'>) =>
    data.deleteTimeEntry({ id: str(entry?.id), taskId: entry?.taskId ?? null, duration: entry?.duration ?? null }),
  );

  handle(IPC.notifyTest, () => {
    if (!Notification.isSupported()) throw new AppError('Este sistema no admite notificaciones nativas.', 'validation');
    showNotification({
      title: '✅ ClickUp Focus',
      body: 'Las notificaciones funcionan. Te avisaremos de tareas con hora, vencimientos y nuevas asignaciones.',
      navigate: { view: 'today' },
    });
    return null;
  });

  handle(IPC.windowToggleCompact, () => windows.toggleMode());
  handle(IPC.windowSetAlwaysOnTop, (_e, value: boolean) => windows.setAlwaysOnTop(Boolean(value)));
  handle(IPC.windowMinimize, () => {
    windows.minimize();
    return null;
  });
  handle(IPC.windowHide, () => {
    windows.hide();
    return null;
  });
  handle(IPC.shellOpenExternal, async (_e, url: string) => {
    if (!isSafeExternalUrl(url)) throw new AppError('URL no permitida.', 'validation');
    await shell.openExternal(url);
    return null;
  });
}

/** Valida el patch de ajustes: solo llaves conocidas y con valores del tipo/rango esperado. */
function sanitizeSettingsPatch(patch: Partial<AppSettings>): Partial<AppSettings> {
  if (!patch || typeof patch !== 'object') return {};
  const current = store.settings.get();
  const clean: Record<string, unknown> = {};
  const oneOf = <T>(value: unknown, allowed: readonly T[]) => allowed.includes(value as T);
  for (const key of Object.keys(current) as Array<keyof AppSettings>) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
    const value = patch[key];
    let valid: boolean;
    switch (key) {
      case 'syncIntervalMin':
        valid = oneOf(value, [5, 10, 15, 30]);
        break;
      case 'reminderLeadMin':
        valid = oneOf(value, [0, 10, 15, 30, 60]);
        break;
      case 'timeFormat':
        valid = oneOf(value, ['24h', '12h']);
        break;
      case 'sortBy':
        valid = oneOf(value, ['due', 'priority', 'updated']);
        break;
      case 'dailyDigestTime':
        valid = typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
        break;
      case 'globalShortcut':
        valid = typeof value === 'string' && value.length > 0 && value.length < 64;
        break;
      case 'teamId':
      case 'defaultListId':
      case 'lastUsedListId':
        valid = value === null || (typeof value === 'string' && value.length > 0);
        break;
      default:
        valid = typeof value === typeof current[key];
    }
    if (!valid) throw new AppError(`Valor no válido para el ajuste "${key}".`, 'validation');
    clean[key] = value;
  }
  return clean as Partial<AppSettings>;
}

process.on('unhandledRejection', (reason) => {
  console.error('[main] Promesa rechazada sin manejar:', reason);
});

app.on('second-instance', () => windows?.show());

app.whenReady().then(() => {
  store = new Store();
  data = new DataService(store, {
    onChange: broadcastState,
    onSynced: (outcome) => scheduler?.handleSynced(outcome),
  });
  windows = new WindowManager(store, broadcastState);
  registerIpc();

  // Sincroniza el timer externo (iniciado desde ClickUp web/móvil) al volver a la ventana.
  let lastTimerRefresh = 0;
  windows.onShow(() => {
    if (!data.isReady() || Date.now() - lastTimerRefresh < 60_000) return;
    lastTimerRefresh = Date.now();
    void data.refreshTimer().catch(() => undefined);
  });

  const settings = store.settings.get();
  windows.create({
    startHidden: process.argv.includes('--hidden'),
    forceCompact: settings.alwaysCompact,
  });

  tray = new TrayController(data, {
    open: () => windows.show(),
    toggleWindow: () => windows.toggleVisibility(),
    quickCreate: () => navigate({ openQuickCreate: true }),
    syncNow: () => void data.syncAll('manual'),
    stopTimer: () => void data.stopTimer().catch((err: unknown) => console.warn('[tray] stop timer', err)),
    openTimerTask: (taskId) => navigate({ taskId }),
    toggleCompact: () => {
      windows.toggleMode();
      windows.show();
    },
    isCompact: () => windows.state.mode === 'compact',
    quit: quitApp,
  });
  tray.create();

  if (!applyGlobalShortcut(settings.globalShortcut)) {
    console.warn(`[shortcut] No se pudo registrar ${settings.globalShortcut}`);
  }
  if (app.isPackaged) applyLoginItem(settings.launchAtStartup);

  scheduler = new Scheduler({ store, data, notify: showNotification, onTick: () => tray.update() });
  scheduler.start();

  if (data.isReady() && settings.onboardingComplete) void data.syncAll('startup');
});

app.on('before-quit', () => {
  quitting = true;
  windows?.setQuitting();
  scheduler?.stop();
  store?.flushAll();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  tray?.destroy();
});

app.on('window-all-closed', () => {
  // La app vive en la bandeja: solo se cierra con "Salir".
  if (quitting) app.quit();
});
