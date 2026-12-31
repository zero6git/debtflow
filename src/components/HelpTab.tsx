import { ArrowDown, ArrowRight, Wallet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { STRATEGY_IDS } from '../strategies';
import type { CreditCard, Strategy } from '../types';
import { LearnSection } from './LearnSection';
import { useLoc } from '../i18n';

type TabId = 'cards' | 'calendar' | 'simulator' | 'checklist';
interface Props { go: (tab: TabId) => void; strategy: Strategy; setStrategy: (s: Strategy) => void; cards: CreditCard[] }

/** Which tab each quick-start step points to (null = no button). */
const STEP_TARGETS: (TabId | null)[] = [null, 'cards', 'cards', null, 'calendar'];

export function HelpTab({ go, strategy, setStrategy, cards }: Props) {
  const { t, f } = useLoc();
  const { t: rt } = useTranslation(); // returnObjects for the lists
  const steps = rt('help.quick.steps', { returnObjects: true }) as string[];
  const fields = rt('help.fields.items', { returnObjects: true }) as { k: string; v: string }[];
  const assume = rt('help.assume.items', { returnObjects: true, zero: f.money(0) }) as string[];
  const privacy = rt('help.privacy.items', { returnObjects: true }) as string[];
  const Go = ({ tab }: { tab: TabId }) => (
    <button className="mt-1 inline-flex min-h-12 items-center gap-1 text-left text-16 font-semibold text-emerald-700 hover:underline dark:text-emerald-400" onClick={() => go(tab)}>
      {t('help.goto', { tab: t(`tabs.${tab}`) })}<ArrowRight size={16} />
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="max-w-3xl">
        <h2 className="text-20 font-bold">{t('help.title')}</h2>
        <p className="mt-2 muted">{t('help.lead')}</p>
        <button className="mt-2 inline-flex min-h-12 items-center gap-1 text-16 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
          onClick={() => document.getElementById('learn')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
          {t('learn.jump')}<ArrowDown size={16} />
        </button>
      </div>

      <section className="panel">
        <h3 className="text-20 font-bold">{t('help.quick.title')}</h3>
        <ol className="mt-4 grid gap-4 md:grid-cols-5">
          {steps.map((s, i) => (
            <li key={i} className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-100 font-display font-bold text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100">{i + 1}</span>
              <p className="mt-2 text-16">{s}</p>
              {STEP_TARGETS[i] && <Go tab={STEP_TARGETS[i]!} />}
            </li>
          ))}
        </ol>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="panel">
          <h3 className="text-20 font-bold">{t('help.fields.title')}</h3>
          <p className="text-13 muted">{t('help.fields.sub')}</p>
          <dl className="mt-4 divide-y divide-slate-100 text-16 dark:divide-slate-800">
            {fields.map((x) => (
              <div key={x.k} className="grid gap-1 py-2 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
                <dt className="font-semibold">{x.k}</dt>
                <dd className="muted">{x.v}</dd>
              </div>
            ))}
          </dl>
          <Go tab="cards" />
        </section>

        <section className="panel">
          <h3 className="text-20 font-bold">{t('help.strategies.title')}</h3>
          <ul className="mt-4 space-y-2">
            {STRATEGY_IDS.map((id) => (
              <li key={id}>
                <button onClick={() => setStrategy(id)} aria-pressed={strategy === id}
                  className={`w-full rounded-xl border p-4 text-left transition ${strategy === id ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950' : 'border-slate-200 hover:border-emerald-400 dark:border-slate-800'}`}>
                  <span className="block font-semibold">{t(`strategy.${id}.label`)}</span>
                  <span className="block text-13 muted">{t(`help.strategies.${id}`)}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-13 muted">{t('help.strategies.note')}</p>
        </section>

        <section className="panel">
          <h3 className="text-20 font-bold">{t('help.calendar.title')}</h3>
          <dl className="mt-4 space-y-4 text-16">
            <Legend chip={<span className="flex items-center gap-1 rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400"><Wallet size={16} />{t('calendar.payday')}</span>} text={t('help.calendar.payday')} />
            <Legend chip={<span className="flex items-center gap-1 rounded bg-amber-100 px-2 py-1 text-amber-900 dark:bg-amber-900 dark:text-amber-100"><i className="h-2 w-2 rounded-full bg-sky-500" />{t('calendar.due', { amount: f.money(44) })}</span>} text={t('help.calendar.due')} />
            <Legend chip={<span className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400"><i className="h-2 w-2 rounded-full bg-violet-500" />+{f.money(253)}</span>} text={t('help.calendar.extra')} />
            <Legend chip={<span className="flex items-center gap-1 muted"><i className="h-2 w-2 rounded-full bg-teal-500" />{t('calendar.closes')}</span>} text={t('help.calendar.closes')} />
          </dl>
          <p className="mt-4 text-13 muted">{t('help.calendar.note')}</p>
          <Go tab="calendar" />
        </section>

        <section className="panel space-y-4">
          <div>
            <h3 className="text-20 font-bold">{t('help.sim.title')}</h3>
            <p className="mt-1 text-16">{t('help.sim.body', { min: f.money(0), max: f.money(500) })}</p>
            <Go tab="simulator" />
          </div>
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100">
            <h3 className="font-bold">{t('help.short.title')}</h3>
            <p className="mt-1 text-16">{t('help.short.body')}</p>
          </div>
        </section>

        <section className="panel">
          <h3 className="text-20 font-bold">{t('help.assume.title')}</h3>
          <ul className="mt-4 list-disc space-y-2 pl-6 text-16">{assume.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </section>

        <section className="panel">
          <h3 className="text-20 font-bold">{t('help.privacy.title')}</h3>
          <ul className="mt-4 list-disc space-y-2 pl-6 text-16">{privacy.map((s, i) => <li key={i}>{s}</li>)}</ul>
        </section>
      </div>

      <LearnSection cards={cards} />
    </div>
  );
}

function Legend({ chip, text }: { chip: React.ReactNode; text: string }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-start sm:gap-4">
      <dt className="flex">{chip}</dt>
      <dd className="muted">{text}</dd>
    </div>
  );
}
