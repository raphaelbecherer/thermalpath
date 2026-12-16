export * from './types';
export * from './xctsk';
export * from './gpx';

/** File name safe for downloads: "thermalpath-2026-06-01-gmundnerberg.xctsk". */
export function exportFileName(date: string, name: string, ext: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return `thermalpath-${date}${slug ? `-${slug}` : ''}.${ext}`;
}
