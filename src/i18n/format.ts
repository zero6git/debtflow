import { ordinal as enOrdinal, parseISO } from '../engine/dates';

export type Lang = 'en' | 'fr';
export const LANGS: Lang[] = ['en', 'fr'];
/** Canadian locales: fr-CA gives "1 234,56 $" and "17 déc. 2027"; en-CA gives "$1,234.56" and "Dec 17, 2027". */
export const LOCALE: Record<Lang, string> = { en: 'en-CA', fr: 'fr-CA' };

export type Fmt = ReturnType<typeof makeFormat>;

const cache = new Map<Lang, Fmt>();
export const getFormat = (lng: Lang): Fmt => {
  let f = cache.get(lng);
  if (!f) cache.set(lng, (f = makeFormat(lng)));
  return f;
};

function makeFormat(lng: Lang) {
  const loc = LOCALE[lng];
  const cur = (digits: number) =>
    new Intl.NumberFormat(loc, { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: digits });
  const cur0 = cur(0), cur2 = cur(2);
  // one decimal so axis ticks like 10,500 read "$10.5K", not a rounded "$11K"
  const compact = new Intl.NumberFormat(loc, { style: 'currency', currency: 'CAD', currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 1 });
  const date = (iso: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }) =>
    parseISO(iso).toLocaleDateString(loc, opts);
  const weekdayFmt = new Intl.DateTimeFormat(loc, { weekday: 'short' });
  return {
    lng,
    locale: loc,
    money: (n: number, cents = false) => (cents ? cur2 : cur0).format(n),
    /** Axis labels: "$12K" / "12 k $". */
    compactMoney: (n: number) => compact.format(n),
    num: (n: number, maxDigits = 2) => new Intl.NumberFormat(loc, { maximumFractionDigits: maxDigits }).format(n),
    date,
    /** "December 2026" / "Décembre 2026" (capitalized when used as a heading). */
    monthTitle: (iso: string) => {
      const s = date(iso, { month: 'long', year: 'numeric' });
      return s.charAt(0).toLocaleUpperCase(loc) + s.slice(1);
    },
    /** Day of month as said in a sentence: "28th" / "28", "1st" / "1er". */
    ordinal: (n: number) => (lng === 'fr' ? (n === 1 ? '1er' : String(n)) : enOrdinal(n)),
    /** A due date said relative to the day a payment is made: "the 28th" in the same month, "Feb 20" in another. */
    dueWhen: (dueIso: string, payIso: string) => {
      const d = parseISO(dueIso);
      const same = dueIso.slice(0, 7) === payIso.slice(0, 7);
      const ord = lng === 'fr' ? (d.getDate() === 1 ? '1er' : String(d.getDate())) : enOrdinal(d.getDate());
      if (lng === 'fr') return same ? `le ${ord}` : `le ${ord} ${d.toLocaleDateString(loc, { month: 'short' })}`;
      return same ? `the ${ord}` : d.toLocaleDateString(loc, { month: 'short', day: 'numeric' });
    },
    /** Sunday-first short weekday names (Canada starts the week on Sunday in both languages). */
    weekdays: () => Array.from({ length: 7 }, (_, i) => weekdayFmt.format(new Date(2026, 1, 1 + i, 12))),
  };
}
