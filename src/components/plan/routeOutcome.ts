import type { PlanOutcome } from '../../app/plan/runPlanner';
import type { PlannedRoute, RouteProfile } from '../../lib/routing';

export type DoneOutcome = Extract<PlanOutcome, { kind: 'done' }>;

export const isDone = (o: PlanOutcome | null): o is DoneOutcome => o?.kind === 'done';

/** The suggested route first, then the alternatives. */
export function routesOf(o: PlanOutcome | null): PlannedRoute[] {
  return isDone(o) && o.result.best ? [o.result.best, ...o.result.alternatives] : [];
}

/** The chosen route with its side view, null while there is none. */
export function chosenRoute(
  o: PlanOutcome | null,
  selected: number,
): { outcome: DoneOutcome; route: PlannedRoute; profile: RouteProfile } | null {
  if (!isDone(o)) return null;
  const routes = routesOf(o);
  const i = routes[selected] ? selected : 0;
  const route = routes[i];
  const profile = o.profiles[i];
  return route && profile ? { outcome: o, route, profile } : null;
}
