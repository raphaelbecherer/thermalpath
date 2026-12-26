/**
 * Deterministic generator for synthetic but realistic IGC flights (no real flights were
 * available). A flight is a list of segments (ground, glide, thermal, …) flown in a constant
 * wind; the generator returns the IGC text and the ground truth (where and when each thermal
 * was flown).
 */

export type Segment =
  | { kind: 'ground'; seconds: number }
  | { kind: 'glide'; seconds: number; heading: number; sink?: number }
  /** Glide until the altitude is at or below `alt`. */
  | { kind: 'glideTo'; alt: number; heading: number; sink?: number }
  /** Glide to a place, always heading straight for it. */
  | { kind: 'to'; lat: number; lon: number; sink?: number }
  | { kind: 'thermal'; climb: number; gain: number; dir?: 1 | -1; radius?: number }
  /** Circling without lift (searching), with the given sink. */
  | { kind: 'search'; seconds: number; sink: number }
  /** Alternating 90° turns, not circling. */
  | { kind: 'sturns'; seconds: number; heading: number }
  /** Straight-line climb (ridge / convergence): not circling. */
  | { kind: 'straightClimb'; seconds: number; heading: number; climb: number };

export interface SynthOptions {
  date: string; // YYYY-MM-DD
  startUtc: string; // HH:MM:SS
  lat: number;
  lon: number;
  alt: number;
  /** Fix interval (s). */
  interval: number;
  wind: { speed: number; fromDeg: number };
  airspeed: number;
  segments: Segment[];
  seed: number;
  /** Write 00000 pressure altitudes (GPS-only logger). */
  gpsOnly?: boolean;
  header?: Record<string, string>;
}

export interface TruthThermal {
  start: number; // UTC ms
  end: number;
  climb: number;
  gain: number;
  lat: number; // centre at entry
  lon: number;
}

