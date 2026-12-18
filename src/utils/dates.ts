import type { TimeFormat } from '../types/settings';

/**
 * Lógica de fechas en hora LOCAL.
 * - due_date_time === false → fecha calendario (sin reloj). Al guardar se usa 12:00:00 local.
 * - due_date_time === true  → instante exacto (se compara contra Date.now()).
 */

export interface DueFields {
  dueDate: number | null;
  dueDateTime: boolean;
}

const DAY_MS = 86_400_000;
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function endOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999).getTime();
}

/** Diferencia en días calendario locales (target - base). Robusto ante cambios de horario. */
export function calendarDayDiff(target: number, base: number): number {
  const a = new Date(target);
  const b = new Date(base);
  const ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((ua - ub) / DAY_MS);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatTime(ms: number, fmt: TimeFormat): string {
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  if (fmt === '24h') return `${pad(h)}:${pad(m)}`;
  const suffix = h < 12 ? 'AM' : 'PM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad(m)} ${suffix}`;
}

export function formatShortDate(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${sameYear ? '' : ` ${d.getFullYear()}`}`;
}

export function formatLongDate(ms: number): string {
  const d = new Date(ms);
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTime(ms: number, fmt: TimeFormat, now = Date.now()): string {
  const diff = calendarDayDiff(ms, now);
  const day = diff === 0 ? 'Hoy' : diff === -1 ? 'Ayer' : diff === 1 ? 'Mañana' : formatShortDate(ms, now);
  return `${day} • ${formatTime(ms, fmt)}`;
}

// ---------------------------------------------------------------------------
// Vencimiento
// ---------------------------------------------------------------------------

export function isOverdue(t: DueFields, now = Date.now()): boolean {
  if (t.dueDate === null) return false;
  if (t.dueDateTime) return t.dueDate < now;
  return calendarDayDiff(t.dueDate, now) < 0;
}

export function isDueToday(t: DueFields, now = Date.now()): boolean {
  return t.dueDate !== null && calendarDayDiff(t.dueDate, now) === 0;
}

/** Vence entre mañana y dentro de 7 días (días calendario). */
export function isDueNext7Days(t: DueFields, now = Date.now()): boolean {
  if (t.dueDate === null) return false;
  const diff = calendarDayDiff(t.dueDate, now);
  return diff >= 1 && diff <= 7;
}

export type DueTone = 'overdue' | 'today' | 'tomorrow' | 'soon' | 'later' | 'none';

export interface DueInfo {
  tone: DueTone;
  label: string;
}

export function dueInfo(t: DueFields, fmt: TimeFormat, now = Date.now()): DueInfo {
  if (t.dueDate === null) return { tone: 'none', label: 'Sin fecha' };
  const diff = calendarDayDiff(t.dueDate, now);
  const time = t.dueDateTime ? ` • ${formatTime(t.dueDate, fmt)}` : '';

  if (isOverdue(t, now)) {
    if (diff === 0) return { tone: 'overdue', label: `Vencida hoy${time}` };
    if (diff === -1) return { tone: 'overdue', label: `Vencida ayer${time}` };
    return { tone: 'overdue', label: `Vencida ${formatShortDate(t.dueDate, now)}${time}` };
  }
  if (diff === 0) return { tone: 'today', label: `Hoy${time}` };
  if (diff === 1) return { tone: 'tomorrow', label: `Mañana${time}` };
  if (diff <= 7) return { tone: 'soon', label: `En ${diff} días${time}` };
  return { tone: 'later', label: `${formatShortDate(t.dueDate, now)}${time}` };
}

/**
 * Clave de orden por entrega: día local; dentro del mismo día, primero las que tienen hora
 * (cronológico) y después las de solo fecha.
 */
export function dueSortKey(t: DueFields): [number, number, number] {
  if (t.dueDate === null) return [Number.MAX_SAFE_INTEGER, 1, 0];
  return [startOfDay(t.dueDate), t.dueDateTime ? 0 : 1, t.dueDateTime ? t.dueDate : 0];
}

export function compareDue(a: DueFields, b: DueFields): number {
  const ka = dueSortKey(a);
  const kb = dueSortKey(b);
  return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
}

// ---------------------------------------------------------------------------
// Construcción de fechas para la API
// ---------------------------------------------------------------------------

/** "YYYY-MM-DD" local. */
export function toDateInput(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "HH:mm" local. */
export function toTimeInput(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseDateInput(value: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]) - 1, d: Number(match[3]) };
}

export function parseTimeInput(value: string): { h: number; min: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const h = Number(match[1]);
  const min = Number(match[2]);
  if (h > 23 || min > 59) return null;
  return { h, min };
}

/**
 * Construye el par due_date / due_date_time:
 * - sin hora → 12:00:00 local de ese día y due_date_time:false (evita desfases UTC).
 * - con hora → new Date(y, m, d, h, min, 0, 0) y due_date_time:true.
 */
export function buildDue(dateStr: string | null, timeStr: string | null): DueFields {
  if (!dateStr) return { dueDate: null, dueDateTime: false };
  const date = parseDateInput(dateStr);
  if (!date) return { dueDate: null, dueDateTime: false };
  const time = timeStr ? parseTimeInput(timeStr) : null;
  if (time) {
    return { dueDate: new Date(date.y, date.m, date.d, time.h, time.min, 0, 0).getTime(), dueDateTime: true };
  }
  return { dueDate: new Date(date.y, date.m, date.d, 12, 0, 0, 0).getTime(), dueDateTime: false };
}

export function todayKey(now = Date.now()): string {
  return toDateInput(now);
}

export function addDays(dateStr: string, days: number): string {
  const p = parseDateInput(dateStr);
  if (!p) return dateStr;
  return toDateInput(new Date(p.y, p.m, p.d + days, 12).getTime());
}

/** Próximo lunes (si hoy es lunes, el de la semana siguiente). */
export function nextMonday(now = Date.now()): string {
  const d = new Date(now);
  const delta = ((8 - d.getDay()) % 7) || 7;
  return toDateInput(new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta, 12).getTime());
}

/** Ahora + n horas, redondeado a los siguientes 5 minutos. */
export function nowPlusHours(hours: number, now = Date.now()): { date: string; time: string } {
  const t = now + hours * 3_600_000;
  const rounded = Math.ceil(t / 300_000) * 300_000;
  return { date: toDateInput(rounded), time: toTimeInput(rounded) };
}

// ---------------------------------------------------------------------------
// Duraciones
// ---------------------------------------------------------------------------

/**
 * Convierte texto a ms. Acepta "1h 30m", "1h30", "90m", "1.5h", "1,5h", "1:30", "45" (minutos)
 * y "1d" (= 8 h laborales).
 */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase().replace(',', '.');
  if (!text) return null;
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(text);
  if (clock) return (Number(clock[1]) * 60 + Number(clock[2])) * 60_000;
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(Number(text) * 60_000);
  const re = /(\d+(?:\.\d+)?)\s*(d|h|hr|hrs|hora|horas|m|min|mins|minutos?)\b/g;
  let total = 0;
  let matched = '';
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const value = Number(m[1]);
    const unit = m[2]!;
    if (unit === 'd') total += value * 8 * 3_600_000;
    else if (unit.startsWith('h')) total += value * 3_600_000;
    else total += value * 60_000;
    matched += m[0];
  }
  // Soporta "1h30" (minutos sin unidad tras horas)
  const trailing = /(\d+(?:\.\d+)?)\s*h\s*(\d{1,2})$/.exec(text);
  if (trailing) {
    total = Number(trailing[1]) * 3_600_000 + Number(trailing[2]) * 60_000;
    matched = text;
  }
  if (!matched) return null;
  const leftover = text.replace(re, '').replace(/\s+/g, '');
  if (leftover && !trailing) return null;
  return total > 0 ? Math.round(total) : null;
}

/** 5400000 → "1h 30m"; 2700000 → "45m"; < 1 min → "0m". */
export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms < 0) return '0m';
  const totalMin = Math.floor(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Reloj HH:MM:SS. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

/** "Cerrada hoy • 14:20", "Cerrada ayer • 09:10", "Cerrada 12 dic". */
export function closedLabel(ms: number, fmt: TimeFormat, now = Date.now()): string {
  const diff = calendarDayDiff(ms, now);
  if (diff === 0) return `Cerrada hoy • ${formatTime(ms, fmt)}`;
  if (diff === -1) return `Cerrada ayer • ${formatTime(ms, fmt)}`;
  return `Cerrada ${formatShortDate(ms, now)}`;
}

export function relativeTime(ms: number, now = Date.now()): string {
  const diff = Math.round((now - ms) / 1000);
  if (diff < 45) return 'hace unos segundos';
  if (diff < 90) return 'hace 1 min';
  if (diff < 3600) return `hace ${Math.round(diff / 60)} min`;
  if (diff < 86_400) return `hace ${Math.round(diff / 3600)} h`;
  return formatShortDate(ms, now);
}
