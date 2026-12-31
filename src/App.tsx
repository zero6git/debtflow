import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Trans } from 'react-i18next';
import { BookOpen, CalendarDays, CreditCard as CardIcon, ListChecks, LineChart, RotateCcw, Sparkles } from 'lucide-react';
import type { Profile } from './types';
import { STRATEGY_IDS } from './strategies';
import { loadProfile, saveProfile } from './storage';
import { SAMPLE_NAMES, blankCard, sampleProfile } from './sample';
import { runAll, simulate } from './engine/simulate';
import { todayISO } from './engine/dates';
import { planCost } from './engine/interest';
import { setLanguage, useLoc } from './i18n';
import { LANGS, type Lang } from './i18n/format';
import { CardsTab } from './components/CardsTab';
import { CalendarTab } from './components/CalendarTab';
import { ChecklistTab } from './components/ChecklistTab';
import { HelpTab } from './components/HelpTab';
// Recharts is ~460 kB: load it only when the Simulator tab opens.
const SimulatorTab = lazy(() => import('./components/SimulatorTab').then((m) => ({ default: m.SimulatorTab })));

const TABS = [
  { id: 'cards', icon: CardIcon },
  { id: 'calendar', icon: CalendarDays },
  { id: 'simulator', icon: LineChart },
  { id: 'checklist', icon: ListChecks },
  { id: 'help', icon: BookOpen },
] as const;
type TabId = (typeof TABS)[number]['id'];

const readHash = (): TabId => {
  const h = location.hash.slice(1);
  return (TABS.some((t) => t.id === h) ? h : 'cards') as TabId;
};

