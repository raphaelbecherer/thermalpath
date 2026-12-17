import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlanStore } from '../../store/planStore';
import { isComplete } from '../../lib/plans';
import { IconSave, IconTrash } from '../ui/icons';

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
    <div className="space-y-3 border-t border-border pt-5" data-testid="saved-plans">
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
          className="field min-w-0 flex-1 text-base"
        />
        <button type="submit" disabled={!complete} className="btn btn-secondary">
          <IconSave size={20} />
          {t('plan.save')}
        </button>
      </form>
      {!storageOk && (
        <p role="alert" className="text-sm text-danger">
          {t('plan.storageError')}
        </p>
      )}
      <h2 className="eyebrow">{t('plan.saved')}</h2>
      {saved.length === 0 ? (
        <p className="rounded-card border border-dashed border-border-strong px-4 py-5 text-center text-sm text-muted">
          {t('plan.noSaved')}
        </p>
      ) : (
        <ul className="space-y-2">
          {saved.map((p) => (
            <li key={p.id} className="card flex items-center gap-2 py-2 pr-2 pl-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{p.name}</span>
                <span className="block text-xs text-muted">
                  {t(`plan.mode.${p.mode}`)}
                  {p.date && p.hour !== undefined
                    ? ` · ${t('plan.savedFor', { date: p.date, hour: String(p.hour).padStart(2, '0') })}`
                    : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => loadPlan(p.id)}
                className="btn btn-secondary btn-sm"
              >
                {t('plan.load')}
              </button>
              <button
                type="button"
                onClick={() => deletePlan(p.id)}
                aria-label={`${t('plan.delete')} ${p.name}`}
                className="btn btn-ghost btn-sm btn-icon text-danger"
              >
                <IconTrash size={20} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
