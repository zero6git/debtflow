import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import en from './en.json';
import fr from './fr.json';
import { LOCALE, getFormat, type Lang } from './format';

const KEY = 'debtflow:lang';

/** Saved choice first, then the browser's language, then English. */
function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'en' || saved === 'fr') return saved;
  } catch { /* storage unavailable */ }
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

const initial = detect();
i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: initial,
  fallbackLng: 'en',
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
});
setDocLang(initial);

function setDocLang(l: Lang) {
  if (typeof document !== 'undefined') document.documentElement.lang = LOCALE[l];
}

export const currentLang = (): Lang => (i18n.resolvedLanguage === 'fr' ? 'fr' : 'en');

export function setLanguage(l: Lang) {
  void i18n.changeLanguage(l);
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  setDocLang(l);
}

/** Plain translate function, so the pure engine/plan code can take it as a parameter. */
export type Tr = (key: string, opts?: Record<string, unknown>) => string;
export interface Loc { t: Tr; f: ReturnType<typeof getFormat>; lng: Lang }

/** Components: translations + locale formatters for the active language. */
export function useLoc(): Loc {
  const { t, i18n: inst } = useTranslation();
  const lng: Lang = inst.resolvedLanguage === 'fr' ? 'fr' : 'en';
  return { t: (k, o) => t(k, o as never) as unknown as string, f: getFormat(lng), lng };
}

/** Non-React callers (tests, sample data). */
export const locFor = (lng: Lang): Loc => ({
  t: (k, o) => i18n.getFixedT(lng)(k, o as never) as unknown as string,
  f: getFormat(lng),
  lng,
});

export default i18n;
