import { describe, expect, it } from 'vitest';
import { compareTransfer } from './transfer';

const base = { balance: 5000, currentApr: 22.99, feePct: 3, promoApr: 0, promoMonths: 12, afterApr: 22.99, monthlyPayment: 450 };

describe('balance transfer', () => {
  it('a 0% promo long enough to clear the debt saves money', () => {
    const r = compareTransfer(base);
    expect(r.move.fee).toBe(150);
    expect(r.move.months).toBeLessThanOrEqual(12);
    expect(r.move.leftAtPromoEnd).toBe(0);
    expect(r.saving!).toBeGreaterThan(300);
  });
  it('a short promo with a high fee and a high after-rate costs more', () => {
    const r = compareTransfer({ ...base, currentApr: 12, feePct: 5, promoMonths: 2, afterApr: 29.99, monthlyPayment: 150 });
    expect(r.saving!).toBeLessThan(0);
    expect(r.move.leftAtPromoEnd).toBeGreaterThan(0);
  });
  it('a payment below the interest never pays off', () => {
    const r = compareTransfer({ ...base, monthlyPayment: 50, promoMonths: 0 });
    expect(r.stay.months).toBeNull();
    expect(r.saving).toBeNull();
  });
  it('stay interest matches a hand check for one month', () => {
    const r = compareTransfer({ ...base, balance: 1000, monthlyPayment: 2000 });
    expect(r.stay.interest).toBeCloseTo(1000 * 0.2299 / 12, 2);
  });
});
