import { describe, expect, it } from 'vitest';
import { simulate, runAll } from './simulate';
import { cycleInterestADB, dailyPeriodicRate, minimumPayment } from './interest';
import { generatePaydays, parseISO } from './dates';
import type { CashFlow, CreditCard } from '../types';

const card = (o: Partial<CreditCard> = {}): CreditCard => ({
  id: 'x', name: 'X', balance: 1000, limit: 2000, apr: 24, closingDay: 1, dueDay: 25, lateFee: 30,
  minRule: { floor: 25, percentOfBalance: 2, includeInterest: true }, ...o,
});
const cf: CashFlow = { monthlyBudget: 200, frequency: 'biweekly', nextPayday: '2027-01-08' };

describe('interest helpers', () => {
  it('DPR is APR/365', () => expect(dailyPeriodicRate(36.5)).toBeCloseTo(0.001, 10));
  it('ADB formula', () => expect(cycleInterestADB(1000, 36.5, 30)).toBeCloseTo(30, 6));
  it('minimum = max(floor, pct + interest), capped at balance', () => {
    expect(minimumPayment(1000, 20, { floor: 25, percentOfBalance: 2, includeInterest: true })).toBe(40);
    expect(minimumPayment(500, 5, { floor: 25, percentOfBalance: 2, includeInterest: true })).toBe(25);
    expect(minimumPayment(12, 0, { floor: 25, percentOfBalance: 2, includeInterest: true })).toBe(12);
  });
});

describe('paydays', () => {
  it('biweekly steps 14 days', () => {
    const d = generatePaydays(cf, parseISO('2027-01-01'), parseISO('2027-02-28'));
    expect(d.length).toBe(4);
  });
  it('semimonthly is 15th and month end', () => {
    const d = generatePaydays({ ...cf, frequency: 'semimonthly', nextPayday: '2027-02-15' }, parseISO('2027-02-01'), parseISO('2027-03-31'));
    expect(d.map((x) => x.getDate())).toEqual([15, 28, 15, 31]);
  });
});

