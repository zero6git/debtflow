import type { CashFlow, CreditCard, PaymentEvent, Profile, SimResult } from '../types';
import type { Loc } from '../i18n';
import { addDays, diffDays, generatePaydays, nextOnOrAfter, parseISO, toISO } from './dates';
import { estimateMinimum, monthlyInterestCost, round2, utilization } from './interest';

// All user-facing text here goes through `L.t` / `L.f`: the logic is shared, only the words and formats change.

// ---------- Deficit ----------
export interface Deficit { totalMinimums: number; budget: number; shortfall: number; perWeek: number }
/** `extra` is the Simulator's monthly extra: the plan spends budget + extra, so the check must too. */
export function deficitCheck(cards: CreditCard[], cf: CashFlow, extra = 0): Deficit {
  const totalMinimums = round2(cards.reduce((a, c) => a + estimateMinimum(c), 0));
  const budget = cf.monthlyBudget + extra;
  const shortfall = round2(Math.max(0, totalMinimums - budget));
  return { totalMinimums, budget, shortfall, perWeek: round2((shortfall * 12) / 52) };
}

export const hardshipScript = (card: CreditCard, shortfall: number, L: Loc) =>
  L.t('deficit.script', { card: card.name, amount: L.f.money(shortfall) });

// ---------- Calendar ----------
export interface DayCell {
  iso: string;
  inMonth: boolean;
  payday: boolean;
  dues: { card: CreditCard; minimum: number }[];
  closes: CreditCard[];
  lates: { card: CreditCard; fee: number }[];
  actions: Action[];
}
export interface Action { iso: string; card: CreditCard; amount: number; kind: 'minimum' | 'extra' | 'late'; text: string }

export function reasonText(p: Pick<PaymentEvent, 'reason' | 'apr'>, L: Loc) {
  if (p.reason === 'highestApr') return L.t('reason.highestApr', { apr: L.f.num(p.apr ?? 0) });
  if (p.reason) return L.t(`reason.${p.reason}`);
  return L.t('reason.target');
}

export function buildMonth(month: string, cards: CreditCard[], sim: SimResult, L: Loc): { cells: DayCell[]; actions: Action[]; paydayCount: number } {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1, 12);
  const gridStart = addDays(first, -first.getDay());
  const byId = new Map(cards.map((c) => [c.id, c]));
  const paydays = new Set(sim.paydays);
  const actions: Action[] = [];
  const gridFirst = toISO(gridStart), gridLast = toISO(addDays(gridStart, 41));
  const inGrid = (iso: string) => iso >= gridFirst && iso <= gridLast;
  // a minimum that ends in a late fee: same card, late event on its due date
  const lateFor = new Map(sim.lateEvents.map((e) => [`${e.cardId}|${e.date}`, e]));
  // how much of each statement's minimum is paid by the end of each payment day (any payment counts toward it)
  const minFor = new Map(sim.statements.map((st) => [`${st.cardId}|${st.dueDate}`, st.minimumDue]));
  const paidBy = new Map<string, number>(); // key|date -> cumulative paid through that date
  {
    const run = new Map<string, number>();
    for (const p of sim.payments) {
      if (!p.dueDate) continue;
      const k = `${p.cardId}|${p.dueDate}`;
      run.set(k, (run.get(k) ?? 0) + p.amount);
      paidBy.set(`${k}|${p.date}`, run.get(k)!);
    }
  }

  // merge same-day / same-card / same-kind payments (whole grid, so neighbouring-month days aren't blank)
  const merged = new Map<string, PaymentEvent>();
  for (const p of sim.payments) {
    if (!inGrid(p.date)) continue;
    const k = `${p.date}|${p.cardId}|${p.kind}`;
    const e = merged.get(k);
    if (e) e.amount = round2(e.amount + p.amount);
    else merged.set(k, { ...p });
  }
  for (const p of merged.values()) {
    const card = byId.get(p.cardId);
    if (!card) continue;
    const base = { amount: L.f.money(p.amount, true), card: card.name };
    let text: string;
    if (p.kind === 'extra') text = L.t('calendar.payExtra', { ...base, reason: reasonText(p, L) });
    else if (!p.dueDate) text = L.t('calendar.payMin', base);
    else {
      const when = L.f.dueWhen(p.dueDate, p.date);
      const late = lateFor.get(`${p.cardId}|${p.dueDate}`);
      const k = `${p.cardId}|${p.dueDate}`;
      const min = minFor.get(k) ?? 0;
      const covered = (paidBy.get(`${k}|${p.date}`) ?? 0) >= min - 0.01;
      text = late
        ? L.t('calendar.payMinPartial', { ...base, when, short: L.f.money(late.unpaid, true) })
        : !covered && min > 0
          ? L.t('calendar.payMinPart', { ...base, when, min: L.f.money(min, true) })
        : card.lateFee
          ? L.t('calendar.payMinDueFee', { ...base, when, fee: L.f.money(card.lateFee) })
          : L.t('calendar.payMinDue', { ...base, when });
    }
    actions.push({ iso: p.date, card, amount: p.amount, kind: p.kind, text });
  }
  for (const e of sim.lateEvents) {
    const card = byId.get(e.cardId);
    if (!card || !inGrid(e.date)) continue;
    actions.push({ iso: e.date, card, amount: e.fee, kind: 'late',
      text: L.t('calendar.lateLine', { card: card.name, fee: L.f.money(e.fee), unpaid: L.f.money(e.unpaid, true) }) });
  }
  const rank = { late: 0, minimum: 1, extra: 2 };
  actions.sort((a, b) => a.iso.localeCompare(b.iso) || rank[a.kind] - rank[b.kind]);

  const cells: DayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = addDays(gridStart, i);
    const iso = toISO(d);
    cells.push({
      iso,
      inMonth: d.getMonth() === m - 1,
      payday: paydays.has(iso),
      dues: sim.statements.filter((s) => s.dueDate === iso).map((s) => ({ card: byId.get(s.cardId)!, minimum: s.minimumDue })).filter((x) => x.card),
      closes: sim.statements.filter((s) => s.date === iso).map((s) => byId.get(s.cardId)!).filter(Boolean),
      lates: sim.lateEvents.filter((e) => e.date === iso).map((e) => ({ card: byId.get(e.cardId)!, fee: e.fee })).filter((x) => x.card),
      actions: actions.filter((a) => a.iso === iso && a.kind !== 'late'),
    });
    // stop at the end of the week that holds the month's last day (4, 5 or 6 rows)
    if ((i + 1) % 7 === 0 && addDays(gridStart, i + 1).getMonth() !== m - 1) break;
  }
  return { cells, actions: actions.filter((a) => a.iso.startsWith(month)), paydayCount: sim.paydays.filter((p) => p.startsWith(month)).length };
}

