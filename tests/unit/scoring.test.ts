import {
  DEFAULT_SCORE_CONFIG as CFG,
  airDensity,
  baseFactor,
  climbEstimate,
  cloudBaseAgl,
  confidence,
  deardorffWStar,
  estimateBlh,
  heuristicClimb,
  hotspotFactor,
  leadTimeFactor,
  modelAgreement,
  normalize,
  overdevelopmentPenalty,
  overdevelopmentRisk,
  precipFactor,
  riskLevel,
  scoreCell,
  terrainFactor,
  upwardFluxSign,
  usableCeiling,
  windPenalty,
  type CellInput,
} from '../../src/lib/scoring';

const blhParams = {
  ...CFG.blhEstimate,
  cumulusThreshold: CFG.cumulusThreshold,
  radiationRef: CFG.climb.radiationRef,
};

describe('helpers', () => {
  it('normalize clamps to 0..1', () => {
    expect(normalize(2, 0, 4)).toBe(0.5);
    expect(normalize(-1, 0, 4)).toBe(0);
    expect(normalize(9, 0, 4)).toBe(1);
    expect(normalize(3, 3, 3)).toBe(1);
  });
});

describe('ceiling and cloud base', () => {
  it('cloud base is 125 m per °C of spread, never negative', () => {
    expect(cloudBaseAgl(20, 10)).toBe(1250);
    expect(cloudBaseAgl(10, 12)).toBe(0);
  });

  it('usable ceiling = elevation + BLH, capped at cloud base with cumulus', () => {
    expect(usableCeiling({ blh: 1500, elevation: 500 })).toEqual({
      agl: 1500,
      msl: 2000,
      source: 'blh',
    });
    expect(
      usableCeiling({ blh: 1500, temperature: 20, dewPoint: 12, cloudLow: 40, elevation: 500 }),
    ).toMatchObject({ agl: 1000, msl: 1500 });
    // No cumulus: BLH is not capped.
    expect(
      usableCeiling({ blh: 1500, temperature: 20, dewPoint: 12, cloudLow: 5, elevation: 500 }),
    ).toMatchObject({ agl: 1500 });
    expect(usableCeiling({ temperature: 20, dewPoint: 12, elevation: 500 })).toEqual({
      agl: 1000,
      msl: 1500,
      source: 'cloudbase',
    });
    expect(usableCeiling({})).toBeNull();
  });

  it('estimates BLH: cloud base with cumulus, radiation-limited when dry', () => {
    // Cumulus → LCL.
    expect(
      estimateBlh({ temperature: 22, dewPoint: 12, shortwave: 700, cloudLow: 40 }, blhParams),
    ).toBe(1250);
    // Dry, strong sun, large spread → radiation limit (300 + 2200·√(800/800)) = 2500.
    expect(
      estimateBlh({ temperature: 30, dewPoint: 5, shortwave: 800, cloudLow: 0 }, blhParams),
    ).toBe(2500);
    // Dry but weak sun.
    const weak = estimateBlh(
      { temperature: 30, dewPoint: 5, shortwave: 200, cloudLow: 0 },
      blhParams,
    );
    expect(weak).toBeCloseTo(300 + 2200 * 0.5, 6);
    // Never above the cloud base, never above max.
    expect(
      estimateBlh({ temperature: 15, dewPoint: 13, shortwave: 800, cloudLow: 0 }, blhParams),
    ).toBe(250);
    expect(
      estimateBlh({ temperature: 40, dewPoint: 0, shortwave: 800, cloudLow: 50 }, blhParams),
    ).toBe(3500);
    expect(
      estimateBlh({ temperature: NaN, dewPoint: 0, shortwave: 800, cloudLow: 0 }, blhParams),
    ).toBeNaN();
  });
});

