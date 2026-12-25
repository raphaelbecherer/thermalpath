/** Tunable parameters of the route planner (SPEC §4.3). */
export interface RouteConfig {
  /** Arrive at every thermal and at goal at least this high above the terrain (m). */
  glideMarginM: number;
  /** Clearance kept above the terrain everywhere along a glide (m). */
  enRouteClearanceM: number;
  /**
   * Leaving the launch you fly along the slope: the first glide only needs this clearance
   * (en route and on arrival), and terrain within `launchClearSkipM` of the launch is ignored.
   */
  launchMarginM: number;
  launchClearSkipM: number;
  /** A thermal this close to the launch is the "house thermal": reachable without terrain checks. */
  houseThermalM: number;
  /** Terrain is sampled along each glide at this spacing (m). */
  terrainSampleM: number;
  thermal: {
    /**
     * Cells scoring at least this are thermal candidates. On the relative hotspot scale (no
     * data = neutral, scores reach 100) a 2 m/s day on sunny slopes scores ~45; 30 matches the
     * former 25 on the old scale that topped out at 80. Hotspot data shifts a cell's score by
     * up to ±25 %, so a known house thermal qualifies on a weaker day (forecast ≥ 24) and a
     * place you often flew over without lift needs a better one (≥ ~37).
     */
    minScore: number;
    /** Candidate cells within this radius of a stronger one join its waypoint (m). */
    clusterRadiusM: number;
    /**
     * At most this many thermal waypoints. With more, waypoints move further apart, so the best
     * one of every neighbourhood stays: dropping the weakest would empty whole regions.
     */
    maxThermals: number;
    /**
     * Net climb = climb estimate · efficiency − (glider min sink − reference min sink). The score's
     * climb estimate is an average updraft; centring and turning cost some of it.
     */
    climbEfficiency: number;
    referenceMinSinkMs: number;
    /** Thermals with less net climb are ignored (m/s). */
    minNetClimbMs: number;
    /** Climb to this far below the usable ceiling (m). */
    topBufferM: number;
  };
  /**
   * Thermals considered for a task: those a path from one task point to the next can visit
   * without getting longer than `stretch` × the leg + `extraM`.
   */
  reach: { stretch: number; extraM: number };
  /** Stay this far below the floor of restricted airspace (m). */
  airspaceBufferM: number;
  /**
   * Weight of the thermal confidence in the edge cost: the climb time is divided by
   * (1 − w + w · confidence), so a doubtful thermal counts as slower.
   */
  confidenceWeight: number;
  alternatives: {
    count: number;
    /** Extra cost (s) for each thermal the better routes already use. */
    reusePenaltyS: number;
    /** Alternatives slower than this factor × the best route are dropped. */
    maxSlowdown: number;
  };
  /** Safety valve for the search. */
  maxExpansions: number;
}

export const DEFAULT_ROUTE_CONFIG: RouteConfig = {
  glideMarginM: 300,
  enRouteClearanceM: 150,
  launchMarginM: 50,
  launchClearSkipM: 1500,
  houseThermalM: 600,
  terrainSampleM: 250,
  thermal: {
    minScore: 30,
    clusterRadiusM: 1500,
    maxThermals: 800,
    climbEfficiency: 0.8,
    referenceMinSinkMs: 1.1,
    minNetClimbMs: 0.5,
    topBufferM: 100,
  },
  reach: { stretch: 1.3, extraM: 10_000 },
  airspaceBufferM: 100,
  confidenceWeight: 0.3,
  alternatives: { count: 2, reusePenaltyS: 900, maxSlowdown: 1.75 },
  maxExpansions: 50_000,
};

/** Defaults with a few fields overridden (the groups thermal, reach and alternatives merge). */
export function routeConfig(over: Partial<RouteConfig> = {}): RouteConfig {
  return {
    ...DEFAULT_ROUTE_CONFIG,
    ...over,
    thermal: { ...DEFAULT_ROUTE_CONFIG.thermal, ...over.thermal },
    reach: { ...DEFAULT_ROUTE_CONFIG.reach, ...over.reach },
    alternatives: { ...DEFAULT_ROUTE_CONFIG.alternatives, ...over.alternatives },
  };
}
