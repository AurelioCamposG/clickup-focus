import { BrowserWindow, nativeImage, screen, shell } from 'electron';
import path from 'node:path';
import type { WindowMode, WindowState } from '../src/types';
import type { Bounds, Store } from './store';
import { renderIconPng } from './icons';

const FULL_DEFAULT = { width: 1180, height: 760, minWidth: 820, minHeight: 540 };
const COMPACT_DEFAULT = { width: 380, height: 560, minWidth: 320, minHeight: 360 };

export class WindowManager {
  win: BrowserWindow | null = null;
  private saveTimer: NodeJS.Timeout | null = null;
  private quitting = false;
  private onShowListeners: Array<() => void> = [];

  constructor(
    private readonly store: Store,
    private readonly onStateChange: () => void,
  ) {}

  setQuitting(): void {
    this.quitting = true;
  }

  onShow(listener: () => void): void {
    this.onShowListeners.push(listener);
  }

  get state(): WindowState {
    const w = this.store.window.get();
    return { mode: w.mode, alwaysOnTop: w.alwaysOnTop };
  }

  create(options: { startHidden: boolean; forceCompact: boolean }): BrowserWindow {
    const persisted = this.store.window.get();
    const mode: WindowMode = options.forceCompact ? 'compact' : persisted.mode;
    if (mode !== persisted.mode) this.store.window.update({ mode });
    const dims = mode === 'compact' ? COMPACT_DEFAULT : FULL_DEFAULT;
    const saved = this.validBounds(mode === 'compact' ? persisted.compact : persisted.full);

    const win = new BrowserWindow({
      width: saved?.width ?? dims.width,
      height: saved?.height ?? dims.height,
      x: saved?.x,
      y: saved?.y,
      minWidth: dims.minWidth,
      minHeight: dims.minHeight,
      show: false,
      frame: false,
      backgroundColor: '#0b0c10',
      alwaysOnTop: persisted.alwaysOnTop,
      title: 'ClickUp Focus',
      icon: nativeImage.createFromBuffer(renderIconPng(256)),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: true,
      },
    });
    this.win = win;

    if (mode === 'full' && persisted.fullMaximized) win.maximize();

    win.once('ready-to-show', () => {
      if (!options.startHidden) {
        win.show();
        win.focus();
      }
    });

    win.on('close', (event) => {
      if (!this.quitting) {
        event.preventDefault();
        win.hide();
      }
    });
    win.on('show', () => this.onShowListeners.forEach((l) => l()));
    win.on('focus', () => this.onShowListeners.forEach((l) => l()));
    win.on('resize', () => this.scheduleBoundsSave());
    win.on('move', () => this.scheduleBoundsSave());
    win.on('maximize', () => this.scheduleBoundsSave());
    win.on('unmaximize', () => this.scheduleBoundsSave());

    // Seguridad: no abrir ventanas nuevas ni navegar fuera de la app.
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (isSafeExternalUrl(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event, url) => {
      const devUrl = process.env.VITE_DEV_SERVER_URL;
      if (devUrl && url.startsWith(devUrl)) return;
      event.preventDefault();
    });

    const devUrl = process.env.VITE_DEV_SERVER_URL;
    if (devUrl) {
      void win.loadURL(devUrl);
    } else {
      void win.loadFile(path.join(__dirname, '../dist/index.html'));
    }
    return win;
  }

  /** Devuelve tamaño guardado y posición solo si sigue siendo visible en algún monitor. */
  private validBounds(b: Bounds | null): { width: number; height: number; x?: number; y?: number } | null {
    if (!b) return null;
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return b.x + 40 < a.x + a.width && b.x + b.width - 40 > a.x && b.y + 20 < a.y + a.height && b.y + 20 > a.y - 10;
    });
    return visible ? b : { width: b.width, height: b.height };
  }

  private scheduleBoundsSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveBounds(), 300);
  }

  private saveBounds(): void {
    const win = this.win;
    if (!win || win.isDestroyed() || win.isMinimized()) return;
    const mode = this.store.window.get().mode;
    if (mode === 'full') {
      const maximized = win.isMaximized();
      if (maximized) this.store.window.update({ fullMaximized: true });
      else this.store.window.update({ full: win.getBounds(), fullMaximized: false });
    } else {
      this.store.window.update({ compact: win.getBounds() });
    }
  }

  setMode(mode: WindowMode): WindowState {
    const win = this.win;
    const current = this.store.window.get();
    if (!win || win.isDestroyed() || current.mode === mode) return this.state;
    this.saveBounds();
    const dims = mode === 'compact' ? COMPACT_DEFAULT : FULL_DEFAULT;
    if (win.isMaximized()) win.unmaximize();
    win.setMinimumSize(dims.minWidth, dims.minHeight);
    const target = this.validBounds(mode === 'compact' ? current.compact : current.full);
    if (target && target.x !== undefined && target.y !== undefined) {
      win.setBounds({ x: target.x, y: target.y, width: target.width, height: target.height });
    } else {
      const area = screen.getDisplayMatching(win.getBounds()).workArea;
      const width = target?.width ?? dims.width;
      const height = target?.height ?? dims.height;
      const x = mode === 'compact' ? area.x + area.width - width - 24 : Math.round(area.x + (area.width - width) / 2);
      const y = mode === 'compact' ? area.y + 24 : Math.round(area.y + (area.height - height) / 2);
      win.setBounds({ x, y, width, height });
    }
    this.store.window.update({ mode });
    if (mode === 'full' && current.fullMaximized) win.maximize();
    this.onStateChange();
    return this.state;
  }

  toggleMode(): WindowState {
    return this.setMode(this.store.window.get().mode === 'full' ? 'compact' : 'full');
  }

  setAlwaysOnTop(value: boolean): WindowState {
    this.win?.setAlwaysOnTop(value, value ? 'floating' : 'normal');
    this.store.window.update({ alwaysOnTop: value });
    this.onStateChange();
    return this.state;
  }

  show(): void {
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  toggleVisibility(): void {
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    if (win.isVisible() && win.isFocused()) win.hide();
    else this.show();
  }

  hide(): void {
    this.win?.hide();
  }

  minimize(): void {
    this.win?.minimize();
  }

  send(channel: string, payload: unknown): void {
    const win = this.win;
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

export function isSafeExternalUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}
