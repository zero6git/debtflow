import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';
import type { CreditCard } from '../types';
import { dailyPeriodicRate, utilization } from '../engine/interest';
import { compareTransfer } from '../engine/transfer';
import { useLoc } from '../i18n';
import { Num } from './CardsTab';

/** When the FCAC rules below were last compared with canada.ca. Update when re-checked. */
const LAST_CHECKED = '2026-12-14';

export function LearnSection({ cards }: { cards: CreditCard[] }) {
  const { t, f } = useLoc();
  const { t: rt } = useTranslation();
  const list = (k: string) => rt(k, { returnObjects: true }) as string[];
  const live = cards.filter((c) => c.balance > 0);
  const byApr = [...live].sort((a, b) => b.apr - a.apr);
  const perDay = (c: CreditCard) => c.balance * dailyPeriodicRate(c.apr);
  const costly = [...live].sort((a, b) => perDay(b) - perDay(a))[0];
  const tight = [...cards].filter((c) => c.limit > 0).sort((a, b) => utilization(b.balance, b.limit) - utilization(a.balance, a.limit))[0];
  const lateTotal = live.reduce((a, c) => a + c.lateFee, 0);

  const [buy, setBuy] = useState(1450);
  const [fx, setFx] = useState(2.5);

  return (
    <section id="learn" className="space-y-6 scroll-mt-4">
      <div className="max-w-3xl border-t border-slate-200 pt-8 dark:border-slate-800">
        <h2 className="text-2xl font-bold sm:text-3xl">{t('learn.title')}</h2>
        <p className="mt-2 muted">{t('learn.lead')}</p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        <Lesson title={t('learn.interest.title')} bullets={list('learn.interest.b')}
          yours={costly && t('learn.interest.you', { card: costly.name, apr: f.num(costly.apr), perDay: f.money(perDay(costly), true), perMonth: f.money(perDay(costly) * 30.4) })} />
        <Lesson title={t('learn.types.title')} bullets={list('learn.types.b')}
          yours={byApr[0] && t('learn.types.you', { advance: f.money(500), card: byApr[0].name, amount: f.money(500 * dailyPeriodicRate(byApr[0].apr) * 30, true) })} />
        <Lesson title={t('learn.limit.title')} bullets={list('learn.limit.b')}
          yours={tight && tight.balance > 0 && t('learn.limit.you', { card: tight.name, pct: Math.round(utilization(tight.balance, tight.limit) * 100), left: f.money(Math.max(0, tight.limit - tight.balance)) })} />
        <Lesson title={t('learn.fees.title')} bullets={list('learn.fees.b')}
          yours={live.length > 0 && (lateTotal > 0 ? t('learn.fees.you', { total: f.money(lateTotal) }) : t('learn.fees.none'))} />
        <Lesson title={t('learn.travel.title')} bullets={list('learn.travel.b')} always
          yours={
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="block"><span className="label">{t('learn.travel.amount')}</span><Num value={buy} onChange={setBuy} unit="$" /></label>
                <label className="block"><span className="label">{t('learn.travel.fee')}</span><Num value={fx} onChange={setFx} unit="%" step={0.1} max={10} /></label>
              </div>
              <p>{t('learn.travel.result', { fee: f.money((buy * fx) / 100, true), total: f.money(buy * (1 + fx / 100), true) })}</p>
              <p>{t('learn.travel.surcharge', { fee: f.money(buy * 0.024, true) })}</p>
            </div>
          } />
      </div>

      <TransferCalc cards={live} />

      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs muted">
        <span>{t('learn.checked', { date: f.date(LAST_CHECKED) })}</span>
        <a href={t('learn.sourceUrl')} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-semibold text-emerald-700 underline dark:text-emerald-400">
          {t('learn.source')}<ExternalLink size={12} />
        </a>
      </p>
    </section>
  );
}

function Lesson({ title, bullets, yours, always }: { title: string; bullets: string[]; yours: React.ReactNode; always?: boolean }) {
  const { t } = useLoc();
  return (
    <article className="panel flex flex-col">
      <h3 className="text-lg font-bold">{title}</h3>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">{bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
      <div className="mt-auto pt-4">
        <div className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-100">
          <div className="mb-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">{t('learn.yours')}</div>
          {yours ? (typeof yours === 'string' ? <p>{yours}</p> : yours) : !always && <p className="muted">{t('learn.noCards')}</p>}
        </div>
      </div>
    </article>
  );
}

