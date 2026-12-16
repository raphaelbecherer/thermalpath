/**
 * "Save area offline": put the base map (style, TileJSON, vector tiles, glyphs, sprites),
 * Terrarium terrain and (optionally) KK7 tiles around a point into the service worker's runtime
 * caches, within a bounded tile count. The service worker serves them cache-first when offline.
 */
import { config } from '../../config';
import {
  bboxAround,
  glyphUrls,
  planTiles,
  styleFontstacks,
  tileUrl,
  tilesForBBox,
  type TileLayerSpec,
  type TilePlan,
} from '../../lib/offline';

const P = config.pwa;

export interface SaveProgress {
  done: number;
  total: number;
  failed: number;
}

export interface SaveResult extends SaveProgress {
  plan: TilePlan;
}

interface VectorSource {
  templates: string[];
  minzoom: number;
  maxzoom: number;
}

interface StyleJson {
  sources?: Record<string, { type?: string; url?: string; tiles?: string[]; maxzoom?: number }>;
  glyphs?: string;
  sprite?: string | Array<{ id: string; url: string }>;
  layers?: Array<{ layout?: Record<string, unknown> }>;
}

export const canSaveOffline = () => typeof caches !== 'undefined' && typeof fetch !== 'undefined';

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

function spriteUrls(sprite: StyleJson['sprite']): string[] {
  const bases = typeof sprite === 'string' ? [sprite] : (sprite ?? []).map((s) => s.url);
  return bases.flatMap((b) => [`${b}.json`, `${b}.png`, `${b}@2x.json`, `${b}@2x.png`]);
}

/** Resolve the style's vector tile URL templates (via TileJSON where needed). */
async function vectorSources(style: StyleJson): Promise<VectorSource[]> {
  const out: VectorSource[] = [];
  for (const src of Object.values(style.sources ?? {})) {
    if (src.type !== 'vector') continue;
    if (src.tiles?.length) {
      out.push({ templates: src.tiles, minzoom: 0, maxzoom: src.maxzoom ?? 14 });
    } else if (src.url) {
      const tj = await getJson<{ tiles?: string[]; minzoom?: number; maxzoom?: number }>(src.url);
      if (tj.tiles?.length)
        out.push({ templates: tj.tiles, minzoom: tj.minzoom ?? 0, maxzoom: tj.maxzoom ?? 14 });
    }
  }
  return out;
}

/** Fetch and store each URL in its cache unless already there, a few at a time. */
async function storeAll(
  jobs: Array<{ url: string; cache: string }>,
  concurrency: number,
  onProgress: (p: SaveProgress) => void,
  signal?: AbortSignal,
): Promise<SaveProgress> {
  const p: SaveProgress = { done: 0, total: jobs.length, failed: 0 };
  const opened = new Map<string, Promise<Cache>>();
  const open = (name: string) => {
    let c = opened.get(name);
    if (!c) opened.set(name, (c = caches.open(name)));
    return c;
  };
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      if (signal?.aborted) return;
      const job = jobs[next++]!;
      try {
        const cache = await open(job.cache);
        if (!(await cache.match(job.url))) {
          const r = await fetch(job.url, { mode: 'cors', signal });
          if (r.ok) await cache.put(job.url, r);
          else p.failed++;
        }
      } catch {
        p.failed++;
      }
      p.done++;
      onProgress({ ...p });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  return p;
}

export async function saveAreaOffline(
  lat: number,
  lon: number,
  opts: { includeKk7: boolean; onProgress: (p: SaveProgress) => void; signal?: AbortSignal },
): Promise<SaveResult> {
  if (!canSaveOffline()) throw new Error('unsupported');
  const sa = P.saveArea;
  // Ask the browser not to evict our caches under storage pressure (best effort).
  void navigator.storage?.persist?.().catch(() => false);

  const style = await getJson<StyleJson>(config.map.styleUrl);
  const vectors = await vectorSources(style);
  const bbox = bboxAround(lat, lon, sa.radiusKm);

  const vMax = Math.min(sa.mapZooms[1], ...vectors.map((v) => v.maxzoom));
  const layers: TileLayerSpec[] = [
    { id: 'map', minZoom: sa.mapZooms[0], maxZoom: vMax },
    {
      id: 'terrain',
      minZoom: sa.terrainZooms[0],
      maxZoom: Math.min(sa.terrainZooms[1], config.terrain.maxZoom),
    },
  ];
  if (opts.includeKk7)
    layers.push({
      id: 'kk7',
      minZoom: sa.kk7Zooms[0],
      maxZoom: Math.min(sa.kk7Zooms[1], config.hotspots.maxZoom),
    });
  // Vector tiles count once per source.
  const budget = Math.floor(sa.maxTiles / Math.max(1, vectors.length));
  const plan = planTiles(bbox, layers, budget);

  const c = P.caches;
  const jobs: Array<{ url: string; cache: string }> = [];
  jobs.push({ url: config.map.styleUrl, cache: c.mapStyle.name });
  for (const s of Object.values(style.sources ?? {}))
    if (s.type === 'vector' && s.url) jobs.push({ url: s.url, cache: c.mapStyle.name });
  for (const url of spriteUrls(style.sprite)) jobs.push({ url, cache: c.sprites.name });
  if (style.glyphs) {
    for (const url of glyphUrls(style.glyphs, styleFontstacks(style.layers ?? []), sa.glyphRanges))
      jobs.push({ url, cache: c.glyphs.name });
  }
  for (const l of plan.layers) {
    if (l.maxZoom < l.minZoom) continue;
    const tiles = tilesForBBox(bbox, l.minZoom, l.maxZoom);
    if (l.id === 'map') {
      for (const v of vectors)
        for (const t of tiles)
          if (t.z >= v.minzoom)
            jobs.push({ url: tileUrl(v.templates[0]!, t), cache: c.mapTiles.name });
    } else if (l.id === 'terrain') {
      for (const t of tiles)
        jobs.push({ url: tileUrl(config.terrain.terrariumTilesUrl, t), cache: c.terrain.name });
    } else {
      for (const t of tiles)
        jobs.push({ url: tileUrl(config.hotspots.kk7TilesUrl, t), cache: c.kk7.name });
    }
  }
  const p = await storeAll(jobs, sa.concurrency, opts.onProgress, opts.signal);
  return { ...p, plan };
}

const SAVED_KEY = 'thermalpath.savedAreas';

export interface SavedArea {
  id: string;
  savedAt: number;
  tiles: number;
}

export function readSavedAreas(): Record<string, SavedArea> {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) ?? '{}') as Record<string, SavedArea>;
  } catch {
    return {};
  }
}

export function recordSavedArea(a: SavedArea) {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify({ ...readSavedAreas(), [a.id]: a }));
  } catch {
    // Storage unavailable: the tiles are cached anyway.
  }
}
