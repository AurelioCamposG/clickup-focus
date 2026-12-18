import { Flag } from 'lucide-react';
import type { PriorityLevel } from '../types';
import { PRIORITIES } from '../utils/tasks';

/** Botones compactos: Urgente / Alta / Normal / Baja / Ninguna. */
export function PriorityPicker({ value, onChange }: { value: PriorityLevel | null; onChange: (p: PriorityLevel | null) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {PRIORITIES.map((p) => {
        const active = p.value === value;
        return (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p.value)}
            className={`btn border px-2 py-1 text-[12px] ${active ? 'text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg'}`}
            style={active ? { borderColor: `${p.color}99`, background: `${p.color}22` } : undefined}
          >
            <Flag size={12} style={{ color: p.color }} fill={p.value !== null ? p.color : 'none'} fillOpacity={0.3} />
            {p.label}
          </button>
        );
      })}
    </div>
  );
}
