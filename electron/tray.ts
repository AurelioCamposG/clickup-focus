import { Menu, Tray, nativeImage, type NativeImage } from 'electron';
import type { TimerState } from '../src/types';
import { formatClock } from '../src/utils/dates';
import { viewCounts } from '../src/utils/tasks';
import type { DataService } from './dataService';
import { renderIconPng, type IconOptions } from './icons';

export interface TrayActions {
  open: () => void;
  toggleWindow: () => void;
  quickCreate: () => void;
  syncNow: () => void;
  stopTimer: () => void;
  openTimerTask: (taskId: string) => void;
  toggleCompact: () => void;
  isCompact: () => boolean;
  quit: () => void;
}

/** Ícono de bandeja con conteos, estado del cronómetro y menú contextual. */
export class TrayController {
  private tray: Tray | null = null;
  private readonly icons = new Map<string, NativeImage>();
  private lastSignature = '';

  constructor(
    private readonly data: DataService,
    private readonly actions: TrayActions,
  ) {}

  create(): void {
    this.tray = new Tray(this.icon({ badge: 'none' }));
    this.tray.setToolTip('ClickUp Focus');
    this.tray.on('click', () => this.actions.toggleWindow());
    this.tray.on('double-click', () => this.actions.open());
    this.update(true);
  }

  destroy(): void {
    this.tray?.destroy();
    this.tray = null;
  }

  private icon(opts: IconOptions): NativeImage {
    const key = `${opts.badge ?? 'none'}:${opts.timer ? 1 : 0}`;
    let img = this.icons.get(key);
    if (!img) {
      // 32 px renderizado a escala 2x → nítido en bandejas de 16 px y en pantallas HiDPI.
      img = nativeImage.createEmpty();
      img.addRepresentation({ scaleFactor: 1, width: 16, height: 16, buffer: renderIconPng(16, opts) });
      img.addRepresentation({ scaleFactor: 2, width: 32, height: 32, buffer: renderIconPng(32, opts) });
      this.icons.set(key, img);
    }
    return img;
  }

  /** Recalcula conteos, tooltip, ícono y menú. Barato: solo reconstruye si algo cambió. */
  update(force = false): void {
    const tray = this.tray;
    if (!tray) return;
    const now = Date.now();
    const ready = this.data.isReady();
    const counts = viewCounts(this.data.tasks, now);
    const timer: TimerState = this.data.timer;
    const current = this.data.settings.timeTrackingEnabled ? timer.current : null;
    const compact = this.actions.isCompact();
    const minuteBucket = current ? Math.floor((now - current.start) / 60_000) : 0;
    const signature = JSON.stringify([ready, counts.overdue, counts.today, current?.id, current?.taskName, minuteBucket, compact, this.data.sync.status]);
    if (!force && signature === this.lastSignature) return;
    this.lastSignature = signature;

    const summary = ready ? `${counts.overdue} ${counts.overdue === 1 ? 'vencida' : 'vencidas'} • ${counts.today} para hoy` : 'Sin conectar';
    const timerLine = current ? `⏱ ${current.taskName ?? 'Cronómetro'} — ${formatClock(now - current.start).slice(0, 5)}` : null;

    tray.setToolTip(['ClickUp Focus', summary, timerLine].filter(Boolean).join('\n'));
    tray.setImage(
      this.icon({
        badge: counts.overdue > 0 ? 'overdue' : counts.today > 0 ? 'today' : 'none',
        timer: Boolean(current),
      }),
    );

    const menu = Menu.buildFromTemplate([
      { label: summary, enabled: false },
      ...(current
        ? ([
            {
              label: timerLine ?? '',
              click: () => current.taskId && this.actions.openTimerTask(current.taskId),
            },
            { label: 'Detener cronómetro', click: () => this.actions.stopTimer() },
          ] as Electron.MenuItemConstructorOptions[])
        : []),
      { type: 'separator' },
      { label: 'Abrir', click: () => this.actions.open() },
      { label: 'Nueva tarea rápida', click: () => this.actions.quickCreate(), enabled: ready },
      { label: 'Modo compacto', type: 'checkbox', checked: compact, click: () => this.actions.toggleCompact() },
      { label: 'Sincronizar ahora', click: () => this.actions.syncNow(), enabled: ready && this.data.sync.status !== 'syncing' },
      { type: 'separator' },
      { label: 'Salir', click: () => this.actions.quit() },
    ]);
    tray.setContextMenu(menu);
  }
}
