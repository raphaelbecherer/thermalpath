import SunCalc from 'suncalc';
import siteList from '../../public/data/sites.json' with { type: 'json' };

/**
 * Synthetic weather for design QA and the README screenshots: smooth, plausible fields for the
 * Eastern Alps as a function of place, elevation and hour, returned in Open-Meteo's response
 * layout. Not a forecast and not used by the app or its tests of the scoring logic.
 *
 * - `summer`: a strong thermal day (20 June), fair-weather cumulus, light wind aloft.
 * - `showers`: the same air mass, but unstable: high CAPE and showers from mid-afternoon.
 * - `winter`: a clear, weak day (25 December), low sun, stratus in the foreland, wind aloft.
 */
export type Scenario = 'summer' | 'showers' | 'winter';

/** The local date each scenario is meant for ("now" is set to 13:00 that day). */
export const SCENARIO_DATE: Record<Scenario, string> = {
  summer: '2026-06-20',
  showers: '2026-06-20',
  winter: '2026-12-25',
};

interface Location {
  latitude: number;
  longitude: number;
  elevation: number;
  timezone: string;
  utc_offset_seconds: number;
  hourly: Record<string, Array<number | string | null>>;
}

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const smooth = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** 0 at `start` and `end`, 1 at `peak`, smooth in between. */
function bump(h: number, start: number, peak: number, end: number): number {
  if (h <= start || h >= end) return 0;
  const x = h < peak ? (h - start) / (peak - start) : (end - h) / (end - peak);
  return Math.sin((x * Math.PI) / 2) ** 1.3;
}

function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Value noise, 0..1. */
function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed) * (1 - u) + hash(ix + 1, iy, seed) * u;
  const b = hash(ix, iy + 1, seed) * (1 - u) + hash(ix + 1, iy + 1, seed) * u;
  return a * (1 - v) + b * v;
}

/** Smooth random field 0..1 with features of about `km`, drifting east with the hour. */
function field(lat: number, lon: number, km: number, seed: number, h: number, drift = 6): number {
  const x = (lon * 74.6 - h * drift) / km + 1000;
  const y = (lat * 111.2) / km + 1000;
  const v = (noise(x, y, seed) + 0.5 * noise(2 * x, 2 * y, seed + 7)) / 1.5;
  return smooth(v, 0.18, 0.82);
}

const COMPASS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

/** Terrain roughly like the real thing: foreland in the north, high Alps in the south. */
function modelElevation(lat: number, lon: number): number {
  const site = siteList.sites.find(
    (s) => Math.abs(s.lat - lat) < 0.004 && Math.abs(s.lon - lon) < 0.004,
  );
  if (site) return site.elevation;
  return Math.round(
    430 + 1250 * smooth(48.05 - lat, 0, 0.6) * (0.55 + 0.7 * field(lat, lon, 14, 91, 0)),
  );
}

function utcOffsetSeconds(date: string): number {
  const at = new Date(`${date}T12:00:00Z`);
  const local = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vienna', hour: '2-digit', hour12: false })
      .format(at)
      .slice(0, 2),
  );
  return (local - 12) * 3600;
}

const round = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

