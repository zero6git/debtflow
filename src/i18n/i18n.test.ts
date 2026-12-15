import { describe, expect, it } from 'vitest';
import en from './en.json';
import fr from './fr.json';
import { locFor } from './index';
import { getFormat } from './format';
import { sampleProfile } from '../sample';
import { simulate } from '../engine/simulate';
import { buildChecklist, buildMonth, hardshipScript } from '../engine/plan';

type Tree = { [k: string]: string | Tree };
const flat = (o: Tree, pre = ''): Record<string, string> =>
  Object.entries(o).reduce((a, [k, v]) => (typeof v === 'string' ? { ...a, [pre + k]: v } : { ...a, ...flat(v, `${pre}${k}.`) }), {});
const base = (k: string) => k.replace(/_(one|many|other)$/, '');
const vars = (s: string) => [...s.matchAll(/{{(\w+)}}|<(\w+)>/g)].map((m) => m[1] ?? m[2]).sort().join(',');

describe('translation files', () => {
  const E = flat(en as unknown as Tree), F = flat(fr as unknown as Tree);
  it('same keys in both languages (plural forms aside)', () => {
    expect([...new Set(Object.keys(F).map(base))].sort()).toEqual([...new Set(Object.keys(E).map(base))].sort());
  });
  it('no empty strings', () => {
    for (const [k, v] of Object.entries({ ...E, ...F })) expect(v.trim(), k).not.toBe('');
  });
  it('placeholders and tags match', () => {
    for (const k of Object.keys(E)) {
      const fk = F[k] ?? F[k.replace(/_one$/, '_other')];
      // French singular may drop {{count}} ("sur votre carte"), as English does
      if (k.endsWith('_one')) continue;
      expect(vars(fk), k).toBe(vars(E[k]));
    }
  });
  it('French plurals cover one, many and other', () => {
    for (const k of Object.keys(F).filter((k) => k.endsWith('_other'))) {
      const b = base(k);
      expect(F[`${b}_one`], b).toBeTruthy();
      expect(F[`${b}_many`], b).toBeTruthy();
    }
  });
});

describe('French output', () => {
  const L = locFor('fr');
  const p = { ...sampleProfile(), cashFlow: { monthlyBudget: 300, frequency: 'biweekly' as const, nextPayday: '2026-12-18' } };
  const sim = simulate(p.cards, p.cashFlow, { strategy: 'hybrid', extraMonthly: 0, startDate: '2026-12-14' });
  const texts = [
    ...buildChecklist(p, sim, '2026-12-14', L).flatMap((i) => [i.title, i.detail]),
    ...buildMonth('2026-12', p.cards, sim, L).actions.map((a) => a.text),
    ...buildMonth('2027-01', p.cards, sim, L).actions.map((a) => a.text),
    hardshipScript(p.cards[0], 120, L),
  ];
  it('produces text with no missing keys or leftover English', () => {
    expect(texts.length).toBeGreaterThan(10);
    for (const s of texts) {
      expect(s, s).not.toMatch(/checklist\.|calendar\.|reason\.|deficit\.|{{/);
      expect(s, s).not.toMatch(/\b(the|toward|before|highest|Pay|Send)\b/);
    }
  });
  it('formats money, dates and ordinals the Canadian-French way', () => {
    const f = getFormat('fr');
    expect(f.money(1234.5, true)).toBe('1 234,50 $');
    expect(f.date('2027-12-17')).toBe('17 déc. 2027');
    expect(f.monthTitle('2026-12-01')).toBe('Décembre 2026');
    expect(f.ordinal(1)).toBe('1er');
    expect(getFormat('en').money(1234.5, true)).toBe('$1,234.50');
    expect(getFormat('en').ordinal(22)).toBe('22nd');
    expect(getFormat('en').compactMoney(10500)).toBe('$10.5K');
    expect(getFormat('en').compactMoney(3500)).toBe('$3.5K');
  });
});
