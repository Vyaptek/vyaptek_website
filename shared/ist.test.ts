import { describe, expect, it } from 'vitest';
import {
  addDaysIst,
  formatIstTime,
  isAgendaOverdue,
  isValidLeadDate,
  istToUtcDate,
  nowIstTime,
  todayIst,
} from './ist';

describe('IST helpers', () => {
  it('computes todayIst accurately around UTC midnight', () => {
    // 2026-12-10 19:00 UTC is 2026-12-11 00:30 IST
    const instant = new Date('2026-12-10T19:00:00.000Z');
    expect(todayIst(instant)).toBe('2026-12-11');
    expect(nowIstTime(instant)).toBe('00:30');
  });

  it('converts IST date + time to exact UTC Date', () => {
    const utc = istToUtcDate('2026-12-11', '09:30');
    expect(utc.toISOString()).toBe('2026-12-11T04:00:00.000Z');
  });

  it('validates leadDate up to 30 days ahead in IST (AC-3.2)', () => {
    const now = new Date('2026-12-11T04:00:00.000Z'); // 09:30 IST
    expect(isValidLeadDate('2026-11-01', now)).toBe(true);
    expect(isValidLeadDate('2026-12-11', now)).toBe(true);
    expect(isValidLeadDate(addDaysIst('2026-12-11', 30), now)).toBe(true);
    expect(isValidLeadDate(addDaysIst('2026-12-11', 31), now)).toBe(false);
  });

  it('derives Overdue only when Pending and startAtUtcMs is past (FR-4)', () => {
    const now = istToUtcDate('2026-12-11', '11:00');
    const past = istToUtcDate('2026-12-11', '10:59').getTime();
    const future = istToUtcDate('2026-12-11', '11:01').getTime();

    expect(isAgendaOverdue({ state: 'Pending', startAtUtcMs: past }, now)).toBe(true);
    expect(isAgendaOverdue({ state: 'Pending', startAtUtcMs: future }, now)).toBe(false);
    expect(isAgendaOverdue({ state: 'Done', startAtUtcMs: past }, now)).toBe(false);
    expect(isAgendaOverdue({ state: 'Cancelled', startAtUtcMs: past }, now)).toBe(false);
  });

  it('formats 24h IST times to 12h AM/PM', () => {
    expect(formatIstTime('00:05')).toBe('12:05 AM');
    expect(formatIstTime('12:00')).toBe('12:00 PM');
    expect(formatIstTime('16:45')).toBe('4:45 PM');
  });
});
