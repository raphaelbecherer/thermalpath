import { describe, expect, it } from 'vitest';
import i18n from '../../src/i18n';
import {
  CALM,
  bestGlide,
  distanceM,
  polarFor,
  rectArea,
  type ThermalCluster,
} from '../../src/lib/routing';
import { parseIgc } from '../../src/lib/igc';
import {
  DEFAULT_LIVE_BOOST,
  INITIAL_CUE_STATE,
  advanceTask,
  bearingLabel,
  bestReachableThermal,
  chooseHeading,
  compassFromOrientation,
  cueClimb,
  cueDistance,
  cueText,
  decideTarget,
  flyAreaBBox,
  flyRouteConfig,
  freshness,
  glideToTarget,
  gpsVario,
  groundTrack,
  liveBoost,
  marginClass,
  marginConfigFor,
  mergeLiveThermals,
  needsArea,
  needsResubscribe,
  parseRelayMessage,
  relativeBearing,
  shortWay,
  relaySocketUrl,
  replayAt,
  replayTrack,
  shouldSpeak,
  trimFixes,
  type DecideInput,
  type FlyTarget,
  type GpsFix,
  type LiveThermal,
  type Translate,
} from '../../src/lib/fly';
import { FLY_DEMO, synthesizeFlight } from './helpers/igcSynth';
import demoText from '../fixtures/igc/fly-demo.igc?raw';

const LAT = 47.8;
const KM_LON = 1 / (111.32 * Math.cos((LAT * Math.PI) / 180));
const east = (km: number) => ({ lat: LAT, lon: 13 + km * KM_LON });
const polar = polarFor('en-b');

/** Deterministic pseudo-noise in [-1, 1]. */
const noise = (i: number) => Math.sin(i * 12.9898) * 0.5 + Math.sin(i * 78.233) * 0.5;

function fixes(n: number, climb: number, dtS = 1, altNoise = 0): GpsFix[] {
  return Array.from({ length: n }, (_, i) => ({
    time: 1_000_000 + i * dtS * 1000,
    ...east(i * dtS * 0.01),
    alt: 1500 + climb * i * dtS + altNoise * noise(i),
  }));
}

let nextId = 0;
const thermal = (km: number, over: Partial<ThermalCluster> = {}): ThermalCluster => ({
  id: nextId++,
  ...east(km),
  score: 70,
  confidence: 0.7,
  climb: 2.5,
  ceiling: 2500,
  elevation: 500,
  cells: 4,
  ...over,
});

describe('GPS vario', () => {
  it('recovers a steady climb from noisy GPS altitudes', () => {
    const v = gpsVario(fixes(30, 2.0, 1, 3))!;
    expect(v).toBeGreaterThan(1.5);
    expect(v).toBeLessThan(2.5);
    expect(gpsVario(fixes(30, -1.2, 1, 0))).toBeCloseTo(-1.2, 5);
  });

  it('needs enough fixes and time span, and skips poor vertical accuracy', () => {
    expect(gpsVario([])).toBeNull();
    expect(gpsVario(fixes(2, 1))).toBeNull();
    const bad = fixes(10, 1).map((f) => ({ ...f, altAccuracy: 200 }));
    expect(gpsVario(bad)).toBeNull();
    const noAlt = fixes(10, 1).map((f) => ({ ...f, alt: null }));
    expect(gpsVario(noAlt)).toBeNull();
  });

  it('only uses the last window and clamps implausible values', () => {
    const f = [...fixes(20, -1), ...fixes(10, 3).map((x) => ({ ...x, time: x.time + 20_000 }))];
    // The first block ends ~1480 m, the second starts at 1500: only the last 10 s count.
    expect(gpsVario(f, { ...defaultVario(), windowS: 9 })).toBeCloseTo(3, 5);
    const jump = fixes(5, 100);
    expect(gpsVario(jump)).toBe(15);
  });

  it('trims old fixes', () => {
    const f = fixes(300, 1);
    const t = trimFixes(f, 60);
    expect(t.length).toBe(61);
    expect(trimFixes([], 60)).toEqual([]);
  });
});

function defaultVario() {
  return { windowS: 10, minFixes: 3, minSpanS: 3, maxAltAccuracyM: 60, maxAbsMs: 15 };
}

