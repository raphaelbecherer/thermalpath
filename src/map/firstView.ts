import { useEffect, type RefObject } from 'react';
import { config } from '../config';
import { viewBBox, type Camera } from '../lib/forecast';
import { useForecastStore } from '../store/forecastStore';
import { insetOffset, useMapStore } from '../store/mapStore';

/** Where a map this wide starts: narrow screens a little further out. */
export function firstCamera(width: number): Camera {
  const { initialCenter, initialZoom, initialZoomNarrow } = config.map;
  return { center: initialCenter, zoom: width < 700 ? initialZoomNarrow : initialZoom };
}

/**
 * Ask for the first view's forecast while the map's code is still loading. The view is worked out
 * the way MapView sets itself up, so the map then finds its forecast here or on its way.
 */
export function useFirstForecast(area: RefObject<HTMLElement | null>) {
  const inset = useMapStore((s) => s.inset);
  useEffect(() => {
    const el = area.current;
    const { startInset } = useMapStore.getState();
    // The time dock reports what it covers right after the first layout.
    if (!el?.clientWidth || startInset || !(inset.bottom || inset.left)) return;
    useMapStore.setState({ startInset: inset });
    const camera = firstCamera(el.clientWidth);
    const bbox = viewBBox(camera, el.clientWidth, el.clientHeight, insetOffset(inset));
    useForecastStore.getState().setView(bbox, camera.zoom);
  }, [area, inset]);
}
