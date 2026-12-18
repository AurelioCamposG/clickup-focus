import type { ReactNode } from 'react';
import { AlarmClockOff, CalendarDays, CalendarRange, CheckCheck, CircleDashed, Inbox, Plus, Settings } from 'lucide-react';
import type { ViewId } from '../types';
import { useUi } from '../lib/ui';
import { VIEWS } from '../utils/tasks';
import { Avatar } from './Onboarding';

const ICONS: Record<ViewId, typeof Inbox> = {
  overdue: AlarmClockOff,
  today: CalendarDays,
  upcoming: CalendarRange,
  nodate: CircleDashed,
  all: Inbox,
  closed: CheckCheck,
};

interface Props {
  view: ViewId;
  onViewChange: (v: ViewId) => void;
  counts: Record<ViewId, number>;
  /** Contenido adicional bajo las vistas (resumen de tiempo del día). */
  extra?: ReactNode;
}

export function Sidebar({ view, onViewChange, counts, extra }: Props) {
  const ui = useUi();
  const user = ui.state.auth.user;
  const workspace = ui.state.workspaces.find((w) => w.id === ui.state.settings.teamId);

  return (
    <aside className="flex w-[220px] shrink-0 flex-col border-r border-line bg-surface/60">
      <div className="p-3">
        <button className="btn-primary w-full justify-between py-1.5" onClick={ui.openQuickCreate} title="Nueva tarea (Ctrl+N)">
          <span className="flex items-center gap-1.5">
            <Plus size={15} /> Nueva tarea
          </span>
          <kbd className="rounded bg-white/15 px-1 text-[10px] font-normal">Ctrl N</kbd>
        </button>
      </div>
      <nav className="flex flex-col gap-0.5 px-2">
        {VIEWS.map((v) => {
          const Icon = ICONS[v.id];
          const active = v.id === view;
          const count = counts[v.id];
          const alert = v.id === 'overdue' && count > 0;
          return (
            <button
              key={v.id}
              onClick={() => onViewChange(v.id)}
              className={`flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left transition-colors ${
                v.id === 'closed' ? 'mt-2 border-t border-line pt-2.5' : ''
              } ${
                active ? 'bg-surface-3 text-fg' : 'text-muted hover:bg-surface-2 hover:text-fg'
              }`}
            >
              <Icon size={15} className={alert ? 'text-danger' : active ? 'text-accent' : ''} />
              <span className="flex-1 truncate">{v.label}</span>
              <span
                className={`min-w-[20px] rounded px-1 text-center text-[11px] tabular-nums ${
                  alert ? 'bg-danger/15 text-danger' : v.id === 'today' && count > 0 ? 'bg-warn/15 text-warn' : 'text-faint'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </nav>
      {extra && <div className="px-2 pt-3">{extra}</div>}
      <div className="flex-1" />
      <div className="flex items-center gap-2 border-t border-line px-3 py-2.5">
        {user && <Avatar name={user.username} color={user.color} src={user.profilePicture} size={24} />}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] font-medium">{user?.username}</div>
          <div className="truncate text-[11px] text-faint">{workspace?.name}</div>
        </div>
        <button className="icon-btn" title="Ajustes" onClick={ui.openSettings}>
          <Settings size={15} />
        </button>
      </div>
    </aside>
  );
}
