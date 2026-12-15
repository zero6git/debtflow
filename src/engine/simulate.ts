import type { CashFlow, CreditCard, PayReason, PaymentEvent, SimResult, SimStrategy, SeriesPoint, StatementEvent, LateEvent } from '../types';
import {
  PAYCHECKS_PER_YEAR, addDays, daysInMonth, diffDays, generatePaydays, nextAfter, nextOnOrAfter,
  parseISO, prevOnOrBefore, sameDay, toISO,
} from './dates';
import { dailyInterest, dailyPeriodicRate, minimumPayment, round2, utilization } from './interest';

export interface SimOptions {
  strategy: SimStrategy;
  extraMonthly: number;
  startDate: string;   // usually today
  maxYears?: number;   // horizon; default 40
}

interface CardState {
  card: CreditCard;
  principal: number;   // posted balance
  accrued: number;     // interest accrued this cycle, posted at statement close
  due: { remaining: number; date: Date; iso: string } | null;
  pastDue: number;
  payoff: string | null;
}

const UTIL_TARGET = 0.3;
const owed = (s: CardState) => s.principal + s.accrued;

/**
 * Day-by-day simulation. Each day, in order:
 *   1. payday → cash arrives, allocate (minimums first, then strategy)
 *   2. due dates → unpaid minimum = late fee + past-due rolled into next minimum
 *   3. interest accrues at the Daily Periodic Rate, compounding daily
 *   4. statement close → post interest, compute next minimum + due date
 * Assumes no new purchases (cards frozen) and no penalty APR.
 */
