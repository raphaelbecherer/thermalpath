import { create } from 'zustand';
import { config } from '../config';
import {
  DEFAULT_PLAN_SETTINGS,
  addTap,
  loadPlans,
  storePlans,
  upsertPlan,
  type PlanPoint,
  type PlanSettings,
  type SavedPlan,
  type TaskMode,
} from '../lib/plans';
import type { PolarId, PolarSpec } from '../lib/routing';
import { runPlanner, type PlanOutcome } from '../app/plan/runPlanner';
import { useAirspaceStore } from './airspaceStore';
import { useForecastStore } from './forecastStore';
import { useTerrainStore } from './terrainStore';
import { useHotspotStore } from './hotspotStore';

export type PlanStatus = 'idle' | 'computing' | 'needsArea' | 'done' | 'error';

type BBox = readonly [number, number, number, number];

interface PlanState extends PlanSettings {
  status: PlanStatus;
  /** Last planner outcome (route or the reason there is none). */
  outcome: PlanOutcome | null;
  /** 'areaUnavailable' when the task area could not be loaded after fitting the map. */
  error: 'areaUnavailable' | null;
  /** 0 = suggested route, 1.. = alternatives. */
  selected: number;
  /** The panel shows the task to edit, or the planned routes. */
  view: 'task' | 'route';
  saved: SavedPlan[];
  storageOk: boolean;
  /** Map fit request (seq so repeated requests fire). */
  fit: { bbox: BBox; seq: number } | null;
  /** Terrain updates seen while waiting for the task area. */
  areaWaits: number;
  setMode: (mode: TaskMode) => void;
  /** A map tap (or picked site): fills the launch, then the next point. */
  tap: (p: PlanPoint) => void;
  setLaunch: (p: PlanPoint) => void;
  /** Remove the launch (-1) or point i. */
  removePoint: (i: number) => void;
  clearTask: () => void;
  setPolarId: (id: PolarId) => void;
  setCustomPolar: (p: Partial<PolarSpec>) => void;
  setGlideMargin: (m: number) => void;
  compute: () => void;
  /** Called on terrain updates while waiting for the task area. */
  retryIfWaiting: () => void;
  select: (i: number) => void;
  /** Back to the task; the route stays on the map until something changes. */
  editTask: () => void;
  savePlan: (name: string) => void;
  loadPlan: (id: string) => void;
  deletePlan: (id: string) => void;
}

const storage = (): Storage | null => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
};

/** Settings changed: the old route no longer matches. */
const reset = {
  status: 'idle' as const,
  outcome: null,
  error: null,
  selected: 0,
  areaWaits: 0,
  view: 'task' as const,
};

const MAX_AREA_WAITS = 4;

function settingsOf(s: PlanState): PlanSettings {
  return {
    mode: s.mode,
    launch: s.launch,
    points: s.points,
    polarId: s.polarId,
    customPolar: s.customPolar,
    glideMarginM: s.glideMarginM,
  };
}

export const usePlanStore = create<PlanState>((set, get) => ({
  ...DEFAULT_PLAN_SETTINGS,
  status: 'idle',
  outcome: null,
  error: null,
  selected: 0,
  view: 'task',
  saved: loadPlans(storage()),
  storageOk: true,
  fit: null,
  areaWaits: 0,

  setMode: (mode) =>
    set({ mode, points: get().points.slice(0, mode === 'goal' ? 1 : 2), ...reset }),
  tap: (p) => set({ ...addTap(settingsOf(get()), p), ...reset }),
  setLaunch: (p) => set({ launch: p, ...reset }),
  removePoint: (i) =>
    set(
      i < 0
        ? { launch: null, ...reset }
        : { points: get().points.filter((_, j) => j !== i), ...reset },
    ),
  clearTask: () => set({ launch: null, points: [], ...reset }),
  setPolarId: (polarId) => set({ polarId, ...reset }),
  setCustomPolar: (p) => set({ customPolar: { ...get().customPolar, ...p }, ...reset }),
  setGlideMargin: (glideMarginM) => set({ glideMarginM, ...reset }),
  select: (selected) => set({ selected }),
  editTask: () => set({ view: 'task' }),

  compute: () => {
    const f = useForecastStore.getState();
    const a = useAirspaceStore.getState();
    const outcome = runPlanner(settingsOf(get()), {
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
      now: new Date(),
      hotspots: useHotspotStore.getState().provider,
      staleSince: f.staleSince,
    });
    if (outcome.kind === 'needsArea') {
      const s = get();
      if (s.status === 'needsArea') {
        // Already moved the map: wait for the forecast and terrain there, then give up.
        const areaWaits = s.areaWaits + 1;
        set(
          areaWaits > MAX_AREA_WAITS
            ? {
                status: 'error',
                error: 'areaUnavailable',
                outcome: null,
                areaWaits: 0,
                view: 'task',
              }
            : { areaWaits },
        );
        return;
      }
      set({
        status: 'needsArea',
        outcome: null,
        error: null,
        areaWaits: 0,
        fit: { bbox: outcome.bbox, seq: (s.fit?.seq ?? 0) + 1 },
      });
      return;
    }
    set({
      status: 'done',
      outcome,
      error: null,
      selected: 0,
      areaWaits: 0,
      view: outcome.kind === 'done' ? 'route' : 'task',
    });
  },

  retryIfWaiting: () => {
    if (get().status === 'needsArea') get().compute();
  },

  savePlan: (name) => {
    const s = get();
    const f = useForecastStore.getState();
    const plan: SavedPlan = {
      ...settingsOf(s),
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim() || s.launch?.name || 'Plan',
      savedAt: new Date().toISOString(),
      date: f.date,
      hour: f.hour,
    };
    const saved = upsertPlan(s.saved, plan);
    set({ saved, storageOk: storePlans(storage(), saved) });
  },
  loadPlan: (id) => {
    const p = get().saved.find((x) => x.id === id);
    if (!p) return;
    set({
      mode: p.mode,
      launch: p.launch,
      points: p.points,
      polarId: p.polarId,
      customPolar: p.customPolar,
      glideMarginM: p.glideMarginM,
      ...reset,
    });
  },
  deletePlan: (id) => {
    const saved = get().saved.filter((p) => p.id !== id);
    set({ saved, storageOk: storePlans(storage(), saved) });
  },
}));

// Exposed for the E2E test and debugging, like the map.
if (typeof window !== 'undefined')
  (window as unknown as { __thermalpathPlan?: typeof usePlanStore }).__thermalpathPlan =
    usePlanStore;
