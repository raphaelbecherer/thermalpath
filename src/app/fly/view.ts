import { config } from '../../config';
import {
  bearingLabel,
  chooseHeading,
  glideToTarget,
  gpsVario,
  groundTrack,
  marginClass,
  marginConfigFor,
  relativeBearing,
  type FlyTarget,
  type GlideCheck,
  type GpsFix,
  type GroundTrack,
  type HeadingSource,
  type MarginClass,
} from '../../lib/fly';
import { distanceM, bearingDeg } from '../../lib/routing';
import type { AirspaceGap } from '../plan/runPlanner';
import { airspaceHere, covers, flyContext } from './runFly';
import { flyData, flySettings, useFlyStore } from '../../store/flyStore';

type FlyState = ReturnType<typeof useFlyStore.getState>;

export interface FlyView {
  fix: GpsFix | null;
  /** Raw GPS altitude (display). */
  altM: number | null;
  varioMs: number | null;
  track: GroundTrack | null;
  heading: number | null;
  headingSource: HeadingSource;
  target: FlyTarget | null;
  distanceM: number | null;
  bearingDeg: number | null;
  /** Arrow rotation, degrees clockwise from straight up. */
  arrowDeg: number | null;
  glide: GlideCheck | null;
  margin: MarginClass;
  /** Data for this area is loaded (forecast + terrain cover the position). */
  dataReady: boolean;
  airspaceGap: AirspaceGap | null;
  airspaceInside: string[];
  /** Seconds since the last fix when it is older than config.fly.gpsLostMs. */
  gpsLostS: number | null;
}

/** What the HUD shows for the current state: recomputed per fix (cheap). */
export function flyView(s: FlyState, now = Date.now()): FlyView {
  const fix = s.fixes[s.fixes.length - 1] ?? null;
  const windowS = s.batterySaver ? config.fly.batteryVarioWindowS : config.fly.varioWindowS;
  const varioMs = gpsVario(s.fixes, {
    windowS,
    minFixes: 3,
    minSpanS: 3,
    maxAltAccuracyM: 60,
    maxAbsMs: 15,
  });
  const track = groundTrack(s.fixes);
  const h = chooseHeading(track, s.compassDeg);
  const { polar, glideMarginM } = flySettings(s.plan);
  const ctx = fix ? flyContext(flyData(glideMarginM)) : null;
  const dataReady = !!(ctx && fix && covers(ctx, fix));
  const target = s.decision?.target ?? null;
  let glide: GlideCheck | null = null;
  let dist: number | null = null;
  let brg: number | null = null;
  if (fix && target) {
    dist = distanceM(fix, target);
    brg = bearingDeg(fix, target);
    if (ctx && fix.alt !== null)
      glide = glideToTarget({
        from: fix,
        altM: fix.alt - config.fly.gpsAltSafetyM,
        to: target,
        polar,
        windAt: ctx.windAt,
        elevationAt: ctx.elevationAt,
      });
  }
  const gpsLostS =
    s.lastFixAt !== null && now - s.lastFixAt > config.fly.gpsLostMs
      ? Math.round((now - s.lastFixAt) / 1000)
      : null;
  return {
    fix,
    altM: fix?.alt ?? null,
    varioMs,
    track,
    heading: h.deg,
    headingSource: h.source,
    target,
    distanceM: dist,
    bearingDeg: brg,
    arrowDeg: brg === null ? null : relativeBearing(brg, h.deg),
    glide,
    margin: marginClass(glide, marginConfigFor(glideMarginM)),
    dataReady,
    airspaceGap: ctx?.airspaceGap ?? (config.airspace.apiKey ? 'notLoaded' : 'noKey'),
    airspaceInside: ctx && fix ? airspaceHere(ctx, fix, fix.alt) : [],
    gpsLostS,
  };
}

export { bearingLabel };
