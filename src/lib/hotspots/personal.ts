import type { HotspotProvider } from '../scoring/evaluate';
import { distanceM, type LatLon } from '../routing/geo';
import type { FlightAnalysis, IgcFlight } from '../igc';

/** A thermal kept from an uploaded flight (IndexedDB, local only). */
export interface StoredThermal extends LatLon {
  /** UTC ms of entry. */
  time: number;
  avgClimb: number;
  heightGain: number;
  durationS: number;
}

/** What is kept of an uploaded flight: its thermals and a coarse trace of where it went. */
export interface StoredFlight {
  id: string;
  /** File name as uploaded. */
  name: string;
  /** UTC date of the flight, "YYYY-MM-DD". */
  date: string;
  takeoff: LatLon & { time: number };
  durationS: number;
  trackKm: number;
  thermals: StoredThermal[];
  /** Points every `coverageSpacingM` along the flown track, [lat, lon] (5-decimal rounded). */
  coverage: Array<[number, number]>;
  addedAt: number;
}

export interface HotspotConfig {
  /** Gaussian kernel of one thermal (m). */
  thermalSigmaM: number;
  /** Gaussian kernel of the flown track ("you were here") (m). */
  coverageSigmaM: number;
  /** Track points kept every … m. */
  coverageSpacingM: number;
  /** Grid cell size (m). */
  cellSizeM: number;
  /** Thermal weight = clamp(avgClimb / climbRef, weightMin, weightMax). */
  climbRef: number;
  weightMin: number;
  weightMax: number;
  /** H = 1 − exp(−K / thermalSaturation), K = weighted thermal kernel sum (1 at a thermal). */
  thermalSaturation: number;
  /** c = 1 − exp(−C / coverageSaturation), C = number of passes over a point. */
  coverageSaturation: number;
  /** Neutral value (no data) — the score's hotspot default. */
  neutral: number;
  /** A point flown over (c = 1) without any thermal is lowered by this much. */
  noThermalPenalty: number;
  /** Below this H and c there is no data (undefined). */
  minSignal: number;
}

export const DEFAULT_HOTSPOT_CONFIG: HotspotConfig = {
  thermalSigmaM: 600,
  coverageSigmaM: 1000,
  coverageSpacingM: 500,
  cellSizeM: 250,
  climbRef: 1.5,
  weightMin: 0.4,
  weightMax: 1.5,
  thermalSaturation: 1.5,
  coverageSaturation: 2,
  neutral: 0.5,
  noThermalPenalty: 0.2,
  minSignal: 0.03,
};

/** Stable id of a flight: date, first and last fix time and fix count. */
export function flightId(f: IgcFlight): string {
  const first = f.fixes[0]?.time ?? 0;
  const last = f.fixes[f.fixes.length - 1]?.time ?? 0;
  return `${f.header.date}-${first.toString(36)}-${last.toString(36)}-${f.fixes.length}`;
}

const r5 = (x: number) => Math.round(x * 1e5) / 1e5;

/** Reduce an analysed flight to what the personal hotspot layer needs. */
export function toStoredFlight(
  name: string,
  flight: IgcFlight,
  a: FlightAnalysis,
  addedAt: number,
  cfg: HotspotConfig = DEFAULT_HOTSPOT_CONFIG,
): StoredFlight {
  const s = a.stats;
  const coverage: Array<[number, number]> = [];
  let last: LatLon | null = null;
  for (let i = s.takeoffIndex; i <= s.landingIndex; i++) {
    const p = a.points[i]!;
    if (!last || distanceM(last, p) >= cfg.coverageSpacingM) {
      coverage.push([r5(p.lat), r5(p.lon)]);
      last = p;
    }
  }
  return {
    id: flightId(flight),
    name,
    date: flight.header.date,
    takeoff: { lat: s.takeoff.lat, lon: s.takeoff.lon, time: s.takeoff.time },
    durationS: s.durationS,
    trackKm: s.trackKm,
    thermals: a.thermals.map((t) => ({
      // The circling entry is closer to the trigger than the drifted centre.
      lat: r5(t.entry.lat),
      lon: r5(t.entry.lon),
      time: t.entryTime,
      avgClimb: Math.round(t.avgClimb * 100) / 100,
      heightGain: Math.round(t.heightGain),
      durationS: Math.round(t.durationS),
    })),
    coverage,
    addedAt,
  };
}

/**
 * Sparse kernel-density grid of personal thermals and flown coverage. Cells are ~cellSizeM on
 * a global lat/lon lattice (lon spacing scaled at `latRef`); only cells with data exist.
 */
export interface HotspotGrid {
  dLat: number;
  dLon: number;
  latRef: number;
  /** key → [thermal kernel sum K, coverage passes C]. */
  cells: Map<number, [number, number]>;
  bbox: [number, number, number, number] | null;
  thermalCount: number;
  flightCount: number;
  config: HotspotConfig;
}

const KEY_STRIDE = 1 << 22;
const key = (ix: number, iy: number) => (iy + KEY_STRIDE / 2) * KEY_STRIDE + ix + KEY_STRIDE / 2;

