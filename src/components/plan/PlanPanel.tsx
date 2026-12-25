import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { config } from '../../config';
import { isComplete, type TaskMode } from '../../lib/plans';
import { validatePolar } from '../../lib/routing';
import { useForecastStore } from '../../store/forecastStore';
import { usePlanStore } from '../../store/planStore';
import { useSitesStore } from '../../store/sitesStore';
import { useTerrainStore } from '../../store/terrainStore';
import { IconAirspace, IconRoute } from '../ui/icons';
import { PanelShell } from '../ui/PanelShell';
import { useDesktop } from '../useMediaQuery';
import { GliderSection } from './GliderSection';
import { shortTitle } from './pointText';
import { isDone } from './routeOutcome';
import { RouteView } from './RouteView';
import { SavedPlans } from './SavedPlans';
import { TakeOff } from './TakeOff';
import { TaskPoints } from './TaskPoints';

const MODES: TaskMode[] = ['goal', 'triangle'];
/** Dragging the take-off time plans again once the hand rests (ms). */
const REPLAN_MS = 140;

/**
 * Routes belong to one take-off day and hour. When either changes, plan again as soon as the
 * forecast for it is there. True while the routes shown are for another time.
 */
function useReplan(): boolean {
  const date = useForecastStore((s) => s.date);
  const hour = useForecastStore((s) => s.hour);
  const status = useForecastStore((s) => s.status);
  const terrain = useTerrainStore((s) => s.terrain);
  const outcome = usePlanStore((s) => s.outcome);
  const outdated = isDone(outcome) && (outcome.date !== date || outcome.hour !== hour);

  useEffect(() => {
    if (!outdated || status !== 'ready') return;
    const id = setTimeout(() => usePlanStore.getState().compute(), REPLAN_MS);
    return () => clearTimeout(id);
  }, [outdated, status, date, hour]);

  // While waiting for the task area (after moving the map), retry once terrain arrives.
  useEffect(() => {
    if (status === 'ready') usePlanStore.getState().retryIfWaiting();
  }, [terrain, status]);

  return outdated;
}

/** Everything the planner needs: task, take-off time, glider. */
function TaskView() {
  const { t } = useTranslation();
  const mode = usePlanStore((s) => s.mode);
  const setMode = usePlanStore((s) => s.setMode);
  return (
    <div className="divide-y divide-border px-5">
      <section aria-label={t('plan.taskType')} className="pt-4 pb-4">
        <div role="group" aria-label={t('plan.taskType')} className="segmented mb-2.5">
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
              className="seg"
            >
              {t(`plan.mode.${m}`)}
            </button>
          ))}
        </div>
        <TaskPoints />
      </section>
      <section aria-labelledby="plan-takeoff" className="py-5">
        <TakeOff />
      </section>
      <section className="py-2">
        <GliderSection />
      </section>
      <div className="py-5">
        <SavedPlans />
      </div>
    </div>
  );
}

function ComputeButton() {
  const { t } = useTranslation();
  const complete = usePlanStore((s) => isComplete(s));
  const valid = usePlanStore(
    (s) => s.polarId !== 'custom' || validatePolar(s.customPolar).length === 0,
  );
  const status = usePlanStore((s) => s.status);
  const error = usePlanStore((s) => s.error);
  const noForecast = usePlanStore((s) => s.outcome?.kind === 'noForecast');
  const compute = usePlanStore((s) => s.compute);
  const waiting = status === 'needsArea';
  const message = waiting
    ? t('plan.status.needsArea')
    : error
      ? t('plan.status.areaUnavailable')
      : noForecast
        ? t('plan.status.noForecast')
        : null;
  return (
    <>
      {message && (
        <p
          role="status"
          data-testid="plan-status"
          className="mb-2.5 text-[0.8125rem] leading-5 text-pretty text-muted"
        >
          {message}
        </p>
      )}
      <button
        type="button"
        disabled={!complete || !valid || waiting}
        aria-busy={waiting}
        onClick={compute}
        className="btn btn-primary btn-block"
      >
        <IconRoute size={20} strokeWidth={2} />
        {waiting ? t('plan.computing') : t('plan.compute')}
      </button>
    </>
  );
}

/** Plan tab: set a task and a take-off time, then compare the routes found for it. */
export function PlanPanel() {
  const { t } = useTranslation();
  const docked = useDesktop();
  const [open, setOpen] = useState(true);
  const loadSites = useSitesStore((s) => s.loadSites);
  const outcome = usePlanStore((s) => s.outcome);
  const view = usePlanStore((s) => s.view);
  const mode = usePlanStore((s) => s.mode);
  const launch = usePlanStore((s) => s.launch);
  const goal = usePlanStore((s) => s.points[0]);
  const editTask = usePlanStore((s) => s.editTask);
  const busy = useReplan();

  useEffect(() => {
    void loadSites();
  }, [loadSites]);

  const done = view === 'route' && isDone(outcome) ? outcome : null;
  const title =
    done && launch
      ? mode === 'triangle'
        ? t('plan.triangleFrom', { from: shortTitle(t, launch, null) })
        : `${shortTitle(t, launch, null)} → ${goal ? shortTitle(t, goal, launch) : ''}`
      : t('plan.title');
  // Not checked against airspace: said at the top, open or folded, and never hidden.
  const gap = !config.airspace.apiKey ? 'noKey' : (done?.airspaceGap ?? null);

  return (
    <PanelShell
      label={t('plan.title')}
      testId="plan-panel"
      title={title}
      view={done ? 'route' : 'task'}
      back={done ? { label: t('plan.edit'), onClick: editTask } : undefined}
      open={open}
      onToggle={() => setOpen(!open)}
      expandLabel={t('plan.expand')}
      collapseLabel={t('plan.collapse')}
      pinned={
        gap && (
          <p
            role="alert"
            data-testid={gap === 'noKey' ? 'plan-airspace-nokey' : 'plan-airspace'}
            className="alert alert-danger"
          >
            <IconAirspace size={18} strokeWidth={2} />
            <span>{t(`plan.airspace.${gap}`)}</span>
          </p>
        )
      }
      footer={done ? undefined : <ComputeButton />}
    >
      {done ? <RouteView outcome={done} docked={docked} busy={busy} /> : <TaskView />}
    </PanelShell>
  );
}

export default PlanPanel;
