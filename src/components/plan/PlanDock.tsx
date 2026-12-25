import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { usePlanStore } from '../../store/planStore';
import { useMapInset } from '../useMapInset';
import { chosenRoute } from './routeOutcome';
import { RouteProfileChart } from './RouteProfileChart';

/** Wide screens: the side view of the route along the bottom of the map. */
export function PlanDock() {
  const { t } = useTranslation();
  const view = usePlanStore((s) => s.view);
  const outcome = usePlanStore((s) => s.outcome);
  const selected = usePlanStore((s) => s.selected);
  const chosen = view === 'route' ? chosenRoute(outcome, selected) : null;
  const ref = useRef<HTMLElement>(null);
  useMapInset(ref, chosen !== null);
  if (!chosen) return null;
  return (
    <section
      ref={ref}
      aria-label={t('plan.profile.title')}
      data-testid="plan-profile"
      className="panel pointer-events-auto rounded-card px-4 pt-3 pb-1.5 shadow-float motion-safe:animate-sheet-in"
    >
      <RouteProfileChart {...chosen} docked />
    </section>
  );
}

export default PlanDock;
