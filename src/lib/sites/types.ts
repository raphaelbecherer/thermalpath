/** Launch site data (public/data/sites.json). Plain data, validated by `parseSites`. */

/** 16-point compass directions accepted for usable launch wind directions. */
export const COMPASS_16 = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

export type Compass16 = (typeof COMPASS_16)[number];

export interface LaunchSite {
  /** Stable lowercase id (a-z, 0-9, -). */
  id: string;
  name: string;
  region: string;
  /** Approximate launch coordinates (degrees). */
  lat: number;
  lon: number;
  /** Approximate launch elevation (m MSL). */
  elevation: number;
  /** Wind directions (where the wind comes FROM) the launch can be used with. */
  wind: Compass16[];
  /** Short note in each UI language. */
  note: { en: string; de: string };
  /** Optional launch slope (degrees) and facing (degrees from north) for the sun factor. */
  slope?: number;
  aspect?: number;
}

export interface SitesMeta {
  version: number;
  updated: string;
  /** Always true for the hand-curated list: coordinates etc. are approximate. */
  approximate: boolean;
  notice: string;
}

export interface SitesFile {
  meta: SitesMeta;
  sites: LaunchSite[];
}
