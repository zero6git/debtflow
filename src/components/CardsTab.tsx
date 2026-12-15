import { useEffect, useState } from 'react';
import { Trans } from 'react-i18next';
import { AlertTriangle, ArrowRight, CalendarClock, Copy, Plus, Trash2 } from 'lucide-react';
import type { CreditCard, PayFrequency, Profile, SimResult } from '../types';
import { blankCard } from '../sample';
import { estimateMinimum, monthlyInterestCost, utilBand, utilization } from '../engine/interest';
import { deficitCheck, hardshipScript } from '../engine/plan';
import { useLoc } from '../i18n';
import { diffDays, nextAfter, todayISO, parseISO, dayInMonth } from '../engine/dates';

interface Props { profile: Profile; update: (fn: (p: Profile) => Profile) => void; plan: SimResult; goCalendar: () => void }
const FREQS: PayFrequency[] = ['weekly', 'biweekly', 'semimonthly', 'monthly'];

export function CardsTab({ profile, update, plan, goCalendar }: Props) {
  const { t, f } = useLoc();
  const { cards, cashFlow } = profile;
  const extra = profile.extraMonthly;
  const def = deficitCheck(cards, cashFlow, extra);
  const setCard = (id: string, patch: Partial<CreditCard>) =>
    update((p) => ({ ...p, cards: p.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const setCash = (patch: Partial<Profile['cashFlow']>) => update((p) => ({ ...p, cashFlow: { ...p.cashFlow, ...patch } }));
  const totalLimit = cards.reduce((a, c) => a + c.limit, 0);
  const totalBal = cards.reduce((a, c) => a + c.balance, 0);

  return (
    <div className="space-y-6">
      {def.shortfall > 0 && <DeficitBanner cards={cards} shortfall={def.shortfall} perWeek={def.perWeek} total={def.totalMinimums} />}
      {def.shortfall === 0 && plan.lateEvents.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          <CalendarClock className="mt-0.5 shrink-0 text-amber-600" size={20} />
          <div className="text-sm">
            <p className="font-semibold">{t('cards.timing', { count: plan.lateEvents.length, fees: f.money(plan.lateFees) })}</p>
            <p className="mt-1">{t('cards.timingFix')}</p>
            <button className="mt-1 inline-flex min-h-11 items-center gap-1 font-semibold underline" onClick={goCalendar}>{t('cards.seeCalendar')}<ArrowRight size={14} /></button>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold">{t('cards.title')}</h2>
              <p className="text-sm muted">{t('cards.summary', { pct: Math.round(utilization(totalBal, totalLimit) * 100), count: cards.length })}</p>
            </div>
            <button className="btn" onClick={() => update((p) => ({ ...p, cards: [...p.cards, blankCard()] }))}><Plus size={16} />{t('cards.add')}</button>
          </div>
          {cards.map((c, i) => (
            <CardEditor key={c.id} card={c} index={i} payoff={plan.payoffDates[c.id]} onChange={(patch) => setCard(c.id, patch)}
              onRemove={() => update((p) => ({ ...p, cards: p.cards.filter((x) => x.id !== c.id) }))} />
          ))}
        </div>

        <aside className="space-y-4">
          <div className="panel lg:sticky lg:top-4">
            <h2 className="text-lg font-bold">{t('cash.title')}</h2>
            <div className="mt-3 space-y-3">
              <Field label={t('cash.budget')}>
                <Num value={cashFlow.monthlyBudget} onChange={(v) => setCash({ monthlyBudget: v })} unit="$" />
              </Field>
              <Field label={t('cash.schedule')}>
                <select className="input" value={cashFlow.frequency} onChange={(e) => setCash({ frequency: e.target.value as PayFrequency })}>
                  {FREQS.map((q) => <option key={q} value={q}>{t(`cash.${q}`)}</option>)}
                </select>
              </Field>
              <Field label={t('cash.nextPayday')}>
                <input type="date" className="input" value={cashFlow.nextPayday} onChange={(e) => e.target.value && setCash({ nextPayday: e.target.value })} />
              </Field>
            </div>
            <dl className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm dark:border-slate-800">
              {extra > 0 && <Row k={t('cash.extra')} v={`+${f.money(extra)}`} />}
              {extra > 0 && <Row k={t('cash.total')} v={f.money(def.budget)} />}
              <Row k={t('cash.minimums')} v={f.money(def.totalMinimums, true)} />
              <Row k={t('cash.leftover')} v={f.money(Math.max(0, def.budget - def.totalMinimums), true)} strong={def.shortfall === 0} />
              <Row k={t('cash.interestNow')} v={f.money(cards.reduce((a, c) => a + monthlyInterestCost(c), 0), true)} />
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}

/** Days from a statement closing to its due date (checked on this month's close). */
const dueGap = (c: CreditCard) => {
  const t0 = parseISO(todayISO());
  const close = dayInMonth(t0.getFullYear(), t0.getMonth(), c.closingDay);
  return diffDays(close, nextAfter(close, c.dueDay));
};

function CardEditor({ card, index, payoff, onChange, onRemove }: { card: CreditCard; index: number; payoff: string | null | undefined; onChange: (p: Partial<CreditCard>) => void; onRemove: () => void }) {
  const { t, f } = useLoc();
  const u = utilization(card.balance, card.limit);
  const band = utilBand(u);
  const color = band === 'good' ? 'bg-emerald-500' : band === 'watch' ? 'bg-amber-400' : 'bg-rose-400';
  const rule = card.minRule;
  // Two-step delete: the first click arms the button, the second removes the card.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);
  return (
    <div className="panel">
      <div className="flex items-start gap-3">
        <input aria-label={t('cards.name')} className="input h-11 flex-1 font-semibold" value={card.name} onChange={(e) => onChange({ name: e.target.value })}
          placeholder={t('cards.unnamed', { n: index + 1 })}
          onBlur={(e) => { if (!e.target.value.trim()) onChange({ name: t('cards.unnamed', { n: index + 1 }) }); }} />
        {armed ? (
          <button className="btn-ghost border-amber-400 px-3 text-amber-800 dark:text-amber-300" onClick={onRemove} onBlur={() => setArmed(false)} autoFocus>
            <Trash2 size={16} />{t('confirm.remove')}
          </button>
        ) : (
          <button aria-label={t('cards.remove', { name: card.name })} title={t('cards.remove', { name: card.name })} className="btn-ghost w-11 px-0" onClick={() => setArmed(true)}><Trash2 size={16} /></button>
        )}
      </div>

      <div className="mt-3">
        <div className="flex justify-between gap-2 text-xs">
          <span className="muted">{t('cards.utilization')}</span>
          {card.limit > 0
            ? <span className="font-semibold tabular-nums">{t('cards.ofLimit', { pct: Math.round(u * 100), limit: f.money(card.limit) })}</span>
            : card.balance > 0 && <span className="font-semibold text-amber-700 dark:text-amber-400">{t('cards.noLimit')}</span>}
        </div>
        <div className="relative mt-1 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(100, u * 100)}%` }} />
          <div className="absolute inset-y-0 left-[30%] w-px bg-slate-500/60" title={t('cards.line30')} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label={t('cards.balance')}><Num value={card.balance} onChange={(v) => onChange({ balance: v })} unit="$" /></Field>
        <Field label={t('cards.limit')}><Num value={card.limit} onChange={(v) => onChange({ limit: v })} unit="$" /></Field>
        <Field label={t('cards.apr')}><Num value={card.apr} onChange={(v) => onChange({ apr: v })} unit="%" step={0.01} max={100} /></Field>
        <Field label={t('cards.lateFee')}><Num value={card.lateFee} onChange={(v) => onChange({ lateFee: v })} unit="$" /></Field>
        <Field label={t('cards.closes')}><Num value={card.closingDay} onChange={(v) => onChange({ closingDay: clampDay(v) })} min={1} max={31} /></Field>
        <Field label={t('cards.due')}><Num value={card.dueDay} onChange={(v) => onChange({ dueDay: clampDay(v) })} min={1} max={31} /></Field>
        <Field label={t('cards.minFloor')}><Num value={rule.floor} onChange={(v) => onChange({ minRule: { ...rule, floor: v } })} unit="$" /></Field>
        <Field label={t('cards.minPct')}><Num value={rule.percentOfBalance} onChange={(v) => onChange({ minRule: { ...rule, percentOfBalance: v } })} unit="%" step={0.5} max={100} /></Field>
      </div>
      {dueGap(card) < 21 && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />{t('cards.dueGap', { days: dueGap(card) })}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          <input type="checkbox" className="h-5 w-5 accent-emerald-600" checked={rule.includeInterest} onChange={(e) => onChange({ minRule: { ...rule, includeInterest: e.target.checked } })} />
          {t('cards.minInterest')}
        </label>
        <span className="muted">
          <Trans i18nKey="cards.minApprox" values={{ amount: f.money(estimateMinimum(card), true), interest: f.money(monthlyInterestCost(card), true) }}
            components={{ b: <b className="text-slate-900 dark:text-slate-100" /> }} />
          {payoff && card.balance > 0 && (
            <Trans i18nKey="cards.interestStops" values={{ date: f.date(payoff, { month: 'short', year: 'numeric' }) }}
              components={{ g: <b className="text-emerald-700 dark:text-emerald-400" /> }} />
          )}
        </span>
      </div>
    </div>
  );
}

function DeficitBanner({ cards, shortfall, perWeek, total }: { cards: CreditCard[]; shortfall: number; perWeek: number; total: number }) {
  const L = useLoc();
  const { t, f } = L;
  const [copied, setCopied] = useState(false);
  // the highest-rate card that still has a balance: no point calling about a paid-off one
  const hi = cards.filter((c) => c.balance > 0).sort((a, b) => b.apr - a.apr)[0];
  const script = hi ? hardshipScript(hi, shortfall, L) : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(script); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setCopied(false); }
  };
  const b = { b: <b /> };
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-1 shrink-0 text-amber-600" size={22} />
        <div className="space-y-3">
          <h2 className="text-xl font-bold">{t('deficit.title', { amount: f.money(shortfall, true) })}</h2>
          <p className="text-sm">{t('deficit.intro', { total: f.money(total, true) })}</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li><Trans i18nKey="deficit.step1" values={{ perWeek: f.money(perWeek) }} components={b} /></li>
            <li><Trans i18nKey="deficit.step2" values={{ card: hi?.name ?? t('deficit.step2Fallback') }} components={b} /></li>
            <li><Trans i18nKey="deficit.step3" components={b} /></li>
            <li>{t('deficit.step4')}</li>
          </ol>
          {hi && (
            <div className="rounded-lg bg-white/70 p-3 text-sm dark:bg-slate-900/60">
              <p>{script}</p>
              <button className="btn-ghost mt-2 h-10" onClick={copy}><Copy size={14} />{copied ? t('deficit.copied') : t('deficit.copy')}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const clampDay = (v: number) => Math.max(1, Math.min(31, Math.round(v) || 1));

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="label">{label}</span>{children}</label>;
}

/**
 * Number field that can be emptied while typing (it commits only valid numbers).
 * The unit sits on the side each language puts it: "$ 900" in English, "900 $" in French; "%" trails in both.
 */
export function Num({ value, onChange, unit, step = 1, min = 0, max }: { value: number; onChange: (v: number) => void; unit?: '$' | '%'; step?: number; min?: number; max?: number }) {
  const { lng } = useLoc();
  const [draft, setDraft] = useState<string | null>(null);
  const lead = unit === '$' && lng === 'en';
  const trail = unit === '%' || (unit === '$' && lng === 'fr');
  const commit = (text: string) => {
    const v = parseFloat(text.replace(',', '.'));
    if (Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min, v)));
  };
  return (
    <div className="relative">
      {lead && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm muted">{unit}</span>}
      <input type="number" inputMode="decimal" className={`input ${lead ? 'pl-6' : ''} ${trail ? 'pr-7' : ''}`}
        value={draft ?? (Number.isFinite(value) ? String(value) : '0')} step={step} min={min} max={max}
        onChange={(e) => { setDraft(e.target.value); commit(e.target.value); }}
        onBlur={() => { if (draft !== null && !Number.isFinite(parseFloat(draft))) onChange(min); setDraft(null); }} />
      {trail && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm muted">{unit}</span>}
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="muted">{k}</dt>
      <dd className={`shrink-0 font-semibold tabular-nums ${strong ? 'text-emerald-700 dark:text-emerald-400' : ''}`}>{v}</dd>
    </div>
  );
}