function hourValues(
  lat: number,
  lon: number,
  elevation: number,
  h: number,
  utc: Date,
  model: string,
  scenario: Scenario,
): Record<string, number | null> {
  // The comparison model sees the same weather, slightly displaced.
  const o = model === 'icon_eu' ? 0.03 : 0;
  const moist = field(lat + o, lon + o, 42, 3, h);
  const heat = field(lat + o, lon - o, 30, 11, h, 2);
  const upper = field(lat, lon + o, 90, 23, h, 12);
  const local = field(lat, lon, 16, 37, h, 0);
  const sun = Math.max(0, Math.sin(SunCalc.getPosition(utc, lat, lon).altitude));
  const clearSky = sun > 0 ? 1098 * sun * Math.exp(-0.057 / sun) : 0;
  const above = elevation - 500;
  const winter = scenario === 'winter';
  const wet = scenario === 'showers';

  const low = winter
    ? clamp(94 * smooth(lat, 47.78, 48.12) * (1 - 0.35 * bump(h, 9, 14, 17)) + 16 * moist, 0, 100)
    : clamp((wet ? 14 : 5) + (wet ? 80 : 44) * moist ** 1.3 * bump(h, 9, 15.5, 22), 0, 100);
  const mid = (wet ? 45 : 10) * upper * (wet ? bump(h, 11, 18, 25) : 1);
  const high = 8 + 30 * upper;
  const total = 100 * (1 - (1 - low / 100) * (1 - (0.8 * mid) / 100) * (1 - (0.5 * high) / 100));
  const shortwave = clearSky * (1 - (winter ? 0.72 : 0.58) * (low / 100)) * (1 - 0.3 * (mid / 100));
  const flux = shortwave * (winter ? 0.14 + 0.1 * heat : 0.24 + 0.17 * heat) - (sun > 0 ? 0 : 12);
  const temperature = winter
    ? -3.5 + 5.5 * bump(h, 8, 14, 21) - 0.0035 * above + heat
    : 14 + 12.5 * bump(h, 5, 16, 29) - 0.0066 * above + 1.5 * heat;
  const dewPoint = winter
    ? temperature - 3 - 4.5 * (1 - low / 100)
    : (wet ? 13.5 : 9) + 2.5 * moist - 0.0022 * above;
  const blh = winter
    ? 50 + (260 + 260 * heat) * bump(h, 9.5, 13.5, 16.5)
    : 110 + (1450 + 1000 * heat) * bump(h, 7, 15, 21.5);
  const cape = winter
    ? 0
    : wet
      ? 150 + 1900 * moist * bump(h, 10, 16.5, 24)
      : 60 + 330 * moist * bump(h, 10, 16, 23);
  const precipitation = wet ? Math.max(0, moist - 0.55) * 9 * smooth(h, 14, 17) : 0;

  const site = siteList.sites.find(
    (s) => Math.abs(s.lat - lat) < 0.004 && Math.abs(s.lon - lon) < 0.004,
  );
  // Slope and valley breeze: at launches it mostly blows up the slope, as in reality.
  const breezeFrom = site
    ? COMPASS.indexOf(site.wind[local > 0.8 ? site.wind.length - 1 : 0]!) * 22.5
    : 330 + 90 * (local - 0.5);
  const breeze = winter ? 4 + 8 * upper : 3 + (5 + 9 * local) * bump(h, 8.5, 15, 22);
  const wind850 = winter ? 17 + 24 * upper + 5 * bump(h, 11, 18, 26) : 7 + 13 * upper;

  const all: Record<string, number> = {
    boundary_layer_height: Math.round(blh),
    lifted_index: round(winter ? 9 : 2 - (wet ? 7 : 3) * moist * bump(h, 10, 16, 23)),
    cape: Math.round(cape),
    convective_inhibition: Math.round(winter ? 0 : 70 - 62 * bump(h, 8, 15, 23)),
    cloud_cover: Math.round(total),
    cloud_cover_low: Math.round(low),
    cloud_cover_mid: Math.round(mid),
    cloud_cover_high: Math.round(high),
    temperature_2m: round(temperature),
    dew_point_2m: round(Math.min(dewPoint, temperature - 0.4)),
    shortwave_radiation: round(shortwave),
    sensible_heat_flux: round(flux),
    wind_speed_10m: round(breeze),
    wind_direction_10m: Math.round((breezeFrom + 30 * (heat - 0.5) + 360) % 360),
    wind_speed_850hPa: round(wind850),
    wind_direction_850hPa: Math.round(258 + 34 * upper),
    wind_speed_700hPa: round(wind850 * 1.35 + 6),
    wind_direction_700hPa: Math.round(272 + 26 * upper),
    freezing_level_height: Math.round(winter ? 1450 + 300 * heat : 3750 + 250 * heat),
    precipitation: round(precipitation, 2),
  };
  // ICON on Open-Meteo has no boundary layer height or lifted index; GFS supplies them.
  const icon = model.startsWith('icon');
  return {
    ...all,
    ...(icon ? { boundary_layer_height: null, lifted_index: null } : {}),
  };
}

/** Local dates from `start` to `end`, inclusive. */
export function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${start}T12:00:00Z`); t <= Date.parse(`${end}T12:00:00Z`); t += 864e5)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** The two days after the scenario's date get steadily weaker, so days differ in the app. */
function dayStrength(date: string, scenario: Scenario): number {
  const days = Math.round((Date.parse(date) - Date.parse(SCENARIO_DATE[scenario])) / 864e5);
  return [1, 0.72, 0.42][days] ?? 1;
}

/** Answer an Open-Meteo forecast request URL for a scenario. */
export function previewForecast(url: URL, scenario: Scenario): Location[] {
  const q = url.searchParams;
  const lats = q.get('latitude')!.split(',').map(Number);
  const lons = q.get('longitude')!.split(',').map(Number);
  const variables = (q.get('hourly') ?? '').split(',');
  const model = q.get('models') ?? 'icon_d2';
  const dates = dateRange(q.get('start_date')!, q.get('end_date')!);
  const offset = utcOffsetSeconds(dates[0]!);
  return lats.map((lat, i) => {
    const lon = lons[i]!;
    const elevation = modelElevation(lat, lon);
    const hourly: Location['hourly'] = { time: [] };
    for (const v of variables) hourly[v] = [];
    for (const date of dates) {
      const midnight = Date.parse(`${date}T00:00:00Z`) - offset * 1000;
      const strength = dayStrength(date, scenario);
      for (let h = 0; h < 24; h++) {
        const at = new Date(midnight + h * 3_600_000);
        const values = hourValues(lat, lon, elevation, h, at, model, scenario);
        for (const v of ['boundary_layer_height', 'sensible_heat_flux'])
          if (typeof values[v] === 'number') values[v] = round(values[v] * strength);
        hourly.time!.push(`${date}T${String(h).padStart(2, '0')}:00`);
        for (const v of variables) hourly[v]!.push(values[v] ?? null);
      }
    }
    return {
      latitude: lat,
      longitude: lon,
      elevation,
      timezone: 'Europe/Vienna',
      utc_offset_seconds: offset,
      hourly,
    };
  });
}