export interface SynthFlight {
  text: string;
  thermals: TruthThermal[];
  fixCount: number;
  /** UTC ms of takeoff (end of the first ground segment) and landing. */
  takeoff: number;
  landing: number;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const M_PER_DEG = 111_195;

function fmtLat(lat: number): string {
  const h = lat < 0 ? 'S' : 'N';
  let deg = Math.floor(Math.abs(lat));
  let mmm = Math.round((Math.abs(lat) - deg) * 60_000);
  if (mmm >= 60_000) {
    deg += 1;
    mmm -= 60_000;
  }
  return `${String(deg).padStart(2, '0')}${String(mmm).padStart(5, '0')}${h}`;
}

function fmtLon(lon: number): string {
  const h = lon < 0 ? 'W' : 'E';
  let deg = Math.floor(Math.abs(lon));
  let mmm = Math.round((Math.abs(lon) - deg) * 60_000);
  if (mmm >= 60_000) {
    deg += 1;
    mmm -= 60_000;
  }
  return `${String(deg).padStart(3, '0')}${String(mmm).padStart(5, '0')}${h}`;
}

function fmtAlt(a: number): string {
  const r = Math.round(a);
  return r < 0 ? `-${String(-r).padStart(4, '0')}` : String(r).padStart(5, '0');
}

function fmtTime(ms: number): string {
  const d = new Date(ms);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

export function synthesizeFlight(o: SynthOptions): SynthFlight {
  const rnd = mulberry32(o.seed);
  const noise = (amp: number) => (rnd() + rnd() + rnd() - 1.5) * amp; // ~triangular
  const dt = o.interval;
  let time = Date.parse(`${o.date}T${o.startUtc}Z`);
  let lat = o.lat;
  let lon = o.lon;
  let alt = o.alt;
  const lines: string[] = [];
  const thermals: TruthThermal[] = [];
  // Wind blows towards fromDeg + 180.
  const wRad = ((o.wind.fromDeg + 180) * Math.PI) / 180;
  const wN = Math.cos(wRad) * o.wind.speed;
  const wE = Math.sin(wRad) * o.wind.speed;
  let heading = 90;
  let fixes = 0;
  let takeoff = NaN;
  let landing = NaN;

  const emit = (onGround: boolean) => {
    const jitter = onGround ? 1.5 : 2;
    const la = lat + noise(jitter) / M_PER_DEG;
    const lo = lon + noise(jitter) / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
    const baro = alt + noise(0.6);
    const gps = alt + 38 + noise(3);
    lines.push(
      `B${fmtTime(time)}${fmtLat(la)}${fmtLon(lo)}A${fmtAlt(o.gpsOnly ? 0 : baro)}${fmtAlt(gps)}`,
    );
    fixes++;
  };
  const move = (vN: number, vE: number, vz: number) => {
    lat += ((vN + wN) * dt) / M_PER_DEG;
    lon += ((vE + wE) * dt) / (M_PER_DEG * Math.cos((lat * Math.PI) / 180));
    alt += vz * dt;
    time += dt * 1000;
  };
  const fly = (h: number, vz: number) => {
    const r = (h * Math.PI) / 180;
    move(Math.cos(r) * o.airspeed, Math.sin(r) * o.airspeed, vz);
    emit(false);
  };

  emit(true);
  for (const s of o.segments) {
    switch (s.kind) {
      case 'ground': {
        if (!Number.isNaN(takeoff)) landing = time;
        for (let k = 0; k < s.seconds / dt; k++) {
          time += dt * 1000;
          emit(true);
        }
        if (Number.isNaN(takeoff)) takeoff = time;
        break;
      }
      case 'glide':
        heading = s.heading;
        for (let k = 0; k < s.seconds / dt; k++) fly(heading + noise(4), -(s.sink ?? 1.2));
        break;
      case 'glideTo':
        heading = s.heading;
        while (alt > s.alt) fly(heading + noise(4), -(s.sink ?? 1.2));
        break;
      case 'to': {
        // Within one step of the target counts as there.
        const near = o.airspeed * dt;
        for (;;) {
          const dN = (s.lat - lat) * M_PER_DEG;
          const dE = (s.lon - lon) * M_PER_DEG * Math.cos((lat * Math.PI) / 180);
          if (Math.hypot(dN, dE) <= near) break;
          heading = (Math.atan2(dE, dN) * 180) / Math.PI;
          fly(heading + noise(4), -(s.sink ?? 1.2));
        }
        break;
      }
      case 'straightClimb':
        heading = s.heading;
        for (let k = 0; k < s.seconds / dt; k++) fly(heading + noise(3), s.climb);
        break;
      case 'sturns':
        for (let k = 0; k < s.seconds / dt; k++) {
          const phase = Math.floor((k * dt) / 10) % 2 === 0 ? 45 : -45;
          fly(s.heading + phase, -1.2);
        }
        break;
      case 'search':
      case 'thermal': {
        const radius = s.kind === 'thermal' ? (s.radius ?? 35) : 40;
        const dir = s.kind === 'thermal' ? (s.dir ?? 1) : 1;
        const omega = ((o.airspeed / radius) * 180) / Math.PI; // °/s
        const seconds = s.kind === 'thermal' ? s.gain / s.climb : s.seconds;
        const start = time;
        const entry = { lat, lon };
        for (let k = 0; k < seconds / dt; k++) {
          heading = (heading + dir * omega * dt) % 360;
          // Lift varies around the circle (core on one side) and with the bubble.
          const vz =
            s.kind === 'thermal'
              ? s.climb + 0.6 * Math.sin((heading * Math.PI) / 180) + noise(0.4)
              : -s.sink;
          fly(heading, vz);
        }
        if (s.kind === 'thermal')
          thermals.push({
            start,
            end: time,
            climb: s.climb,
            gain: s.gain,
            lat: entry.lat,
            lon: entry.lon,
          });
        break;
      }
    }
  }
  const h = o.header ?? {};
  const [y, m, d] = o.date.split('-');
  const head = [
    'AXTP001 ThermalPath synthetic flight',
    `HFDTEDATE:${d}${m}${y!.slice(2)},01`,
    `HFPLTPILOTINCHARGE:${h.pilot ?? 'Test Pilot'}`,
    `HFGTYGLIDERTYPE:${h.glider ?? 'Synthetic EN-B'}`,
    `HFGIDGLIDERID:${h.id ?? 'TP-1'}`,
    `HFSITSITE:${h.site ?? 'Synthetic'}`,
    'HFFTYFRTYPE:ThermalPath,generator',
    'LXTPThis file was generated for tests; it is not a real flight.',
  ];
  return {
    text: [...head, ...lines, 'GXTP0000', ''].join('\r\n'),
    thermals,
    fixCount: fixes,
    takeoff,
    landing,
  };
}

/** 3 h cross-country flight from Feuerkogel with eleven known thermals (two of them weak). */
export const XC_3H: SynthOptions = {
  date: '2026-07-15',
  startUtc: '09:55:00',
  lat: 47.816,
  lon: 13.723,
  alt: 1590,
  interval: 1,
  wind: { speed: 3, fromDeg: 270 },
  airspeed: 10,
  seed: 42,
  header: { site: 'Feuerkogel' },
  segments: [
    { kind: 'ground', seconds: 300 },
    { kind: 'glide', seconds: 120, heading: 90 },
    { kind: 'thermal', climb: 2.5, gain: 900 },
    { kind: 'glide', seconds: 600, heading: 80 },
    { kind: 'thermal', climb: 1.8, gain: 800, dir: -1 },
    { kind: 'search', seconds: 60, sink: 1.0 },
    { kind: 'glide', seconds: 500, heading: 100 },
    { kind: 'thermal', climb: 0.6, gain: 180 },
    { kind: 'glide', seconds: 300, heading: 90 },
    { kind: 'thermal', climb: 3.0, gain: 1000, dir: -1 },
    { kind: 'sturns', seconds: 60, heading: 150 },
    { kind: 'glide', seconds: 700, heading: 150 },
    { kind: 'thermal', climb: 2.0, gain: 700 },
    { kind: 'glide', seconds: 600, heading: 270 },
    { kind: 'thermal', climb: 0.8, gain: 200, dir: -1 },
    { kind: 'straightClimb', seconds: 90, heading: 270, climb: 1.0 },
    { kind: 'glide', seconds: 400, heading: 280 },
    { kind: 'thermal', climb: 2.2, gain: 900 },
    { kind: 'glide', seconds: 800, heading: 300 },
    { kind: 'thermal', climb: 1.5, gain: 600, dir: -1 },
    { kind: 'glide', seconds: 600, heading: 250 },
    { kind: 'thermal', climb: 2.0, gain: 800 },
    { kind: 'glide', seconds: 700, heading: 200 },
    { kind: 'thermal', climb: 1.2, gain: 500, dir: -1 },
    { kind: 'glide', seconds: 400, heading: 220 },
    { kind: 'thermal', climb: 1.8, gain: 500 },
    { kind: 'glideTo', alt: 480, heading: 240 },
    { kind: 'ground', seconds: 180 },
  ],
};

/** 40 min local flight, GPS-only logger, 2 s interval, two thermals. */
export const LOCAL_GPS: SynthOptions = {
  date: '2026-06-02',
  startUtc: '11:20:00',
  lat: 47.876,
  lon: 13.736,
  alt: 830,
  interval: 2,
  wind: { speed: 2, fromDeg: 0 },
  airspeed: 9.5,
  seed: 7,
  gpsOnly: true,
  header: { site: 'Gmundnerberg', pilot: 'Jane Example', glider: 'Synthetic EN-A', id: 'TP-2' },
  segments: [
    { kind: 'ground', seconds: 120 },
    { kind: 'glide', seconds: 90, heading: 200 },
    { kind: 'thermal', climb: 1.6, gain: 600 },
    { kind: 'glide', seconds: 300, heading: 170 },
    { kind: 'thermal', climb: 2.1, gain: 500, dir: -1 },
    { kind: 'glide', seconds: 500, heading: 350 },
    { kind: 'glideTo', alt: 450, heading: 20 },
    { kind: 'ground', seconds: 60 },
  ],
};

/**
 * Fly-mode demo and E2E replay: ~50 min airborne from the start (2 s fixes, GPS-only) east of
 * Feuerkogel, three thermals and glides, landing approach at the end.
 */
export const FLY_DEMO: SynthOptions = {
  date: '2026-07-15',
  startUtc: '11:00:00',
  lat: 47.818,
  lon: 13.73,
  alt: 1750,
  interval: 2,
  wind: { speed: 3, fromDeg: 270 },
  airspeed: 10,
  seed: 11,
  gpsOnly: true,
  header: { site: 'Feuerkogel', pilot: 'Demo Pilot', glider: 'Synthetic EN-B', id: 'TP-DEMO' },
  segments: [
    { kind: 'glide', seconds: 90, heading: 90 },
    { kind: 'thermal', climb: 2.2, gain: 600 },
    { kind: 'glide', seconds: 240, heading: 60 },
    { kind: 'thermal', climb: 1.6, gain: 400, dir: -1 },
    { kind: 'glide', seconds: 300, heading: 120 },
    { kind: 'thermal', climb: 2.5, gain: 700 },
    { kind: 'glide', seconds: 400, heading: 200 },
    { kind: 'glideTo', alt: 700, heading: 220 },
  ],
};

/**
 * The sample flight of the Learn tab: 4 h from Feuerkogel along the ridges to the Sengsengebirge
 * and back to Ebensee, thirteen thermals. Laid out against the real terrain: it stays at least
 * 100 m above the ground between take-off and the landing approach.
 */
export const SAMPLE_XC: SynthOptions = {
  date: '2023-07-08',
  startUtc: '09:41:00',
  lat: 47.8161,
  lon: 13.7236,
  alt: 1536,
  interval: 3,
  wind: { speed: 1.3, fromDeg: 290 },
  airspeed: 10.5,
  seed: 2023,
  header: { site: 'Feuerkogel', pilot: 'Simulated', glider: 'EN-B', id: 'TP-SAMPLE' },
  segments: [
    { kind: 'ground', seconds: 240 },
    { kind: 'glide', seconds: 45, heading: 110 },
    { kind: 'thermal', climb: 1.3, gain: 420 },
    { kind: 'glide', seconds: 130, heading: 60 },
    { kind: 'thermal', climb: 2.1, gain: 760, dir: -1 },
    { kind: 'to', lat: 47.866, lon: 13.829, sink: 1.1 },
    { kind: 'thermal', climb: 2.4, gain: 1130 },
    { kind: 'to', lat: 47.826, lon: 13.93, sink: 1.15 },
    { kind: 'thermal', climb: 0.7, gain: 230, dir: -1 },
    { kind: 'to', lat: 47.803, lon: 14.012, sink: 1.0 },
    { kind: 'thermal', climb: 2.9, gain: 1020 },
    { kind: 'to', lat: 47.849, lon: 14.121, sink: 1.1 },
    { kind: 'thermal', climb: 1.9, gain: 860, dir: -1 },
    { kind: 'to', lat: 47.804, lon: 14.255, sink: 1.1 },
    { kind: 'search', seconds: 60, sink: 0.6 },
    { kind: 'thermal', climb: 1.5, gain: 620 },
    { kind: 'to', lat: 47.79, lon: 14.318, sink: 0.9 },
    { kind: 'thermal', climb: 3.3, gain: 840 },
    { kind: 'to', lat: 47.803, lon: 14.25, sink: 1.0 },
    { kind: 'thermal', climb: 1.7, gain: 660, dir: -1 },
    { kind: 'to', lat: 47.853, lon: 14.126, sink: 1.0 },
    { kind: 'thermal', climb: 0.6, gain: 170 },
    { kind: 'straightClimb', seconds: 90, heading: 255, climb: 0.9 },
    { kind: 'thermal', climb: 2.2, gain: 1010, dir: -1 },
    { kind: 'to', lat: 47.806, lon: 14.01, sink: 1.0 },
    { kind: 'thermal', climb: 2.5, gain: 960 },
    { kind: 'to', lat: 47.828, lon: 13.93, sink: 1.15 },
    { kind: 'thermal', climb: 1.4, gain: 720, dir: -1 },
    { kind: 'to', lat: 47.866, lon: 13.836, sink: 1.0 },
    { kind: 'to', lat: 47.815, lon: 13.785, sink: 1.1 },
    { kind: 'search', seconds: 165, sink: 2.4 },
    { kind: 'to', lat: 47.806, lon: 13.782, sink: 1.2 },
    { kind: 'glideTo', alt: 425, heading: 290, sink: 1.2 },
    { kind: 'ground', seconds: 150 },
  ],
};
