import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import { useMapStore } from '../store/mapStore';

/** Where on the map the moment is that an altitude chart or a list points at. */
export function ProbeMarker({ map }: { map: MlMap }) {
  const probe = useMapStore((s) => s.probe);
  const marker = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    if (!probe) {
      marker.current?.remove();
      marker.current = null;
      return;
    }
    if (!marker.current) {
      const el = document.createElement('div');
      el.className = 'tp-probe';
      marker.current = new maplibregl.Marker({ element: el, anchor: 'center' });
    }
    marker.current.setLngLat([probe.lon, probe.lat]).addTo(map);
  }, [map, probe]);

  useEffect(
    () => () => {
      marker.current?.remove();
      marker.current = null;
    },
    [map],
  );
  return null;
}
