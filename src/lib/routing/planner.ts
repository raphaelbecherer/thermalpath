import { aStar } from './astar';
import {
  airspaceCeilingAt,
  blockingAreasAt,
  segmentCeiling,
  type RestrictedArea,
} from './airspace';
import type { RouteConfig } from './config';
import { LocalProjection, trackDeg, type LatLon } from './geo';
import { bestGlide, maxGroundSpeed, type Wind } from './glide';
import type { Polar } from './polar';
import type { ThermalCluster } from './thermals';

/** A task point: launch first, then turnpoints, goal last. */
export interface TaskPoint extends LatLon {
  name?: string;
  /** Launch only: take-off altitude (m MSL). Defaults to the terrain there. */
  altitude?: number;
}

export interface PlanInput {
  task: readonly TaskPoint[];
  thermals: readonly ThermalCluster[];
  polar: Polar;
  /** Terrain elevation, m MSL. */
  elevationAt: (lat: number, lon: number) => number;
  /** Wind at glide altitude (850 hPa). */
  windAt: (lat: number, lon: number) => Wind;
  airspace: readonly RestrictedArea[];
  config: RouteConfig;
}

export type WaypointKind = 'launch' | 'thermal' | 'turnpoint' | 'goal';

export interface RouteWaypoint extends LatLon {
  kind: WaypointKind;
  name?: string;
  thermalId?: number;
  /** Seconds after take-off when this point is reached. */
  etaS: number;
  /** Altitude band: arrival and departure (after climbing), m MSL. */
  arrivalAltM: number;
  departAltM: number;
  terrainM: number;
  /** Thermals: expected net climb (m/s), time spent climbing (s), score and confidence. */
  climbMs?: number;
  climbTimeS?: number;
  score?: number;
  confidence?: number;
}

export interface PlannedRoute {
  waypoints: RouteWaypoint[];
  /** [lon, lat] along the route (GeoJSON order). */
  polyline: [number, number][];
  distanceM: number;
  durationS: number;
  glideTimeS: number;
  climbTimeS: number;
  /** 0..1: 0.7 · mean + 0.3 · weakest thermal confidence. */
  confidence: number;
  thermalIds: number[];
}

export type PlanStatus = 'ok' | 'invalidTask' | 'endpointInAirspace' | 'noRoute';

export interface PlanResult {
  status: PlanStatus;
  best: PlannedRoute | null;
  alternatives: PlannedRoute[];
  /** Thermal waypoints left after the polar, terrain and airspace filters. */
  usableThermals: number;
  /** Names of restricted airspaces containing a task point (status endpointInAirspace). */
  blockingAirspace: string[];
  /** noRoute: nothing reachable from the launch, or a gap further on. */
  noRouteReason?: 'launch' | 'gap';
  expansions: number;
}

interface Node extends LatLon {
  x: number;
  y: number;
  elev: number;
  /** Highest departure altitude (thermal top or launch altitude), m MSL. */
  top: number;
  /** Net climb (m/s) and climb rate used for the cost (confidence-weighted). */
  net: number;
  eff: number;
  thermal?: ThermalCluster;
}

interface Segment {
  distance: number;
  time: number;
  loss: number;
}

interface PathEval {
  segs: Segment[];
  distance: number;
  time: number;
  loss: number;
  /** Minimum departure altitude for the terrain constraints. */
  required: number;
  /** Maximum departure altitude below restricted airspace. */
  cap: number;
}

interface Edge {
  ids: number[];
  ev: PathEval;
  dep: number;
}

/** One way on from a node: where to, how long (gliding and climbing there), and how. */
interface Step {
  to: number;
  cost: number;
  edge: Edge;
}

/** Total route confidence from the thermal confidences. */
export function routeConfidence(confs: readonly number[]): number {
  const c = confs.filter(Number.isFinite);
  if (c.length === 0) return 0.9;
  const mean = c.reduce((a, b) => a + b, 0) / c.length;
  return 0.7 * mean + 0.3 * Math.min(...c);
}