describe('heading and bearing', () => {
  it('derives course and speed from positions, or uses the device values', () => {
    const t = groundTrack(fixes(10, 0))!; // 10 m/s due east
    expect(t.courseDeg).toBeCloseTo(90, 0);
    expect(t.speedMs).toBeCloseTo(10, 0);
    const dev = fixes(3, 0).map((f) => ({ ...f, heading: 200, speed: 8 }));
    expect(groundTrack(dev)).toEqual({ courseDeg: 200, speedMs: 8 });
    const still = fixes(5, 0).map((f) => ({ ...f, lat: LAT, lon: 13 }));
    expect(groundTrack(still)).toBeNull();
  });

  it('prefers the GPS course while moving, then the compass', () => {
    expect(chooseHeading({ courseDeg: 120, speedMs: 9 }, 30)).toEqual({ deg: 120, source: 'gps' });
    expect(chooseHeading({ courseDeg: 120, speedMs: 1 }, 30)).toEqual({
      deg: 30,
      source: 'compass',
    });
    expect(chooseHeading(null, null)).toEqual({ deg: null, source: 'none' });
  });

  it('gives the relative bearing in −180..180', () => {
    expect(relativeBearing(240, 200)).toBe(40);
    expect(relativeBearing(10, 350)).toBe(20);
    expect(relativeBearing(350, 10)).toBe(-20);
    expect(relativeBearing(90, null)).toBe(90);
    // A needle turns the short way: over north, not back through south.
    expect(shortWay(350, 10)).toBe(370);
    expect(shortWay(370, 350)).toBe(350);
    expect(shortWay(-730, 0)).toBe(-720);
    expect(shortWay(100, 100 + 1e-9)).toBe(100);
    expect(bearingLabel(0.2)).toBe(360);
    expect(bearingLabel(239.6)).toBe(240);
  });

  it('reads the compass from deviceorientation events', () => {
    expect(compassFromOrientation({ alpha: 90, absolute: true })).toBe(270);
    expect(compassFromOrientation({ alpha: 90, absolute: false })).toBeNull();
    expect(compassFromOrientation({ alpha: 10, absolute: false, webkitCompassHeading: 45 })).toBe(
      45,
    );
    expect(compassFromOrientation({ alpha: 0, absolute: true }, 90)).toBe(90);
  });
});

describe('glide margin', () => {
  const flat = () => 500;

  it('matches the routing glide over flat terrain in calm air', () => {
    const g = glideToTarget({
      from: east(0),
      altM: 1500,
      to: east(5),
      polar,
      windAt: () => CALM,
      elevationAt: flat,
    });
    const ratio = bestGlide(polar, 90, CALM)!.ratio;
    expect(g.reachable).toBe(true);
    expect(g.bearingDeg).toBeCloseTo(90, 0);
    expect(g.arrivalAltM).toBeCloseTo(1500 - g.distanceM / ratio, 3);
    expect(g.arrivalAglM).toBeCloseTo(g.arrivalAltM - 500, 3);
    expect(g.minClearanceM).toBeCloseTo(g.arrivalAglM, 3);
    expect(marginClass(g)).toBe('green');
  });

  it('accounts for wind and terrain on the way', () => {
    const calm = glideToTarget({
      from: east(0),
      altM: 1500,
      to: east(5),
      polar,
      windAt: () => CALM,
      elevationAt: flat,
    });
    const head = glideToTarget({
      from: east(0),
      altM: 1500,
      to: east(5),
      polar,
      windAt: () => ({ speedMs: 6, fromDeg: 90 }),
      elevationAt: flat,
    });
    expect(head.arrivalAltM).toBeLessThan(calm.arrivalAltM - 50);
    const ridge = glideToTarget({
      from: east(0),
      altM: 1500,
      to: east(5),
      polar,
      windAt: () => CALM,
      elevationAt: (_lat, lon) => (Math.abs(lon - east(2.5).lon) < 0.003 ? 1300 : 500),
    });
    expect(ridge.minClearanceM).toBeLessThan(100);
    expect(marginClass(ridge)).toBe('red');
    const storm = glideToTarget({
      from: east(0),
      altM: 1500,
      to: east(5),
      polar,
      windAt: () => ({ speedMs: 20, fromDeg: 90 }),
      elevationAt: flat,
    });
    expect(storm.reachable).toBe(false);
    expect(marginClass(storm)).toBe('red');
  });

  it('classes green / amber / red / unknown', () => {
    const base = {
      reachable: true,
      distanceM: 1000,
      bearingDeg: 0,
      timeS: 100,
      arrivalAltM: 0,
    };
    expect(marginClass({ ...base, arrivalAglM: 400, minClearanceM: 300 })).toBe('green');
    expect(marginClass({ ...base, arrivalAglM: 400, minClearanceM: 120 })).toBe('amber');
    expect(marginClass({ ...base, arrivalAglM: 150, minClearanceM: 150 })).toBe('amber');
    expect(marginClass({ ...base, arrivalAglM: 60, minClearanceM: 60 })).toBe('red');
    expect(marginClass(null)).toBe('unknown');
    expect(marginClass({ ...base, arrivalAglM: NaN, minClearanceM: NaN })).toBe('unknown');
    expect(marginConfigFor(500).greenArrivalM).toBe(500);
    expect(marginConfigFor(150).amberArrivalM).toBe(75);
  });
});

