import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 looks for its worker next to its own module, which a bundler doesn't emit.
// Ship the (self-contained) worker as a hashed asset and point MapLibre at it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { config } from '../config';
import { applyBasemapTheme, BASEMAP_HILLSHADE_SOURCE, buildBasemapStyle } from './basemapStyle';
import { useUiStore } from '../store/uiStore';
import { ForecastOverlay } from './ForecastOverlay';
import { SitesLayer } from './SitesLayer';
import { ExtraLayers } from './ExtraLayers';
import { PlanLayer } from './PlanLayer';
import { LearnLayer } from './LearnLayer';
import { HotspotLayers } from './HotspotLayers';

// 3D terrain shares the basemap's hillshade DEM source, so terrain tiles are fetched once.
const DEM_SOURCE = BASEMAP_HILLSHADE_SOURCE;

maplibregl.setWorkerUrl(workerUrl);

export function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [loadedMap, setLoadedMap] = useState<MlMap | null>(null);
  const terrain3d = useUiStore((s) => s.terrain3d);
  const theme = useUiStore((s) => s.theme);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildBasemapStyle(useUiStore.getState().theme),
      center: config.map.initialCenter,
      zoom: config.map.initialZoom,
      maxPitch: config.map.maxPitch,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }),
      'top-right',
    );
    map.on('load', () => {
      applyTerrain(map, useUiStore.getState().terrain3d);
      setLoadedMap(map);
    });
    mapRef.current = map;
    // Exposed for the E2E smoke test and debugging.
    (window as unknown as { __thermalpathMap?: MlMap }).__thermalpathMap = map;
    return () => {
      setLoadedMap(null);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.isStyleLoaded() && map.getSource(DEM_SOURCE)) applyTerrain(map, terrain3d);
  }, [terrain3d]);

  useEffect(() => {
    if (loadedMap) applyBasemapTheme(loadedMap, theme);
  }, [loadedMap, theme]);

  return (
    <>
      {/* MapLibre's CSS (loaded with this chunk) sets position: relative on the container,
          so size it with h-full/w-full inside an absolutely positioned wrapper. */}
      <div className="absolute inset-0">
        <div ref={containerRef} data-testid="map" className="h-full w-full" />
      </div>
      {loadedMap && <ForecastOverlay map={loadedMap} />}
      {loadedMap && <ExtraLayers map={loadedMap} />}
      {loadedMap && <SitesLayer map={loadedMap} />}
      {loadedMap && <PlanLayer map={loadedMap} />}
      {loadedMap && <HotspotLayers map={loadedMap} />}
      {loadedMap && <LearnLayer map={loadedMap} />}
    </>
  );
}

export default MapView;

function applyTerrain(map: MlMap, enabled: boolean) {
  if (enabled) {
    map.setTerrain({ source: DEM_SOURCE, exaggeration: config.terrain.exaggeration });
    map.easeTo({ pitch: 60, duration: 800 });
  } else {
    map.setTerrain(null);
    map.easeTo({ pitch: 0, duration: 800 });
  }
}