const failed = (status: PlanStatus, extra: Partial<PlanResult> = {}): PlanResult => ({
  status,
  best: null,
  alternatives: [],
  usableThermals: 0,
  blockingAirspace: [],
  expansions: 0,
  ...extra,
});

/**
 * Route planner (SPEC §4.3): A* over thermal waypoints. Edge cost = glide time (best glide
 * for the 850 hPa wind along the track) + expected climb time at the next thermal to its top.
 * Every glide keeps the terrain clearance and arrives with the glide margin, and no glide
 * touches restricted airspace below its floor. Turnpoints are flown through.
 */
export function planRoute(input: PlanInput): PlanResult {
  const { task, polar, config: cfg, airspace } = input;
  if (task.length < 2 || task.some((p) => !Number.isFinite(p.lat) || !Number.isFinite(p.lon)))
    return failed('invalidTask');
  const blocking = new Set<string>();
  for (const p of task) for (const a of blockingAreasAt(airspace, p)) blocking.add(a.name);
  if (blocking.size > 0) return failed('endpointInAirspace', { blockingAirspace: [...blocking] });

  const proj = new LocalProjection(
    task.reduce((s, p) => s + p.lat, 0) / task.length,
    task.reduce((s, p) => s + p.lon, 0) / task.length,
  );
  const mk = (p: LatLon): Pick<Node, 'lat' | 'lon' | 'x' | 'y' | 'elev'> => ({
    lat: p.lat,
    lon: p.lon,
    x: proj.x(p.lon),
    y: proj.y(p.lat),
    elev: input.elevationAt(p.lat, p.lon),
  });

  // Thermal nodes: net climb for this glider, top below the ceiling and any airspace floor.
  const tc = cfg.thermal;
  const nodes: Node[] = [];
  for (const th of input.thermals) {
    const net = th.climb * tc.climbEfficiency - (polar.minSinkMs - tc.referenceMinSinkMs);
    if (!(net >= tc.minNetClimbMs)) continue;
    const base = mk(th);
    const elev = Number.isFinite(th.elevation) ? th.elevation : base.elev;
    const top = Math.min(
      th.ceiling - tc.topBufferM,
      airspaceCeilingAt(airspace, th, cfg.airspaceBufferM),
    );
    if (!(top - elev >= cfg.glideMarginM + 100)) continue;
    const conf = Number.isFinite(th.confidence) ? th.confidence : 0.5;
    const w = cfg.confidenceWeight;
    nodes.push({ ...base, elev, top, net, eff: net * (1 - w + w * conf), thermal: th });
  }
  const T = nodes.length;
  const LAUNCH = T;
  const launch = mk(task[0]!);
  // Never below the terrain model there (a 500 m DEM cell can be higher than a launch on a slope).
  const launchAlt = Math.max(task[0]!.altitude ?? launch.elev, launch.elev);
  nodes.push({ ...launch, top: launchAlt, net: 0, eff: 0 });
  // Targets: turnpoints then goal; target k is node T + 1 + k.
  const targets = task.slice(1);
  const L = targets.length;
  for (const p of targets) {
    const n = mk(p);
    nodes.push({ ...n, top: -Infinity, net: 0, eff: 0 });
  }
  const tgt = (k: number) => T + 1 + k;
  const GOAL_NODE = tgt(L - 1);
  const GOAL = (T + 1) * L;

  const strongestWind = maxWind(input, nodes);
  const vgMax = maxGroundSpeed(polar, strongestWind);
  // No glide goes further than straight downwind in the strongest wind around.
  const maxRatio =
    (bestGlide(polar, 0, { speedMs: strongestWind, fromDeg: 180 })?.ratio ?? Infinity) * 1.000001;
  const dist = (a: Node, b: Node) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return Math.sqrt(dx * dx + dy * dy); // several times faster than Math.hypot
  };
  const rem: number[] = [];
  rem[L - 1] = 0;
  for (let k = L - 2; k >= 0; k--) rem[k] = rem[k + 1]! + dist(nodes[tgt(k)]!, nodes[tgt(k + 1)]!);

  /**
   * Glide along ids (from a thermal top or the launch). Returns null when the glide is
   * impossible from that node's top altitude (terrain), makes no progress in the wind, or
   * touches ground-based restricted airspace. Cheap checks run first.
   */
  const computePath = (ids: number[]): PathEval | null => {
    const fromLaunch = ids[0] === LAUNCH;
    const maxDep = nodes[ids[0]!]!.top;
    const last = ids[ids.length - 1]!;
    const arrivalMargin = last === GOAL_NODE || !fromLaunch ? cfg.glideMarginM : cfg.launchMarginM;
    const enRoute = fromLaunch ? cfg.launchMarginM : cfg.enRouteClearanceM;
    const n = ids.length - 1;
    const segs: Segment[] = [];
    const ratios: number[] = [];
    let distance = 0;
    let loss = 0;
    let time = 0;
    for (let i = 0; i < n; i++) {
      const a = nodes[ids[i]!]!;
      const b = nodes[ids[i + 1]!]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d < 1) {
        segs.push({ distance: 0, time: 0, loss: 0 });
        ratios.push(Infinity);
        continue;
      }
      const sol = bestGlide(
        polar,
        trackDeg(dx, dy),
        input.windAt((a.lat + b.lat) / 2, (a.lon + b.lon) / 2),
      );
      if (!sol) return null;
      const seg = { distance: d, time: d / sol.groundSpeed, loss: d / sol.ratio };
      segs.push(seg);
      ratios.push(sol.ratio);
      distance += d;
      loss += seg.loss;
      time += seg.time;
    }
    // A thermal right next to the launch is the "house thermal": no terrain check.
    const houseThermal = fromLaunch && distance <= cfg.houseThermalM && last !== GOAL_NODE;
    let required = -Infinity;
    if (!houseThermal) {
      const end = nodes[last]!;
      required = end.elev + arrivalMargin + loss;
      if (required > maxDep) return null;
      let cum = 0;
      let lossCum = 0;
      for (let i = 0; i < n; i++) {
        const a = nodes[ids[i]!]!;
        const b = nodes[ids[i + 1]!]!;
        const d = segs[i]!.distance;
        const steps = Math.max(1, Math.ceil(d / cfg.terrainSampleM));
        const isLastSeg = i === n - 1;
        for (let s = 1; s <= steps; s++) {
          const f = s / steps;
          const isEnd = isLastSeg && s === steps;
          if (fromLaunch && !isEnd && cum + f * d < cfg.launchClearSkipM) continue;
          const terrain = input.elevationAt(
            a.lat + f * (b.lat - a.lat),
            a.lon + f * (b.lon - a.lon),
          );
          if (!Number.isFinite(terrain)) continue;
          const req = terrain + (isEnd ? arrivalMargin : enRoute) + lossCum + (f * d) / ratios[i]!;
          if (req > required) {
            required = req;
            if (required > maxDep) return null;
          }
        }
        cum += d;
        lossCum += segs[i]!.loss;
      }
    }
    let cap = Infinity;
    for (let i = 0; i < n; i++) {
      cap = Math.min(
        cap,
        segmentCeiling(airspace, nodes[ids[i]!]!, nodes[ids[i + 1]!]!, cfg.airspaceBufferM),
      );
      if (cap < required) return null;
    }
    return { segs, distance, time, loss, required, cap };
  };

  /**
   * Least time still needed: the straight way at the highest ground speed, plus climbing back,
   * in the best thermal there is, whatever height even the flattest glide loses on it.
   */
  const bestClimb = nodes.reduce((m, n) => Math.max(m, n.eff), 0);
  const goalElev = nodes[GOAL_NODE]!.elev;
  const goalAlt = Number.isFinite(goalElev) ? goalElev + cfg.glideMarginM : -Infinity;
  const heuristic = (state: number): number => {
    if (state === GOAL) return 0;
    const un = nodes[Math.floor(state / L)]!;
    const k = state % L;
    const d = dist(un, nodes[tgt(k)]!) + rem[k]!;
    const climb = goalAlt + d / maxRatio - un.top;
    return d / vgMax + (climb > 0 ? climb / bestClimb : 0);
  };

  /** A glide that works, ending in a thermal (climb to its top included in the cost) or goal. */
  const step = (ids: number[]): Step | null => {
    const from = nodes[ids[0]!]!;
    const to = ids[ids.length - 1]!;
    const end = nodes[to]!;
    let d = 0;
    for (let i = 1; i < ids.length; i++) d += dist(nodes[ids[i - 1]!]!, nodes[ids[i]!]!);
    // Cheap reach check before sampling terrain.
    if (d > (from.top - end.elev) * maxRatio) return null;
    const ev = computePath(ids);
    if (!ev) return null;
    const dep = Math.min(from.top, ev.cap);
    if (dep < ev.required) return null;
    const climb = to < T ? Math.max(0, end.top - (dep - ev.loss)) / end.eff : 0;
    return { to, cost: ev.time + climb, edge: { ids, ev, dep } };
  };

  // Glides are worked out once per node; the searches for alternatives use them again.
  const direct = new Map<number, Step[]>();
  const onward = new Map<number, Step[]>();
  const memo = (
    cache: Map<number, Step[]>,
    key: number,
    make: (add: (ids: number[]) => void) => void,
  ) => {
    const hit = cache.get(key);
    if (hit) return hit;
    const steps: Step[] = [];
    make((ids) => {
      const s = step(ids);
      if (s) steps.push(s);
    });
    cache.set(key, steps);
    return steps;
  };
  /** From a node to another thermal, the next turnpoint still ahead. */
  const toThermals = (u: number) =>
    memo(direct, u, (add) => {
      for (let v = 0; v < T; v++) if (v !== u) add([u, v]);
    });
  /** From a node to the goal, or through turnpoint k (flown through) to what comes after it. */
  const throughTarget = (u: number, k: number) =>
    memo(onward, u * L + k, (add) => {
      const target = tgt(k);
      if (k === L - 1) {
        add([u, target]);
        return;
      }
      const from = nodes[u]!;
      const tp = nodes[target]!;
      if (dist(from, tp) > (from.top - tp.elev) * maxRatio) return;
      if (k + 1 === L - 1) add([u, target, GOAL_NODE]);
      for (let v = 0; v < T; v++) if (v !== u) add([u, target, v]);
    });

  const neighbours = (
    state: number,
    penalty: Map<number, number>,
    edge: (next: number, cost: number, payload: Edge) => void,
  ) => {
    const u = Math.floor(state / L);
    const k = state % L;
    const cost = (s: Step) => s.cost + (penalty.get(s.to) ?? 0);
    for (const s of throughTarget(u, k))
      edge(s.to === GOAL_NODE ? GOAL : s.to * L + k + 1, cost(s), s.edge);
    for (const s of toThermals(u)) edge(s.to * L + k, cost(s), s.edge);
  };

  const search = (penalty: Map<number, number>) =>
    aStar<Edge>({
      start: LAUNCH * L,
      isGoal: (s) => s === GOAL,
      heuristic,
      maxExpansions: cfg.maxExpansions,
      neighbours: (state, edge) => neighbours(state, penalty, edge),
    });

  const build = (edges: Edge[]): PlannedRoute =>
    buildRoute(edges, nodes, T, LAUNCH, GOAL_NODE, launchAlt, task, targets.length);

  const first = search(new Map());
  if (!first) {
    let fromLaunch = 0;
    neighbours(LAUNCH * L, new Map(), () => fromLaunch++);
    return failed('noRoute', {
      usableThermals: T,
      noRouteReason: fromLaunch === 0 ? 'launch' : 'gap',
    });
  }
  const best = build(first.payloads);
  let expansions = first.expansions;
  const alternatives: PlannedRoute[] = [];
  const penalty = new Map<number, number>();
  const seen = [best.thermalIds.join(',')];
  for (let i = 0; i < cfg.alternatives.count; i++) {
    for (const id of [best, ...alternatives].flatMap((r) => r.thermalIds)) {
      const node = nodes.findIndex((n) => n.thermal?.id === id);
      if (node >= 0) penalty.set(node, (penalty.get(node) ?? 0) + cfg.alternatives.reusePenaltyS);
    }
    const r = search(penalty);
    if (!r) break;
    expansions += r.expansions;
    const route = build(r.payloads);
    const sig = route.thermalIds.join(',');
    if (seen.includes(sig)) break;
    seen.push(sig);
    if (route.durationS > best.durationS * cfg.alternatives.maxSlowdown) break;
    alternatives.push(route);
  }
  return {
    status: 'ok',
    best,
    alternatives,
    usableThermals: T,
    blockingAirspace: [],
    expansions,
  };
}

