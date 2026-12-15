import { describe, expect, it } from 'vitest';
import { simulate } from './simulate';
import { buildMonth } from './plan';
import { sampleProfile } from '../sample';
import { locFor } from '../i18n';

const L = locFor('en');
const run = (budget: number, start = '2026-12-14') => {
  const p = sampleProfile();
  const cf = { ...p.cashFlow, monthlyBudget: budget, nextPayday: '2026-12-18' };
  return { p, sim: simulate(p.cards, cf, { strategy: 'avalanche', extraMonthly: 0, startDate: start, maxYears: 1 }) };
};

describe('payday calendar', () => {
  it('names the month when the due date is in a later month', () => {
    const { p, sim } = run(900);
    const { actions } = buildMonth('2027-01', p.cards, sim, L);
    const cross = actions.filter((a) => a.kind === 'minimum' && /before Feb \d+/.test(a.text));
    expect(cross.length).toBeGreaterThan(0);
    expect(actions.some((a) => /before the 20th/.test(a.text) && a.iso > '2027-01-20')).toBe(false);
  });
  it('never promises to prevent a fee the plan says will be charged; shows every late fee', () => {
    const { p, sim } = run(300);
    for (const m of ['2026-12', '2027-01', '2027-02', '2027-03']) {
      const { actions, cells } = buildMonth(m, p.cards, sim, L);
      const lates = sim.lateEvents.filter((e) => e.date.startsWith(m));
      expect(actions.filter((a) => a.kind === 'late').length).toBe(lates.length);
      for (const e of lates) {
        const promise = actions.find((a) => a.card.id === e.cardId && a.kind === 'minimum' && a.text.includes('to prevent') &&
          sim.payments.some((x) => x.date === a.iso && x.cardId === e.cardId && x.dueDate === e.date));
        expect(promise, `${m} ${e.cardId}`).toBeUndefined();
        expect(cells.find((c) => c.iso === e.date)!.lates.length).toBeGreaterThan(0);
      }
    }
  });
  it('labels the first part of a split minimum as partial', () => {
    const { p, sim } = run(300);
    const { actions } = buildMonth('2027-01', p.cards, sim, L);
    expect(actions.some((a) => a.text.includes('part of the'))).toBe(true);
  });
  it('fills paydays in neighbouring-month cells and fits 4-row months', () => {
    const { p, sim } = run(900);
    const dec = buildMonth('2026-12', p.cards, sim, L);
    for (const c of dec.cells.filter((c) => !c.inMonth && c.payday)) expect(c.actions.length).toBeGreaterThan(0);
    expect(dec.actions.every((a) => a.iso.startsWith('2026-12'))).toBe(true);
    const feb = run(900, '2026-01-10');
    expect(buildMonth('2026-02', feb.p.cards, feb.sim, L).cells.length).toBe(28);
  });
  it('French says "avant le 20 févr." across months', () => {
    const { p, sim } = run(900);
    const { actions } = buildMonth('2027-01', p.cards, sim, locFor('fr'));
    expect(actions.some((a) => /avant le \d+(er)? févr\./.test(a.text))).toBe(true);
  });
});
