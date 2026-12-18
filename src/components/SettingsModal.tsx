import { useEffect, useState, type ReactNode } from 'react';
import { BellRing, Keyboard, Loader2, LogOut, RefreshCw } from 'lucide-react';
import type { AppSettings, ReminderLeadMin, SyncIntervalMin } from '../types';
import { api, call, errorMessage } from '../lib/api';
import { clearStatusCache } from '../lib/statuses';
import { useUi } from '../lib/ui';
import { relativeTime } from '../utils/dates';
import { ListPicker } from './ListPicker';
import { Modal } from './Modal';
import { Avatar } from './Onboarding';
import { useToast } from './Toast';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: Props) {
  const ui = useUi();
  const toast = useToast();
  const { settings, auth, workspaces, hierarchy, sync } = ui.state;
  const [reloading, setReloading] = useState(false);

  const update = (patch: Partial<AppSettings>) =>
    call(api().updateSettings(patch)).then(
      () => true,
      (err: unknown) => {
        toast({ message: errorMessage(err), tone: 'error' });
        return false;
      },
    );

  const testNotification = () => {
    call(api().testNotification()).catch((err: unknown) => toast({ message: errorMessage(err), tone: 'error' }));
  };

  const reloadStructure = async () => {
    setReloading(true);
    try {
      clearStatusCache();
      await call(api().getHierarchy(true));
      toast({ message: 'Estructura de listas y estatus recargada.', tone: 'success' });
    } catch (err) {
      toast({ message: errorMessage(err), tone: 'error' });
    } finally {
      setReloading(false);
    }
  };

  const disconnect = async () => {
    if (!window.confirm('¿Desconectar tu cuenta de ClickUp? Se borrarán el token y la caché local.')) return;
    await call(api().disconnect());
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Ajustes" width={620}>
      <div className="space-y-6 pb-2">
        <Section title="Cuenta conectada">
          {auth.user && (
            <div className="flex items-center gap-3">
              <Avatar name={auth.user.username} color={auth.user.color} src={auth.user.profilePicture} size={36} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{auth.user.username}</div>
                <div className="truncate text-[12px] text-muted">{auth.user.email}</div>
              </div>
              <button className="btn-outline" onClick={() => void disconnect()}>
                <LogOut size={14} /> Desconectar / Cambiar token
              </button>
            </div>
          )}
        </Section>

        <Section title="Workspace y lista">
          <Row label="Workspace activo">
            <select className="input h-8 py-1" value={settings.teamId ?? ''} onChange={(e) => update({ teamId: e.target.value })}>
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </Row>
          <Row label="Lista por defecto">
            <ListPicker hierarchy={hierarchy} value={settings.defaultListId} onChange={(l) => update({ defaultListId: l.id })} />
          </Row>
          <Row label="Recordar última lista">
            <Switch checked={settings.rememberLastList} onChange={(v) => update({ rememberLastList: v })} />
          </Row>
        </Section>

        <Section title="Sincronización">
          <Row label="Frecuencia" hint={`Última sincronización: ${sync.lastSyncAt ? relativeTime(sync.lastSyncAt) : 'nunca'}`}>
            <div className="flex gap-2">
              <select
                className="input h-8 w-[130px] py-1"
                value={settings.syncIntervalMin}
                onChange={(e) => update({ syncIntervalMin: Number(e.target.value) as SyncIntervalMin })}
              >
                {[5, 10, 15, 30].map((m) => (
                  <option key={m} value={m}>
                    Cada {m} min
                  </option>
                ))}
              </select>
              <button className="btn-outline h-8" onClick={() => void call(api().syncNow()).catch(() => undefined)} disabled={sync.status === 'syncing'}>
                <RefreshCw size={13} className={sync.status === 'syncing' ? 'animate-spin' : ''} /> Sincronizar ahora
              </button>
            </div>
          </Row>
          <Row label="Estructura" hint={hierarchy ? `Cacheada ${relativeTime(hierarchy.fetchedAt)} (se renueva cada 60 min)` : undefined}>
            <button className="btn-outline h-8" onClick={() => void reloadStructure()} disabled={reloading}>
              {reloading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Recargar estructura de listas y estatus
            </button>
          </Row>
        </Section>

        <Section title="Tiempo y formato">
          <Row label="Formato de hora">
            <Segmented
              value={settings.timeFormat}
              options={[
                { value: '24h', label: '24 h (14:30)' },
                { value: '12h', label: '12 h (2:30 PM)' },
              ]}
              onChange={(v) => update({ timeFormat: v })}
            />
          </Row>
          <Row
            label="Controles de Time Tracking"
            hint={ui.state.timer.available ? 'Cronómetro, entradas manuales y total de hoy' : (ui.state.timer.unavailableReason ?? undefined)}
          >
            <Switch checked={settings.timeTrackingEnabled} onChange={(v) => update({ timeTrackingEnabled: v })} />
          </Row>
          <Row label="Facturable por defecto" hint="Valor inicial de billable en entradas nuevas">
            <Switch checked={settings.defaultBillable} disabled={!settings.timeTrackingEnabled} onChange={(v) => update({ defaultBillable: v })} />
          </Row>
        </Section>

        <Section title="Notificaciones">
          <Row label="Resumen diario" hint="Vencidas y para hoy (destaca las de hora fija)">
            <div className="flex items-center gap-2">
              <Switch checked={settings.dailyDigestEnabled} onChange={(v) => update({ dailyDigestEnabled: v })} />
              <input
                type="time"
                className="input h-8 w-[110px] py-1"
                disabled={!settings.dailyDigestEnabled}
                value={settings.dailyDigestTime}
                onChange={(e) => e.target.value && update({ dailyDigestTime: e.target.value })}
              />
            </div>
          </Row>
          <Row label="Nuevas tareas asignadas">
            <Switch checked={settings.newTaskAlerts} onChange={(v) => update({ newTaskAlerts: v })} />
          </Row>
          <Row label="Recordatorio previo" hint="Para tareas con hora específica">
            <select
              className="input h-8 w-[170px] py-1"
              value={settings.reminderLeadMin}
              onChange={(e) => update({ reminderLeadMin: Number(e.target.value) as ReminderLeadMin })}
            >
              <option value={0}>Desactivado</option>
              {[10, 15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {m} min antes
                </option>
              ))}
            </select>
          </Row>
          <Row label="Alerta a la hora exacta" hint="Si la tarea sigue abierta al vencer">
            <Switch checked={settings.dueNowAlerts} onChange={(v) => update({ dueNowAlerts: v })} />
          </Row>
          <Row label="Prueba">
            <button className="btn-outline h-8" onClick={testNotification}>
              <BellRing size={13} /> Probar notificación
            </button>
          </Row>
        </Section>

        <Section title="General">
          <Row label="Atajo global" hint="Muestra u oculta la ventana desde cualquier programa">
            <ShortcutRecorder value={settings.globalShortcut} onSave={(acc) => update({ globalShortcut: acc })} />
          </Row>
          <Row label="Iniciar con el sistema" hint="Arranca oculto en la bandeja">
            <Switch checked={settings.launchAtStartup} onChange={(v) => update({ launchAtStartup: v })} />
          </Row>
          <Row label="Abrir siempre en modo compacto">
            <Switch checked={settings.alwaysCompact} onChange={(v) => update({ alwaysCompact: v })} />
          </Row>
        </Section>

        <div className="text-center text-[11px] text-faint">ClickUp Focus v{ui.state.appVersion}</div>
      </div>
    </Modal>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">{title}</h3>
      <div className="card space-y-3 p-3.5">{children}</div>
    </section>
  );
}

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[170px_1fr] items-center gap-3">
      <div>
        <div className="text-[13px]">{label}</div>
        {hint && <div className="text-[11px] text-faint">{hint}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function Switch({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 rounded-full transition-colors disabled:opacity-40 ${checked ? 'bg-accent' : 'bg-line-strong'}`}
    >
      <span className={`absolute top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-all ${checked ? 'left-[19px]' : 'left-[3px]'}`} />
    </button>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md border border-line bg-surface-2 p-0.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded px-2.5 py-1 text-[12px] transition-colors ${o.value === value ? 'bg-surface-3 text-fg' : 'text-muted hover:text-fg'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'OS', 'AltGraph']);

/** Traduce un KeyboardEvent a un Accelerator de Electron (o null si falta modificador/tecla). */
function toAccelerator(e: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Control');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  if (mods.length === 0) return null;
  let key: string | null = null;
  const code = e.code;
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3);
  else if (/^Digit[0-9]$/.test(code)) key = code.slice(5);
  else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) key = code;
  else if (/^Numpad[0-9]$/.test(code)) key = `num${code.slice(6)}`;
  else {
    const map: Record<string, string> = {
      Space: 'Space',
      Enter: 'Enter',
      Tab: 'Tab',
      Backspace: 'Backspace',
      Delete: 'Delete',
      Insert: 'Insert',
      Home: 'Home',
      End: 'End',
      PageUp: 'PageUp',
      PageDown: 'PageDown',
      ArrowUp: 'Up',
      ArrowDown: 'Down',
      ArrowLeft: 'Left',
      ArrowRight: 'Right',
      Backquote: '`',
      Minus: '-',
      Equal: '=',
      BracketLeft: '[',
      BracketRight: ']',
      Backslash: '\\',
      Semicolon: ';',
      Quote: "'",
      Comma: ',',
      Period: '.',
      Slash: '/',
    };
    key = map[code] ?? null;
  }
  return key ? [...mods, key].join('+') : null;
}