describe('live climbs', () => {
  const live = (km: number, over: Partial<LiveThermal> = {}): LiveThermal => ({
    ...east(km),
    climbMs: 2,
    topM: 2200,
    ageS: 0,
    pilots: 2,
    ...over,
  });

  it('boosts thermals near fresh live climbs only', () => {
    expect(liveBoost(east(5), [live(5.5)])).toBeCloseTo(1.5, 5);
    expect(liveBoost(east(5), [live(5.5, { climbMs: 1 })])).toBeCloseTo(1.25, 5);
    expect(liveBoost(east(5), [live(5.5, { ageS: 300 })])).toBeCloseTo(1.25, 5);
    expect(liveBoost(east(5), [live(7)])).toBe(1);
    expect(liveBoost(east(5), [live(5, { ageS: 900 })])).toBe(1);
    expect(freshness(150, 600)).toBe(0.75);
  });

  it('merges live climbs into the forecast thermals', () => {
    const fc = [thermal(5, { id: 1, confidence: 0.4 }), thermal(10, { id: 2 })];
    const m = mergeLiveThermals(fc, [live(5.3), live(20)], {
      ceilingAt: () => 2400,
      elevationAt: () => 600,
      climbEfficiency: 0.8,
    });
    expect(m.boosted.has(1)).toBe(true);
    expect(m.boosted.has(2)).toBe(false);
    expect(m.thermals[0]!.climb).toBeCloseTo(2.5 * 1.5, 5);
    expect(m.thermals[0]!.confidence).toBeCloseTo(0.9, 5);
    expect(m.thermals).toHaveLength(3);
    const added = m.thermals[2]!;
    expect(m.liveIds.has(added.id)).toBe(true);
    expect(added.climb).toBeCloseTo(2 / 0.8, 5);
    expect(added.ceiling).toBe(2400);
    expect(added.elevation).toBe(600);
    // No forecast ceiling: the highest altitude seen + 300 m.
    const m2 = mergeLiveThermals([], [live(3)], {
      ceilingAt: () => NaN,
      elevationAt: () => 600,
      climbEfficiency: 0.8,
    });
    expect(m2.thermals[0]!.ceiling).toBe(2500);
  });

  it('parses relay snapshots defensively', () => {
    const msg = parseRelayMessage(
      JSON.stringify({
        type: 'snapshot',
        time: 5,
        aircraft: [
          {
            id: 'a1',
            lat: 47.8,
            lon: 13.7,
            alt_m: 1800,
            climb_ms: 1.5,
            circling: true,
            track_deg: 90,
            speed_kmh: 30,
            age_s: 4,
            type: 'paraglider',
          },
          { id: 'bad', lat: 147, lon: 0 },
          'junk',
        ],
        thermals: [
          { lat: 47.81, lon: 13.71, climb_ms: 2.1, top_m: 2000, age_s: 30, pilots: 2 },
          { lat: 47.81, lon: 13.71 },
        ],
      }),
    )!;
    expect(msg.aircraft).toHaveLength(1);
    expect(msg.aircraft[0]).toMatchObject({ id: 'a1', altM: 1800, circling: true });
    expect(msg.thermals).toEqual([
      { lat: 47.81, lon: 13.71, climbMs: 2.1, topM: 2000, ageS: 30, pilots: 2 },
    ]);
    expect(parseRelayMessage('nope')).toBeNull();
    expect(parseRelayMessage('{"type":"hello"}')).toBeNull();
  });

  it('builds the relay URL with a coarse position', () => {
    expect(relaySocketUrl('https://relay.example.com', { lat: 47.81234, lon: 13.7 }, 30)).toBe(
      'wss://relay.example.com/ws?lat=47.81&lon=13.70&radius_km=30',
    );
    expect(relaySocketUrl('http://localhost:8000/', { lat: 1, lon: 2 }, 25.4)).toBe(
      'ws://localhost:8000/ws?lat=1.00&lon=2.00&radius_km=25',
    );
    expect(needsResubscribe(null, east(0))).toBe(true);
    expect(needsResubscribe(east(0), east(3))).toBe(false);
    expect(needsResubscribe(east(0), east(6))).toBe(true);
  });
});

