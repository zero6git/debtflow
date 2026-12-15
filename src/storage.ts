import type { CreditCard, Profile } from './types';
import { sampleProfile } from './sample';

// Plain-text browser storage. Never put card numbers here. Swap this module for Supabase/Firebase later:
// the app only calls loadProfile/saveProfile.
const KEY = 'debtflow:v1';

export function loadProfile(): Profile | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    return normalize(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage unavailable: app still works in memory */ }
}

export function clearProfile() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

const num = (v: unknown, d: number, min = 0, max = Infinity) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d;

/** Repair a saved profile field by field, so a partial or older save can't crash the app. */
function normalize(raw: unknown): Profile | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<Profile>;
  if (r.version !== 1 || !Array.isArray(r.cards)) return null;
  const d = sampleProfile();
  const cards: CreditCard[] = r.cards.filter((c) => c && typeof c === 'object').map((c, i) => ({
    id: typeof c.id === 'string' && c.id ? c.id : `card${i}`,
    name: typeof c.name === 'string' && c.name.trim() ? c.name : `Card ${i + 1}`,
    balance: num(c.balance, 0), limit: num(c.limit, 0), apr: num(c.apr, 0, 0, 100),
    closingDay: Math.round(num(c.closingDay, 1, 1, 31)), dueDay: Math.round(num(c.dueDay, 22, 1, 31)),
    lateFee: num(c.lateFee, 0),
    minRule: {
      floor: num(c.minRule?.floor, 10), percentOfBalance: num(c.minRule?.percentOfBalance, 2, 0, 100),
      includeInterest: typeof c.minRule?.includeInterest === 'boolean' ? c.minRule.includeInterest : false,
    },
  }));
  const cf = r.cashFlow;
  const freq = ['weekly', 'biweekly', 'semimonthly', 'monthly'];
  return {
    version: 1,
    cards,
    cashFlow: {
      monthlyBudget: num(cf?.monthlyBudget, d.cashFlow.monthlyBudget),
      frequency: cf && freq.includes(cf.frequency) ? cf.frequency : d.cashFlow.frequency,
      nextPayday: typeof cf?.nextPayday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cf.nextPayday) ? cf.nextPayday : d.cashFlow.nextPayday,
    },
    strategy: r.strategy === 'snowball' || r.strategy === 'hybrid' ? r.strategy : 'avalanche',
    extraMonthly: num(r.extraMonthly, 0, 0, 500),
    checklistDone: r.checklistDone && typeof r.checklistDone === 'object' ? r.checklistDone : {},
    isSample: r.isSample === true,
  };
}
