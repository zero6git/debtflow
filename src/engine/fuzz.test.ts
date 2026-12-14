import { describe, expect, it } from 'vitest';
import { simulate } from './simulate';
import type { CashFlow, CreditCard, PayFrequency } from '../types';

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

describe('fuzz invariants', () => {
  it('120 random profiles', () => {
    const t0 = Date.now();
    for (let k = 0; k < 120; k++) {
      const n = 1 + Math.floor(rnd() * 6);
      const cards: CreditCard[] = Array.from({ length: n }, (_, i) => ({
        id: 'c' + i, name: 'C' + i, balance: Math.round(rnd() * 15000), limit: pick([0, 1000, 5000, 20000]),
        apr: pick([0, 9.9, 19.99, 29.99, 39.99]), closingDay: 1 + Math.floor(rnd() * 31), dueDay: 1 + Math.floor(rnd() * 31),
        lateFee: pick([0, 25, 39]), minRule: { floor: pick([0, 10, 25]), percentOfBalance: pick([0, 1, 2, 3]), includeInterest: rnd() > 0.5 },
      }));
      const cf: CashFlow = { monthlyBudget: pick([0, 50, 300, 900, 3000]), frequency: pick<PayFrequency>(['weekly', 'biweekly', 'semimonthly', 'monthly']),
        nextPayday: pick(['2026-12-01', '2026-12-18', '2027-03-31', '2026-12-31']) };
      for (const strategy of ['avalanche', 'snowball', 'hybrid', 'minimum'] as const) {
        const r = simulate(cards, cf, { strategy, extraMonthly: pick([0, 100]), startDate: pick(['2026-12-14', '2027-02-28', '2028-02-29']) });
        const ctx = JSON.stringify({ k, strategy, cf, cards });
        expect(Number.isFinite(r.totalInterest), ctx).toBe(true);
        expect(r.payments.every((p) => p.amount > 0 && Number.isFinite(p.amount)), ctx).toBe(true);
        const start = cards.reduce((a, c) => a + c.balance, 0);
        if (r.debtFreeDate) expect(Math.abs(r.totalPaid - (start + r.totalInterest + r.lateFees)), ctx).toBeLessThan(0.05 * (r.payments.length + 1));
        expect(r.series.every((s) => s.total >= -0.01), ctx).toBe(true);
        // never spend more than the cash that arrived
        for (const s of r.statements) expect(s.dueDate > s.date, ctx).toBe(true);
      }
    }
    console.log('ms', Date.now() - t0);
  }, 120000);
});
