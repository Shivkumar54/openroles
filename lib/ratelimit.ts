import { LIMITS, TIMEZONE_OFFSET_MIN } from "./config";

// ------------------------------------------------------------------ storage
export interface LimitStore {
  /** Increment each key (creating it with the TTL if new); returns the new counts. */
  incr(entries: { key: string; ttlSec: number }[]): Promise<number[]>;
  get(key: string): Promise<string | null>;
  setex(key: string, value: string, ttlSec: number): Promise<void>;
  ttl(key: string): Promise<number>;
  del(key: string): Promise<void>;
}

export class MemoryStore implements LimitStore {
  private m = new Map<string, { v: string; exp: number }>();
  constructor(private now: () => number = Date.now) {}
  private live(key: string) {
    const e = this.m.get(key);
    if (e && e.exp <= this.now()) {
      this.m.delete(key);
      return undefined;
    }
    return e;
  }
  private sweep() {
    if (this.m.size < 50_000) return;
    const t = this.now();
    for (const [k, e] of this.m) if (e.exp <= t) this.m.delete(k);
  }
  async incr(entries: { key: string; ttlSec: number }[]) {
    this.sweep();
    return entries.map(({ key, ttlSec }) => {
      const e = this.live(key);
      const v = (e ? Number(e.v) : 0) + 1;
      this.m.set(key, { v: String(v), exp: e ? e.exp : this.now() + ttlSec * 1000 });
      return v;
    });
  }
  async get(key: string) {
    return this.live(key)?.v ?? null;
  }
  async setex(key: string, value: string, ttlSec: number) {
    this.m.set(key, { v: value, exp: this.now() + ttlSec * 1000 });
  }
  async ttl(key: string) {
    const e = this.live(key);
    return e ? Math.max(0, Math.ceil((e.exp - this.now()) / 1000)) : -2;
  }
  async del(key: string) {
    this.m.delete(key);
  }
}

/** Upstash Redis over its REST API (no SDK). One HTTP round trip per check. */
export class UpstashStore implements LimitStore {
  constructor(private url: string, private token: string, private timeoutMs = 1500) {}
  private async call(body: unknown, path = ""): Promise<unknown> {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), this.timeoutMs);
    try {
      const res = await fetch(this.url.replace(/\/$/, "") + path, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctl.signal,
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Upstash HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(t);
    }
  }
  async incr(entries: { key: string; ttlSec: number }[]) {
    const cmds = entries.flatMap(({ key, ttlSec }) => [["SET", key, "0", "EX", String(ttlSec), "NX"], ["INCR", key]]);
    const out = (await this.call(cmds, "/pipeline")) as { result?: unknown; error?: string }[];
    return entries.map((_, i) => {
      const r = out[i * 2 + 1];
      if (!r || r.error !== undefined) throw new Error(r?.error || "Upstash error");
      return Number(r.result);
    });
  }
  async get(key: string) {
    const r = (await this.call(["GET", key])) as { result: string | null };
    return r.result ?? null;
  }
  async setex(key: string, value: string, ttlSec: number) {
    await this.call(["SET", key, value, "EX", String(ttlSec)]);
  }
  async ttl(key: string) {
    const r = (await this.call(["TTL", key])) as { result: number };
    return Number(r.result);
  }
  async del(key: string) {
    await this.call(["DEL", key]);
  }
}

