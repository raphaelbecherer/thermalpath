import {
  COMPASS_16,
  type Compass16,
  type LaunchSite,
  type SitesFile,
  type SitesMeta,
} from './types';

export interface ParseResult {
  file: SitesFile | null;
  /** Human-readable problems; the file is null if there are any. */
  errors: string[];
}

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStr = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;

function parseSite(x: unknown, i: number, errors: string[]): LaunchSite | null {
  const at = `sites[${i}]`;
  if (!isObj(x)) {
    errors.push(`${at}: not an object`);
    return null;
  }
  const n = errors.length;
  if (!isStr(x.id) || !/^[a-z0-9-]+$/.test(x.id)) errors.push(`${at}.id: lowercase a-z, 0-9, -`);
  if (!isStr(x.name)) errors.push(`${at}.name: required`);
  if (!isStr(x.region)) errors.push(`${at}.region: required`);
  if (!isNum(x.lat) || x.lat < -90 || x.lat > 90) errors.push(`${at}.lat: −90..90`);
  if (!isNum(x.lon) || x.lon < -180 || x.lon > 180) errors.push(`${at}.lon: −180..180`);
  if (!isNum(x.elevation) || x.elevation < -500 || x.elevation > 9000)
    errors.push(`${at}.elevation: m MSL`);
  if (
    !Array.isArray(x.wind) ||
    x.wind.length === 0 ||
    !x.wind.every((d) => (COMPASS_16 as readonly unknown[]).includes(d))
  )
    errors.push(`${at}.wind: non-empty list of compass points (${COMPASS_16.join(', ')})`);
  else if (new Set(x.wind).size !== x.wind.length) errors.push(`${at}.wind: duplicates`);
  if (!isObj(x.note) || !isStr(x.note.en) || !isStr(x.note.de))
    errors.push(`${at}.note: needs en and de`);
  if (x.slope !== undefined && (!isNum(x.slope) || x.slope < 0 || x.slope > 60))
    errors.push(`${at}.slope: 0..60°`);
  if (x.aspect !== undefined && (!isNum(x.aspect) || x.aspect < 0 || x.aspect >= 360))
    errors.push(`${at}.aspect: 0..360°`);
  if (errors.length > n) return null;
  const note = x.note as { en: string; de: string };
  return {
    id: x.id as string,
    name: x.name as string,
    region: x.region as string,
    lat: x.lat as number,
    lon: x.lon as number,
    elevation: x.elevation as number,
    wind: [...(x.wind as Compass16[])],
    note: { en: note.en, de: note.de },
    ...(isNum(x.slope) ? { slope: x.slope } : {}),
    ...(isNum(x.aspect) ? { aspect: x.aspect } : {}),
  };
}

/** Validate the contents of sites.json (the schema is the `SitesFile` type). */
export function parseSites(json: unknown): ParseResult {
  const errors: string[] = [];
  if (!isObj(json)) return { file: null, errors: ['root: not an object'] };
  const m = json.meta;
  let meta: SitesMeta | null = null;
  if (
    !isObj(m) ||
    !isNum(m.version) ||
    !isStr(m.updated) ||
    typeof m.approximate !== 'boolean' ||
    !isStr(m.notice)
  ) {
    errors.push('meta: needs version, updated, approximate, notice');
  } else {
    meta = { version: m.version, updated: m.updated, approximate: m.approximate, notice: m.notice };
  }
  if (!Array.isArray(json.sites)) {
    errors.push('sites: not an array');
    return { file: null, errors };
  }
  const sites = json.sites
    .map((s, i) => parseSite(s, i, errors))
    .filter((s): s is LaunchSite => s !== null);
  const seen = new Set<string>();
  for (const s of sites) {
    if (seen.has(s.id)) errors.push(`duplicate id: ${s.id}`);
    seen.add(s.id);
  }
  if (errors.length > 0 || !meta) return { file: null, errors };
  return { file: { meta, sites }, errors };
}
