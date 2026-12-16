/** Central configuration: every external URL and key lives here (SPEC §3). */

export const config = {
  map: {
    /** OpenFreeMap vector style (free, no key, OSM-based). */
    styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
    /** Upper Austria / Salzkammergut. [lng, lat] */
    initialCenter: [13.6, 47.8] as [number, number],
    initialZoom: 8,
    maxPitch: 75,
  },
  terrain: {
    /** AWS open terrain tiles, Terrarium PNG encoding. */
    terrariumTilesUrl: 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
    maxZoom: 15,
    exaggeration: 1.3,
  },
  forecast: {
    openMeteoBaseUrl: 'https://api.open-meteo.com/v1/forecast',
    primaryModel: 'icon_d2',
    fallbackModel: 'icon_eu',
    /** Coarse request grid in degrees; interpolated client-side. */
    gridStepDeg: 0.05,
    cacheTtlMs: 60 * 60 * 1000,
  },
  airspace: {
    openAipBaseUrl: 'https://api.core.openaip.net/api',
    apiKey: import.meta.env.VITE_OPENAIP_KEY ?? '',
  },
} as const;

export const DISCLAIMER_KEY = 'disclaimer';
