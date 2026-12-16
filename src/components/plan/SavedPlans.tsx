import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlanStore } from '../../store/planStore';
import { isComplete } from '../../lib/plans';

/** Save the current task and settings to localStorage; load or delete saved plans. */
export function SavedPlans() {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const saved = usePlanStore((s) => s.saved);
  const storageOk = usePlanStore((s) => s.storageOk);
  const savePlan = usePlanStore((s) => s.savePlan);
  const loadPlan = usePlanStore((s) => s.loadPlan);
  const deletePlan = usePlanStore((s) => s.deletePlan);
  const complete = usePlanStore((s) => isComplete(s));

  return (
    <div className="space-y-2 border-t border-slate-800 pt-3" data-testid="saved-plans">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          savePlan(name);
          setName('');
        }}
      >
        <input
          aria-label={t('plan.saveName')}
          placeholder={t('plan.saveName')}
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          className="min-h-12 min-w-0 flex-1 rounded-xl bg-slate-800 px-3 text-base"
        />
        <button
          type="submit"
          disabled={!complete}
          className="min-h-12 rounded-xl bg-slate-700 px-3 font-semibold disabled:opacity-40"
        >
          {t('plan.save')}
        </button>
      </form>
      {!storageOk && (
        <p role="alert" className="text-sm text-red-300">
          {t('plan.storageError')}
        </p>
      )}
      <h2 className="text-sm font-semibold text-slate-300">{t('plan.saved')}</h2>
      {saved.length === 0 ? (
        <p className="text-sm text-slate-400">{t('plan.noSaved')}</p>
      ) : (
        <ul className="space-y-2">
          {saved.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-xl bg-slate-800/70 p-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="block text-xs text-slate-400">
                  {t(`plan.mode.${p.mode}`)}
                  {p.date && p.hour !== undefined
                    ? ` · ${t('plan.savedFor', { date: p.date, hour: String(p.hour).padStart(2, '0') })}`
                    : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => loadPlan(p.id)}
                className="min-h-11 rounded-lg bg-slate-700 px-3 text-sm font-semibold"
              >
                {t('plan.load')}
              </button>
              <button
                type="button"
                onClick={() => deletePlan(p.id)}
                aria-label={`${t('plan.delete')} ${p.name}`}
                className="min-h-11 rounded-lg bg-slate-700 px-3 text-sm"
              >
                {t('plan.delete')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
