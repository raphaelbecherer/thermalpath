import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import { config } from '../config';
import { useUiStore } from '../store/uiStore';

const DEM_SOURCE = 'terrain-dem';

export function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const terrain3d = useUiStore((s) => s.terrain3d);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: config.map.styleUrl,
      center: config.map.initialCenter,
      zoom: config.map.initialZoom,
      maxPitch: config.map.maxPitch,
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }),
      'top-right',
    );
    map.on('load', () => {
      map.addSource(DEM_SOURCE, {
        type: 'raster-dem',
        tiles: [config.terrain.terrariumTilesUrl],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: config.terrain.maxZoom,
        attribution: 'Terrain: Mapzen / AWS Terrain Tiles',
      });
      applyTerrain(map, useUiStore.getState().terrain3d);
    });
    mapRef.current = map;
    // Exposed for the E2E smoke test and debugging.
    (window as unknown as { __thermalpathMap?: MlMap }).__thermalpathMap = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (map?.isStyleLoaded() && map.getSource(DEM_SOURCE)) applyTerrain(map, terrain3d);
  }, [terrain3d]);

  return <div ref={containerRef} data-testid="map" className="absolute inset-0" />;
}

function applyTerrain(map: MlMap, enabled: boolean) {
  if (enabled) {
    map.setTerrain({ source: DEM_SOURCE, exaggeration: config.terrain.exaggeration });
    map.easeTo({ pitch: 60, duration: 800 });
  } else {
    map.setTerrain(null);
    map.easeTo({ pitch: 0, duration: 800 });
  }
}
