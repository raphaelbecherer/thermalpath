import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dateText, hh } from '../../lib/format';
import { isComplete, type SavedPlan } from '../../lib/plans';
import { usePlanStore } from '../../store/planStore';
import { IconTrash } from '../ui/icons';
import { SectionHead } from '../ui/SectionHead';

/** Save the current task and settings to localStorage; load or delete saved plans. */
export function SavedPlans() {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [name, setName] = useState('');
  const saved = usePlanStore((s) => s.saved);
  const storageOk = usePlanStore((s) => s.storageOk);
  const savePlan = usePlanStore((s) => s.savePlan);
  const loadPlan = usePlanStore((s) => s.loadPlan);
  const deletePlan = usePlanStore((s) => s.deletePlan);
  const complete = usePlanStore((s) => isComplete(s));

  const meta = (p: SavedPlan) =>
    [
      t(`plan.mode.${p.mode}`),
      p.date &&
        dateText(p.date, i18n.language, { weekday: 'short', day: 'numeric', month: 'short' }),
      p.hour !== undefined && hh(p.hour),
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <section aria-labelledby={id} data-testid="saved-plans">
      <SectionHead id={id} title={t('plan.saved')} />
      {complete && (
        <form
          className="mt-2.5 flex gap-2"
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
            className="field min-w-0 flex-1"
          />
          <button type="submit" className="btn btn-secondary shrink-0">
            {t('plan.save')}
          </button>
        </form>
      )}
      {!storageOk && (
        <p role="alert" className="mt-2 text-[0.8125rem] leading-5 text-danger">
          {t('plan.storageError')}
        </p>
      )}
      {saved.length === 0 ? (
        <p className="mt-1.5 text-[0.8125rem] leading-5 text-muted">
          {t('plan.noSaved')}
          {!complete && ` ${t('plan.saveLater')}`}
        </p>
      ) : (
        <ul className="mt-1.5 divide-y divide-border">
          {saved.map((p) => (
            <li key={p.id} className="flex min-h-15 items-center gap-1 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.9375rem] leading-5 font-semibold">
                  {p.name}
                </span>
                <span className="block truncate text-xs leading-4 text-muted tabular-nums">
                  {meta(p)}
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
                className="btn btn-ghost btn-sm btn-icon -mr-2"
              >
                <IconTrash size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