describe('climb estimate', () => {
  it('Deardorff w* for typical summer values is ~2 m/s', () => {
    const w = deardorffWStar(200, 20, 1500, 1.2);
    expect(w).toBeGreaterThan(1.9);
    expect(w).toBeLessThan(2.2);
    expect(deardorffWStar(-50, 20, 1500)).toBe(0);
    expect(deardorffWStar(200, 20, 0)).toBe(0);
    // w* grows with the cube root of BLH.
    expect(deardorffWStar(200, 20, 3000) / w).toBeCloseTo(Math.cbrt(2), 2);
  });

  it('air density falls with elevation', () => {
    expect(airDensity(0)).toBeCloseTo(1.225, 3);
    expect(airDensity(2000)).toBeLessThan(1.0);
  });

  it('detects the heat-flux sign convention from sunny points', () => {
    expect(upwardFluxSign([150, 200, -5], [600, 700, 50])).toBe(1);
    expect(upwardFluxSign([-150, -200, 5], [600, 700, 50])).toBe(-1);
    expect(upwardFluxSign([NaN], [800])).toBe(1);
  });

  it('heuristic follows SPEC §4.2 and clamps to 0..5', () => {
    expect(heuristicClimb(1000, 800, 0, CFG.climb)).toBeCloseTo(4, 9);
    expect(heuristicClimb(1000, 400, 50, CFG.climb)).toBeCloseTo(1, 9);
    expect(heuristicClimb(3000, 900, 0, CFG.climb)).toBe(5);
    expect(heuristicClimb(1000, 0, 0, CFG.climb)).toBe(0);
    expect(heuristicClimb(NaN, 800, 0, CFG.climb)).toBe(0);
  });

  it('uses w* when the heat flux is available, else the heuristic', () => {
    expect(
      climbEstimate(
        { blh: 1500, shortwave: 800, cloudLow: 0, heatFlux: 200, temperature: 20 },
        CFG.climb,
      ).source,
    ).toBe('wstar');
    const h = climbEstimate({ blh: 1000, shortwave: 400, cloudLow: 50 }, CFG.climb);
    expect(h).toEqual({ climb: 1, source: 'heuristic' });
  });
});

