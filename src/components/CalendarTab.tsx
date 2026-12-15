import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Wallet } from 'lucide-react';
import type { Profile, SimResult } from '../types';
import { buildMonth } from '../engine/plan';
import { parseISO } from '../engine/dates';
import { useLoc } from '../i18n';

const PALETTE = ['bg-sky-500', 'bg-violet-500', 'bg-teal-500', 'bg-orange-400', 'bg-pink-500', 'bg-lime-500', 'bg-indigo-600', 'bg-rose-700', 'bg-cyan-800', 'bg-yellow-500'];

export function CalendarTab({ profile, plan, today }: { profile: Profile; plan: SimResult; today: string }) {
  const L = useLoc();
  const { t, f, lng } = L;
  const [month, setMonth] = useState(today.slice(0, 7));
  // L changes identity every render; the language (lng) is what matters.
  const { cells, actions, paydayCount } = useMemo(() => buildMonth(month, profile.cards, plan, L), [month, profile.cards, plan, lng]);
  const dot = (id: string) => PALETTE[Math.max(0, profile.cards.findIndex((c) => c.id === id)) % PALETTE.length];
  const shift = (n: number) => {
    const d = parseISO(`${month}-01`);
    d.setMonth(d.getMonth() + n);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  const monthTotal = actions.filter((x) => x.kind !== 'late').reduce((a, x) => a + x.amount, 0);
  const debtFreeBefore = plan.debtFreeDate && month > plan.debtFreeDate.slice(0, 7);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-ghost w-11 px-0" aria-label={t('calendar.prev')} title={t('calendar.prev')} onClick={() => shift(-1)}><ChevronLeft size={18} /></button>
        <h2 className="min-w-[10ch] text-xl font-bold">{f.monthTitle(`${month}-01`)}</h2>
        <button className="btn-ghost w-11 px-0" aria-label={t('calendar.next')} title={t('calendar.next')} onClick={() => shift(1)}><ChevronRight size={18} /></button>
        <span className="text-sm muted">{t('calendar.summary', { count: paydayCount, amount: f.money(monthTotal, true) })}</span>
        <div className="ml-auto flex flex-wrap gap-3 text-xs">
          {profile.cards.map((c) => <span key={c.id} className="flex items-center gap-1.5"><i className={`h-2.5 w-2.5 rounded-full ${dot(c.id)}`} />{c.name}</span>)}
        </div>
      </div>

      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white md:block dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-7 border-b border-slate-200 text-xs font-medium muted dark:border-slate-800">
          {f.weekdays().map((d) => <div key={d} className="px-2 py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((c) => (
            <div key={c.iso} className={`min-h-[112px] border-b border-r border-slate-100 p-1.5 text-xs dark:border-slate-800 ${c.inMonth ? '' : 'bg-slate-50 opacity-50 dark:bg-slate-950'} ${c.payday ? 'bg-emerald-50 dark:bg-emerald-950/30' : ''}`}>
              <div className="flex items-center justify-between gap-1">
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full tabular-nums ${c.iso === today ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : ''}`}>{parseISO(c.iso).getDate()}</span>
                {c.payday && <span className="flex min-w-0 items-center gap-1 truncate font-semibold text-emerald-700 dark:text-emerald-400"><Wallet size={12} className="shrink-0" />{t('calendar.payday')}</span>}
              </div>
              {c.dues.map((d) => (
                <div key={d.card.id} className="mt-1 flex items-center gap-1 rounded bg-amber-100 px-1 py-0.5 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">
                  <i className={`h-2 w-2 shrink-0 rounded-full ${dot(d.card.id)}`} /><span className="truncate">{t('calendar.due', { amount: f.money(d.minimum) })}</span>
                </div>
              ))}
              {c.lates.map((l) => (
                <div key={`late-${l.card.id}`} title={t('calendar.lateTitle', { card: l.card.name })}
                  className="mt-1 flex items-center gap-1 rounded border border-amber-400 px-1 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
                  <i className={`h-2 w-2 shrink-0 rounded-full ${dot(l.card.id)}`} /><span className="truncate">{t('calendar.late', { fee: f.money(l.fee) })}</span>
                </div>
              ))}
              {c.actions.map((a, i) => (
                <div key={i} className="mt-1 flex items-center gap-1" title={a.text}>
                  <i className={`h-2 w-2 shrink-0 rounded-full ${dot(a.card.id)}`} />
                  <span className={`truncate tabular-nums ${a.kind === 'extra' ? 'font-semibold text-emerald-700 dark:text-emerald-400' : ''}`}>{a.kind === 'extra' ? '+' : ''}{f.money(a.amount)}</span>
                </div>
              ))}
              {c.closes.map((x) => (
                <div key={x.id} className="mt-1 flex items-center gap-1 muted" title={t('calendar.closesTitle', { card: x.name })}>
                  <i className={`h-2 w-2 shrink-0 rounded-full ${dot(x.id)}`} /><span className="truncate">{t('calendar.closes')}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <h3 className="text-lg font-bold">{t('calendar.listTitle')}</h3>
        {actions.length === 0 ? (
          <p className="mt-2 text-sm muted">{debtFreeBefore ? t('calendar.noneDebtFree') : t('calendar.none')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {actions.map((a, i) => (
              <li key={i} className={`flex items-start gap-3 py-2.5 text-sm ${a.kind === 'late' ? 'rounded-lg bg-amber-50 px-2 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200' : ''}`}>
                <span className="w-16 shrink-0 font-semibold tabular-nums">{f.date(a.iso, { month: 'short', day: 'numeric' })}</span>
                <i className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dot(a.card.id)}`} />
                <span className={a.kind === 'extra' ? 'text-emerald-800 dark:text-emerald-300' : ''}>{a.text}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs muted">{t('calendar.footnote')}</p>
      </div>
    </div>
  );
}