function maxWind(input: PlanInput, nodes: Node[]): number {
  let m = 0;
  for (const n of nodes) m = Math.max(m, input.windAt(n.lat, n.lon).speedMs);
  // Wind is sampled at segment midpoints too: allow for some variation.
  return m * 1.25 + 2;
}

function buildRoute(
  edges: Edge[],
  nodes: Node[],
  T: number,
  LAUNCH: number,
  GOAL_NODE: number,
  launchAlt: number,
  task: readonly TaskPoint[],
  nTargets: number,
): PlannedRoute {
  const launchNode = nodes[LAUNCH]!;
  const waypoints: RouteWaypoint[] = [
    {
      kind: 'launch',
      lat: launchNode.lat,
      lon: launchNode.lon,
      name: task[0]!.name,
      etaS: 0,
      arrivalAltM: launchAlt,
      departAltM: launchAlt,
      terrainM: launchNode.elev,
    },
  ];
  const polyline: [number, number][] = [[launchNode.lon, launchNode.lat]];
  let t = 0;
  let alt = launchAlt;
  let distanceM = 0;
  let glideTimeS = 0;
  let climbTimeS = 0;
  const thermalIds: number[] = [];
  const confs: number[] = [];
  edges.forEach((e, i) => {
    const u = e.ids[0]!;
    const isFinal = i === edges.length - 1;
    const lastWp = waypoints[waypoints.length - 1]!;
    if (u < T) {
      // Climb at the thermal: to its top (or the airspace cap), but on the final glide only as
      // high as the glide needs.
      const want = isFinal ? Math.max(e.ev.required, alt) : Math.max(e.dep, alt);
      const dep = Math.min(want, e.ev.cap);
      const h = Math.max(0, dep - alt);
      const node = nodes[u]!;
      const ct = node.net > 0 ? h / node.net : 0;
      lastWp.departAltM = dep;
      lastWp.climbTimeS = ct;
      t += ct;
      climbTimeS += ct;
      alt = dep;
    }
    for (let s = 0; s < e.ev.segs.length; s++) {
      const seg = e.ev.segs[s]!;
      t += seg.time;
      glideTimeS += seg.time;
      alt -= seg.loss;
      distanceM += seg.distance;
      const id = e.ids[s + 1]!;
      const n = nodes[id]!;
      polyline.push([n.lon, n.lat]);
      const base = {
        lat: n.lat,
        lon: n.lon,
        etaS: t,
        arrivalAltM: alt,
        departAltM: alt,
        terrainM: n.elev,
      };
      if (id < T) {
        const th = n.thermal!;
        thermalIds.push(th.id);
        confs.push(th.confidence);
        waypoints.push({
          ...base,
          kind: 'thermal',
          thermalId: th.id,
          climbMs: n.net,
          climbTimeS: 0,
          score: th.score,
          confidence: th.confidence,
        });
      } else {
        const k = id - T - 1;
        waypoints.push({
          ...base,
          kind: id === GOAL_NODE && k === nTargets - 1 ? 'goal' : 'turnpoint',
          name: task[k + 1]?.name,
        });
      }
    }
  });
  return {
    waypoints,
    polyline,
    distanceM,
    durationS: t,
    glideTimeS,
    climbTimeS,
    confidence: routeConfidence(confs),
    thermalIds,
  };
}
