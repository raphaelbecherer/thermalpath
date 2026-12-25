import { useEffect, type RefObject } from 'react';
import { useMapStore } from '../store/mapStore';

/** Marks the element the map fills; insets are measured against it. */
export const MAP_AREA = 'data-map-area';

/** Distance of an element's top left corner from the map area's, ignoring transforms. */
function offsetIn(el: HTMLElement, area: Element): { top: number; left: number } {
  let top = 0;
  let left = 0;
  for (
    let n: HTMLElement | null = el;
    n && n !== area;
    n = n.offsetParent instanceof HTMLElement ? n.offsetParent : null
  ) {
    top += n.offsetTop;
    left += n.offsetLeft;
  }
  return { top, left };
}

/**
 * Keep the map's attribution and camera targets clear of a panel lying over the map: along its
 * bottom edge, or along its left edge when the panel is taller than it is wide.
 */
export function useMapInset(ref: RefObject<HTMLElement | null>, active = true) {
  const setInset = useMapStore((s) => s.setInset);
  useEffect(() => {
    const el = ref.current;
    const area = el?.closest(`[${MAP_AREA}]`);
    if (!active || !el || !area || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const { top, left } = offsetIn(el, area);
      const side = el.offsetWidth < area.clientWidth * 0.62 && el.offsetHeight > el.offsetWidth;
      setInset(
        side
          ? { left: Math.round(left + el.offsetWidth), bottom: 0 }
          : { left: 0, bottom: Math.round(area.clientHeight - top) },
      );
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(area);
    measure();
    return () => {
      ro.disconnect();
      setInset({ left: 0, bottom: 0 });
    };
  }, [ref, active, setInset]);
}
