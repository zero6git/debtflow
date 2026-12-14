import { useMemo } from 'react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Profile, SimResult, SimStrategy } from '../types';
import { STRATEGY_IDS } from '../strategies';
import { useLoc } from '../i18n';

type Sims = Record<SimStrategy, SimResult>;
interface Props { profile: Profile; update: (fn: (p: Profile) => Profile) => void; sims: Sims; baseSims: Sims }

export function SimulatorTab({ profile, update, sims, baseSims }: Props) {
  const { t, f } = useLoc();
  const monthLabel = (m: string) => f.date(`${m}-01`, { month: 'short', year: '2-digit' });
  const extra = profile.extraMonthly;
  const plan = sims[profile.strategy];
  const base = baseSims[profile.strategy];
  const monthsFaster = plan.months != null && base.months != null ? base.months - plan.months : null;
  const saved = Math.max(0, base.totalInterest - plan.totalInterest);
  const strategyName = t(`strategy.${profile.strategy}.label`);

  const data = useMemo(() => {
    const until = Math.max(plan.series.length, base.series.length) + 2;
    const map = new Map<string, { month: string; plan?: number; base?: number; minimum?: number }>();
    const add = (s: SimResult, key: 'plan' | 'base' | 'minimum') =>
      s.series.slice(0, until).forEach((p) => { const r = map.get(p.month) ?? { month: p.month }; r[key] = p.total; map.set(p.month, r); });
    add(plan, 'plan'); add(base, 'base'); add(sims.minimum, 'minimum');
    return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
  }, [plan, base, sims.minimum]);

  const compare: SimStrategy[] = ['minimum', ...STRATEGY_IDS];
  const maxInterest = Math.max(...compare.map((c) => sims[c].totalInterest), 1);

  return (
    <div className="space-y-6">
      <div className="panel">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold">{t('sim.title')}</h2>
            <p className="text-sm muted">{t('sim.sub', { budget: f.money(profile.cashFlow.monthlyBudget), strategy: strategyName })}</p>
          </div>
          <div className="font-display text-4xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">+{f.money(extra)}<span className="text-base font-medium muted">{t('sim.perMonth')}</span></div>
        </div>
        <input type="range" min={0} max={500} step={25} value={extra} aria-label={t('sim.sliderLabel')} aria-valuetext={f.money(extra)}
          onChange={(e) => update((p) => ({ ...p, extraMonthly: Number(e.target.value) }))}
          className="mt-4 h-11 w-full accent-emerald-600" />
        <div className="flex justify-between text-xs muted"><span>{f.money(0)}</span><span>{f.money(250)}</span><span>{f.money(500)}</span></div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Big label={t('sim.debtFree')} value={plan.debtFreeDate ? f.date(plan.debtFreeDate, { month: 'short', year: 'numeric' }) : t('sim.over40')}
            note={monthsFaster && monthsFaster > 0 ? t('sim.faster', { count: monthsFaster }) : extra ? t('sim.same') : t('sim.moveSlider')} />
          <Big label={t('sim.saved')} value={f.money(saved)} note={t('sim.savedNote', { left: f.money(plan.totalInterest), base: f.money(base.totalInterest) })} />
          <Big label={t('sim.months')} value={plan.months != null ? String(plan.months) : '—'} note={plan.lateFees ? t('sim.feesProjected', { fees: f.money(plan.lateFees) }) : t('sim.noFees')} />
        </div>
      </div>

      <div className="panel">
        <h3 className="text-lg font-bold">{t('sim.burndown')}</h3>
        <div className="mt-3 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="currentColor" strokeOpacity={0.08} vertical={false} />
              <XAxis dataKey="month" tickFormatter={monthLabel} tick={{ fontSize: 12, fill: 'currentColor' }} interval={Math.max(0, Math.ceil(data.length / 8) - 1)} />
              <YAxis tickFormatter={(v) => f.compactMoney(Number(v))} tick={{ fontSize: 12, fill: 'currentColor' }} width={56} />
              <Tooltip formatter={(v) => f.money(Number(v))} labelFormatter={(l) => monthLabel(String(l))}
                contentStyle={{ borderRadius: 8, fontSize: 13, background: 'var(--tip-bg)', borderColor: 'var(--tip-line)', color: 'inherit' }} />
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
          <h3 className="text-lg font-bold">{t('sim.stopsTitle')}</h3>
          <p className="text-xs muted">{t('sim.stopsSub', { zero: f.money(0) })}</p>
          <ul className="mt-3 space-y-2 text-sm">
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
          <h3 className="text-lg font-bold">{t('sim.compareTitle')}</h3>
          <p className="text-xs muted">{extra ? t('sim.compareSubExtra', { extra: f.money(extra) }) : t('sim.compareSub')}</p>
          <ul className="mt-3 space-y-3">
            {compare.map((id) => {
              const s = sims[id];
              const active = id === profile.strategy;
              return (
                <li key={id}>
                  <button className="w-full text-left" disabled={id === 'minimum'} onClick={() => id !== 'minimum' && update((p) => ({ ...p, strategy: id }))}>
                    <div className="flex flex-wrap justify-between gap-x-2 text-sm">
                      <span className={active ? 'font-semibold' : ''}>{t(`strategy.${id}.label`)}</span>
                      <span className="tabular-nums">{f.money(s.totalInterest)} · {s.debtFreeDate ? f.date(s.debtFreeDate, { month: 'short', year: 'numeric' }) : t('sim.years40')}</span>
                    </div>
                    <div className="mt-1 h-2.5 rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className={`h-full rounded-full ${id === 'minimum' ? 'bg-amber-400' : active ? 'bg-emerald-600' : 'bg-slate-400'}`} style={{ width: `${(s.totalInterest / maxInterest) * 100}%` }} />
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
      <div className="text-xs font-medium muted">{label}</div>
      <div className="kpi">{value}</div>
      <div className="text-xs text-emerald-700 dark:text-emerald-400">{note}</div>
    </div>
  );
}