describe('factors and penalties', () => {
  it('base normalises climb over 0..4 m/s', () => {
    expect(baseFactor(2, CFG.base)).toBe(0.5);
    expect(baseFactor(5, CFG.base)).toBe(1);
    expect(baseFactor(NaN, CFG.base)).toBe(0);
  });

  it('terrain = 0.5 + 0.5 · sunFactor', () => {
    expect(terrainFactor(0, CFG.terrain)).toBe(0.5);
    expect(terrainFactor(1, CFG.terrain)).toBe(1);
    expect(terrainFactor(0.6, CFG.terrain)).toBeCloseTo(0.8, 9);
    expect(terrainFactor(2, CFG.terrain)).toBe(1);
  });

  it('hotspot: no data is neutral, data moves the factor between 0.75 and 1.25', () => {
    expect(hotspotFactor(undefined, CFG.hotspot)).toBeCloseTo(1, 9);
    expect(hotspotFactor(0.5, CFG.hotspot)).toBeCloseTo(1, 9);
    expect(hotspotFactor(1, CFG.hotspot)).toBeCloseTo(1.25, 9);
    expect(hotspotFactor(0, CFG.hotspot)).toBeCloseTo(0.75, 9);
  });

  it('hotspot: the absolute SPEC form caps scores without data at 80', () => {
    const abs = { ...CFG.hotspot, relative: false };
    expect(hotspotFactor(undefined, abs)).toBeCloseTo(0.8, 9);
    expect(hotspotFactor(1, abs)).toBe(1);
    expect(hotspotFactor(0, abs)).toBeCloseTo(0.6, 9);
  });

  it('wind penalty: none to 25 km/h, linear to 0 at 45 km/h', () => {
    expect(windPenalty(20, CFG.wind)).toBe(1);
    expect(windPenalty(25, CFG.wind)).toBe(1);
    expect(windPenalty(35, CFG.wind)).toBeCloseTo(0.5, 9);
    expect(windPenalty(45, CFG.wind)).toBe(0);
    expect(windPenalty(60, CFG.wind)).toBe(0);
    expect(windPenalty(undefined, CFG.wind)).toBe(1);
  });

  it('precipitation: none to 0.2 mm, zero at 1 mm', () => {
    expect(precipFactor(0, CFG.precip)).toBe(1);
    expect(precipFactor(0.6, CFG.precip)).toBeCloseTo(0.5, 9);
    expect(precipFactor(2, CFG.precip)).toBe(0);
  });

  it('overdevelopment: high CAPE + weak CIN + building cloud in the afternoon = high risk', () => {
    const od = CFG.overdevelopment;
    const high = overdevelopmentRisk({ cape: 1800, cin: 5, cloudTrend: 25, hour: 15 }, od);
    expect(high).toBe(1);
    expect(riskLevel(high)).toBe('high');
    // Same air mass in the morning without building cloud: lower.
    const morning = overdevelopmentRisk({ cape: 1800, cin: 5, cloudTrend: 0, hour: 10 }, od);
    expect(morning).toBeCloseTo(0.7, 9);
    // Strong CIN caps convection.
    const capped = overdevelopmentRisk({ cape: 1800, cin: 150, cloudTrend: 25, hour: 15 }, od);
    expect(capped).toBeCloseTo(od.cappedFactor, 9);
    expect(riskLevel(capped)).toBe('moderate');
    // Stable.
    expect(overdevelopmentRisk({ cape: 200, cin: 0, cloudTrend: 30, hour: 15 }, od)).toBe(0);
    // Very negative lifted index adds risk even with modest CAPE.
    expect(
      overdevelopmentRisk({ cape: 300, liftedIndex: -6, cin: 0, cloudTrend: 30, hour: 15 }, od),
    ).toBe(0.5);
    // Missing CIN counts as uncapped.
    expect(overdevelopmentRisk({ cape: 1500, cloudTrend: 30, hour: 14 }, od)).toBe(1);
  });

  it('overdevelopment penalty scales with risk', () => {
    expect(overdevelopmentPenalty(0, CFG.overdevelopment)).toBe(1);
    expect(overdevelopmentPenalty(1, CFG.overdevelopment)).toBeCloseTo(0.3, 9);
    expect(riskLevel(0.1)).toBe('low');
  });
});

