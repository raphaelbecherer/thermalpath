import type { Route } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * Real base map and terrain tiles for the screenshots, kept on disk: repeated runs are fast,
 * repeatable and do not keep asking the public tile servers.
 */
const DIR = 'node_modules/.cache/thermalpath-tiles';

export async function serveCachedTile(route: Route): Promise<void> {
  const url = route.request().url();
  const key = `${DIR}/${createHash('sha1').update(url).digest('hex')}`;
  if (!existsSync(`${key}.type`)) {
    mkdirSync(DIR, { recursive: true });
    const res = await fetch(url);
    // Sea and out-of-coverage tiles are legitimately missing; remember only real answers.
    if (!res.ok) return route.fulfill({ status: res.status, body: '' });
    writeFileSync(key, Buffer.from(await res.arrayBuffer()));
    writeFileSync(`${key}.type`, res.headers.get('content-type') ?? 'application/octet-stream');
  }
  return route.fulfill({
    body: readFileSync(key),
    contentType: readFileSync(`${key}.type`, 'utf8'),
    headers: { 'access-control-allow-origin': '*' },
  });
}
