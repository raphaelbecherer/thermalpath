import { DEFAULT_POLAR_ID, POLAR_PRESETS, type PolarId, type PolarSpec } from '../routing/polar';

/** Goal: launch → goal. Triangle: launch → TP1 → TP2 → back to launch. */
export type TaskMode = 'goal' | 'triangle';

export interface PlanPoint {
  lat: number;
  lon: number;
  name?: string;
  /** Launch site id, if picked from the site list. */
  siteId?: string;
  /** Launch altitude (m MSL), e.g. a site's launch elevation. */
  altitude?: number;
}

export interface PlanSettings {
  mode: TaskMode;
  launch: PlanPoint | null;
  /** Goal (goal mode, 1 point) or the turnpoints (triangle mode, 2 points), in order. */
  points: PlanPoint[];
  polarId: PolarId;
  customPolar: PolarSpec;
  glideMarginM: number;
}

export interface SavedPlan extends PlanSettings {
  id: string;
  name: string;
  /** ISO time. */
  savedAt: string;
  /** Forecast day and hour the plan was made for (informational). */
  date?: string;
  hour?: number;
}

export const PLANS_STORAGE_KEY = 'thermalpath.plans.v1';
export const MAX_SAVED_PLANS = 50;

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  mode: 'goal',
  launch: null,
  points: [],
  polarId: DEFAULT_POLAR_ID,
  customPolar: { ...POLAR_PRESETS[DEFAULT_POLAR_ID] },
  glideMarginM: 300,
};

/** How many points after the launch a mode needs. */
export function pointsNeeded(mode: TaskMode): number {
  return mode === 'goal' ? 1 : 2;
}

export function isComplete(s: Pick<PlanSettings, 'mode' | 'launch' | 'points'>): boolean {
  return s.launch !== null && s.points.length >= pointsNeeded(s.mode);
}

/** Launch, turnpoints, goal (a triangle closes at the launch). Empty if incomplete. */
export function taskPoints(s: Pick<PlanSettings, 'mode' | 'launch' | 'points'>): PlanPoint[] {
  if (!isComplete(s) || !s.launch) return [];
  const pts = s.points.slice(0, pointsNeeded(s.mode));
  return s.mode === 'goal' ? [s.launch, ...pts] : [s.launch, ...pts, s.launch];
}

/**
 * Where the next map tap goes: the launch first, then the remaining points; a complete task
 * replaces its last point.
 */
export function addTap(s: PlanSettings, p: PlanPoint): Pick<PlanSettings, 'launch' | 'points'> {
  if (!s.launch) return { launch: p, points: s.points };
  const n = pointsNeeded(s.mode);
  const points = s.points.slice(0, n);
  if (points.length < n) return { launch: s.launch, points: [...points, p] };
  return { launch: s.launch, points: [...points.slice(0, n - 1), p] };
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

function parsePoint(x: unknown): PlanPoint | null {
  if (!isObj(x) || !num(x.lat) || !num(x.lon)) return null;
  if (Math.abs(x.lat) > 90 || Math.abs(x.lon) > 180) return null;
  const p: PlanPoint = { lat: x.lat, lon: x.lon };
  if (typeof x.name === 'string') p.name = x.name.slice(0, 80);
  if (typeof x.siteId === 'string') p.siteId = x.siteId;
  if (num(x.altitude)) p.altitude = x.altitude;
  return p;
}

function parsePolar(x: unknown): PolarSpec | null {
  if (!isObj(x)) return null;
  const { trimSpeedKmh, bestGlide, minSinkMs, maxSpeedKmh } = x;
  if (!num(trimSpeedKmh) || !num(bestGlide) || !num(minSinkMs) || !num(maxSpeedKmh)) return null;
  return { trimSpeedKmh, bestGlide, minSinkMs, maxSpeedKmh };
}

const POLAR_IDS: PolarId[] = ['en-a', 'en-b', 'en-c', 'custom'];

/** Validate one stored plan; null if unusable. Unknown fields are dropped. */
export function parsePlan(x: unknown): SavedPlan | null {
  if (!isObj(x) || typeof x.id !== 'string' || typeof x.name !== 'string') return null;
  const mode: TaskMode = x.mode === 'triangle' ? 'triangle' : x.mode === 'goal' ? 'goal' : 'goal';
  if (x.mode !== 'goal' && x.mode !== 'triangle') return null;
  const launch = x.launch === null ? null : parsePoint(x.launch);
  if (x.launch !== null && !launch) return null;
  if (!Array.isArray(x.points)) return null;
  const points = x.points.map(parsePoint);
  if (points.some((p) => !p)) return null;
  const polarId = POLAR_IDS.includes(x.polarId as PolarId) ? (x.polarId as PolarId) : null;
  if (!polarId) return null;
  const plan: SavedPlan = {
    id: x.id,
    name: x.name.slice(0, 80),
    savedAt: typeof x.savedAt === 'string' ? x.savedAt : new Date(0).toISOString(),
    mode,
    launch,
    points: (points as PlanPoint[]).slice(0, pointsNeeded(mode)),
    polarId,
    customPolar: parsePolar(x.customPolar) ?? { ...POLAR_PRESETS[DEFAULT_POLAR_ID] },
    glideMarginM: num(x.glideMarginM) ? x.glideMarginM : DEFAULT_PLAN_SETTINGS.glideMarginM,
  };
  if (typeof x.date === 'string') plan.date = x.date;
  if (num(x.hour)) plan.hour = x.hour;
  return plan;
}

/** Parse the stored list (newest first); invalid entries are skipped. */
export function parsePlans(text: string | null): SavedPlan[] {
  if (!text) return [];
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return [];
  }
  const list = isObj(json) && Array.isArray(json.plans) ? json.plans : [];
  return list
    .map(parsePlan)
    .filter((p): p is SavedPlan => p !== null)
    .slice(0, MAX_SAVED_PLANS);
}

export function serializePlans(plans: readonly SavedPlan[]): string {
  return JSON.stringify({ version: 1, plans: plans.slice(0, MAX_SAVED_PLANS) });
}

/** Insert or replace (same id) at the front. */
export function upsertPlan(plans: readonly SavedPlan[], plan: SavedPlan): SavedPlan[] {
  return [plan, ...plans.filter((p) => p.id !== plan.id)].slice(0, MAX_SAVED_PLANS);
}

export type PlanStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function loadPlans(storage: PlanStorage | null): SavedPlan[] {
  try {
    return parsePlans(storage?.getItem(PLANS_STORAGE_KEY) ?? null);
  } catch {
    return [];
  }
}

/** Returns false if the storage refused (private mode, quota). */
export function storePlans(storage: PlanStorage | null, plans: readonly SavedPlan[]): boolean {
  try {
    if (!storage) return false;
    storage.setItem(PLANS_STORAGE_KEY, serializePlans(plans));
    return true;
  } catch {
    return false;
  }
}