describe('simulation', () => {
  it('pays off and interest is positive', () => {
    const r = simulate([card()], cf, { strategy: 'avalanche', extraMonthly: 0, startDate: '2027-01-02' });
    expect(r.debtFreeDate).not.toBeNull();
    expect(r.totalInterest).toBeGreaterThan(0);
    expect(r.lateFees).toBe(0);
    expect(r.totalPaid).toBeCloseTo(1000 + r.totalInterest, 0);
  });
  it('extra cash saves interest and time', () => {
    const a = simulate([card()], cf, { strategy: 'avalanche', extraMonthly: 0, startDate: '2027-01-02' });
    const b = simulate([card()], cf, { strategy: 'avalanche', extraMonthly: 200, startDate: '2027-01-02' });
    expect(b.totalInterest).toBeLessThan(a.totalInterest);
    expect(b.months!).toBeLessThan(a.months!);
  });
  it('avalanche costs no more interest than snowball', () => {
    const cards = [card({ id: 'a', balance: 3000, apr: 29.99, limit: 4000 }), card({ id: 'b', balance: 800, apr: 12, closingDay: 15, dueDay: 10 })];
    const r = runAll(cards, { ...cf, monthlyBudget: 400 }, '2027-01-02', 0);
    expect(r.avalanche.totalInterest).toBeLessThanOrEqual(r.snowball.totalInterest + 0.01);
    const m = simulate(cards, { ...cf, monthlyBudget: 400 }, { strategy: 'minimum', extraMonthly: 0, startDate: '2027-01-02' });
    expect(m.totalInterest).toBeGreaterThan(r.avalanche.totalInterest);
  });
  it('budget below minimums produces late fees', () => {
    const r = simulate([card({ balance: 5000, limit: 6000 })], { ...cf, monthlyBudget: 40 }, { strategy: 'avalanche', extraMonthly: 0, startDate: '2027-01-02', maxYears: 2 });
    expect(r.lateEvents.length).toBeGreaterThan(0);
    expect(r.capped).toBe(true);
  });
  it('statement already open at start shows its due date', () => {
    const r = simulate([card({ closingDay: 1, dueDay: 25 })], cf, { strategy: 'avalanche', extraMonthly: 0, startDate: '2027-01-10' });
    expect(r.statements[0]).toMatchObject({ dueDate: '2027-01-25', estimated: true });
  });
  it('short on cash: the bigger late fee is avoided first', () => {
    const cards = [card({ id: 'lo', lateFee: 10, balance: 1000 }), card({ id: 'hi', lateFee: 40, balance: 1000 })];
    const r = simulate(cards, { monthlyBudget: 60, frequency: 'monthly', nextPayday: '2027-01-12' }, { strategy: 'avalanche', extraMonthly: 0, startDate: '2027-01-10', maxYears: 0.1 });
    expect(r.lateEvents.map((e) => e.cardId)).toEqual(['lo']);
  });
  it('nothing owed: no 40-year loop', () => {
    const r = simulate([], cf, { strategy: 'avalanche', extraMonthly: 100, startDate: '2027-01-02' });
    expect(r.debtFreeDate).toBe('2027-01-02');
    expect(r.series.length).toBe(1);
    expect(r.payments.length).toBe(0);
  });
  it('deficit check counts the simulator extra', async () => {
    const { deficitCheck } = await import('./plan');
    const cards = [card({ balance: 5000, limit: 6000 })];
    const cf2 = { ...cf, monthlyBudget: 100 };
    expect(deficitCheck(cards, cf2).shortfall).toBeGreaterThan(0);
    expect(deficitCheck(cards, cf2, 200).shortfall).toBe(0);
  });
  it('avalanche: a past-due amount is paid at the next payday, before any extra', () => {
    // first due date comes before the first paycheque: one miss is unavoidable, but it must not repeat
    const cards = [card({ id: 'a', balance: 4000, apr: 29.99, closingDay: 1, dueDay: 25 }), card({ id: 'b', balance: 3000, apr: 12, closingDay: 15, dueDay: 10 })];
    const r = simulate(cards, { monthlyBudget: 700, frequency: 'biweekly', nextPayday: '2027-01-29' }, { strategy: 'avalanche', extraMonthly: 0, startDate: '2027-01-02' });
    expect(r.lateEvents.length).toBeGreaterThan(0);
    expect(r.lateEvents.every((e) => e.date < '2027-03-15')).toBe(true);
  });
  it('monthly pay: a statement that closes and falls due between paycheques is paid from held cash', () => {
    // pay on the 4th; statement closes the 7th, due the 2nd: no payday in between
    const cards = [card({ id: 'a', balance: 4000, apr: 19.99, closingDay: 7, dueDay: 2 }), card({ id: 'b', balance: 2500, apr: 24.99, closingDay: 20, dueDay: 14 })];
    for (const strategy of ['avalanche', 'snowball', 'hybrid'] as const) {
      const r = simulate(cards, { monthlyBudget: 900, frequency: 'monthly', nextPayday: '2027-01-04' }, { strategy, extraMonthly: 0, startDate: '2027-01-02' });
      expect(r.lateEvents.filter((e) => e.date > '2027-03-01'), strategy).toEqual([]);
    }
  });
  it('a minimum that one paycheque cannot cover gets the rest held back (incl. statements closing on a payday)', () => {
    const cards = [card({ id: 'a', balance: 6800, apr: 29.99, closingDay: 17, dueDay: 10, minRule: { floor: 10, percentOfBalance: 2, includeInterest: false } }),
      card({ id: 'b', balance: 1300, apr: 22.99, closingDay: 25, dueDay: 20 })];
    const r = simulate(cards, { monthlyBudget: 300, frequency: 'semimonthly', nextPayday: '2027-01-15' }, { strategy: 'avalanche', extraMonthly: 0, startDate: '2027-01-02' });
    expect(r.capped).toBe(false);
    expect(r.lateEvents.filter((e) => e.date > '2027-04-01')).toEqual([]);
  });
  it('avalanche never costs more than snowball in total (interest + late fees)', () => {
    let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 60; k++) {
      const cards = Array.from({ length: 3 }, (_, i) => {
        const closingDay = 1 + Math.floor(rnd() * 28);
        return card({ id: 'c' + i, balance: 500 + Math.round(rnd() * 7000), limit: 9000, apr: [12.99, 19.99, 22.99, 29.99][Math.floor(rnd() * 4)],
          closingDay, dueDay: ((closingDay + 21) % 28) + 1 });
      });
      const c2 = { monthlyBudget: 700 + Math.round(rnd() * 600), frequency: 'biweekly' as const, nextPayday: '2027-01-08' };
      const a = simulate(cards, c2, { strategy: 'avalanche', extraMonthly: 0, startDate: '2027-01-02' });
      const s = simulate(cards, c2, { strategy: 'snowball', extraMonthly: 0, startDate: '2027-01-02' });
      if (a.capped || s.capped) continue;
      expect(a.totalInterest + a.lateFees, `case ${k}`).toBeLessThanOrEqual(s.totalInterest + s.lateFees + 1);
    }
  });
  it('snowball keeps one target until it is paid off (no switching)', () => {
    let seed = 9; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 60; k++) {
      const cards = Array.from({ length: 4 }, (_, i) => {
        const closingDay = 1 + Math.floor(rnd() * 28);
        return card({ id: 'c' + i, balance: 3000 + Math.round(rnd() * 5000), limit: 9000, apr: [12.99, 29.99][Math.floor(rnd() * 2)], closingDay, dueDay: ((closingDay + 21) % 28) + 1,
          minRule: { floor: 10, percentOfBalance: [1, 3][Math.floor(rnd() * 2)], includeInterest: rnd() > 0.5 } });
      });
      const r = simulate(cards, { monthlyBudget: 900 + Math.round(rnd() * 700), frequency: 'biweekly', nextPayday: '2027-01-08' }, { strategy: 'snowball', extraMonthly: 0, startDate: '2027-01-02' });
      let prev = '';
      for (const p of r.payments.filter((x) => x.kind === 'extra')) {
        const prevDone = prev && r.payoffDates[prev] && r.payoffDates[prev]! <= p.date;
        if (prev && p.cardId !== prev) expect(prevDone, `case ${k} ${p.date}`).toBeTruthy();
        prev = p.cardId;
      }
    }
  });
});
