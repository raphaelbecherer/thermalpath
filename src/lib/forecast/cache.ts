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

export class ForecastCache<T> {
  constructor(
    private readonly store: KeyValueStore<CacheEntry<T>>,
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  async get(key: string): Promise<T | undefined> {
    const entry = await this.store.get(key);
    if (!entry) return undefined;
    if (isFresh(entry, this.now(), this.ttlMs)) return entry.data;
    await this.store.delete(key);
    return undefined;
  }

  async set(key: string, data: T): Promise<void> {
    await this.store.set(key, { storedAt: this.now(), data });
  }

  /** Remove every expired entry. */
  async prune(): Promise<void> {
    const now = this.now();
    for (const key of await this.store.keys()) {
      const entry = await this.store.get(key);
      if (entry && !isFresh(entry, now, this.ttlMs)) await this.store.delete(key);
    }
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
