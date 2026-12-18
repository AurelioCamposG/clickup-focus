import { useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import type { TaskStatus } from '../types';
import { useListStatuses } from '../lib/statuses';
import { MenuItem, Popover } from './Popover';

interface Props {
  status: TaskStatus;
  listId: string;
  onChange: (status: TaskStatus) => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
}

/** Píldora con el color real del estatus en ClickUp; clic para elegir otro estatus de la misma lista. */
export function StatusPill({ status, listId, onChange, size = 'sm', disabled }: Props) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const { statuses, loading, error } = useListStatuses(listId, open);

  return (
    <>
      <button
        ref={anchor}
        type="button"
        disabled={disabled}
        title="Cambiar estatus"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className={`inline-flex max-w-[150px] shrink-0 items-center gap-1.5 rounded-full border font-medium uppercase tracking-wide transition-colors hover:brightness-125 ${
          size === 'sm' ? 'px-2 py-[1px] text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
        }`}
        style={{ color: status.color, borderColor: `${status.color}55`, background: `${status.color}1a` }}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: status.color }} />
        <span className="truncate">{status.status}</span>
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} width={210}>
        {loading && !statuses && (
          <div className="flex items-center gap-2 px-3 py-2 text-muted">
            <Loader2 size={13} className="animate-spin" /> Cargando estatus…
          </div>
        )}
        {error && !statuses && <div className="px-3 py-2 text-[12px] text-danger">{error}</div>}
        {statuses?.map((s) => (
          <MenuItem
            key={s.status}
            active={s.status === status.status}
            onClick={() => {
              setOpen(false);
              onChange(s);
            }}
          >
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="flex-1 truncate uppercase tracking-wide text-[11px]">{s.status}</span>
            {s.status === status.status && <Check size={13} className="text-accent" />}
          </MenuItem>
        ))}
      </Popover>
    </>
  );
}