/** Due dates that land on payday or the day after leave no cushion for a late deposit. */
export function tightDueDates(cards: CreditCard[], cf: CashFlow, today: string) {
  const start = parseISO(today);
  const paydays = generatePaydays(cf, addDays(start, -40), addDays(start, 70));
  return cards
    .map((c) => {
      const due = nextOnOrAfter(addDays(start, 20), c.dueDay);
      const before = paydays.filter((p) => p <= due).pop();
      const gap = before ? diffDays(before, due) : 99;
      return { card: c, gap, suggestedDay: before ? Math.min(28, addDays(before, 5).getDate()) : null };
    })
    .filter((x) => x.gap <= 1);
}

// ---------- Checklist ----------
export interface CheckItem { id: string; title: string; detail: string; tone: 'urgent' | 'do' | 'later' }

export function buildChecklist(p: Profile, sim: SimResult, today: string, L: Loc): CheckItem[] {
  const { t, f } = L;
  const cards = p.cards.filter((c) => c.balance > 0);
  if (!cards.length) return [];
  const items: CheckItem[] = [];
  const add = (id: string, tone: CheckItem['tone'], key: string, params: Record<string, unknown> = {}, titleKey = 'title') =>
    items.push({ id, tone, title: t(`checklist.${key}.${titleKey}`, params), detail: t(`checklist.${key}.detail`, params) });
  const def = deficitCheck(p.cards, p.cashFlow, p.extraMonthly);
  const byApr = [...cards].sort((a, b) => b.apr - a.apr);
  const firstExtra = sim.payments.find((x) => x.kind === 'extra');
  const target = cards.find((c) => c.id === firstExtra?.cardId) ?? byApr[0];
  const hi = byApr[0];

  if (def.shortfall > 0) add('hardship', 'urgent', 'hardship', { card: hi.name, amount: f.money(def.shortfall) });
  if (sim.lateEvents.length) add('late', 'urgent', 'late', { count: sim.lateEvents.length, date: f.date(sim.lateEvents[0].date) });
  add('autopay', 'do', 'autopay', { count: cards.length });
  add(`freeze-${target.id}`, 'do', 'freeze', { card: target.name });
  add(`extra-${target.id}`, 'do', 'extra', { card: target.name, strategy: t(`strategy.${p.strategy}.label`), zero: f.money(0) });
  add(`apr-${hi.id}`, 'do', 'apr', { card: hi.name, apr: f.num(hi.apr), amount: f.money(hi.balance * 0.05) });
  for (const x of tightDueDates(cards, p.cashFlow, today))
    add(`move-${x.card.id}`, 'do', 'move', { card: x.card.name, day: x.suggestedDay ? f.ordinal(x.suggestedDay) : '' }, x.suggestedDay ? 'titleTo' : 'title');
  for (const c of cards.filter((c) => utilization(c.balance, c.limit) > 0.3))
    add(`util-${c.id}`, 'later', 'util', { card: c.name, amount: f.money(c.balance - c.limit * 0.3), target: f.money(c.limit * 0.3) });
  if (hi.apr >= 19.99 && hi.balance >= 1500) add('transfer', 'later', 'transfer', { card: hi.name, amount: f.money(monthlyInterestCost(hi)) });
  for (const c of cards) {
    const d = sim.payoffDates[c.id];
    if (d) add(`paid-${c.id}`, 'later', 'paid', { card: c.name, date: f.date(d) });
  }
  add('review', 'later', 'review');
  return items;
}
