import type { TFunction } from 'i18next';
import { compassPoint } from '../../lib/forecast';
import type { PlanPoint, TaskMode } from '../../lib/plans';
import { bearingDeg, distanceM, type LatLon } from '../../lib/routing';

export type PointKey = 'launch' | 'goal' | 'tp1' | 'tp2';

/** What a slot of the task is: −1 is the launch, then the goal or the turnpoints. */
export function pointKey(mode: TaskMode, i: number): PointKey {
  if (i < 0) return 'launch';
  return mode === 'goal' ? 'goal' : i === 0 ? 'tp1' : 'tp2';
}

export const coordsText = (p: LatLon) => `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`;

/** "16 km W": where a point lies from another. */
function relative(t: TFunction, from: LatLon, p: LatLon): string {
  const dir = t(`compass.${compassPoint(bearingDeg(from, p))}`);
  return `${Math.max(1, Math.round(distanceM(from, p) / 1000))} km ${dir}`;
}

/**
 * Launch sites by name, tapped points by what they are near, points far from anything named by
 * where they lie from the launch. Null when there is only the position itself.
 */
export function pointTitle(t: TFunction, p: PlanPoint, launch: PlanPoint | null): string | null {
  if (p.name) return p.siteId ? p.name : t('info.near', { name: p.name });
  return launch && launch !== p ? t('plan.fromLaunch', { where: relative(t, launch, p) }) : null;
}

/** For headings: "Grünberg (Gmunden)" is "Grünberg", an unnamed goal "16 km W". */
export function shortTitle(t: TFunction, p: PlanPoint, launch: PlanPoint | null): string {
  if (p.name) return p.name.replace(/\s*\([^)]*\)\s*$/, '') || p.name;
  return launch && launch !== p ? relative(t, launch, p) : coordsText(p);
}
