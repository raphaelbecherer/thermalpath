import { useEffect } from 'react';
import type { ImageSource, Map as MlMap } from 'maplibre-gl';
import { config } from '../config';
import { decodeKk7Pixels, kk7HotspotProvider, renderHotspotRaster } from '../lib/hotspots';
import { TileElevationSampler, tileKey, tilesForBBox, type TileId } from '../lib/terrain';
import { useForecastStore } from '../store/forecastStore';
import { useHotspotStore } from '../store/hotspotStore';

const PERSONAL = 'personal-hotspots';
const EMPTY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

type BBox = [number, number, number, number];

function viewBBox(map: MlMap): BBox {
  const b = map.getBounds();
  return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
}

function intersect(a: BBox, b: BBox): BBox | null {
  const r: BBox = [
    Math.max(a[0], b[0]),
    Math.max(a[1], b[1]),
    Math.min(a[2], b[2]),
    Math.min(a[3], b[3]),
  ];
  return r[0] < r[2] && r[1] < r[3] ? r : null;
}

function quad([w, s, e, n]: BBox) {
  return [
    [w, n],
    [e, n],
    [e, s],
    [w, s],
  ] as [[number, number], [number, number], [number, number], [number, number]];
}

/** KK7 tile → intensities; null when the tile can't be read (no CORS, offline). */
const kk7Cache = new Map<string, Promise<Float32Array | null>>();
function kk7Tile(t: TileId): Promise<Float32Array | null> {
  const key = tileKey(t);
  let p = kk7Cache.get(key);
  if (!p) {
    const url = config.hotspots.kk7TilesUrl
      .replace('{z}', String(t.z))
      .replace('{x}', String(t.x))
      .replace('{y}', String(t.y));
    p = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const bitmap = await createImageBitmap(await res.blob());
        const size = bitmap.width;
        const c = Object.assign(document.createElement('canvas'), { width: size, height: size });
        const ctx = c.getContext('2d');
        if (!ctx) return null;
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        return decodeKk7Pixels(ctx.getImageData(0, 0, size, size).data, size);
      } catch {
        return null;
      }
    })();
    kk7Cache.set(key, p);
    if (kk7Cache.size > 64) kk7Cache.delete(kk7Cache.keys().next().value!);
  }
  return p;
}

/**
 * Personal hotspot raster (toggle "My hotspots") and, while the KK7 layer is on, KK7 tile
 * intensities read into the score's hotspot input.
 */
export function HotspotLayers({ map }: { map: MlMap }) {
  const personal = useForecastStore((s) => s.layers.personal);
  const kk7 = useForecastStore((s) => s.layers.hotspots);
  const grid = useHotspotStore((s) => s.grid);
  const loadHotspots = useHotspotStore((s) => s.load);

  useEffect(() => {
    void loadHotspots();
  }, [loadHotspots]);

  useEffect(() => {
    if (map.getSource(PERSONAL)) return;
    map.addSource(PERSONAL, {
      type: 'image',
      url: EMPTY_PNG,
      coordinates: quad([0, 0, 0.001, 0.001]),
    });
    map.addLayer({
      id: PERSONAL,
      type: 'raster',
      source: PERSONAL,
      paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 },
      layout: { visibility: 'none' },
    });
  }, [map]);

  useEffect(() => {
    const draw = () => {
      const area = grid.bbox && intersect(viewBBox(map), grid.bbox);
      if (!personal || !area) {
        map.setLayoutProperty(PERSONAL, 'visibility', 'none');
        return;
      }
      const max = config.hotspots.personalRasterPx;
      const canvas = map.getCanvas();
      const aspect = canvas.clientWidth > 0 ? canvas.clientHeight / canvas.clientWidth : 1;
      const width = Math.max(32, Math.min(max, canvas.clientWidth || max));
      const height = Math.max(32, Math.min(max, Math.round(width * aspect)));
      const px = renderHotspotRaster(grid, area, width, height);
      const c = Object.assign(document.createElement('canvas'), { width, height });
      c.getContext('2d')!.putImageData(new ImageData(px, width, height), 0, 0);
      (map.getSource(PERSONAL) as ImageSource).updateImage({
        url: c.toDataURL('image/png'),
        coordinates: quad(area),
      });
      map.setLayoutProperty(PERSONAL, 'visibility', 'visible');
    };
    draw();
    map.on('moveend', draw);
    return () => {
      map.off('moveend', draw);
    };
  }, [map, personal, grid]);

  useEffect(() => {
    const store = useHotspotStore.getState();
    if (!kk7) {
      store.setKk7(null);
      return;
    }
    let seq = 0;
    const read = async () => {
      const mySeq = ++seq;
      const h = config.hotspots;
      const tiles = tilesForBBox(viewBBox(map), h.scoreZoom);
      if (tiles.length > h.maxScoreTiles) return; // zoomed out too far: keep the last one
      const data = await Promise.all(tiles.map(kk7Tile));
      if (mySeq !== seq) return;
      const decoded = new Map<string, Float32Array>();
      tiles.forEach((t, i) => {
        const d = data[i];
        if (d) decoded.set(tileKey(t), d);
      });
      if (decoded.size === 0) {
        useHotspotStore.getState().setKk7(null);
        return;
      }
      const size = Math.round(Math.sqrt(decoded.values().next().value!.length));
      const sampler = new TileElevationSampler(h.scoreZoom, decoded, size);
      useHotspotStore.getState().setKk7(kk7HotspotProvider(sampler));
    };
    void read();
    const onMove = () => void read();
    map.on('moveend', onMove);
    return () => {
      seq++;
      map.off('moveend', onMove);
    };
  }, [map, kk7]);

  return null;
}
