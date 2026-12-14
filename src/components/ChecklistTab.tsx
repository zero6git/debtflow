import { Check } from 'lucide-react';
import type { Profile, SimResult } from '../types';
import { buildChecklist } from '../engine/plan';
import { useLoc } from '../i18n';

interface Props { profile: Profile; update: (fn: (p: Profile) => Profile) => void; plan: SimResult; today: string }

const GROUPS = ['urgent', 'do', 'later'] as const;

export function ChecklistTab({ profile, update, plan, today }: Props) {
  const L = useLoc();
  const { t } = L;
  const items = buildChecklist(profile, plan, today, L);
  const done = profile.checklistDone;
  const count = items.filter((i) => done[i.id]).length;
  const toggle = (id: string) => update((p) => ({ ...p, checklistDone: { ...p.checklistDone, [id]: !p.checklistDone[id] } }));

  if (!items.length) return <p className="muted">{t('checklist.empty')}</p>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-xl font-bold">{t('checklist.title')}</h2>
        <span className="text-sm muted">{t('checklist.progress', { done: count, total: items.length })}</span>
      </div>
      <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800">
        <div className="h-full rounded-full bg-emerald-600 transition-all" style={{ width: `${(count / items.length) * 100}%` }} />
      </div>
      {GROUPS.map((g) => {
        const list = items.filter((i) => i.tone === g);
        if (!list.length) return null;
        return (
          <section key={g}>
            <h3 className={`mb-2 text-sm font-semibold ${g === 'urgent' ? 'text-amber-700 dark:text-amber-400' : 'muted'}`}>{t(`checklist.group.${g}`)}</h3>
            <ul className="space-y-2">
              {list.map((i) => (
                <li key={i.id}>
                  <button onClick={() => toggle(i.id)} aria-pressed={!!done[i.id]}
                    className={`panel flex w-full items-start gap-3 text-left transition hover:border-emerald-400 ${done[i.id] ? 'opacity-60' : ''} ${g === 'urgent' && !done[i.id] ? 'border-amber-300 dark:border-amber-800' : ''}`}>
                    <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 ${done[i.id] ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 dark:border-slate-600'}`}>
                      {done[i.id] && <Check size={14} strokeWidth={3} />}
                    </span>
                    <span>
                      <span className={`block font-semibold ${done[i.id] ? 'line-through' : ''}`}>{i.title}</span>
                      <span className="block text-sm muted">{i.detail}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
