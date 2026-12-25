import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre 6 looks for its worker next to its own module, which a bundler doesn't emit.
// Ship the (self-contained) worker as a hashed asset and point MapLibre at it.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { config } from '../config';
import { addBasemapImages, applyBasemapTheme, basemapSky, buildBasemapStyle } from './basemapStyle';
import { insetOffset, useMapStore } from '../store/mapStore';
import { useUiStore } from '../store/uiStore';
import { ForecastOverlay } from './ForecastOverlay';
import { SitesLayer } from './SitesLayer';
import { ExtraLayers } from './ExtraLayers';
import { PlanLayer } from './PlanLayer';
import { LearnLayer } from './LearnLayer';
import { HotspotLayers } from './HotspotLayers';
import { ProbeMarker } from './ProbeMarker';
import { createLocator } from './locate';

/**
 * 3D terrain has its own source, added on first use: MapLibre renders hillshade and terrain
 * best from separate sources, and the tiles come from the browser cache anyway.
 */
const TERRAIN_SOURCE = 'tp-terrain-dem';

maplibregl.setWorkerUrl(workerUrl);

export function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [loadedMap, setLoadedMap] = useState<MlMap | null>(null);
  const terrain3d = useUiStore((s) => s.terrain3d);
  const theme = useUiStore((s) => s.theme);

  useEffect(() => {
    if (!containerRef.current) return;
    const narrow = containerRef.current.clientWidth < 700;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildBasemapStyle(useUiStore.getState().theme),
      center: config.map.initialCenter,
      zoom: narrow ? config.map.initialZoomNarrow : config.map.initialZoom,
      maxPitch: config.map.maxPitch,
      attributionControl: { compact: true },
    });
    addBasemapImages(map);
    // Zoom, compass, 3D and position have the app's own buttons (MapControls).
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');
    // The time dock covers the lower part of the map: start with the first view above it.
    const [dx, dy] = insetOffset(useMapStore.getState().inset);
    if (dx || dy) map.panBy([-dx, -dy], { animate: false });

    const locator = createLocator(map);
    const onTurn = () => {
      const bearing = map.getBearing();
      const tilted = map.getPitch() > 0.5 && !useUiStore.getState().terrain3d;
      useMapStore.setState({ bearing, turned: Math.abs(bearing) > 0.5 || tilted });
    };
    map.on('rotate', onTurn);
    map.on('pitch', onTurn);
    map.on('load', () => {
      // Phones have no room for the full attribution: it starts behind its "i" button.
      if (narrow)
        map
          .getContainer()
          .querySelector('.maplibregl-ctrl-attrib')
          ?.classList.remove('maplibregl-compact-show');
      setLoadedMap(map);
      useMapStore.setState({ map, toggleLocate: locator.toggle });
    });
    mapRef.current = map;
    // Exposed for the E2E smoke test and debugging.
    (window as unknown as { __thermalpathMap?: MlMap }).__thermalpathMap = map;
    return () => {
      setLoadedMap(null);
      locator.dispose();
      useMapStore.setState({
        map: null,
        bearing: 0,
        turned: false,
        toggleLocate: () => undefined,
      });
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (map && loadedMap) applyTerrain(map, terrain3d);
  }, [loadedMap, terrain3d]);

  useEffect(() => {
    if (!loadedMap) return;
    applyBasemapTheme(loadedMap, theme);
    loadedMap.setSky(basemapSky(theme));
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
      {loadedMap && <ProbeMarker map={loadedMap} />}
    </>
  );
}

export default MapView;

function applyTerrain(map: MlMap, enabled: boolean) {
  if (!enabled) {
    if (!map.getTerrain()) return;
    map.setTerrain(null);
    map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
    return;
  }
  if (!map.getSource(TERRAIN_SOURCE))
    map.addSource(TERRAIN_SOURCE, {
      type: 'raster-dem',
      tiles: [config.terrain.terrariumTilesUrl],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: config.terrain.maxZoom,
    });
  map.setTerrain({ source: TERRAIN_SOURCE, exaggeration: config.terrain.exaggeration });
  map.easeTo({ pitch: 62, duration: 900 });
}