describe('next-target selection', () => {
  const base = (over: Partial<DecideInput> = {}): DecideInput => ({
    pos: east(0),
    altM: 1500,
    thermals: [],
    live: [],
    polar,
    windAt: () => CALM,
    elevationAt: () => 500,
    ceilingAt: () => 2500,
    airspace: [],
    remaining: null,
    glideMarginM: 300,
    ...over,
  });

  it('picks the best reachable thermal without a plan', () => {
    const weakNear = thermal(2, { climb: 1.5 });
    const strongFar = thermal(4, { climb: 3.5 });
    const tooFar = thermal(20, { climb: 5 });
    const d = decideTarget(base({ thermals: [weakNear, strongFar, tooFar] }));
    expect(d.mode).toBe('best');
    expect(d.target?.lat).toBe(strongFar.lat);
    expect(d.target?.lon).toBe(strongFar.lon);
    expect(d.target?.kind).toBe('thermal');
    // Net climb = 3.5 · 0.8 − (1.1 − 1.1).
    expect(d.target?.climbMs).toBeCloseTo(2.8, 5);
    expect(d.glide?.reachable).toBe(true);
  });

  it('skips thermals behind terrain, in airspace, too weak or too low, and the one you are in', () => {
    const cfg = flyRouteConfig(300);
    const b = {
      pos: east(0),
      altM: 1500,
      polar,
      windAt: () => CALM,
      elevationAt: () => 500,
      airspace: [],
      config: cfg,
    };
    expect(bestReachableThermal({ ...b, thermals: [thermal(0.1)] })).toBeNull();
    expect(bestReachableThermal({ ...b, thermals: [thermal(3, { climb: 0.5 })] })).toBeNull();
    expect(bestReachableThermal({ ...b, thermals: [thermal(3, { ceiling: 1300 })] })).toBeNull();
    const ridge = (_lat: number, lon: number) =>
      Math.abs(lon - east(1.5).lon) < 0.004 ? 1450 : 500;
    expect(bestReachableThermal({ ...b, elevationAt: ridge, thermals: [thermal(3)] })).toBeNull();
    const ctr = rectArea('ctr', [east(1).lon, LAT - 0.01, east(2).lon, LAT + 0.01], null);
    expect(bestReachableThermal({ ...b, airspace: [ctr], thermals: [thermal(3)] })).toBeNull();
    const high = rectArea('tma', [east(1).lon, LAT - 0.01, east(2).lon, LAT + 0.01], 2000);
    expect(bestReachableThermal({ ...b, airspace: [high], thermals: [thermal(3)] })).not.toBeNull();
  });

  it('reports why there is no target', () => {
    expect(decideTarget(base({ altM: null })).reason).toBe('noAltitude');
    expect(decideTarget(base()).reason).toBe('noThermals');
    expect(decideTarget(base({ thermals: [thermal(40)] })).reason).toBe('noneReachable');
    expect(decideTarget(base({ remaining: [] })).reason).toBe('taskDone');
  });

  it('lets live climbs change the choice', () => {
    const a = thermal(3, { climb: 2.6 });
    const b = thermal(3.5, { climb: 2.4 });
    const live: LiveThermal[] = [{ ...east(4.3), climbMs: 2.5, topM: 2300, ageS: 10, pilots: 3 }];
    expect(decideTarget(base({ thermals: [a, b] })).target?.lon).toBe(a.lon);
    const d = decideTarget(base({ thermals: [a, b], live }));
    expect(d.target?.lon).toBe(b.lon);
    expect(d.target?.liveBoosted).toBe(true);
    expect(d.liveUsed).toBe(1);
    // A live climb away from any forecast thermal becomes a target of its own.
    const only: LiveThermal[] = [{ ...east(2), climbMs: 2, topM: 2000, ageS: 0, pilots: 1 }];
    const d2 = decideTarget(base({ live: only }));
    expect(d2.target?.kind).toBe('live');
    expect(d2.target?.climbMs).toBeCloseTo(2, 5);
    expect(DEFAULT_LIVE_BOOST.radiusM).toBe(1000);
  });

  it('re-plans the active task from the current position', () => {
    const chain = [8, 16, 24, 32].map((km) => thermal(km, { climb: 3 }));
    const d = decideTarget(
      base({ thermals: chain, altM: 1600, remaining: [{ ...east(40), name: 'Goal' }] }),
    );
    expect(d.mode).toBe('route');
    expect(d.routeStatus).toBe('ok');
    expect(d.target?.kind).toBe('thermal');
    expect(d.target?.lon).toBe(chain[0]!.lon);
    expect(d.route!.waypoints.at(-1)!.kind).toBe('goal');
    // High enough for the final glide: straight to goal.
    const fg = decideTarget(
      base({ thermals: chain, altM: 3000, remaining: [{ ...east(10), name: 'Goal' }] }),
    );
    expect(fg.target).toMatchObject({ kind: 'goal', name: 'Goal' });
    // A turnpoint first.
    const tp = decideTarget(
      base({
        altM: 3000,
        remaining: [
          { ...east(5), name: 'TP1' },
          { ...east(0), name: 'Goal' },
        ],
      }),
    );
    expect(tp.target).toMatchObject({ kind: 'turnpoint', name: 'TP1' });
  });

  it('falls back to the best thermal when the goal is out of reach', () => {
    const d = decideTarget(
      base({ thermals: [thermal(3)], remaining: [{ ...east(80), name: 'Far goal' }] }),
    );
    expect(d.routeStatus).toBe('noRoute');
    expect(d.mode).toBe('best');
    expect(d.target?.kind).toBe('thermal');
  });

  it('advances through the task cylinders', () => {
    const task = [east(0), east(5), east(10)];
    expect(advanceTask(task, 1, east(1))).toBe(1);
    expect(advanceTask(task, 1, east(5.2))).toBe(2);
    expect(advanceTask(task, 2, east(10))).toBe(3);
    expect(advanceTask(task, 0, east(0))).toBe(1);
  });

  it('switches the launch relaxations off in flight', () => {
    const c = flyRouteConfig(300);
    expect(c.launchMarginM).toBe(c.enRouteClearanceM);
    expect(c.launchClearSkipM).toBe(0);
    expect(c.houseThermalM).toBe(0);
    expect(c.alternatives.count).toBe(0);
  });
});

