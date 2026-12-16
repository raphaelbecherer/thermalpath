import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildXctsk,
  escapeXml,
  exportFileName,
  utcTimeOfDay,
  writeGpx,
  writeXctsk,
  type ExportInput,
} from '../../src/lib/export';
import { CALM, planRoute, polarFor, routeConfig, type ThermalCluster } from '../../src/lib/routing';

const LAT = 47.85;
const lonAt = (km: number) => 13.6 + km / (111.32 * Math.cos((LAT * Math.PI) / 180));

/** A deterministic triangle plan: Launch → TP1 → TP2 → back to launch. */
function sample(): ExportInput {
  const task = [
    { name: 'Gmundnerberg', lat: LAT, lon: lonAt(0), altitude: 1000 },
    { name: 'TP1 <North>', lat: LAT + 0.1, lon: lonAt(8), altitude: 600 },
    { name: 'TP2 & East', lat: LAT, lon: lonAt(16), altitude: 550 },
    { name: 'Gmundnerberg', lat: LAT, lon: lonAt(0), altitude: 1000 },
  ];
  const thermals: ThermalCluster[] = [];
  let id = 0;
  for (let y = -0.02; y <= 0.12; y += 0.035)
    for (let km = 0.3; km <= 17; km += 4)
      thermals.push({
        id: id++,
        lat: LAT + y,
        lon: lonAt(km),
        score: 60 + (id % 3) * 5,
        confidence: 0.6 + (id % 4) * 0.05,
        climb: 2.4,
        ceiling: 2400,
        elevation: 500,
        cells: 3,
      });
  const r = planRoute({
    task,
    thermals,
    polar: polarFor('en-b'),
    elevationAt: () => 500,
    windAt: () => CALM,
    airspace: [],
    config: routeConfig(),
  });
  expect(r.status).toBe('ok');
  return {
    task,
    route: r.best,
    alternatives: r.alternatives,
    takeoff: new Date('2026-06-01T09:00:00Z'),
    title: 'Sample triangle',
  };
}

/** Write the sample outputs when UPDATE_FIXTURES=1, otherwise compare with them. */
function matchFixture(name: string, content: string) {
  const url = resolve(__dirname, '../fixtures', name);
  if (process.env.UPDATE_FIXTURES === '1') writeFileSync(url, content);
  expect(content).toBe(readFileSync(url, 'utf8'));
}

describe('XCTrack task (.xctsk v1)', () => {
  it('has takeoff, SSS, turnpoints and ESS/goal with radii', () => {
    const t = buildXctsk(sample());
    expect(t).toMatchObject({ taskType: 'CLASSIC', version: 1, earthModel: 'WGS84' });
    expect(t.turnpoints.map((p) => p.type ?? 'TP')).toEqual(['TAKEOFF', 'SSS', 'TP', 'TP', 'ESS']);
    expect(t.turnpoints.map((p) => p.radius)).toEqual([400, 1000, 400, 400, 400]);
    expect(t.turnpoints[2]!.waypoint).toMatchObject({ name: 'TP1 <North>', altSmoothed: 600 });
    expect(t.turnpoints[0]!.waypoint.lat).toBe(LAT);
    expect(t.sss).toEqual({ type: 'RACE', direction: 'EXIT', timeGates: ['09:00:00Z'] });
    expect(t.goal).toEqual({ type: 'CYLINDER', deadline: '17:00:00Z' });
    expect(t.takeoff).toEqual({ timeOpen: '09:00:00Z', timeClose: '17:00:00Z' });
  });

  it('can include the route thermals as turnpoints, in flight order', () => {
    const s = sample();
    const t = buildXctsk(s, { includeThermals: true, thermalRadiusM: 300 });
    const n = s.route!.thermalIds.length;
    expect(n).toBeGreaterThan(0);
    expect(t.turnpoints).toHaveLength(5 + n);
    const names = t.turnpoints.map((p) => p.waypoint.name);
    expect(names.filter((x) => x.startsWith('TH'))).toEqual(
      Array.from({ length: n }, (_, i) => `TH${String(i + 1).padStart(2, '0')}`),
    );
    // Order matches the route: launch, ..., TP1, ..., TP2, ..., goal.
    const routeOrder = s
      .route!.waypoints.slice(1, -1)
      .map((w) => (w.kind === 'thermal' ? 'TH' : w.name));
    const fileOrder = t.turnpoints
      .slice(2, -1)
      .map((p) => (p.waypoint.name.startsWith('TH') ? 'TH' : p.waypoint.name));
    expect(fileOrder).toEqual(routeOrder);
    expect(t.turnpoints.find((p) => p.waypoint.name === 'TH01')!.radius).toBe(300);
  });

  it('caps the deadline at the end of the UTC day and validates input', () => {
    const t = buildXctsk({ ...sample(), takeoff: new Date('2026-06-01T20:30:00Z') });
    expect(t.goal.deadline).toBe('23:59:00Z');
    expect(() => buildXctsk({ task: [sample().task[0]!], takeoff: new Date() })).toThrow();
    expect(utcTimeOfDay(new Date('2026-01-01T05:04:03Z'))).toBe('05:04:03Z');
  });

  it('matches the sample file in tests/fixtures', () => {
    const text = writeXctsk(sample());
    expect(JSON.parse(text)).toEqual(buildXctsk(sample()));
    matchFixture('sample-task.xctsk', text);
  });
});

describe('GPX', () => {
  it('is well-formed GPX 1.1 with waypoints and routes', () => {
    const s = sample();
    const xml = writeGpx(s);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
    const gpx = doc.documentElement;
    expect(gpx.getAttribute('version')).toBe('1.1');
    expect(gpx.namespaceURI).toBe('http://www.topografix.com/GPX/1/1');
    const wpts = doc.getElementsByTagName('wpt');
    expect(wpts.length).toBe(4 + s.route!.thermalIds.length);
    expect(wpts[1]!.getElementsByTagName('name')[0]!.textContent).toBe('TP1 <North>');
    const rtes = doc.getElementsByTagName('rte');
    expect(rtes.length).toBe(1 + s.alternatives!.length);
    expect(rtes[0]!.getElementsByTagName('name')[0]!.textContent).toBe('Suggested route');
    const pts = rtes[0]!.getElementsByTagName('rtept');
    expect(pts.length).toBe(s.route!.waypoints.length);
    expect(pts[0]!.getElementsByTagName('time')[0]!.textContent).toBe('2026-06-01T09:00:00Z');
    const lastTime = pts[pts.length - 1]!.getElementsByTagName('time')[0]!.textContent!;
    expect(Date.parse(lastTime)).toBeGreaterThan(Date.parse('2026-06-01T09:00:00Z'));
    expect(Number(pts[0]!.getAttribute('lat'))).toBeCloseTo(LAT, 6);
  });

  it('works without a route and escapes XML', () => {
    const s = sample();
    const xml = writeGpx({ task: s.task, takeoff: s.takeoff });
    expect(xml).not.toContain('<rte>');
    expect(xml).toContain('TP2 &amp; East');
    expect(escapeXml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;',
    );
  });

  it('matches the sample file in tests/fixtures', () => {
    matchFixture('sample-route.gpx', writeGpx(sample()));
  });
});

describe('exportFileName', () => {
  it('builds a safe file name', () => {
    expect(exportFileName('2026-06-01', 'Zwölferhorn → Goal!', 'gpx')).toBe(
      'thermalpath-2026-06-01-zwolferhorn-goal.gpx',
    );
    expect(exportFileName('2026-06-01', '', 'xctsk')).toBe('thermalpath-2026-06-01.xctsk');
  });
});