export function simulate(cards: CreditCard[], cf: CashFlow, opts: SimOptions): SimResult {
  const start = parseISO(opts.startDate);
  const end = addDays(start, Math.round(365.25 * (opts.maxYears ?? 40)));
  const paydays = generatePaydays(cf, start, addDays(end, 62));
  const perCheck = ((cf.monthlyBudget + opts.extraMonthly) * 12) / PAYCHECKS_PER_YEAR[cf.frequency];

  const statements: StatementEvent[] = [];
  const states: CardState[] = cards.map((card) => initState(card, start, statements));
  const payments: PaymentEvent[] = [];
  const lateEvents: LateEvent[] = [];
  const series: SeriesPoint[] = [snapshot(states, start)];
  let cash = 0, totalInterest = 0, totalPaid = 0, lateFees = 0;
  let debtFreeDate: string | null = null;
  // Snowball keeps its target until it is paid off (no switching when another balance dips below it).
  let snowTarget: string | null = null;

  // interest already accrued since the last close counts toward the cost
  for (const s of states) totalInterest += s.accrued;
  if (states.every((s) => owed(s) < 0.005)) debtFreeDate = opts.startDate;

  const pay = (s: CardState, amount: number, day: Date, kind: PaymentEvent['kind'], reason?: PayReason) => {
    const a = round2(Math.min(amount, owed(s), cash));
    if (a <= 0.004) return 0;
    s.principal -= a;
    if (s.principal < 0) { s.accrued += s.principal; s.principal = 0; }
    // a payment clears what is already past due first, then the current statement's minimum
    const toPast = Math.min(a, s.pastDue);
    s.pastDue = round2(s.pastDue - toPast);
    if (s.due) s.due.remaining = Math.max(0, s.due.remaining - (a - toPast));
    cash -= a; totalPaid += a;
    payments.push({ date: toISO(day), cardId: s.card.id, amount: a, kind, dueDate: s.due?.iso, ...(reason ? { reason, apr: s.card.apr } : {}) });
    if (owed(s) < 0.005) {
      s.principal = 0; s.accrued = 0;
      if (s.due) s.due.remaining = 0;
      s.payoff ??= toISO(day);
    }
    return a;
  };

  const allocate = (day: Date, nextPay: Date) => {
    // 1. Every issued minimum, earliest due date first. Paying early costs nothing and cuts daily interest.
    //    If cash is short, minimums due before the next paycheque come first, biggest late fee first.
    //    Anything already past due is owed now and goes before everything else (it keeps getting reported).
    const owing = (s: CardState) => s.pastDue + (s.due?.remaining ?? 0);
    const rank = (s: CardState) => (s.pastDue > 0.005 ? 0 : s.due && s.due.date < nextPay ? 1 : 2);
    const dues = states
      .filter((s) => owing(s) > 0.005)
      .sort((a, b) => rank(a) - rank(b) || (rank(a) <= 1 ? b.card.lateFee - a.card.lateFee : 0) ||
        (a.due?.date.getTime() ?? 0) - (b.due?.date.getTime() ?? 0));
    for (const s of dues) pay(s, owing(s), day, 'minimum');
    if (opts.strategy === 'minimum') return;

    // 2. Hybrid cash-flow guard: hold back the estimated minimum of any statement that closes before the
    //    next paycheck, so a staggered due date can't be starved by an aggressive extra payment.
    // 2. Hold back cash for minimums of statements that close before the next paycheque.
    //    Hybrid holds back all of them. Avalanche/Snowball hold back only what the paycheques arriving before each
    //    due date can't cover, so "minimums first, on time" holds without idling cash the plan doesn't need.
    const upcoming: { due: Date; amt: number }[] = [];
    for (const s of states) {
      if (owed(s) < 0.005) continue;
      // a statement closing today is processed after the payday, so it counts
      const close = nextOnOrAfter(day, s.card.closingDay);
      if (close >= nextPay) continue;
      const days = diffDays(day, close);
      const estInterest = s.accrued + owed(s) * dailyPeriodicRate(s.card.apr) * days;
      upcoming.push({ due: nextAfter(close, s.card.dueDay), amt: minimumPayment(owed(s) + estInterest, s.accrued + estInterest, s.card.minRule) });
    }
    let reserve = 0;
    if (opts.strategy === 'hybrid') reserve = upcoming.reduce((a, u) => a + u.amt, 0);
    else {
      upcoming.sort((a, b) => a.due.getTime() - b.due.getTime());
      let need = 0;
      for (const u of upcoming) {
        need += u.amt;
        let checks = 0; // paycheques after today, on or before this due date (a payday is processed before due dates)
        for (let q = pi + 1; q < paydays.length && paydays[q] <= u.due; q++) checks++;
        reserve = Math.max(reserve, need - checks * perCheck);
      }
    }
    let budget = cash - reserve;
    if (budget <= 0.005) return;

    // 3. Extra dollars by strategy.
    const targets: [CardState, number, PayReason][] = [];
    const live = states.filter((s) => owed(s) > 0.005);
    const byApr = [...live].sort((a, b) => b.card.apr - a.card.apr || owed(a) - owed(b));
    if (opts.strategy === 'avalanche') for (const s of byApr) targets.push([s, Infinity, 'highestApr']);
    if (opts.strategy === 'snowball') {
      // smallest balance first; equal balances: higher rate first (same win, less interest)
      const order = [...live].sort((a, b) => owed(a) - owed(b) || b.card.apr - a.card.apr);
      const current = live.find((x) => x.card.id === snowTarget) ?? order[0];
      snowTarget = current?.card.id ?? null;
      for (const x of [current, ...order.filter((o) => o !== current)]) if (x) targets.push([x, Infinity, 'smallestBalance']);
    }
    if (opts.strategy === 'hybrid') {
      for (const s of byApr.filter((s) => utilization(owed(s), s.card.limit) > UTIL_TARGET))
        targets.push([s, owed(s) - UTIL_TARGET * s.card.limit, 'utilization']);
      for (const s of byApr) targets.push([s, Infinity, 'highestApr']);
    }
    for (const [s, cap, reason] of targets) {
      if (budget <= 0.005) break;
      const paid = pay(s, Math.min(budget, cap), day, 'extra', reason);
      budget -= paid;
      // Snowball: the card that picks up a paid-off target's leftover becomes the new target
      if (opts.strategy === 'snowball' && paid > 0 && owed(s) > 0.005) snowTarget = s.card.id;
    }
  };

  let pi = 0;
  let day = start;
  for (; !debtFreeDate && day <= end; day = addDays(day, 1)) {
    const dom = day.getDate();
    const dim = daysInMonth(day.getFullYear(), day.getMonth());
    // 1. payday
    while (pi < paydays.length && paydays[pi] < day && !sameDay(paydays[pi], day)) pi++;
    if (pi < paydays.length && sameDay(paydays[pi], day)) {
      cash += perCheck;
      allocate(day, paydays[pi + 1] ?? addDays(day, 31));
      pi++;
    }
    // 2. due dates
    for (const s of states) {
      if (s.due && sameDay(s.due.date, day)) {
        // last chance: cash held back from an earlier paycheque pays it today
        if (s.due.remaining > 0.005 && cash > 0.005) pay(s, s.due.remaining, day, 'minimum');
        if (s.due.remaining > 0.005) {
          const fee = s.card.lateFee;
          s.principal += fee; lateFees += fee;
          s.pastDue += s.due.remaining;
          lateEvents.push({ date: toISO(day), cardId: s.card.id, fee, unpaid: round2(s.due.remaining) });
        }
        s.due = null;
      }
    }
    // 3. daily interest
    for (const s of states) {
      if (owed(s) > 0.005) {
        const i = dailyInterest(s.principal, s.accrued, s.card.apr);
        s.accrued += i; totalInterest += i;
      }
    }
    // 4. statement close
    for (const s of states) {
      if (dom !== Math.min(s.card.closingDay, dim)) continue;
      const interest = s.accrued;
      s.principal += s.accrued; s.accrued = 0;
      if (s.principal <= 0.005) { s.due = null; s.pastDue = 0; continue; }
      const dueDate = nextAfter(day, s.card.dueDay);
      const min = round2(Math.min(s.principal, minimumPayment(s.principal, interest, s.card.minRule) + s.pastDue));
      s.pastDue = 0;
      s.due = { remaining: min, date: dueDate, iso: toISO(dueDate) };
      // Due before the next paycheque? Pay it now from the cash held back for it (no payday comes in between).
      const nextPayday = paydays[pi] ?? addDays(day, 31);
      if (dueDate < nextPayday && cash > 0.005) pay(s, min, day, 'minimum');
      statements.push({ date: toISO(day), cardId: s.card.id, statementBalance: round2(s.principal), interestCharged: round2(interest), minimumDue: min, dueDate: toISO(dueDate) });
    }
    if (dom === dim) series.push(snapshot(states, day));
    if (!debtFreeDate && states.every((s) => owed(s) < 0.005)) {
      debtFreeDate = toISO(day);
      series.push(snapshot(states, day));
      break;
    }
  }

  const payoffDates: Record<string, string | null> = {};
  for (const s of states) payoffDates[s.card.id] = owed(s) < 0.005 ? s.payoff ?? opts.startDate : null;

  return {
    strategy: opts.strategy,
    extraMonthly: opts.extraMonthly,
    debtFreeDate,
    months: debtFreeDate ? Math.max(0, Math.ceil(diffDays(start, parseISO(debtFreeDate)) / 30.44)) : null,
    totalInterest: round2(totalInterest),
    totalPaid: round2(totalPaid),
    lateFees: round2(lateFees),
    lateEvents, payments, statements,
    paydays: paydays.filter((p) => !debtFreeDate || toISO(p) <= debtFreeDate).map(toISO),
    series, payoffDates,
    capped: !debtFreeDate,
  };
}

