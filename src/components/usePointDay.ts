import { useMemo } from 'react';
import { SliceSampler } from '../lib/forecast';
import {
  DEFAULT_SCORE_CONFIG,
  pointOutlook,
  terrainSampleAt,
  type OutlookHour,
  type TerrainSample,
} from '../lib/scoring';
import { HOURS, useForecastStore } from '../store/forecastStore';
import { useHotspotStore } from '../store/hotspotStore';
import { useTerrainStore } from '../store/terrainStore';

/** Terrain under a point and its forecast for every hour of the selected day. */
export function usePointDay(at: { lat: number; lon: number } | null): {
  ground: TerrainSample | null;
  hours: OutlookHour[];
} {
  const forecast = useForecastStore((s) => s.forecast);
  const comparison = useForecastStore((s) => s.comparison);
  const staleSince = useForecastStore((s) => s.staleSince);
  const date = useForecastStore((s) => s.date);
  const terrain = useTerrainStore((s) => s.terrain);
  const hotspots = useHotspotStore((s) => s.provider);
  const lat = at?.lat;
  const lon = at?.lon;

  const ground = useMemo(() => {
    if (lat === undefined || lon === undefined || !forecast) return null;
    const model = new SliceSampler(forecast, 0).locate(lat, lon).elevation();
    return terrainSampleAt(terrain, lat, lon, model);
  }, [lat, lon, forecast, terrain]);

  const hours = useMemo(
    () =>
      lat !== undefined && lon !== undefined && forecast && ground
        ? pointOutlook({
            forecast,
            comparison,
            date,
            hours: HOURS,
            now: new Date(),
            config: DEFAULT_SCORE_CONFIG,
            hotspots,
            staleSince,
            ground,
            lat,
            lon,
          })
        : [],
    [lat, lon, forecast, comparison, ground, date, hotspots, staleSince],
  );
  return { ground, hours };
}
