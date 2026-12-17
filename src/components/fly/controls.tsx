import { useTranslation } from 'react-i18next';
import { useFlyStore } from '../../store/flyStore';
import { usePlanStore } from '../../store/planStore';
import { isComplete } from '../../lib/plans';
import type { ReactNode } from 'react';

/** Big on/off button for gloves. */
export function Toggle({
  on,
  onChange,
  label,
  testId,
  icon,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  testId?: string;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-testid={testId}
      onClick={() => onChange(!on)}
      className={`flex min-h-16 items-center justify-center gap-2 rounded-card px-3 text-lg font-semibold transition-colors ${
        on
          ? 'bg-accent/15 text-accent-text shadow-[inset_0_0_0_2px_var(--color-accent)]'
          : 'bg-hud-panel text-hud-text shadow-[inset_0_0_0_1px_var(--color-hud-line)] hover:bg-raised'
      }`}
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
      <span className="mb-1.5 block text-base font-semibold text-hud-muted">
        {t('fly.plan.label')}
      </span>
      <select
        value={plan}
        onChange={(e) => setPlan(e.target.value)}
        className="field min-h-16 rounded-card bg-hud-panel text-lg shadow-[inset_0_0_0_2px_var(--color-hud-line)]"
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
