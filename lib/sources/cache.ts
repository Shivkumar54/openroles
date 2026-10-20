import { CACHE } from "../config";

interface Entry<T> {
  value: T | null; // null = board missing (404)
  hasValue: boolean;
  okAt: number; // when value was last fetched successfully
  missingAt: number;
  errorAt: number;
  lastError?: unknown;
}

/**
 * Small in-memory cache per server instance:
 *  - fresh for CACHE.freshMs, then refreshed in the background while the old value is served
 *  - if a refresh fails, the old value is served for up to CACHE.staleMs
 *  - missing boards (404) and erroring boards are remembered so we don't hammer them
 *  - concurrent requests for the same key share one fetch
 *  - least-recently-used entries are evicted beyond CACHE.maxEntries
 */
export class SourceCache<T> {
  private map = new Map<string, Entry<T>>();
  private inflight = new Map<string, Promise<T | null>>();

  constructor(private now: () => number = Date.now, private max: number = CACHE.maxEntries) {}

  private touch(key: string, e: Entry<T>) {
    this.map.delete(key);
    this.map.set(key, e);
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value as string;
      this.map.delete(oldest);
    }
  }

  private load(key: string, loader: () => Promise<T | null>, freshMs: number): Promise<T | null> {
    const existing = this.inflight.get(key);
    if (existing) return existing;
    const p = (async () => {
      const prev = this.map.get(key);
      try {
        const v = await loader();
        const t = this.now();
        if (v === null) this.touch(key, { value: null, hasValue: false, okAt: 0, missingAt: t, errorAt: 0 });
        else this.touch(key, { value: v, hasValue: true, okAt: t, missingAt: 0, errorAt: 0 });
        return v;
      } catch (err) {
        const t = this.now();
        const e: Entry<T> = prev ? { ...prev, errorAt: t, lastError: err } : { value: null, hasValue: false, okAt: 0, missingAt: 0, errorAt: t, lastError: err };
        this.touch(key, e);
        if (prev && prev.hasValue && t - prev.okAt < CACHE.staleMs + freshMs) return prev.value; // stale-if-error
        throw err;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, p);
    return p;
  }

  /** Returns the value (null = board missing). Throws only if there is nothing usable. */
  async get(key: string, loader: () => Promise<T | null>, freshMs: number = CACHE.freshMs): Promise<T | null> {
    const t = this.now();
    const e = this.map.get(key);
    if (e) {
      if (!e.hasValue && e.missingAt && t - e.missingAt < CACHE.missingMs) return null;
      const age = e.hasValue ? t - e.okAt : Infinity;
      if (age < freshMs) {
        this.touch(key, e);
        return e.value;
      }
      const recentlyErrored = e.errorAt > 0 && t - e.errorAt < CACHE.errorMs;
      if (e.hasValue && age < freshMs + CACHE.staleMs) {
        // Stale: serve now, refresh in the background (unless it just failed).
        if (!recentlyErrored) this.load(key, loader, freshMs).catch(() => {});
        return e.value;
      }
      if (recentlyErrored) throw e.lastError ?? new Error("source recently failed");
    }
    return this.load(key, loader, freshMs);
  }

  clear() {
    this.map.clear();
    this.inflight.clear();
  }

  get size() {
    return this.map.size;
  }
}