/** Uses Upstash when configured (shared by every server instance); otherwise per-instance memory. */
export function storeFromEnv(): { store: LimitStore; shared: boolean } {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (url && token && /^https:\/\//.test(url)) return { store: new UpstashStore(url, token), shared: true };
  return { store: memory, shared: false };
}
const memory = new MemoryStore();

/** If Upstash is down, fall back to memory instead of either blocking everyone or letting everyone through. */
class FallbackStore implements LimitStore {
  constructor(private primary: LimitStore, private backup: LimitStore) {}
  private async run<T>(f: (s: LimitStore) => Promise<T>): Promise<T> {
    try {
      return await f(this.primary);
    } catch (e) {
      console.error("[ratelimit] primary store failed, using memory:", e instanceof Error ? e.message : e);
      return f(this.backup);
    }
  }
  incr(e: { key: string; ttlSec: number }[]) { return this.run((s) => s.incr(e)); }
  get(k: string) { return this.run((s) => s.get(k)); }
  setex(k: string, v: string, t: number) { return this.run((s) => s.setex(k, v, t)); }
  ttl(k: string) { return this.run((s) => s.ttl(k)); }
  del(k: string) { return this.run((s) => s.del(k)); }
}

// ------------------------------------------------------------------ windows
const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const OFFSET = TIMEZONE_OFFSET_MIN * 60_000;

export function windows(now: number) {
  const m = Math.floor(now / MIN), h = Math.floor(now / HOUR), d = Math.floor((now + OFFSET) / DAY);
  return {
    minute: { id: m, resetAt: (m + 1) * MIN },
    hour: { id: h, resetAt: (h + 1) * HOUR },
    day: { id: d, resetAt: (d + 1) * DAY - OFFSET }, // next midnight, India time
  };
}

// ------------------------------------------------------------------ the limiter
export type LimitResult =
  | { ok: true; remainingToday: number }
  | { ok: false; code: "rate_minute" | "rate_hour" | "rate_day" | "challenge" | "cooldown"; retryAfterSec: number; resetAt: number };

export interface LimiterOptions {
  store?: LimitStore;
  now?: () => number;
  turnstileEnabled: boolean;
}

export class Limiter {
  private store: LimitStore;
  private now: () => number;
  constructor(private opts: LimiterOptions) {
    const fromEnv = storeFromEnv();
    this.store = opts.store ?? (fromEnv.shared ? new FallbackStore(fromEnv.store, memory) : fromEnv.store);
    this.now = opts.now ?? Date.now;
  }

  /**
   * One search attempt by `subject` (an IP, or a verified browser id) coming from `ip`.
   * Every attempt counts, including blocked ones, so hammering the button doesn't help.
   */
  async check(subject: string, ip: string, verified: boolean): Promise<LimitResult> {
    const now = this.now();
    const w = windows(now);

    // Suspected bots must verify (or wait) before anything else.
    if (!verified) {
      const flag = await this.store.get(`or:flag:${ip}`);
      if (flag) {
        const ttl = Math.max(1, await this.store.ttl(`or:flag:${ip}`));
        return { ok: false, code: this.opts.turnstileEnabled ? "challenge" : "cooldown", retryAfterSec: ttl, resetAt: now + ttl * 1000 };
      }
    }

    const entries = [
      { key: `or:m:${subject}:${w.minute.id}`, ttlSec: 70 },
      { key: `or:h:${subject}:${w.hour.id}`, ttlSec: 3700 },
      { key: `or:d:${subject}:${w.day.id}`, ttlSec: 90_000 },
    ];
    if (verified) {
      entries.push({ key: `or:ipm:${ip}:${w.minute.id}`, ttlSec: 70 }, { key: `or:ipd:${ip}:${w.day.id}`, ttlSec: 90_000 });
    }
    const [m = 0, h = 0, d = 0, ipm = 0, ipd = 0] = await this.store.incr(entries);
    const secs = (t: number) => Math.max(1, Math.ceil((t - now) / 1000));

    if (d > LIMITS.perDay || (verified && ipd > LIMITS.ipPerDay)) return { ok: false, code: "rate_day", retryAfterSec: secs(w.day.resetAt), resetAt: w.day.resetAt };
    if (h > LIMITS.perHour) return { ok: false, code: "rate_hour", retryAfterSec: secs(w.hour.resetAt), resetAt: w.hour.resetAt };
    if (m > LIMITS.perMinute || (verified && ipm > LIMITS.ipPerMinute)) {
      if (!verified) await this.strike(ip);
      return { ok: false, code: "rate_minute", retryAfterSec: secs(w.minute.resetAt), resetAt: w.minute.resetAt };
    }
    return { ok: true, remainingToday: Math.max(0, LIMITS.perDay - d) };
  }

  private async strike(ip: string) {
    const [n = 0] = await this.store.incr([{ key: `or:strike:${ip}`, ttlSec: LIMITS.strikeWindowSec }]);
    if (n >= LIMITS.strikesBeforeChallenge) {
      const ttl = this.opts.turnstileEnabled ? LIMITS.challengeTtlSec : LIMITS.cooldownWithoutTurnstileSec;
      await this.store.setex(`or:flag:${ip}`, "1", ttl);
      await this.store.del(`or:strike:${ip}`);
    }
  }

  /** Separate small budget for the human-verification endpoint. */
  async checkVerify(ip: string): Promise<boolean> {
    const w = windows(this.now());
    const [n = 0] = await this.store.incr([{ key: `or:v:${ip}:${w.hour.id}`, ttlSec: 3700 }]);
    return n <= LIMITS.verifyPerHour;
  }
}