describe('audio cues', () => {
  const target: FlyTarget = {
    id: 'th:1',
    kind: 'thermal',
    ...east(1),
    climbMs: 2.1,
    confidence: 0.7,
    liveBoosted: false,
  };
  const tr =
    (lng: 'en' | 'de'): Translate =>
    (key, params) =>
      i18n.t(key, { ...params, lng });

  it('speaks the SPEC sentence in English and German', () => {
    const c = { target, distanceM: 1180, bearingDeg: 239.7, margin: 'green' as const };
    expect(cueText(tr('en'), c, 'en')).toBe(
      'Next thermal 1.2 kilometres, bearing 240, expected 2 metres.',
    );
    expect(cueText(tr('de'), c, 'de')).toBe(
      'Nächste Thermik 1,2 Kilometer, Kurs 240, erwartet 2 Meter.',
    );
    expect(cueText(tr('en'), { ...c, distanceM: 780, margin: 'red' }, 'en')).toBe(
      'Warning, glide margin low. Next thermal 800 metres, bearing 240, expected 2 metres.',
    );
    const goal = { ...target, kind: 'goal' as const, climbMs: null };
    expect(cueText(tr('de'), { ...c, target: goal, distanceM: 12_400 }, 'de')).toBe(
      'Ziel 12 Kilometer, Kurs 240.',
    );
  });

  it('formats distances and climbs', () => {
    expect(cueDistance(20, 'en')).toEqual({ key: 'fly.cue.m', value: '50' });
    expect(cueDistance(980, 'en')).toEqual({ key: 'fly.cue.km', value: '1.0' });
    expect(cueClimb(1.3, 'de')).toBe('1,5');
    expect(cueClimb(0.1, 'en')).toBe('0.5');
  });

  it('rate-limits cues', () => {
    const s = { lastAt: 0, lastTargetId: 'a', lastMargin: 'green' as const };
    expect(shouldSpeak(INITIAL_CUE_STATE, 0, 'a', 'green')).toBe(true);
    expect(shouldSpeak(s, 10_000, 'b', 'green')).toBe(false);
    expect(shouldSpeak(s, 16_000, 'b', 'green')).toBe(true);
    expect(shouldSpeak(s, 16_000, 'a', 'green')).toBe(false);
    expect(shouldSpeak(s, 16_000, 'a', 'red')).toBe(true);
    expect(shouldSpeak(s, 61_000, 'a', 'green')).toBe(true);
  });
});

