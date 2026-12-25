import { useTranslation } from 'react-i18next';
import { hh } from '../../lib/format';
import { usePlanStore } from '../../store/planStore';
import { IconAirspace, IconCheck, IconRoute } from '../ui/icons';
import { SectionHead } from '../ui/SectionHead';
import { ExportRoute } from './ExportRoute';
import { RouteCards } from './RouteCards';
import { chosenRoute, type DoneOutcome } from './routeOutcome';
import { RouteProfileChart } from './RouteProfileChart';
import { SavedPlans } from './SavedPlans';
import { TakeOff } from './TakeOff';
import { Waypoints } from './Waypoints';

/** Why there is no route, and what to change. */
function NoRoute({ outcome }: { outcome: DoneOutcome }) {
  const { t } = useTranslation();
  const { status, noRouteReason, blockingAirspace, usableThermals } = outcome.result;
  const blocked = status === 'endpointInAirspace';
  const Icon = blocked ? IconAirspace : IconRoute;
  return (
    <div
      role={blocked ? 'alert' : 'status'}
      data-testid="plan-status"
      className="flex items-start gap-3"
    >
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-control ${
          blocked ? 'bg-danger-bg text-danger' : 'bg-raised text-muted'
        }`}
      >
        <Icon size={20} />
      </span>
      <div>
        <h2 className="text-base leading-6 font-semibold">
          {t(blocked ? 'plan.status.blocked' : 'plan.status.noRouteTitle', {
            time: hh(outcome.hour),
          })}
        </h2>
        <p className="mt-0.5 text-sm leading-5 text-pretty text-muted">
          {t(noRouteReason === 'launch' ? 'plan.status.noRouteLaunch' : `plan.status.${status}`, {
            names: blockingAirspace.join(', '),
            thermals: usableThermals,
          })}
        </p>
      </div>
    </div>
  );
}

/** The planned routes: choose one, look at it from the side, step through it, take it along. */
export function RouteView({
  outcome,
  docked,
  busy,
}: {
  outcome: DoneOutcome;
  docked: boolean;
  /** The routes belong to an earlier take-off time; new ones are on the way. */
  busy: boolean;
}) {
  const { t } = useTranslation();
  const selected = usePlanStore((s) => s.selected);
  const chosen = chosenRoute(outcome, selected);
  const section = 'py-5';
  return (
    <div
      data-testid="plan-results"
      data-plan-ms={Math.round(outcome.ms)}
      aria-busy={busy}
      className="divide-y divide-border px-5"
    >
      <div className={`pt-4 pb-5 transition-opacity duration-200 ${busy ? 'opacity-50' : ''}`}>
        {chosen ? <RouteCards outcome={outcome} /> : <NoRoute outcome={outcome} />}
        {/* Without a check against airspace the panel carries a warning at its top instead. */}
        {!outcome.airspaceGap && (
          <p
            role="status"
            data-testid="plan-airspace"
            className="mt-3 flex items-start gap-2 text-[0.8125rem] leading-5 text-muted"
          >
            <IconCheck size={17} strokeWidth={2.25} className="mt-px shrink-0 text-success" />
            {t('plan.airspace.checked', { count: outcome.restrictedCount })}
          </p>
        )}
      </div>

      {chosen && !docked && (
        <section aria-labelledby="plan-profile" data-testid="plan-profile" className={section}>
          <SectionHead id="plan-profile" title={t('plan.profile.title')} />
          <div className="mt-2.5">
            <RouteProfileChart {...chosen} docked={false} />
          </div>
        </section>
      )}

      <section aria-labelledby="plan-takeoff" className={section}>
        <TakeOff hint={t('plan.compareTimes')} />
      </section>

      {chosen && (
        <section
          aria-labelledby="plan-steps"
          className={`${section} transition-opacity duration-200 ${busy ? 'opacity-50' : ''}`}
        >
          <SectionHead id="plan-steps" title={t('plan.steps')} />
          <Waypoints outcome={outcome} route={chosen.route} />
          <p className="mt-3 text-xs leading-relaxed text-pretty text-subtle">
            {t('plan.note', { thermals: outcome.thermals, time: hh(outcome.hour) })}
          </p>
        </section>
      )}

      {chosen && (
        <div className={section}>
          <ExportRoute outcome={outcome} route={chosen.route} />
        </div>
      )}
      <div className={section}>
        <SavedPlans />
      </div>
    </div>
  );
}
