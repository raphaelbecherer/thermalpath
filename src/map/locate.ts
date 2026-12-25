import * as maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import { config } from '../config';
import { insetOffset, useMapStore, type LocateState } from '../store/mapStore';

/** How long the reason for a failed position request stays on screen (ms). */
const ERROR_MS = 8000;
/** The position counts as "in the middle" within this share of the map's smaller side. */
const CENTRED = 0.12;

const setState = (locate: LocateState) => useMapStore.setState({ locate });

/**
 * The pilot's own position: a live dot, and the map centred on it once. The map does not follow
 * it afterwards, because every new view loads a forecast. `toggle` starts, recentres when the
 * dot is off to the side, and otherwise stops.
 */
export function createLocator(map: MlMap): { toggle: () => void; dispose: () => void } {
  const dot = document.createElement('div');
  dot.className = 'maplibregl-user-location-dot';
  const marker = new maplibregl.Marker({ element: dot });
  let watch: number | null = null;
  let shown = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const centre = () => {
    const { inset } = useMapStore.getState();
    map.easeTo({
      center: marker.getLngLat(),
      zoom: Math.max(map.getZoom(), config.map.locateMinZoom),
      offset: insetOffset(inset),
      duration: 900,
    });
  };
  const isCentred = () => {
    const c = map.getContainer();
    const [dx, dy] = insetOffset(useMapStore.getState().inset);
    const p = map.project(marker.getLngLat());
    const off = Math.hypot(p.x - c.clientWidth / 2 - dx, p.y - c.clientHeight / 2 - dy);
    return off < CENTRED * Math.min(c.clientWidth, c.clientHeight);
  };
  const stop = () => {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
    shown = false;
    marker.remove();
  };
  const fail = (reason: LocateState) => {
    stop();
    setState(reason);
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (useMapStore.getState().locate === reason) setState('off');
    }, ERROR_MS);
  };
  const start = () => {
    if (!('geolocation' in navigator)) {
      fail('unavailable');
      return;
    }
    setState('searching');
    watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        marker.setLngLat([coords.longitude, coords.latitude]).addTo(map);
        if (shown) return;
        shown = true;
        setState('on');
        centre();
      },
      (e) => {
        // A lost signal keeps the last known dot; only a first request can fail visibly.
        if (e.code === e.PERMISSION_DENIED) fail('denied');
        else if (!shown) fail('unavailable');
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
  };

  return {
    toggle: () => {
      if (watch === null) start();
      else if (shown && !isCentred()) centre();
      else {
        stop();
        setState('off');
      }
    },
    dispose: () => {
      clearTimeout(timer);
      stop();
      setState('off');
    },
  };
}
