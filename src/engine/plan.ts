import type { CashFlow, CreditCard, PaymentEvent, Profile, SimResult } from '../types';
import type { Loc } from '../i18n';
import { addDays, diffDays, generatePaydays, nextOnOrAfter, parseISO, toISO } from './dates';
import { estimateMinimum, monthlyInterestCost, round2, utilization } from './interest';

// All user-facing text here goes through `L.t` / `L.f`: the logic is shared, only the words and formats change.

// ---------- Deficit ----------
export interface Deficit { totalMinimums: number; budget: number; shortfall: number; perWeek: number }
export function deficitCheck(cards: CreditCard[], cf: CashFlow): Deficit {
  const totalMinimums = round2(cards.reduce((a, c) => a + estimateMinimum(c), 0));
  const shortfall = round2(Math.max(0, totalMinimums - cf.monthlyBudget));
  return { totalMinimums, budget: cf.monthlyBudget, shortfall, perWeek: round2((shortfall * 12) / 52) };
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
  actions: Action[];
}
export interface Action { iso: string; card: CreditCard; amount: number; kind: 'minimum' | 'extra'; text: string }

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

  // merge same-day / same-card / same-kind payments
  const merged = new Map<string, PaymentEvent>();
  for (const p of sim.payments) {
    if (!p.date.startsWith(month)) continue;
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
      const day = L.f.ordinal(parseISO(p.dueDate).getDate());
      text = card.lateFee
        ? L.t('calendar.payMinDueFee', { ...base, day, fee: L.f.money(card.lateFee) })
        : L.t('calendar.payMinDue', { ...base, day });
    }
    actions.push({ iso: p.date, card, amount: p.amount, kind: p.kind, text });
  }
  actions.sort((a, b) => a.iso.localeCompare(b.iso) || (a.kind === 'minimum' ? -1 : 1));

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
      actions: actions.filter((a) => a.iso === iso),
    });
    if (i >= 34 && addDays(gridStart, i + 1).getMonth() !== m - 1 && (i + 1) % 7 === 0) break;
  }
  return { cells, actions, paydayCount: sim.paydays.filter((p) => p.startsWith(month)).length };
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
  const def = deficitCheck(p.cards, p.cashFlow);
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
