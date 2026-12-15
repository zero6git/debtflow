import type { CreditCard, MinPaymentRule } from '../types';

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Daily Periodic Rate: APR / 365. (Some issuers use 360; 365 is the common North American convention.) */
export const dailyPeriodicRate = (aprPct: number) => aprPct / 100 / 365;

/**
 * One day of interest with daily compounding: yesterday's unposted interest is part of today's balance.
 * Once a card is carrying a balance (grace period lost), this runs every day of the cycle.
 */
export const dailyInterest = (principal: number, accruedUnposted: number, aprPct: number) =>
  Math.max(0, principal + accruedUnposted) * dailyPeriodicRate(aprPct);

/** Average Daily Balance over a cycle. */
export const averageDailyBalance = (dailyBalances: number[]) =>
  dailyBalances.length ? dailyBalances.reduce((a, b) => a + b, 0) / dailyBalances.length : 0;

/** Classic statement formula: ADB × DPR × days in cycle (simple, no intra-cycle compounding). */
export const cycleInterestADB = (adb: number, aprPct: number, days: number) => adb * dailyPeriodicRate(aprPct) * days;

/** Minimum due for a statement. Never more than the statement balance. */
export function minimumPayment(statementBalance: number, interestCharged: number, rule: MinPaymentRule): number {
  if (statementBalance <= 0.005) return 0;
  const pct = (statementBalance * rule.percentOfBalance) / 100 + (rule.includeInterest ? interestCharged : 0);
  return round2(Math.min(statementBalance, Math.max(rule.floor, pct)));
}

/** Estimated minimum on today's balance (≈ one 30.4-day cycle of interest). Used for the deficit check. */
export const estimateMinimum = (card: CreditCard) =>
  minimumPayment(card.balance, card.balance * dailyPeriodicRate(card.apr) * 30.4, card.minRule);

/** Interest one month of carrying today's balance costs. */
export const monthlyInterestCost = (card: CreditCard) => round2(card.balance * dailyPeriodicRate(card.apr) * 30.4);

/** What a plan really costs: interest plus late fees. */
export const planCost = (r: { totalInterest: number; lateFees: number }) => round2(r.totalInterest + r.lateFees);

export const utilization = (balance: number, limit: number) => (limit > 0 ? balance / limit : 0);
export type UtilBand = 'good' | 'watch' | 'high';
export const utilBand = (u: number): UtilBand => (u < 0.3 ? 'good' : u <= 0.7 ? 'watch' : 'high');
