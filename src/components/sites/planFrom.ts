import type { LaunchSite } from '../../lib/sites';
import { useUiStore } from '../../store/uiStore';

interface Launch {
  lat: number;
  lon: number;
  name?: string;
  siteId?: string;
  altitude?: number;
}

/** Start a new task at a point and switch to the Plan tab. */
export async function planFrom(launch: Launch) {
  // The planner (routing, turf) stays out of the main chunk until it is needed.
  const { usePlanStore } = await import('../../store/planStore');
  const plan = usePlanStore.getState();
  plan.clearTask();
  plan.setLaunch(launch);
  useUiStore.getState().setTab('plan');
}

export const planFromSite = (s: LaunchSite) =>
  planFrom({ lat: s.lat, lon: s.lon, name: s.name, siteId: s.id, altitude: s.elevation });
