import { create } from 'zustand';
import { config } from '../config';
import {
  advanceTask,
  decideTarget,
  trimFixes,
  type FlyDecision,
  type GpsFix,
  type LiveAircraft,
  type LiveThermal,
} from '../lib/fly';
import { isComplete, taskPoints, type PlanSettings } from '../lib/plans';
import { polarFor, type TaskPoint } from '../lib/routing';
import { flyContext, type FlyData } from '../app/fly/runFly';
import { useAirspaceStore } from './airspaceStore';
import { useForecastStore } from './forecastStore';
import { useHotspotStore } from './hotspotStore';
import { usePlanStore } from './planStore';
import { useTerrainStore } from './terrainStore';

export type FlySource = 'gps' | 'demo';
export type GpsError = 'denied' | 'unavailable' | 'unsupported' | 'timeout';
/** No position will come any more, unlike when the GPS is only slow. */
export function isFinal(e: GpsError | null): e is 'denied' | 'unsupported' {
  return e === 'denied' || e === 'unsupported';
}
export type LiveStatus = 'off' | 'connecting' | 'connected' | 'error';
export type WakeLockStatus = 'idle' | 'active' | 'unsupported' | 'error';
/** 'none' = best reachable thermal; 'current' = the Plan tab's task; else a saved plan id. */
export type PlanChoice = string;

const ACK_KEY = 'thermalpath.fly.ack';
const PREFS_KEY = 'thermalpath.fly.prefs.v1';

function session(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}
function local(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

interface Prefs {
  muted: boolean;
  batterySaver: boolean;
}
function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(local()?.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
    return { muted: p.muted === true, batterySaver: p.batterySaver === true };
  } catch {
    return { muted: false, batterySaver: false };
  }
}
function savePrefs(p: Prefs) {
  try {
    local()?.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // Storage unavailable: preferences last for this session.
  }
}

interface FlyState extends Prefs {
  /** Disclaimer acknowledged in this browser session (SPEC §5, §9). */
  ack: boolean;
  source: FlySource | null;
  fixes: GpsFix[];
  /** Real time (ms) of the last fix, for "GPS lost". */
  lastFixAt: number | null;
  gpsError: GpsError | null;
  compassDeg: number | null;
  plan: PlanChoice;
  /** Index of the next task point (1 = first point after the launch). */
  taskNext: number;
  decision: FlyDecision | null;
  decidedAt: number | null;
  demoSpeed: number;
  live: {
    status: LiveStatus;
    aircraft: LiveAircraft[];
    thermals: LiveThermal[];
    at: number | null;
  };
  wakeLock: WakeLockStatus;
  /** The last spoken (or, when muted, due) cue, shown as text too. */
  lastCue: string | null;
  acknowledge: () => void;
  start: (source: FlySource) => void;
  stop: () => void;
  addFix: (fix: GpsFix) => void;
  setGpsError: (e: GpsError | null) => void;
  setCompass: (deg: number | null) => void;
  setPlan: (plan: PlanChoice) => void;
  setMuted: (muted: boolean) => void;
  setBatterySaver: (on: boolean) => void;
  setDemoSpeed: (x: number) => void;
  setLive: (live: Partial<FlyState['live']>) => void;
  setWakeLock: (s: WakeLockStatus) => void;
  setLastCue: (text: string) => void;
  /** Pick the next target now (called every 30 s, on new data and when a target is reached). */
  reroute: () => void;
}

/** Plan settings for a plan choice, or null for "best reachable thermal". */
export function planSettingsFor(choice: PlanChoice): (PlanSettings & { name: string }) | null {
  const ps = usePlanStore.getState();
  if (choice === 'none') return null;
  if (choice === 'current') {
    if (!isComplete(ps)) return null;
    return {
      mode: ps.mode,
      launch: ps.launch,
      points: ps.points,
      polarId: ps.polarId,
      customPolar: ps.customPolar,
      glideMarginM: ps.glideMarginM,
      name: ps.launch?.name ?? 'Plan',
    };
  }
  const saved = ps.saved.find((p) => p.id === choice);
  return saved && isComplete(saved) ? saved : null;
}

/** Default plan choice: the Plan tab's task when complete, otherwise none. */
export function defaultPlanChoice(): PlanChoice {
  return isComplete(usePlanStore.getState()) ? 'current' : 'none';
}

/** Polar and glide margin in use: the chosen plan's, else the Plan tab's settings. */
export function flySettings(choice: PlanChoice) {
  const plan = planSettingsFor(choice);
  const ps = usePlanStore.getState();
  const s = plan ?? ps;
  return {
    plan,
    polar: polarFor(s.polarId, s.customPolar),
    glideMarginM: s.glideMarginM,
  };
}