describe('simulation replay', () => {
  it('uses a synthetic fixture generated by the flight model (regenerate with vitest -u)', async () => {
    await expect(synthesizeFlight(FLY_DEMO).text).toMatchFileSnapshot(
      '../fixtures/igc/fly-demo.igc',
    );
  });

  const track = replayTrack(parseIgc(demoText));

  it('interpolates positions and loops', () => {
    expect(track.length).toBeGreaterThan(500);
    const a = track[0]!;
    const b = track[1]!;
    const mid = replayAt(track, (b.time - a.time) / 2)!;
    expect(mid.lat).toBeCloseTo((a.lat + b.lat) / 2, 9);
    expect(mid.alt).toBeCloseTo((a.alt + b.alt) / 2, 6);
    expect(mid.time).toBe(a.time + (b.time - a.time) / 2);
    const duration = track.at(-1)!.time - a.time;
    expect(replayAt(track, duration + 4000)!.time).toBe(a.time + 4000);
    expect(replayAt(track, duration + 4000, { loop: false })!.time).toBe(track.at(-1)!.time);
    expect(replayAt(track, 10_000, { speed: 4 })!.time).toBe(a.time + 40_000);
    expect(replayAt([], 0)).toBeNull();
  });

  it('gives a plausible vario during the first thermal', () => {
    // FLY_DEMO: 90 s glide, then a 2.2 m/s thermal.
    const fx: GpsFix[] = [];
    for (let s = 100; s <= 140; s += 2) fx.push(replayAt(track, s * 1000)!);
    const v = gpsVario(fx)!;
    expect(v).toBeGreaterThan(1);
    expect(v).toBeLessThan(3.5);
    const glide: GpsFix[] = [];
    for (let s = 10; s <= 60; s += 2) glide.push(replayAt(track, s * 1000)!);
    expect(gpsVario(glide)!).toBeLessThan(0);
    expect(groundTrack(glide)!.speedMs).toBeGreaterThan(5);
  });
});

describe('fly area', () => {
  it('covers a radius around the pilot and asks for a new area near the edge', () => {
    const p = east(0);
    const bb = flyAreaBBox(p, 15);
    expect(distanceM(p, { lat: bb[3], lon: p.lon })).toBeCloseTo(15_000, -2);
    expect(distanceM(p, { lat: p.lat, lon: bb[2] })).toBeCloseTo(15_000, -2);
    expect(needsArea(p, null, 5)).toBe(true);
    expect(needsArea(p, bb, 5)).toBe(false);
    expect(needsArea(east(11), bb, 5)).toBe(true);
    expect(needsArea(east(30), bb, 5)).toBe(true);
  });
});
