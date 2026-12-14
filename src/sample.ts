import type { Profile, CreditCard } from './types';
import { addDays, toISO } from './engine/dates';
import i18n from './i18n';

export const newId = () => Math.random().toString(36).slice(2, 9);

export const blankCard = (name = i18n.t('cards.newCard')): CreditCard => ({
  id: newId(), name, balance: 0, limit: 5000, apr: 20.99,
  minRule: { floor: 10, percentOfBalance: 2, includeInterest: false },
  closingDay: 1, dueDay: 22, lateFee: 29,
});

/** Next Friday from today. */
const nextFriday = () => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  return toISO(addDays(d, ((5 - d.getDay() + 7) % 7) || 7));
};

/** Sample card ids and their translation keys, so a language switch can rename them. */
export const SAMPLE_NAMES: Record<string, string> = { a: 'sample.travel', b: 'sample.cashback', c: 'sample.store' };

export function sampleProfile(): Profile {
  const n = (id: string) => i18n.t(SAMPLE_NAMES[id]);
  return {
    version: 1,
    isSample: true,
    strategy: 'avalanche',
    extraMonthly: 150,
    checklistDone: {},
    cashFlow: { monthlyBudget: 900, frequency: 'biweekly', nextPayday: nextFriday() },
    cards: [
      { id: 'a', name: n('a'), balance: 6840, limit: 10000, apr: 20.99,
        minRule: { floor: 10, percentOfBalance: 1, includeInterest: true }, closingDay: 3, dueDay: 28, lateFee: 29 },
      { id: 'b', name: n('b'), balance: 3120, limit: 5000, apr: 26.99,
        minRule: { floor: 25, percentOfBalance: 2, includeInterest: true }, closingDay: 18, dueDay: 12, lateFee: 39 },
      { id: 'c', name: n('c'), balance: 1450, limit: 2000, apr: 22.99,
        minRule: { floor: 25, percentOfBalance: 3, includeInterest: false }, closingDay: 25, dueDay: 20, lateFee: 25 },
    ],
  };
}