/** Current data for the fly context (forecast, terrain, airspace of the fly area). */
export function flyData(glideMarginM: number): FlyData {
  const f = useForecastStore.getState();
  const a = useAirspaceStore.getState();
  return {
    forecast: f.forecast,
    comparison: f.comparison,
    terrain: useTerrainStore.getState().terrain,
    airspace: {
      keyConfigured: Boolean(config.airspace.apiKey),
      collection: a.collection,
      bbox: a.bbox,
    },
    date: f.date,
    hour: f.hour,
    hotspots: useHotspotStore.getState().provider,
    staleSince: f.staleSince,
    glideMarginM,
  };
}

const ackStored = () => {
  try {
    return session()?.getItem(ACK_KEY) === '1';
  } catch {
    return false;
  }
};

const resetRun = {
  fixes: [] as GpsFix[],
  lastFixAt: null,
  gpsError: null,
  decision: null,
  decidedAt: null,
  taskNext: 1,
  lastCue: null,
};

export const useFlyStore = create<FlyState>((set, get) => ({
  ...loadPrefs(),
  ack: ackStored(),
  source: null,
  ...resetRun,
  compassDeg: null,
  plan: 'none',
  demoSpeed: 1,
  live: { status: 'off', aircraft: [], thermals: [], at: null },
  wakeLock: 'idle',

  acknowledge: () => {
    try {
      session()?.setItem(ACK_KEY, '1');
    } catch {
      // Without storage the disclaimer is shown again on reload, which is fine.
    }
    set({ ack: true, plan: defaultPlanChoice() });
  },
  start: (source) => set({ source, ...resetRun }),
  stop: () => set({ source: null, ...resetRun }),
  addFix: (fix) => {
    const prev = get().fixes;
    const last = prev[prev.length - 1];
    // The demo loops (time jumps back): start a fresh buffer.
    const base = last && fix.time < last.time ? [] : prev;
    const fixes = trimFixes([...base, fix], 120);
    const task = taskOf(get().plan);
    const taskNext = task ? advanceTask(task, get().taskNext, fix, config.fly.cylinderM) : 1;
    set({ fixes, lastFixAt: Date.now(), gpsError: null, taskNext });
  },
  setGpsError: (gpsError) => set({ gpsError }),
  setCompass: (compassDeg) => set({ compassDeg }),
  setPlan: (plan) => {
    set({ plan, taskNext: 1, decision: null });
    get().reroute();
  },
  setMuted: (muted) => {
    set({ muted });
    savePrefs({ muted, batterySaver: get().batterySaver });
  },
  setBatterySaver: (batterySaver) => {
    set({ batterySaver });
    savePrefs({ muted: get().muted, batterySaver });
  },
  setDemoSpeed: (demoSpeed) => set({ demoSpeed }),
  setLive: (live) => set({ live: { ...get().live, ...live } }),
  setWakeLock: (wakeLock) => set({ wakeLock }),
  setLastCue: (lastCue) => set({ lastCue }),

  reroute: () => {
    const s = get();
    const fix = s.fixes[s.fixes.length - 1];
    if (!fix) return;
    const { plan, polar, glideMarginM } = flySettings(s.plan);
    const ctx = flyContext(flyData(glideMarginM));
    if (!ctx) return;
    let remaining: TaskPoint[] | null = null;
    if (plan) {
      const task = taskPoints(plan);
      remaining = task.slice(s.taskNext).map((p) => ({ lat: p.lat, lon: p.lon, name: p.name }));
    }
    const decision = decideTarget({
      pos: fix,
      altM: fix.alt === null ? null : fix.alt - config.fly.gpsAltSafetyM,
      thermals: ctx.thermals,
      // Ages grow while no new relay message arrives.
      live: s.live.thermals.map((t) => ({
        ...t,
        ageS: t.ageS + (s.live.at === null ? 0 : (Date.now() - s.live.at) / 1000),
      })),
      polar,
      windAt: ctx.windAt,
      elevationAt: ctx.elevationAt,
      ceilingAt: ctx.ceilingAt,
      airspace: ctx.airspace,
      remaining,
      glideMarginM,
    });
    set({ decision, decidedAt: Date.now() });
  },
}));

function taskOf(choice: PlanChoice) {
  const plan = planSettingsFor(choice);
  return plan ? taskPoints(plan) : null;
}

// Exposed for the E2E test and debugging, like the map and the plan store.
if (typeof window !== 'undefined')
  (window as unknown as { __thermalpathFly?: typeof useFlyStore }).__thermalpathFly = useFlyStore;