function addKernel(
  g: HotspotGrid,
  lat: number,
  lon: number,
  sigmaM: number,
  weight: number,
  slot: 0 | 1,
) {
  const cell = g.config.cellSizeM;
  const r = Math.ceil((3 * sigmaM) / cell);
  const cx = Math.floor(lon / g.dLon);
  const cy = Math.floor(lat / g.dLat);
  const mLon = g.dLon * 111_195 * Math.cos((g.latRef * Math.PI) / 180);
  const mLat = g.dLat * 111_195;
  const inv = 1 / (2 * sigmaM * sigmaM);
  for (let iy = cy - r; iy <= cy + r; iy++) {
    const dy = ((iy + 0.5) * g.dLat - lat) * (mLat / g.dLat);
    for (let ix = cx - r; ix <= cx + r; ix++) {
      const dx = ((ix + 0.5) * g.dLon - lon) * (mLon / g.dLon);
      const d2 = dx * dx + dy * dy;
      if (d2 > 9 * sigmaM * sigmaM) continue;
      const w = weight * Math.exp(-d2 * inv);
      const k = key(ix, iy);
      let c = g.cells.get(k);
      if (!c) {
        c = [0, 0];
        g.cells.set(k, c);
      }
      c[slot] += w;
    }
  }
}

/** Build the personal hotspot grid from stored flights (pure; a few ms per flight). */
export function buildHotspotGrid(
  flights: readonly StoredFlight[],
  cfg: HotspotConfig = DEFAULT_HOTSPOT_CONFIG,
): HotspotGrid {
  let latSum = 0;
  let latN = 0;
  for (const f of flights)
    for (const [lat] of f.coverage) {
      latSum += lat;
      latN++;
    }
  const latRef = latN > 0 ? latSum / latN : 47;
  const dLat = cfg.cellSizeM / 111_195;
  const dLon = dLat / Math.max(0.2, Math.cos((latRef * Math.PI) / 180));
  const g: HotspotGrid = {
    dLat,
    dLon,
    latRef,
    cells: new Map(),
    bbox: null,
    thermalCount: 0,
    flightCount: flights.length,
    config: cfg,
  };
  // One straight pass gives C ≈ 1 on the track: the kernel line integral is σ√(2π)/spacing.
  const passNorm = cfg.coverageSpacingM / (cfg.coverageSigmaM * Math.sqrt(2 * Math.PI));
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  const extend = (lat: number, lon: number) => {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  };
  for (const f of flights) {
    for (const [lat, lon] of f.coverage) {
      addKernel(g, lat, lon, cfg.coverageSigmaM, passNorm, 1);
      extend(lat, lon);
    }
    for (const t of f.thermals) {
      const weight = Math.min(cfg.weightMax, Math.max(cfg.weightMin, t.avgClimb / cfg.climbRef));
      addKernel(g, t.lat, t.lon, cfg.thermalSigmaM, weight, 0);
      extend(t.lat, t.lon);
      g.thermalCount++;
    }
  }
  if (Number.isFinite(w)) {
    const padLat = (3 * cfg.coverageSigmaM) / 111_195;
    const padLon = padLat / Math.max(0.2, Math.cos((latRef * Math.PI) / 180));
    g.bbox = [w - padLon, s - padLat, e + padLon, n + padLat];
  }
  return g;
}

export interface HotspotSample {
  /** 0..1 hotspot strength (neutral = config.neutral). */
  value: number;
  /** 0..1 how much data backs it. */
  density: number;
  /** Thermal part H (0..1) and coverage part c (0..1). */
  thermal: number;
  coverage: number;
}

/**
 * Hotspot at a point, or undefined without data. H = 1 − exp(−K/Ks) from nearby thermals,
 * c = 1 − exp(−C/Cs) from how often you flew there:
 * value = neutral + (1 − neutral)·H − penalty·c·(1 − H); density = max(H, c).
 * A thermal raises the value above neutral; flying over a place often without finding one
 * lowers it a little.
 */
export function sampleHotspot(g: HotspotGrid, lat: number, lon: number): HotspotSample | undefined {
  const c = g.cells.get(key(Math.floor(lon / g.dLon), Math.floor(lat / g.dLat)));
  if (!c) return undefined;
  const cfg = g.config;
  const h = 1 - Math.exp(-c[0] / cfg.thermalSaturation);
  const cov = 1 - Math.exp(-c[1] / cfg.coverageSaturation);
  if (h < cfg.minSignal && cov < cfg.minSignal) return undefined;
  const value = cfg.neutral + (1 - cfg.neutral) * h - cfg.noThermalPenalty * cov * (1 - h);
  return {
    value: Math.min(1, Math.max(0, value)),
    density: Math.max(h, cov),
    thermal: h,
    coverage: cov,
  };
}

/** The personal grid as a score {@link HotspotProvider}. */
export function personalHotspotProvider(g: HotspotGrid): HotspotProvider {
  return {
    valueAt: (lat, lon) => sampleHotspot(g, lat, lon)?.value,
    densityAt: (lat, lon) => sampleHotspot(g, lat, lon)?.density,
  };
}

/**
 * Combine hotspot sources (personal, KK7): where several have data, the values are averaged
 * weighted by their densities; the density is the highest one.
 */
export function combineHotspots(providers: readonly HotspotProvider[]): HotspotProvider {
  if (providers.length === 1) return providers[0]!;
  const at = (lat: number, lon: number) => {
    let sum = 0;
    let wsum = 0;
    let dmax = -1;
    for (const p of providers) {
      const v = p.valueAt(lat, lon);
      if (v === undefined || Number.isNaN(v)) continue;
      const d = p.densityAt(lat, lon) ?? 0.5;
      const w = Math.max(0.05, d);
      sum += v * w;
      wsum += w;
      dmax = Math.max(dmax, d);
    }
    return wsum > 0 ? { value: sum / wsum, density: dmax } : undefined;
  };
  return {
    valueAt: (lat, lon) => at(lat, lon)?.value,
    densityAt: (lat, lon) => at(lat, lon)?.density,
  };
}
