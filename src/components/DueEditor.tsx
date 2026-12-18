import { CalendarX2, Clock, X } from 'lucide-react';
import { addDays, nextMonday, nowPlusHours, todayKey } from '../utils/dates';

export interface DueDraft {
  /** "YYYY-MM-DD" o "" sin fecha. */
  date: string;
  /** true = hora específica activada. */
  withTime: boolean;
  /** "HH:mm". */
  time: string;
}

interface Props {
  value: DueDraft;
  onChange: (v: DueDraft) => void;
  /** Muestra botones "Quitar hora" / "Quitar fecha" (panel de detalle). */
  showClearButtons?: boolean;
}

const TIME_PRESETS = ['09:00', '12:00', '15:00', '18:00'];

export function DueEditor({ value, onChange, showClearButtons = false }: Props) {
  const today = todayKey();
  const shortcuts: Array<{ label: string; date: string }> = [
    { label: 'Hoy', date: today },
    { label: 'Mañana', date: addDays(today, 1) },
    { label: 'Próx. lunes', date: nextMonday() },
    { label: 'Sin fecha', date: '' },
  ];

  const setDate = (date: string) => {
    if (!date) onChange({ date: '', withTime: false, time: value.time });
    else onChange({ ...value, date });
  };

  const relative = (hours: number) => {
    const t = nowPlusHours(hours);
    onChange({ date: t.date, withTime: true, time: t.time });
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {shortcuts.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => setDate(s.date)}
            className={`btn border px-2 py-1 text-[12px] ${
              value.date === s.date ? 'border-accent/60 bg-accent-soft text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="date"
          className="input h-8 w-[150px] py-1"
          value={value.date}
          onChange={(e) => setDate(e.target.value)}
        />
        <label className={`flex cursor-pointer items-center gap-2 text-[12px] ${value.date ? 'text-fg/85' : 'text-faint'}`}>
          <button
            type="button"
            role="switch"
            aria-checked={value.withTime}
            disabled={!value.date}
            onClick={() => onChange({ ...value, withTime: !value.withTime })}
            className={`relative h-[18px] w-8 rounded-full transition-colors disabled:opacity-40 ${value.withTime ? 'bg-accent' : 'bg-line-strong'}`}
          >
            <span
              className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white transition-all ${value.withTime ? 'left-[16px]' : 'left-[2px]'}`}
            />
          </button>
          <Clock size={13} /> Hora específica
        </label>
        {value.withTime && value.date && (
          <input
            type="time"
            className="input h-8 w-[110px] py-1"
            value={value.time}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {TIME_PRESETS.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => onChange({ date: value.date || today, withTime: true, time: t })}
            className={`btn border px-2 py-0.5 text-[11px] tabular-nums ${
              value.withTime && value.time === t ? 'border-accent/60 bg-accent-soft text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg'
            }`}
          >
            {t}
          </button>
        ))}
        {[1, 2].map((h) => (
          <button
            key={h}
            type="button"
            onClick={() => relative(h)}
            className="btn border border-line bg-surface-2 px-2 py-0.5 text-[11px] text-muted hover:text-fg"
          >
            +{h}h
          </button>
        ))}
      </div>
      {showClearButtons && value.date && (
        <div className="flex gap-1">
          {value.withTime && (
            <button type="button" className="btn-ghost px-2 py-0.5 text-[12px]" onClick={() => onChange({ ...value, withTime: false })}>
              <X size={12} /> Quitar hora
            </button>
          )}
          <button type="button" className="btn-danger px-2 py-0.5 text-[12px]" onClick={() => onChange({ date: '', withTime: false, time: value.time })}>
            <CalendarX2 size={12} /> Quitar fecha
          </button>
        </div>
      )}
    </div>
  );
}
