import type { CashFlow, PayFrequency } from '../types';

// Dates are built at local noon so DST shifts never move them across midnight.
export const parseISO = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
};
export const toISO = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayISO = (): string => toISO(new Date());
export const addDays = (d: Date, n: number): Date => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const daysInMonth = (y: number, m0: number): number => new Date(y, m0 + 1, 0).getDate();
/** The given day in (y, m0), clamped to the month's last day. m0 may overflow (13 → next year). */
export const dayInMonth = (y: number, m0: number, day: number): Date => {
  const first = new Date(y, m0, 1, 12);
  return new Date(first.getFullYear(), first.getMonth(), Math.min(day, daysInMonth(first.getFullYear(), first.getMonth())), 12);
};
export const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const diffDays = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);
export const isMonthDay = (d: Date, day: number) => sameDay(d, dayInMonth(d.getFullYear(), d.getMonth(), day));

/** First date >= from whose day-of-month is `day` (clamped). */
export function nextOnOrAfter(from: Date, day: number): Date {
  const c = dayInMonth(from.getFullYear(), from.getMonth(), day);
  return c.getTime() >= dayStart(from) ? c : dayInMonth(from.getFullYear(), from.getMonth() + 1, day);
}
export const nextAfter = (from: Date, day: number) => nextOnOrAfter(addDays(from, 1), day);
/** Last date <= from whose day-of-month is `day`. */
export function prevOnOrBefore(from: Date, day: number): Date {
  const c = dayInMonth(from.getFullYear(), from.getMonth(), day);
  return c.getTime() <= dayStart(from) + 86_399_999 ? c : dayInMonth(from.getFullYear(), from.getMonth() - 1, day);
}
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export const PAYCHECKS_PER_YEAR: Record<PayFrequency, number> = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };

/** Paydays from `from` through `until`. Semi-monthly = 15th and last day of the month. */
export function generatePaydays(cf: CashFlow, from: Date, until: Date): Date[] {
  const out: Date[] = [];
  const anchor = parseISO(cf.nextPayday);
  const start = anchor.getTime() > from.getTime() ? anchor : from;
  if (cf.frequency === 'weekly' || cf.frequency === 'biweekly') {
    const step = cf.frequency === 'weekly' ? 7 : 14;
    let d = anchor;
    while (dayStart(d) < dayStart(from)) d = addDays(d, step);
    for (; d <= until; d = addDays(d, step)) out.push(d);
  } else if (cf.frequency === 'monthly') {
    const day = anchor.getDate();
    for (let k = 0; ; k++) {
      const c = dayInMonth(anchor.getFullYear(), anchor.getMonth() + k, day);
      if (c > until) break;
      if (dayStart(c) >= dayStart(from)) out.push(c);
    }
  } else {
    for (let k = 0; ; k++) {
      const mid = dayInMonth(start.getFullYear(), start.getMonth() + k, 15);
      const end = dayInMonth(start.getFullYear(), start.getMonth() + k, 31);
      if (mid > until) break;
      for (const c of [mid, end]) if (dayStart(c) >= dayStart(start) && c <= until) out.push(c);
    }
  }
  return out;
}

export const ordinal = (n: number) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