function prettyAccelerator(acc: string): string {
  return acc.replace('Control', 'Ctrl').replace('Super', 'Win').split('+').join(' + ');
}

function ShortcutRecorder({ value, onSave }: { value: string; onSave: (acc: string) => Promise<boolean> }) {
  const [recording, setRecording] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        setRecording(false);
        setHint(null);
        return;
      }
      const acc = toAccelerator(e);
      if (!acc) {
        setHint('Usa al menos un modificador (Ctrl, Alt, Shift o Win) + una tecla.');
        return;
      }
      setRecording(false);
      setHint(null);
      void onSave(acc);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, onSave]);

  return (
    <div>
      <div className="flex items-center gap-2">
        <kbd className={`rounded-md border px-2 py-1 font-mono text-[12px] ${recording ? 'border-accent text-accent' : 'border-line bg-surface-2'}`}>
          {recording ? 'Pulsa la combinación…' : prettyAccelerator(value)}
        </kbd>
        <button className="btn-outline h-8" onClick={() => setRecording((r) => !r)}>
          <Keyboard size={13} /> {recording ? 'Cancelar' : 'Cambiar'}
        </button>
        {value !== 'Control+Shift+Space' && !recording && (
          <button className="btn-ghost h-8 text-[12px]" onClick={() => void onSave('Control+Shift+Space')}>
            Restablecer
          </button>
        )}
      </div>
      {hint && <div className="mt-1 text-[11px] text-warn">{hint}</div>}
    </div>
  );
}
