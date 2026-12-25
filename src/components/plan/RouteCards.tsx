import { useTranslation } from 'react-i18next';
import { clockTime, confidenceRating } from '../../app/plan/runPlanner';
import { decimal, durationText } from '../../lib/format';
import { usePlanStore } from '../../store/planStore';
import { routesOf, type DoneOutcome } from './routeOutcome';

/** Suggested route and alternatives to choose from: how long, how far, how certain. */
export function RouteCards({ outcome }: { outcome: DoneOutcome }) {
  const { t, i18n } = useTranslation();
  const selected = usePlanStore((s) => s.selected);
  const select = usePlanStore((s) => s.select);
  return (
    <ul className="space-y-2" data-testid="plan-routes">
      {routesOf(outcome).map((r, i) => {
        const on = i === selected;
        return (
          <li key={i}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => select(i)}
              className={`flex w-full items-start gap-3 rounded-card px-3.5 py-3 text-left transition-colors ${
                on
                  ? 'bg-raised shadow-[inset_0_0_0_2px_var(--color-route)]'
                  : 'shadow-[inset_0_0_0_1px_var(--color-border)] hover:bg-raised'
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-[0.9375rem] leading-6 font-semibold">
                  <span
                    aria-hidden
                    className={`h-[3px] w-4 shrink-0 rounded-full ${on ? 'bg-route' : 'bg-border-strong'}`}
                  />
                  <span className="truncate">
                    {i === 0 ? t('plan.best') : t('plan.alternative', { n: i })}
                  </span>
                </span>
                <span className="mt-0.5 block text-[0.8125rem] leading-5 text-muted tabular-nums">
                  {t('plan.routeSummary', {
                    km: decimal(r.distanceM / 1000, 1, i18n.language),
                    count: r.thermalIds.length,
                  })}
                </span>
                <span className="block text-[0.8125rem] leading-5 text-muted tabular-nums">
                  {t('plan.confidence', {
                    pct: Math.round(r.confidence * 100),
                    rating: t(`plan.rating.${confidenceRating(r.confidence)}`),
                  })}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="num block text-xl leading-6 font-semibold">
                  {durationText(r.durationS)}
                </span>
                <span className="mt-0.5 block text-[0.8125rem] leading-5 text-muted tabular-nums">
                  {t('plan.arrival', {
                    time: clockTime(outcome.takeoff, r.durationS, outcome.utcOffsetSeconds),
                  })}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