export default function App() {
  const L = useLoc();
  const { t, f } = L;
  const [profile, setProfile] = useState<Profile>(() => loadProfile() ?? sampleProfile());
  const [tab, setTab] = useState<TabId>(readHash);
  const [confirmSample, setConfirmSample] = useState(false);
  const today = todayISO();

  useEffect(() => saveProfile(profile), [profile]);
  useEffect(() => {
    const on = () => setTab(readHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (id: TabId) => { setTab(id); try { history.replaceState(null, '', `#${id}`); } catch { location.hash = id; } };

  // The sample banner stays only until the person changes a card or the cash flow.
  const update = (fn: (p: Profile) => Profile) =>
    setProfile((p) => {
      const n = fn(p);
      return { ...n, isSample: p.isSample && n.cards === p.cards && n.cashFlow === p.cashFlow };
    });

  const switchLang = (l: Lang) => {
    setLanguage(l);
    // Untouched sample cards follow the language; the person's own card names are never changed.
    setProfile((p) => (p.isSample ? { ...p, cards: p.cards.map((c) => (SAMPLE_NAMES[c.id] ? { ...c, name: t(SAMPLE_NAMES[c.id], { lng: l }) } : c)) } : p));
  };

  // Slider ticks re-run only the 3 strategies; the baselines depend on cards and cash flow alone.
  const strat = useMemo(() => runAll(profile.cards, profile.cashFlow, today, profile.extraMonthly), [profile.cards, profile.cashFlow, profile.extraMonthly, today]);
  const minimum = useMemo(() => simulate(profile.cards, profile.cashFlow, { strategy: 'minimum', extraMonthly: 0, startDate: today }), [profile.cards, profile.cashFlow, today]);
  const baseSims = useMemo(() => runAll(profile.cards, profile.cashFlow, today, 0), [profile.cards, profile.cashFlow, today]);
  const sims = useMemo(() => ({ ...strat, minimum }), [strat, minimum]);
  const plan = sims[profile.strategy];
  const totalDebt = profile.cards.reduce((a, c) => a + c.balance, 0);
  const next = plan.payments[0];
  const nextCard = profile.cards.find((c) => c.id === next?.cardId);

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-emerald-700 text-white"><Sparkles size={16} /></span>
            <span className="font-display text-20 font-bold">DebtFlow</span>
          </div>
          <div role="group" aria-label={t('app.language')} className="ml-auto flex items-center text-16 font-semibold sm:order-last sm:ml-0">
            {LANGS.map((l, i) => (
              <span key={l} className="flex items-center">
                {i > 0 && <span aria-hidden className="px-1 text-slate-600 dark:text-slate-400">|</span>}
                <button onClick={() => switchLang(l)} aria-pressed={L.lng === l} lang={l} title={l === 'en' ? 'English' : 'Français'}
                  className={`h-10 min-w-10 rounded-md px-2 text-13 transition ${L.lng === l ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'}`}>
                  {l.toUpperCase()}
                </button>
              </span>
            ))}
          </div>
          <div role="radiogroup" aria-label={t('app.strategy')} className="flex w-full rounded-lg border border-slate-300 p-1 sm:ml-auto sm:w-auto dark:border-slate-700">
            {STRATEGY_IDS.map((id) => (
              <button key={id} role="radio" aria-checked={profile.strategy === id} title={t(`strategy.${id}.blurb`)}
                onClick={() => update((p) => ({ ...p, strategy: id }))}
                className={`h-10 flex-1 whitespace-nowrap rounded-md px-2 text-13 font-medium transition sm:flex-none sm:px-4 ${profile.strategy === id ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
                {t(`strategy.${id}.label`)}
              </button>
            ))}
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-6xl px-4 pt-6">
          {profile.isSample && (
            <p className="mb-4 flex flex-wrap items-center gap-2 text-13 muted">
              {t('hero.sample')}
              <button className="font-semibold text-emerald-700 underline dark:text-emerald-400"
                onClick={() => setProfile({ ...sampleProfile(), isSample: false, cards: [blankCard()], checklistDone: {} })}>
                {t('hero.startOwn')}
              </button>
              <span aria-hidden>·</span>
              <button className="font-semibold text-emerald-700 underline dark:text-emerald-400" onClick={() => go('help')}>
                {t('hero.howTo')}
              </button>
            </p>
          )}
          <div className="grid gap-4 md:grid-cols-2">
            {/* The one dominant element: the only 32px text and the only glow in the app. */}
            <div className="relative isolate">
              <div aria-hidden className="kpi-glow" />
              <div className="panel flex h-full flex-col justify-center">
                <div className="text-16 font-medium muted">{t('hero.nextPayment')}</div>
                <div className="mt-2 font-display text-32 font-bold tabular-nums">{next ? f.money(next.amount, true) : '—'}</div>
                {next && nextCard && <div className="mt-2 text-16 font-medium">{`${nextCard.name}, ${f.date(next.date, { month: 'short', day: 'numeric' })}`}</div>}
              </div>
            </div>
            <div className="panel">
          <h1 className="text-20 font-bold">
            {totalDebt <= 0 ? t('hero.noBalances')
              : plan.debtFreeDate
                ? <Trans i18nKey="hero.debtFreeBy" values={{ date: f.date(plan.debtFreeDate, { month: 'long', year: 'numeric' }) }}
                    components={{ accent: <span className="text-emerald-700 dark:text-emerald-400" /> }} />
                : t('hero.notPaidOff')}
          </h1>
              <div className="mt-4 grid grid-cols-2 gap-4">
            <Stat label={t('hero.totalBalance')} value={f.money(totalDebt)} />
            <Stat label={t('hero.interestLeft', { strategy: t(`strategy.${profile.strategy}.label`) })} value={f.money(plan.totalInterest)} />
            <Stat label={t('hero.savedVsMin')} accent
              value={sims.minimum.capped || plan.capped ? '—' : f.money(Math.max(0, planCost(sims.minimum) - planCost(plan)))}
              note={sims.minimum.capped ? t('hero.minNeverFinish') : undefined} />
              </div>
            </div>
          </div>
          {plan.lateFees > 0 && (
            <p className="mt-4 rounded-lg bg-amber-50 px-4 py-2 text-16 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {t('hero.missed', { count: plan.lateEvents.length, fees: f.money(plan.lateFees) })}{' '}
              <button className="font-semibold underline" onClick={() => go('calendar')}>{t('cards.seeCalendar')}</button>
            </p>
          )}
      </section>

      {/* Sibling of <main> so it can stay stuck for the whole page. */}
      <div className="sticky top-2 z-20 mx-auto mt-6 max-w-6xl px-4">
        <nav className="glass flex gap-1 overflow-x-auto rounded-2xl p-1" aria-label={t('app.sections')}>
          {TABS.map(({ id, icon: Icon }) => (
            <button key={id} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}
              className={`flex h-12 shrink-0 items-center gap-2 rounded-xl px-4 text-13 font-medium transition sm:flex-1 sm:justify-center ${tab === id ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100' : 'text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white'}`}>
              <Icon size={16} />{t(`tabs.${id}`)}
            </button>
          ))}
        </nav>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {tab === 'cards' && <CardsTab profile={profile} update={update} plan={plan} goCalendar={() => go('calendar')} />}
        {tab === 'calendar' && <CalendarTab profile={profile} plan={plan} today={today} />}
        {tab === 'simulator' && (
          <Suspense fallback={<p className="muted">{t('app.loadingSimulator')}</p>}>
            <SimulatorTab profile={profile} update={update} sims={sims} baseSims={{ ...baseSims, minimum }} />
          </Suspense>
        )}
        {tab === 'checklist' && <ChecklistTab profile={profile} update={update} plan={plan} today={today} />}
        {tab === 'help' && <HelpTab go={go} cards={profile.cards} strategy={profile.strategy} setStrategy={(s) => update((p) => ({ ...p, strategy: s }))} />}
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-10 text-13 muted">
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <span>{t('footer.disclaimer')}</span>
          {confirmSample ? (
            <span role="alertdialog" aria-label={t('confirm.loadSample')} className="glass fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-md flex-wrap items-center gap-2 rounded-2xl p-4 text-16 font-medium text-slate-900 dark:text-slate-100">
              {t('confirm.loadSample')}
              <button className="btn-ghost h-10" onClick={() => { setProfile(sampleProfile()); setConfirmSample(false); }} autoFocus>{t('confirm.replace')}</button>
              <button className="btn-ghost h-10" onClick={() => setConfirmSample(false)}>{t('confirm.cancel')}</button>
            </span>
          ) : (
            <button className="ml-auto inline-flex min-h-12 items-center gap-1 underline"
              onClick={() => (profile.isSample ? setProfile(sampleProfile()) : setConfirmSample(true))}>
              <RotateCcw size={16} /> {t('footer.loadSample')}
            </button>
          )}
        </div>
        <p className="mt-4">
          <Trans i18nKey="footer.poweredBy"
            components={{ a: <a href="https://www.zero-6.com" target="_blank" rel="noreferrer" className="font-semibold text-slate-700 underline-offset-2 hover:underline dark:text-slate-300" /> }} />
        </p>
      </footer>
    </div>
  );
}

function Stat({ label, value, note, accent }: { label: string; value: string; note?: string; accent?: boolean }) {
  return (
    <div>
      <div className="text-13 font-medium muted">{label}</div>
      <div className={`kpi ${accent ? 'text-emerald-700 dark:text-emerald-400' : ''}`}>{value}</div>
      {note && <div className="text-13 muted">{note}</div>}
    </div>
  );
}
