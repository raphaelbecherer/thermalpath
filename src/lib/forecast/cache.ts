import type { BBox, ForecastModel } from './types';

/** Minimal async key/value store so cache logic can be tested without IndexedDB. */
export interface KeyValueStore<T> {
  get(key: string): Promise<T | undefined>;
  set(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export interface CacheEntry<T> {
  storedAt: number;
  data: T;
}

/** Cache key: model + bbox + date (CLAUDE.md). The bbox is already snapped to the grid step. */
export function cacheKey(
  model: ForecastModel,
  bbox: BBox,
  step: number,
  date: string,
  tag?: string,
): string {
  const key = `${model}|${bbox.join(',')}|${step}|${date}`;
  return tag ? `${key}|${tag}` : key;
}

export function isFresh(entry: { storedAt: number }, now: number, ttlMs: number): boolean {
  return now - entry.storedAt >= 0 && now - entry.storedAt < ttlMs;
}

export interface Cached<T> {
  data: T;
  fromCache: boolean;
  /** Fetch time of an expired entry used because fetching failed; undefined when current. */
  staleSince?: number;
}

/**
 * Forecast cache with a TTL. Expired entries are kept up to `staleMaxAgeMs` (default: the TTL)
 * so they can be shown, clearly marked, when the network is unavailable.
 */
export class ForecastCache<T> {
  private readonly staleMaxAgeMs: number;
  /** Fetches under way, shared by everyone who asks for the same key meanwhile. */
  private readonly pending = new Map<string, Promise<T>>();

  constructor(
    private readonly store: KeyValueStore<CacheEntry<T>>,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
    staleMaxAgeMs?: number,
  ) {
    this.staleMaxAgeMs = Math.max(ttlMs, staleMaxAgeMs ?? ttlMs);
  }

  /** Fresh data only. */
  async get(key: string): Promise<T | undefined> {
    const entry = await this.store.get(key);
    if (!entry) return undefined;
    const now = this.now();
    if (isFresh(entry, now, this.ttlMs)) return entry.data;
    if (!isFresh(entry, now, this.staleMaxAgeMs)) await this.store.delete(key);
    return undefined;
  }

  /** Any entry younger than the stale max age, with its fetch time (for offline use). */
  async getStale(key: string): Promise<CacheEntry<T> | undefined> {
    const entry = await this.store.get(key);
    if (!entry) return undefined;
    return isFresh(entry, this.now(), this.staleMaxAgeMs) ? entry : undefined;
  }

  async set(key: string, data: T): Promise<void> {
    await this.store.set(key, { storedAt: this.now(), data });
  }

  /**
   * Fresh cache hit, else `fetcher()` (stored on success). When `offline()` says so, or the
   * fetch fails, fall back to an expired entry and report its fetch time as `staleSince`.
   */
  async getOrFetch(
    key: string,
    fetcher: () => Promise<T>,
    offline: () => boolean = () => false,
  ): Promise<Cached<T>> {
    const hit = await this.get(key);
    if (hit !== undefined) return { data: hit, fromCache: true };
    const stale = async (err: unknown): Promise<Cached<T>> => {
      const e = await this.getStale(key);
      if (!e) throw err;
      return { data: e.data, fromCache: true, staleSince: e.storedAt };
    };
    if (offline()) return stale(new OfflineError());
    let fetching = this.pending.get(key);
    if (!fetching) {
      fetching = fetcher().then(async (data) => {
        // A full or broken store must not cost us the forecast.
        await this.set(key, data).catch(() => undefined);
        return data;
      });
      this.pending.set(key, fetching);
      const done = () => this.pending.delete(key);
      fetching.then(done, done);
    }
    try {
      return { data: await fetching, fromCache: false };
    } catch (err) {
      return stale(err);
    }
  }

  /** Remove every entry older than the stale max age. */
  async prune(): Promise<void> {
    const now = this.now();
    for (const key of await this.store.keys()) {
      const entry = await this.store.get(key);
      if (entry && !isFresh(entry, now, this.staleMaxAgeMs)) await this.store.delete(key);
    }
  }
}

/** Thrown when there is no network and nothing saved to fall back to. */
export class OfflineError extends Error {
  constructor() {
    super('offline');
    this.name = 'OfflineError';
  }
}

export class MemoryStore<T> implements KeyValueStore<T> {
  private readonly map = new Map<string, T>();
  async get(key: string) {
    return this.map.get(key);
  }
  async set(key: string, value: T) {
    this.map.set(key, value);
  }
  async delete(key: string) {
    this.map.delete(key);
  }
  async keys() {
    return [...this.map.keys()];
  }
}

/** IndexedDB-backed store (one object store, out-of-line keys). */
export class IdbStore<T> implements KeyValueStore<T> {
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly dbName: string,
    private readonly storeName: string,
    private readonly idb: IDBFactory = indexedDB,
  ) {}

  private db(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      const req = this.idb.open(this.dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(this.storeName);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
    });
    return this.dbPromise;
  }

  private async run<R>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<R>) {
    const db = await this.db();
    return new Promise<R>((resolve, reject) => {
      const req = fn(db.transaction(this.storeName, mode).objectStore(this.storeName));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
    });
  }

  get(key: string) {
    return this.run<T | undefined>('readonly', (s) => s.get(key) as IDBRequest<T | undefined>);
  }
  async set(key: string, value: T) {
    await this.run('readwrite', (s) => s.put(value, key));
  }
  async delete(key: string) {
    await this.run('readwrite', (s) => s.delete(key));
  }
  async keys() {
    const keys = await this.run('readonly', (s) => s.getAllKeys());
    return keys.map(String);
  }
}
