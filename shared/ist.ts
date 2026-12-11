import type { AgendaState } from './types';

// India Standard Time is fixed UTC+05:30 with no daylight saving time.
export const IST_OFFSET_MS = 330 * 60 * 1000;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIstShiftedDate(now: Date = new Date()): Date {
  return new Date(now.getTime() + IST_OFFSET_MS);
}

export function todayIst(now: Date = new Date()): string {
  const d = toIstShiftedDate(now);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function nowIstTime(now: Date = new Date()): string {
  const d = toIstShiftedDate(now);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

export function isValidIstDateString(date: string): boolean {
  const m = DATE_RE.exec(date);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function isValidIstTimeString(time: string): boolean {
  return TIME_RE.test(time);
}

export function istToUtcDate(date: string, time: string): Date {
  if (!isValidIstDateString(date)) {
    throw new Error(`Invalid IST date: ${date}`);
  }
  if (!isValidIstTimeString(time)) {
    throw new Error(`Invalid IST time: ${time}`);
  }
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const utcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0) - IST_OFFSET_MS;
  return new Date(utcMs);
}

export function istStartOfDayUtcMs(date: string): number {
  return istToUtcDate(date, '00:00').getTime();
}

export function addDaysIst(date: string, days: number): string {
  if (!isValidIstDateString(date)) {
    throw new Error(`Invalid IST date: ${date}`);
  }
  const [year, month, day] = date.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

export function isValidLeadDate(date: string, now: Date = new Date()): boolean {
  if (!isValidIstDateString(date)) return false;
  const maxAllowed = addDaysIst(todayIst(now), 30);
  return date <= maxAllowed;
}

export function isAgendaOverdue(
  item: { state: AgendaState; startAtUtcMs: number },
  now: Date = new Date(),
): boolean {
  return item.state === 'Pending' && item.startAtUtcMs < now.getTime();
}

export function formatIstDate(date: string): string {
  if (!isValidIstDateString(date)) return date;
  const utc = istToUtcDate(date, '12:00');
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(utc);
}

export function formatIstTime(time: string): string {
  if (!isValidIstTimeString(time)) return time;
  const [hStr, mStr] = time.split(':');
  const h = Number(hStr);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr} ${suffix}`;
}

export function formatIstDateTime(utcMs: number): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(utcMs));
}
