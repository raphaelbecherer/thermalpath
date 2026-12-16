import type { RouteWaypoint } from '../routing/planner';
import type { ExportInput, ExportPoint } from './types';

/**
 * XCTrack task file (.xctsk), JSON format version 1:
 * `{ taskType: "CLASSIC", version: 1, earthModel, turnpoints: [{ type?, radius, waypoint }],
 *   sss: { type, direction, timeGates }, goal: { type, deadline } }`.
 * Turnpoint types: TAKEOFF (first), SSS (start of speed section), ESS (end of speed section).
 * The last turnpoint is the goal; here ESS and goal coincide.
 */
export interface XctskWaypoint {
  name: string;
  description: string;
  lat: number;
  lon: number;
  altSmoothed: number;
}

export interface XctskTurnpoint {
  type?: 'TAKEOFF' | 'SSS' | 'ESS';
  radius: number;
  waypoint: XctskWaypoint;
}

export interface XctskTask {
  taskType: 'CLASSIC';
  version: 1;
  earthModel: 'WGS84';
  turnpoints: XctskTurnpoint[];
  takeoff: { timeOpen: string; timeClose: string };
  sss: { type: 'RACE'; direction: 'EXIT'; timeGates: string[] };
  goal: { type: 'CYLINDER'; deadline: string };
}

export interface XctskOptions {
  takeoffRadiusM: number;
  /** Start cylinder around the launch (exit start). */
  sssRadiusM: number;
  turnpointRadiusM: number;
  goalRadiusM: number;
  /** Thermal waypoints get this radius when included. */
  thermalRadiusM: number;
  /** Also add the route's thermal waypoints as turnpoints (in order). */
  includeThermals: boolean;
  /** Goal deadline this long after take-off (capped at 23:59 UTC). */
  deadlineHours: number;
}

export const DEFAULT_XCTSK_OPTIONS: XctskOptions = {
  takeoffRadiusM: 400,
  sssRadiusM: 1000,
  turnpointRadiusM: 400,
  goalRadiusM: 400,
  thermalRadiusM: 400,
  includeThermals: false,
  deadlineHours: 8,
};

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;

/** "hh:mm:ssZ" in UTC. */
export function utcTimeOfDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}Z`;
}

function wp(p: ExportPoint, description: string): XctskWaypoint {
  return {
    name: p.name,
    description,
    lat: round(p.lat, 6),
    lon: round(p.lon, 6),
    altSmoothed: Math.round(p.altitude),
  };
}

function thermalPoint(w: RouteWaypoint, i: number): XctskTurnpoint['waypoint'] {
  const climb = w.climbMs !== undefined ? ` +${w.climbMs.toFixed(1)} m/s` : '';
  return wp(
    { name: `TH${String(i + 1).padStart(2, '0')}`, lat: w.lat, lon: w.lon, altitude: w.terrainM },
    `Thermal score ${Math.round(w.score ?? 0)}${climb}`,
  );
}

/** Build the task object. Throws if the task has fewer than 2 points. */
export function buildXctsk(input: ExportInput, options: Partial<XctskOptions> = {}): XctskTask {
  const o = { ...DEFAULT_XCTSK_OPTIONS, ...options };
  const pts = input.task;
  if (pts.length < 2) throw new Error('A task needs a launch and a goal');
  const launch = pts[0]!;
  const goal = pts[pts.length - 1]!;
  const tps: XctskTurnpoint[] = [
    { type: 'TAKEOFF', radius: o.takeoffRadiusM, waypoint: wp(launch, 'Launch') },
    { type: 'SSS', radius: o.sssRadiusM, waypoint: wp(launch, 'Start (exit)') },
  ];
  // Route thermals between consecutive task points, if requested.
  const wps = input.route?.waypoints ?? [];
  let th = 0;
  const thermalsBefore = (taskIndex: number): XctskTurnpoint[] => {
    if (!o.includeThermals) return [];
    // Thermals in the route between task point taskIndex−1 and taskIndex.
    const out: XctskTurnpoint[] = [];
    let seen = 0;
    for (const w of wps) {
      if (w.kind !== 'thermal') {
        seen++;
        if (seen > taskIndex) break;
        continue;
      }
      if (seen === taskIndex)
        out.push({ radius: o.thermalRadiusM, waypoint: thermalPoint(w, th++) });
    }
    return out;
  };
  for (let i = 1; i < pts.length - 1; i++) {
    tps.push(...thermalsBefore(i));
    tps.push({ radius: o.turnpointRadiusM, waypoint: wp(pts[i]!, `Turnpoint ${i}`) });
  }
  tps.push(...thermalsBefore(pts.length - 1));
  tps.push({ type: 'ESS', radius: o.goalRadiusM, waypoint: wp(goal, 'Goal') });

  const start = input.takeoff;
  const deadline = new Date(
    Math.min(
      start.getTime() + o.deadlineHours * 3_600_000,
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), 23, 59, 0),
    ),
  );
  return {
    taskType: 'CLASSIC',
    version: 1,
    earthModel: 'WGS84',
    turnpoints: tps,
    takeoff: { timeOpen: utcTimeOfDay(start), timeClose: utcTimeOfDay(deadline) },
    sss: { type: 'RACE', direction: 'EXIT', timeGates: [utcTimeOfDay(start)] },
    goal: { type: 'CYLINDER', deadline: utcTimeOfDay(deadline) },
  };
}

/** Serialised .xctsk file content. */
export function writeXctsk(input: ExportInput, options: Partial<XctskOptions> = {}): string {
  return `${JSON.stringify(buildXctsk(input, options), null, 2)}\n`;
}
