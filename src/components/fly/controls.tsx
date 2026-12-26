import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useFlyStore } from '../../store/flyStore';
import { usePlanStore } from '../../store/planStore';
import { isComplete } from '../../lib/plans';

/** A big key in the bar under the instrument (gloves). `on` for the ones that stay down. */
export function Key({
  icon,
  label,
  on,
  onClick,
  testId,
}: {
  icon: ReactNode;
  label: string;
  on?: boolean;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-testid={testId}
      onClick={onClick}
      className="hud-key"
    >
      {icon}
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
      <span className="field-label">{t('fly.plan.label')}</span>
      <select value={plan} onChange={(e) => setPlan(e.target.value)} className="field min-h-14">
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
