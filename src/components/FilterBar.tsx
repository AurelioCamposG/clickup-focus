import { forwardRef, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, Check, ChevronDown, CircleDot, Clock, FilterX, Flag, MapPin, MessagesSquare, Search, Timer, X } from 'lucide-react';
import type { PriorityLevel, SortBy, Task } from '../types';
import { EMPTY_FILTERS, PRIORITIES, hasActiveFilters, type ConversationState, type TaskFilters } from '../utils/tasks';
import { MenuItem, Popover } from './Popover';

interface Props {
  filters: TaskFilters;
  onChange: (f: TaskFilters) => void;
  tasks: Task[];
  sortBy: SortBy;
  onSortChange: (s: SortBy) => void;
  timerAvailable: boolean;
  /** Oculta el selector de orden (la vista "Cerradas" ordena siempre por fecha de cierre). */
  hideSort?: boolean;
}

const CONVERSATIONS: Array<{ id: '' | ConversationState; label: string; hint: string }> = [
  { id: '', label: 'Todas', hint: '' },
  { id: 'waiting', label: 'Esperando respuesta', hint: 'El último comentario es tuyo' },
  { id: 'replied', label: 'Te respondieron', hint: 'Alguien comentó después de ti' },
];

const SORTS: Array<{ id: SortBy; label: string }> = [
  { id: 'due', label: 'Fecha y hora de entrega' },
  { id: 'priority', label: 'Prioridad' },
  { id: 'updated', label: 'Última actualización' },
];

