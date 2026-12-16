import {
  clusterThermals,
  distanceM,
  planRoute,
  polarFor,
  rectArea,
  routeConfig,
} from '../../src/lib/routing';
import { syntheticField } from './helpers/routing';

/**
 * SPEC §5 Phase 2 acceptance: a 100 km task computes in < 2 s. A full-size view (40 000 cells of
 * ~500 m over ~110 × 90 km), hilly terrain, wind and airspace; the time covers clustering, the
 * best route and two alternatives.
 */
describe('route planner performance', () => {
  it('plans a 100 km task in under 2 s', () => {
    const bbox: [number, number, number, number] = [12.9, 47.4, 14.35, 48.2];
    const terrain = (lat: number, lon: number) =>
      900 + 600 * Math.sin(lat * 40) * Math.cos(lon * 30) + 300 * Math.sin(lon * 90);
    const field = syntheticField(bbox, 500, (lat, lon) => {
      const s = 45 + 35 * Math.sin(lat * 120) * Math.sin(lon * 80);
      return {
        score: s,
        climb: (s / 80) * 3,
        ceiling: 2800 + 400 * Math.sin(lon * 10),
        elev: terrain(lat, lon),
      };
    });
    expect(field.nx * field.ny).toBeGreaterThan(30_000);
    const cfg = routeConfig();
    const task = [
      { lat: 47.6, lon: 13.0, name: 'Launch', altitude: 1600 },
      { lat: 47.95, lon: 14.25, name: 'Goal' },
    ];
    expect(distanceM(task[0]!, task[1]!)).toBeGreaterThan(100_000);

    const t0 = performance.now();
    const thermals = clusterThermals(field, cfg.thermal);
    const r = planRoute({
      task,
      thermals,
      polar: polarFor('en-b'),
      elevationAt: terrain,
      windAt: (lat) => ({ speedMs: 4 + (lat - 47.4) * 3, fromDeg: 280 }),
      airspace: [
        rectArea('CTR', [13.5, 47.75, 13.65, 47.85]),
        rectArea('TMA', [13.2, 47.5, 13.9, 48.0], 2200),
        rectArea('R', [13.95, 47.6, 14.05, 47.9]),
      ],
      config: cfg,
    });
    const ms = performance.now() - t0;
    expect(thermals.length).toBeGreaterThan(100);
    expect(r.status).toBe('ok');
    expect(r.best!.distanceM).toBeGreaterThan(100_000);
    console.info(
      `100 km task: ${thermals.length} thermals, ${r.expansions} expansions, ` +
        `${r.alternatives.length} alternatives, ${ms.toFixed(0)} ms`,
    );
    expect(ms).toBeLessThan(2000);
  });
});
