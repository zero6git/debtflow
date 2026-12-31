import { useMemo } from 'react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Profile, SimResult, SimStrategy } from '../types';
import { STRATEGY_IDS } from '../strategies';
import { planCost } from '../engine/interest';
import { useLoc } from '../i18n';

type Sims = Record<SimStrategy, SimResult>;
interface Props { profile: Profile; update: (fn: (p: Profile) => Profile) => void; sims: Sims; baseSims: Sims }

export function SimulatorTab({ profile, update, sims, baseSims }: Props) {
  const { t, f } = useLoc();
  const monthLabel = (m: string) => (m === 'today' ? t('sim.today') : f.date(`${m}-01`, { month: 'short', year: '2-digit' }));
  const extra = profile.extraMonthly;
  const plan = sims[profile.strategy];
  const base = baseSims[profile.strategy];
  const monthsFaster = plan.months != null && base.months != null ? base.months - plan.months : null;
  // A baseline that never pays off has no meaningful total (40 years of compounding): don't subtract from it.
  const saved = base.capped || plan.capped ? null : Math.max(0, planCost(base) - planCost(plan));
  const strategyName = t(`strategy.${profile.strategy}.label`);
  const totalNow = profile.cards.reduce((a, c) => a + c.balance, 0);
  const debtFreeNote = !plan.capped && base.capped ? t('sim.insteadOfNever')
    : monthsFaster && monthsFaster > 0 ? t('sim.faster', { count: monthsFaster })
    : extra ? t('sim.same') : t('sim.moveSlider');
  const savedNote = plan.capped ? t(extra ? 'sim.bothNever' : 'sim.planNever') : base.capped ? t('sim.baseNever')
    : t('sim.savedNote', { left: f.money(planCost(plan)), base: f.money(planCost(base)) });

  const data = useMemo(() => {
    // Show the user's plan to zero plus a little runway. A baseline that never ends would otherwise stretch the chart to
    // 40 years and $ millions, flattening the plan line; if nothing ends, show 10 years.
    const until = !plan.capped ? plan.series.length + 6 : !base.capped ? base.series.length + 2 : 121;
    const map = new Map<string, { month: string; plan?: number; base?: number; minimum?: number }>();
    // series[0] is today; the rest are month-ends (and the payoff day). Today gets its own point.
    const add = (s: SimResult, key: 'plan' | 'base' | 'minimum') =>
      s.series.slice(1, until).forEach((p) => { const r = map.get(p.month) ?? { month: p.month }; r[key] = p.total; map.set(p.month, r); });
    add(plan, 'plan'); add(base, 'base'); add(sims.minimum, 'minimum');
    const rows = [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
    return [{ month: 'today', plan: totalNow, base: totalNow, minimum: totalNow }, ...rows];
  }, [plan, base, sims.minimum, totalNow]);

  const compare: SimStrategy[] = ['minimum', ...STRATEGY_IDS];
  const finite = compare.filter((c) => !sims[c].capped).map((c) => planCost(sims[c]));
  const maxCost = Math.max(...finite, 1);
  const costText = (s: SimResult) =>
    s.capped ? t('sim.neverShort')
    : s.lateFees > 0 ? t('sim.withFees', { cost: f.money(planCost(s)), fees: f.money(s.lateFees) })
    : f.money(planCost(s));

  if (totalNow <= 0) return <p className="panel muted">{t('sim.empty')}</p>;

  return (
    <div className="space-y-6">
      <div className="panel">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-20 font-bold">{t('sim.title')}</h2>
            <p className="text-13 muted">{t('sim.sub', { budget: f.money(profile.cashFlow.monthlyBudget), strategy: strategyName })}</p>
          </div>
          <div className="font-display text-20 font-bold tabular-nums text-emerald-700 dark:text-emerald-400">+{f.money(extra)}<span className="text-16 font-medium muted">{t('sim.perMonth')}</span></div>
        </div>
        <input type="range" min={0} max={500} step={25} value={extra} aria-label={t('sim.sliderLabel')} aria-valuetext={f.money(extra)}
          onChange={(e) => update((p) => ({ ...p, extraMonthly: Number(e.target.value) }))}
          className="mt-4 h-12 w-full accent-emerald-600" />
        <div className="flex justify-between text-13 muted"><span>{f.money(0)}</span><span>{f.money(250)}</span><span>{f.money(500)}</span></div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Big label={t('sim.debtFree')} value={plan.debtFreeDate ? f.date(plan.debtFreeDate, { month: 'short', year: 'numeric' }) : t('sim.over40')}
            note={debtFreeNote} />
          <Big label={t('sim.saved')} value={saved == null ? '—' : f.money(saved)} note={savedNote} />
          <Big label={t('sim.months')} value={plan.months != null ? String(plan.months) : '—'} note={plan.lateFees ? t('sim.feesProjected', { fees: f.money(plan.lateFees) }) : t('sim.noFees')} />
        </div>
      </div>

      <div className="panel">
        <h3 className="text-20 font-bold">{t('sim.burndown')}</h3>
        <div className="mt-4 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="currentColor" strokeOpacity={0.08} vertical={false} />
              <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fontSize: 13, fill: 'currentColor' }} interval={Math.max(0, Math.ceil(data.length / 8) - 1)} />
              <YAxis tickFormatter={(v) => f.compactMoney(Number(v))} tick={{ fontSize: 13, fill: 'currentColor' }} width={56} />
              <Tooltip formatter={(v) => f.money(Number(v))} labelFormatter={(l) => monthLabel(String(l))}
                contentStyle={{ borderRadius: 8, fontSize: 13, padding: 8, background: 'var(--tip-bg)', borderColor: 'var(--tip-line)', color: 'inherit' }} />
              <Legend wrapperStyle={{ fontSize: 13 }} />
              <Area type="monotone" dataKey="plan" name={t('sim.seriesPlan', { amount: f.money(extra) })} stroke="#059669" fill="#10b981" fillOpacity={0.18} strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="base" name={t('sim.seriesBase')} stroke="#64748b" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="minimum" name={t('sim.seriesMin')} stroke="#d97706" strokeDasharray="5 4" strokeWidth={2} dot={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="panel">
          <h3 className="text-20 font-bold">{t('sim.stopsTitle')}</h3>
          <p className="text-13 muted">{t('sim.stopsSub', { zero: f.money(0) })}</p>
          <ul className="mt-4 space-y-2 text-16">
            {profile.cards.map((c) => {
              const d = plan.payoffDates[c.id];
              return (
                <li key={c.id} className="flex justify-between gap-2">
                  <span>{c.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">{d ? f.date(d) : t('sim.notWithin')}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="panel">
          <h3 className="text-20 font-bold">{t('sim.compareTitle')}</h3>
          <p className="text-13 muted">{extra ? t('sim.compareSubExtra', { extra: f.money(extra) }) : t('sim.compareSub')}</p>
          <ul className="mt-4 space-y-4">
            {compare.map((id) => {
              const s = sims[id];
              const active = id === profile.strategy;
              return (
                <li key={id}>
                  <button className="w-full text-left" disabled={id === 'minimum'} onClick={() => id !== 'minimum' && update((p) => ({ ...p, strategy: id }))}>
                    <div className="flex flex-wrap justify-between gap-x-2 text-16">
                      <span className={active ? 'font-semibold' : ''}>{t(`strategy.${id}.label`)}</span>
                      <span className="tabular-nums">{costText(s)}{s.debtFreeDate && <> · {f.date(s.debtFreeDate, { month: 'short', year: 'numeric' })}</>}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className={`h-full rounded-full ${id === 'minimum' ? 'bg-amber-400' : active ? 'bg-emerald-600' : 'bg-slate-400'}`} style={{ width: s.capped ? '100%' : `${(planCost(s) / maxCost) * 100}%` }} />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}

function Big({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
      <div className="text-13 font-medium muted">{label}</div>
      <div className="kpi">{value}</div>
      <div className="text-13 text-emerald-700 dark:text-emerald-400">{note}</div>
    </div>
  );
}
