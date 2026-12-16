import type { PlannedRoute, RouteWaypoint } from '../routing/planner';
import type { ExportInput } from './types';

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const coord = (x: number) => x.toFixed(6);

function hhmm(takeoff: Date, etaS: number): string {
  return new Date(takeoff.getTime() + etaS * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function waypointName(w: RouteWaypoint, thermalNo: number): string {
  if (w.kind === 'thermal') return `TH${String(thermalNo).padStart(2, '0')}`;
  return w.name ?? (w.kind === 'launch' ? 'Launch' : w.kind === 'goal' ? 'Goal' : 'Turnpoint');
}

function waypointDesc(w: RouteWaypoint): string {
  const band = `${Math.round(w.arrivalAltM)}–${Math.round(w.departAltM)} m`;
  if (w.kind !== 'thermal') return `${w.kind}, ${band}`;
  return (
    `thermal, score ${Math.round(w.score ?? 0)}, ` +
    `confidence ${Math.round((w.confidence ?? 0) * 100)} %, ` +
    `climb ${(w.climbMs ?? 0).toFixed(1)} m/s, ${band}`
  );
}

function routeXml(r: PlannedRoute, name: string, takeoff: Date, indent: string): string {
  let n = 0;
  const pts = r.waypoints.map((w) => {
    if (w.kind === 'thermal') n++;
    return (
      `${indent}  <rtept lat="${coord(w.lat)}" lon="${coord(w.lon)}">` +
      `<ele>${Math.round(w.arrivalAltM)}</ele><time>${hhmm(takeoff, w.etaS)}</time>` +
      `<name>${escapeXml(waypointName(w, n))}</name>` +
      `<desc>${escapeXml(waypointDesc(w))}</desc><type>${w.kind}</type></rtept>`
    );
  });
  return [
    `${indent}<rte>`,
    `${indent}  <name>${escapeXml(name)}</name>`,
    `${indent}  <desc>${escapeXml(
      `${(r.distanceM / 1000).toFixed(1)} km, ${Math.round(r.durationS / 60)} min, ` +
        `confidence ${Math.round(r.confidence * 100)} %`,
    )}</desc>`,
    ...pts,
    `${indent}</rte>`,
  ].join('\n');
}

/**
 * GPX 1.1: task points and the suggested route's thermals as waypoints (wpt), the route and
 * each alternative as a route (rte) with ETAs as point times and arrival altitudes as ele.
 */
export function writeGpx(input: ExportInput): string {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="ThermalPath" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>${escapeXml(input.title ?? 'ThermalPath plan')}</name>`,
    '    <desc>Suggested route from a thermal forecast: estimates, not guarantees.</desc>',
    `    <time>${hhmm(input.takeoff, 0)}</time>`,
    '  </metadata>',
  ];
  input.task.forEach((p, i) => {
    const type = i === 0 ? 'launch' : i === input.task.length - 1 ? 'goal' : 'turnpoint';
    lines.push(
      `  <wpt lat="${coord(p.lat)}" lon="${coord(p.lon)}"><ele>${Math.round(p.altitude)}</ele>` +
        `<name>${escapeXml(p.name)}</name><type>${type}</type></wpt>`,
    );
  });
  let n = 0;
  for (const w of input.route?.waypoints ?? []) {
    if (w.kind !== 'thermal') continue;
    n++;
    lines.push(
      `  <wpt lat="${coord(w.lat)}" lon="${coord(w.lon)}"><ele>${Math.round(w.terrainM)}</ele>` +
        `<name>${waypointName(w, n)}</name><desc>${escapeXml(waypointDesc(w))}</desc>` +
        `<type>thermal</type></wpt>`,
    );
  }
  if (input.route) lines.push(routeXml(input.route, 'Suggested route', input.takeoff, '  '));
  (input.alternatives ?? []).forEach((r, i) =>
    lines.push(routeXml(r, `Alternative ${i + 1}`, input.takeoff, '  ')),
  );
  lines.push('</gpx>', '');
  return lines.join('\n');
}