export const FilterBar = forwardRef<HTMLInputElement, Props>(function FilterBar(
  { filters, onChange, tasks, sortBy, onSortChange, timerAvailable, hideSort = false },
  searchRef,
) {
  const set = (patch: Partial<TaskFilters>) => onChange({ ...filters, ...patch });

  const locations = useMemo(() => {
    const spaces = new Map<string, { name: string; lists: Map<string, string> }>();
    for (const t of tasks) {
      let s = spaces.get(t.spaceId);
      if (!s) {
        s = { name: t.spaceName || 'Espacio', lists: new Map() };
        spaces.set(t.spaceId, s);
      }
      s.lists.set(t.listId, t.listName);
    }
    return [...spaces.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
  }, [tasks]);

  const statuses = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks) map.set(t.status.status.toLowerCase(), t.status.color);
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [tasks]);

  const locationLabel = (() => {
    if (!filters.location) return 'Espacio / Lista';
    for (const [sid, s] of locations) {
      if (filters.location === `space:${sid}`) return s.name;
      for (const [lid, name] of s.lists) if (filters.location === `list:${lid}`) return name;
    }
    return 'Espacio / Lista';
  })();

  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-2">
      <div className="relative mr-1 min-w-[180px] flex-1 basis-[220px]">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
        <input
          ref={searchRef}
          className="input h-8 py-1 pl-8 pr-14"
          placeholder="Buscar por título o lista…"
          value={filters.search}
          onChange={(e) => set({ search: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (filters.search) set({ search: '' });
              else (e.target as HTMLInputElement).blur();
            }
          }}
        />
        {filters.search ? (
          <button className="absolute right-1.5 top-1/2 -translate-y-1/2 icon-btn h-6 w-6" onClick={() => set({ search: '' })}>
            <X size={12} />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-line px-1 text-[10px] text-faint">
            Ctrl F
          </kbd>
        )}
      </div>

      <Dropdown icon={<MapPin size={13} />} label={locationLabel} active={Boolean(filters.location)} width={250}>
        {(close) => (
          <>
            <MenuItem active={!filters.location} onClick={() => (set({ location: '' }), close())}>
              <span className="flex-1">Todos los espacios</span>
              {!filters.location && <Check size={13} className="text-accent" />}
            </MenuItem>
            {locations.map(([sid, s]) => (
              <div key={sid}>
                <MenuItem active={filters.location === `space:${sid}`} onClick={() => (set({ location: `space:${sid}` }), close())}>
                  <span className="flex-1 truncate font-medium">{s.name}</span>
                  {filters.location === `space:${sid}` && <Check size={13} className="text-accent" />}
                </MenuItem>
                {[...s.lists.entries()].map(([lid, name]) => (
                  <MenuItem key={lid} active={filters.location === `list:${lid}`} onClick={() => (set({ location: `list:${lid}` }), close())}>
                    <span className="flex-1 truncate pl-3 text-muted">{name}</span>
                    {filters.location === `list:${lid}` && <Check size={13} className="text-accent" />}
                  </MenuItem>
                ))}
              </div>
            ))}
          </>
        )}
      </Dropdown>

      <Dropdown
        icon={<CircleDot size={13} />}
        label={filters.statuses.length ? `Estatus (${filters.statuses.length})` : 'Estatus'}
        active={filters.statuses.length > 0}
      >
        {() => (
          <>
            {statuses.length === 0 && <div className="px-3 py-2 text-muted">Sin estatus</div>}
            {statuses.map(([name, color]) => {
              const on = filters.statuses.includes(name);
              return (
                <MenuItem
                  key={name}
                  active={on}
                  onClick={() => set({ statuses: on ? filters.statuses.filter((s) => s !== name) : [...filters.statuses, name] })}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: color }} />
                  <span className="flex-1 truncate text-[11px] uppercase tracking-wide">{name}</span>
                  {on && <Check size={13} className="text-accent" />}
                </MenuItem>
              );
            })}
          </>
        )}
      </Dropdown>

      <Dropdown
        icon={<Flag size={13} />}
        label={filters.priorities.length ? `Prioridad (${filters.priorities.length})` : 'Prioridad'}
        active={filters.priorities.length > 0}
        width={180}
      >
        {() =>
          PRIORITIES.map((p) => {
            const value = (p.value ?? 0) as PriorityLevel | 0;
            const on = filters.priorities.includes(value);
            return (
              <MenuItem
                key={p.label}
                active={on}
                onClick={() => set({ priorities: on ? filters.priorities.filter((x) => x !== value) : [...filters.priorities, value] })}
              >
                <Flag size={13} style={{ color: p.color }} />
                <span className="flex-1">{p.label}</span>
                {on && <Check size={13} className="text-accent" />}
              </MenuItem>
            );
          })
        }
      </Dropdown>

      <Dropdown
        icon={<MessagesSquare size={13} />}
        label={filters.conversation ? (CONVERSATIONS.find((c) => c.id === filters.conversation)?.label ?? 'Conversación') : 'Conversación'}
        active={Boolean(filters.conversation)}
        width={240}
      >
        {(close) =>
          CONVERSATIONS.map((c) => (
            <MenuItem key={c.id || 'all'} active={filters.conversation === c.id} onClick={() => (set({ conversation: c.id }), close())}>
              <span className="flex flex-1 flex-col">
                <span>{c.label}</span>
                {c.hint && <span className="text-[11px] text-faint">{c.hint}</span>}
              </span>
              {filters.conversation === c.id && <Check size={13} className="text-accent" />}
            </MenuItem>
          ))
        }
      </Dropdown>

      <Toggle active={filters.withTime} onClick={() => set({ withTime: !filters.withTime })} icon={<Clock size={13} />} label="Con hora" />
      {timerAvailable && (
        <Toggle
          active={filters.timerActive}
          onClick={() => set({ timerActive: !filters.timerActive })}
          icon={<Timer size={13} />}
          label="Timer activo"
        />
      )}

      {hasActiveFilters(filters) && (
        <button
          className="btn-ghost h-8 px-2 text-[12px]"
          title="Limpiar filtros"
          onClick={() => onChange({ ...EMPTY_FILTERS })}
        >
          <FilterX size={13} />
        </button>
      )}

      <div className="ml-auto">
        {hideSort ? (
          <span className="flex items-center gap-1.5 text-[12px] text-faint">
            <ArrowDownUp size={13} /> Más recientes primero
          </span>
        ) : (
        <Dropdown icon={<ArrowDownUp size={13} />} label={SORTS.find((s) => s.id === sortBy)?.label ?? ''} width={220} align="end">
          {(close) =>
            SORTS.map((s) => (
              <MenuItem key={s.id} active={s.id === sortBy} onClick={() => (onSortChange(s.id), close())}>
                <span className="flex-1">{s.label}</span>
                {s.id === sortBy && <Check size={13} className="text-accent" />}
              </MenuItem>
            ))
          }
        </Dropdown>
        )}
      </div>
    </div>
  );
});

function Toggle({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      className={`btn h-8 border px-2 text-[12px] ${
        active ? 'border-accent/60 bg-accent-soft text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg'
      }`}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  );
}

function Dropdown({
  icon,
  label,
  active,
  children,
  width = 220,
  align = 'start',
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  children: (close: () => void) => React.ReactNode;
  width?: number;
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <>
      <button
        ref={ref}
        className={`btn h-8 max-w-[220px] border px-2 text-[12px] ${
          active ? 'border-accent/60 bg-accent-soft text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg'
        }`}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        <span className="truncate">{label}</span>
        <ChevronDown size={12} />
      </button>
      <Popover anchorRef={ref} open={open} onClose={close} width={width} align={align}>
        {children(close)}
      </Popover>
    </>
  );
}
