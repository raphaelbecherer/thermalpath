import { useTranslation } from 'react-i18next';
import { useFlyStore } from '../../store/flyStore';
import { usePlanStore } from '../../store/planStore';
import { isComplete } from '../../lib/plans';

/** Big on/off button for gloves. */
export function Toggle({
  on,
  onChange,
  label,
  testId,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-testid={testId}
      onClick={() => onChange(!on)}
      className={`min-h-16 rounded-2xl border-2 px-3 text-lg font-bold ${
        on ? 'border-orange-400 bg-orange-500 text-black' : 'border-slate-500 bg-slate-900'
      }`}
    >
      {label}
    </button>
  );
}

/** Which plan to follow: the Plan tab's task, a saved plan, or none (best reachable thermal). */
export function PlanSelect() {
  const { t } = useTranslation();
  const plan = useFlyStore((s) => s.plan);
  const setPlan = useFlyStore((s) => s.setPlan);
  const current = usePlanStore((s) => isComplete(s));
  const saved = usePlanStore((s) => s.saved);
  return (
    <label className="block">
      <span className="mb-1 block text-lg font-semibold">{t('fly.plan.label')}</span>
      <select
        value={plan}
        onChange={(e) => setPlan(e.target.value)}
        className="min-h-16 w-full rounded-2xl border-2 border-slate-500 bg-slate-900 px-3 text-lg"
      >
        <option value="none">{t('fly.plan.none')}</option>
        {current && <option value="current">{t('fly.plan.current')}</option>}
        {saved.filter(isComplete).map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
