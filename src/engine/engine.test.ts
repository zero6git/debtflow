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
  it('a tight budget can make the cheapest-interest strategy the dearest overall', () => {
    const cards = [card({ id: 'a', balance: 6840, limit: 10000, apr: 20.99, closingDay: 3, dueDay: 28, lateFee: 29, minRule: { floor: 10, percentOfBalance: 1, includeInterest: true } }),
      card({ id: 'b', balance: 3120, limit: 5000, apr: 26.99, closingDay: 18, dueDay: 12, lateFee: 39 }),
      card({ id: 'c', balance: 1450, limit: 2000, apr: 22.99, closingDay: 25, dueDay: 20, lateFee: 25, minRule: { floor: 25, percentOfBalance: 3, includeInterest: false } })];
    const r = runAll(cards, { monthlyBudget: 330, frequency: 'biweekly', nextPayday: '2026-12-18' }, '2026-12-14', 0);
    const cost = (x: { totalInterest: number; lateFees: number }) => x.totalInterest + x.lateFees;
    expect(r.avalanche.totalInterest).toBeLessThan(r.hybrid.totalInterest);
    expect(cost(r.hybrid)).toBeLessThan(cost(r.avalanche)); // why the simulator now ranks by interest + fees
  });
  it('deficit check counts the simulator extra', async () => {
    const { deficitCheck } = await import('./plan');
    const cards = [card({ balance: 5000, limit: 6000 })];
    const cf2 = { ...cf, monthlyBudget: 100 };
    expect(deficitCheck(cards, cf2).shortfall).toBeGreaterThan(0);
    expect(deficitCheck(cards, cf2, 200).shortfall).toBe(0);
  });
});