describe('scoreCell', () => {
  const good: CellInput = {
    blh: 1800,
    temperature: 24,
    dewPoint: 10,
    shortwave: 800,
    cloudLow: 10,
    cape: 300,
    cin: 10,
    precip: 0,
    wind850: 10,
    sunFactor: 1,
    hour: 14,
    elevation: 600,
  };

  it('combines the factors multiplicatively into 0..100', () => {
    const r = scoreCell(good, CFG);
    // heuristic: 0.004·1800·1·0.9 = 6.48 → clamped 5 → base 1; terrain 1; hotspot neutral 1
    expect(r.climbSource).toBe('heuristic');
    expect(r.climb).toBe(5);
    expect(r.base).toBe(1);
    expect(r.score).toBeCloseTo(100, 6);
    expect(r.blhSource).toBe('model');
    expect(r.cloudBase).toBe(1750);
    expect(r.ceiling).toEqual({ agl: 1800, msl: 2400, source: 'blh' });
  });

  it('the hotspot input raises or lowers the score', () => {
    // terrain 0.8 → 80 without hotspot data
    const half = { ...good, sunFactor: 0.6 };
    expect(scoreCell(half, CFG).score).toBeCloseTo(80, 6);
    expect(scoreCell({ ...half, hotspot: 1 }, CFG).score).toBeCloseTo(100, 6);
    expect(scoreCell({ ...half, hotspot: 0 }, CFG).score).toBeCloseTo(60, 6);
    // Clamped at 100.
    expect(scoreCell({ ...good, hotspot: 1 }, CFG).score).toBe(100);
  });

  it('shaded slopes, wind and overdevelopment reduce the score', () => {
    const base = scoreCell(good, CFG).score;
    expect(scoreCell({ ...good, sunFactor: 0 }, CFG).score).toBeCloseTo(base / 2, 6);
    expect(scoreCell({ ...good, wind850: 35 }, CFG).score).toBeCloseTo(base / 2, 6);
    expect(scoreCell({ ...good, wind850: 50 }, CFG).score).toBe(0);
    const od = scoreCell({ ...good, cape: 2000, cin: 0, cloudTrend: 30 }, CFG);
    expect(od.odRisk).toBe(1);
    expect(od.score).toBeCloseTo(base * 0.3, 6);
    expect(scoreCell({ ...good, precip: 1.5 }, CFG).score).toBe(0);
  });

  it('without model BLH it estimates one and says so', () => {
    const r = scoreCell({ ...good, blh: undefined }, CFG);
    expect(r.blhSource).toBe('estimate');
    expect(r.blh).toBe(1750); // dry limit 2500 > cloud base 1750
    expect(r.ceiling?.source).toBe('blh');
  });

  it('weak climbs give low scores; no data gives 0', () => {
    const weak = scoreCell({ ...good, blh: 600, shortwave: 300, cloudLow: 60 }, CFG);
    expect(weak.climb).toBeCloseTo(0.004 * 600 * (300 / 800) * 0.4, 9);
    expect(weak.score).toBeLessThan(10);
    const none = scoreCell({ sunFactor: 0.5, hour: 12 }, CFG);
    expect(none.score).toBe(0);
    expect(none.blhSource).toBe('none');
    expect(none.ceiling).toBeNull();
  });

  it('uses Deardorff w* when the heat flux is provided', () => {
    const r = scoreCell({ ...good, heatFlux: 250 }, CFG);
    expect(r.climbSource).toBe('wstar');
    expect(r.climb).toBeGreaterThan(2);
    expect(r.climb).toBeLessThan(3);
  });

  it('respects custom weights', () => {
    const cfg = { ...CFG, terrain: { min: 0.2 } };
    expect(scoreCell({ ...good, sunFactor: 0 }, cfg).score).toBeCloseTo(20, 6);
  });
});

describe('confidence', () => {
  const c = CFG.confidence;

  it('model agreement: identical = 1, large differences → 0', () => {
    const a = { climb: 2, cloudLow: 20, wind850: 15 };
    expect(modelAgreement(a, a)).toBe(1);
    expect(modelAgreement(a, { climb: 4, cloudLow: 90, wind850: 45 })).toBe(0);
    const some = modelAgreement(a, { climb: 2.75, cloudLow: 20, wind850: 15 });
    expect(some).toBeCloseTo(0.75, 9);
    expect(modelAgreement(a, { climb: NaN, cloudLow: NaN, wind850: NaN })).toBeNaN();
  });

  it('lead time: full to 12 h, falling to 0.3 at 72 h', () => {
    expect(leadTimeFactor(3, c)).toBe(1);
    expect(leadTimeFactor(42, c)).toBeCloseTo(0.65, 9);
    expect(leadTimeFactor(100, c)).toBeCloseTo(0.3, 9);
    expect(leadTimeFactor(NaN, c)).toBe(c.unknown);
  });

  it('combines agreement, lead time and hotspot density', () => {
    expect(
      confidence({ agreement: 1, leadHours: 2, hotspotDensity: 1, blhEstimated: false }, c),
    ).toBe(1);
    // Unknown agreement and density → 0.5 each.
    expect(confidence({ leadHours: 2, blhEstimated: false }, c)).toBeCloseTo(0.65, 9);
    expect(confidence({ leadHours: 2, blhEstimated: true }, c)).toBeCloseTo(0.585, 9);
    const far = confidence({ agreement: 0.2, leadHours: 70, blhEstimated: true }, c);
    expect(far).toBeLessThan(c.lowThreshold);
  });
});