/**
 * Starting state. Today sits somewhere inside a billing cycle, so:
 *  - interest since the last close is already accruing (estimated);
 *  - if the last statement's due date hasn't passed, that minimum is assumed still unpaid.
 */
function initState(card: CreditCard, start: Date, statements: StatementEvent[]): CardState {
  const lastClose = prevOnOrBefore(addDays(start, -1), card.closingDay);
  const sinceClose = diffDays(lastClose, start);
  const principal = Math.max(0, card.balance);
  const accrued = principal * dailyPeriodicRate(card.apr) * sinceClose;
  const lastDue = nextAfter(lastClose, card.dueDay);
  let due: CardState['due'] = null;
  if (principal > 0.005 && lastDue >= start) {
    const lastCycleInterest = principal * dailyPeriodicRate(card.apr) * 30.4;
    const min = minimumPayment(principal, lastCycleInterest, card.minRule);
    due = { remaining: min, date: lastDue, iso: toISO(lastDue) };
    statements.push({ date: toISO(lastClose), cardId: card.id, statementBalance: round2(principal), interestCharged: round2(lastCycleInterest), minimumDue: min, dueDate: due.iso, estimated: true });
  }
  return { card, principal, accrued, due, pastDue: 0, payoff: principal > 0.005 ? null : toISO(start) };
}

function snapshot(states: CardState[], day: Date): SeriesPoint {
  const byCard: Record<string, number> = {};
  let total = 0;
  for (const s of states) { const v = round2(owed(s)); byCard[s.card.id] = v; total += v; }
  return { month: toISO(day).slice(0, 7), total: round2(total), byCard };
}

/** The three user strategies at one extra amount. (The minimums-only baseline is run separately: it ignores extra.) */
export function runAll(cards: CreditCard[], cf: CashFlow, startDate: string, extra: number) {
  const opts = (strategy: SimStrategy, e = extra) => simulate(cards, cf, { strategy, extraMonthly: e, startDate });
  return {
    avalanche: opts('avalanche'),
    snowball: opts('snowball'),
    hybrid: opts('hybrid'),
  };
}
