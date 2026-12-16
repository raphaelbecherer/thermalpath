import type { LaunchSite } from './types';
import { ratingSortValue, type SiteRating } from './window';

export type SiteSort = 'rating' | 'name' | 'elevation';

/** Case-, accent- and ß-insensitive text for search. */
export function foldText(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').toLowerCase();
}

/** Site list: filter by name/region and sort (best rating first, then by name). */
export function filterAndSortSites(
  sites: readonly LaunchSite[],
  ratings: Readonly<Record<string, SiteRating | undefined>>,
  query: string,
  sort: SiteSort,
): LaunchSite[] {
  const q = foldText(query.trim());
  const list = sites.filter((s) => !q || foldText(`${s.name} ${s.region}`).includes(q));
  const byName = (a: LaunchSite, b: LaunchSite) => a.name.localeCompare(b.name);
  return [...list].sort((a, b) => {
    if (sort === 'name') return byName(a, b);
    if (sort === 'elevation') return b.elevation - a.elevation || byName(a, b);
    return ratingSortValue(ratings[b.id]) - ratingSortValue(ratings[a.id]) || byName(a, b);
  });
}