function TransferCalc({ cards }: { cards: CreditCard[] }) {
  const { t, f } = useLoc();
  const first = [...cards].sort((a, b) => b.apr - a.apr)[0];
  const [src, setSrc] = useState(first?.id ?? 'custom');
  const [v, setV] = useState(() => ({
    balance: first?.balance ?? 3000, currentApr: first?.apr ?? 22.99, feePct: 3, promoApr: 0, promoMonths: 12,
    afterApr: first?.apr ?? 22.99, monthlyPayment: suggestPayment(first?.balance ?? 3000),
  }));
  const set = (k: keyof typeof v) => (n: number) => { setV((o) => ({ ...o, [k]: n })); if (k === 'balance' || k === 'currentApr') setSrc('custom'); };
  const pick = (id: string) => {
    setSrc(id);
    const c = cards.find((x) => x.id === id);
    if (c) setV((o) => ({ ...o, balance: c.balance, currentApr: c.apr, afterApr: c.apr, monthlyPayment: suggestPayment(c.balance) }));
  };
  const r = useMemo(() => compareTransfer(v), [v]);
  const max = Math.max(r.stay.total, r.move.total, 1);
  const time = (m: number | null) => (m == null ? t('learn.transfer.never') : t('learn.transfer.time', { count: m }));

  return (
    <section className="panel">
      <h3 className="text-lg font-bold">{t('learn.transfer.title')}</h3>
      <p className="text-sm muted">{t('learn.transfer.lead')}</p>
      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <label className="col-span-2 block md:col-span-4 lg:col-span-1">
          <span className="label">{t('learn.transfer.card')}</span>
          <select className="input" value={src} onChange={(e) => pick(e.target.value)}>
            {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="custom">{t('learn.transfer.custom')}</option>
          </select>
        </label>
        <Field label={t('learn.transfer.balance')}><Num value={v.balance} onChange={set('balance')} unit="$" /></Field>
        <Field label={t('learn.transfer.currentApr')}><Num value={v.currentApr} onChange={set('currentApr')} unit="%" step={0.01} max={100} /></Field>
        <Field label={t('learn.transfer.payment')}><Num value={v.monthlyPayment} onChange={set('monthlyPayment')} unit="$" /></Field>
        <Field label={t('learn.transfer.fee')}><Num value={v.feePct} onChange={set('feePct')} unit="%" step={0.5} max={20} /></Field>
        <Field label={t('learn.transfer.promoApr')}><Num value={v.promoApr} onChange={set('promoApr')} unit="%" step={0.01} max={100} /></Field>
        <Field label={t('learn.transfer.promoMonths')}><Num value={v.promoMonths} onChange={set('promoMonths')} step={1} max={60} /></Field>
        <Field label={t('learn.transfer.afterApr')}><Num value={v.afterApr} onChange={set('afterApr')} unit="%" step={0.01} max={100} /></Field>
      </div>

      <div className="mt-5 space-y-3">
        {([['stay', r.stay, 'bg-slate-400'], ['move', r.move, 'bg-emerald-600']] as const).map(([k, p, color]) => (
          <div key={k}>
            <div className="flex flex-wrap justify-between gap-x-3 text-sm">
              <span className="font-semibold">{t(`learn.transfer.${k}`)}</span>
              <span className="tabular-nums">{t('learn.transfer.cost', { total: f.money(p.total) })} · {time(p.months)}</span>
            </div>
            <div className="mt-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800">
              <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, (p.total / max) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-1 text-sm">
        <p className={`font-semibold ${r.saving != null && r.saving > 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-800 dark:text-amber-300'}`}>
          {r.saving == null ? t('learn.transfer.neither')
            : r.saving > 0 ? t('learn.transfer.saves', { amount: f.money(r.saving) })
            : t('learn.transfer.costs', { amount: f.money(-r.saving) })}
        </p>
        {r.move.months != null && (
          <p>{r.move.leftAtPromoEnd > 0 ? t('learn.transfer.leftover', { amount: f.money(r.move.leftAtPromoEnd), rate: f.num(v.afterApr) }) : t('learn.transfer.cleared')}</p>
        )}
        <p className="muted">{t('learn.transfer.warn')}</p>
      </div>
    </section>
  );
}

/** About a year to pay off, rounded to $10. */
const suggestPayment = (balance: number) => Math.max(50, Math.round(balance / 12 / 10) * 10);

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>;
}
