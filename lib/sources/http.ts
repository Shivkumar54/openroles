import { BREAKER, SEARCH, USER_AGENT } from "../config";

export class HttpError extends Error {
  constructor(public status: number, message: string, public retryable: boolean) {
    super(message);
  }
}

type FetchFn = typeof fetch;
let fetchImpl: FetchFn = (...a) => fetch(...a);
/** Tests and local mock mode swap the network out here. */
export function setFetch(fn: FetchFn) {
  fetchImpl = fn;
}

// ------------------------------------------------------------------ concurrency limit
let active = 0;
const waiting: (() => void)[] = [];
async function acquire() {
  if (active < SEARCH.concurrency) {
    active++;
    return;
  }
  await new Promise<void>((r) => waiting.push(r));
  active++;
}
function release() {
  active--;
  waiting.shift()?.();
}

// ------------------------------------------------------------------ circuit breaker per host
interface Breaker { failures: number; openUntil: number; probing: boolean }
const breakers = new Map<string, Breaker>();

export function breakerOpen(host: string, now = Date.now()): boolean {
  const b = breakers.get(host);
  if (!b || b.openUntil === 0) return false;
  if (now < b.openUntil) return true;
  // Half-open: let one request through to test the board.
  if (b.probing) return true;
  b.probing = true;
  return false;
}
function recordSuccess(host: string) {
  breakers.delete(host);
}
function recordFailure(host: string, now = Date.now()) {
  const b = breakers.get(host) ?? { failures: 0, openUntil: 0, probing: false };
  b.failures++;
  b.probing = false;
  if (b.failures >= BREAKER.failureThreshold) b.openUntil = now + BREAKER.openMs;
  breakers.set(host, b);
}
export function _resetBreakers() {
  breakers.clear();
}

// ------------------------------------------------------------------ fetch with timeout + retries
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function backoff(attempt: number, retryAfter: string | null): number {
  if (retryAfter) {
    const s = Number(retryAfter);
    const ms = Number.isFinite(s) ? s * 1000 : Date.parse(retryAfter) - Date.now();
    if (ms > 0) return Math.min(ms, SEARCH.retryMaxDelayMs);
  }
  const base = SEARCH.retryBaseDelayMs * 2 ** attempt;
  return Math.min(base + Math.random() * base, SEARCH.retryMaxDelayMs); // exponential + jitter
}

async function readLimited(res: Response, max: number): Promise<string> {
  const len = Number(res.headers.get("content-length") || 0);
  if (len > max) throw new HttpError(413, "response too large", false);
  if (!res.body) return await res.text();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel();
      throw new HttpError(413, "response too large", false);
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    buf.set(c, off);
    off += c.byteLength;
  }
  return new TextDecoder().decode(buf);
}

export interface FetchJsonOptions {
  method?: "GET" | "POST";
  body?: unknown;
  /** Overall abort (the search deadline). */
  signal?: AbortSignal;
}

/**
 * GET/POST JSON from a public job board with: concurrency cap, per-host circuit breaker,
 * per-attempt timeout, retries with exponential backoff + jitter (honouring Retry-After),
 * and a response size cap. 404 is returned as null (board doesn't exist).
 */
export async function fetchJson<T = unknown>(url: string, opts: FetchJsonOptions = {}): Promise<T | null> {
  const host = new URL(url).host;
  if (breakerOpen(host)) throw new HttpError(503, `paused: ${host} is failing`, false);

  let lastErr: unknown;
  for (let attempt = 0; attempt <= SEARCH.retries; attempt++) {
    if (opts.signal?.aborted) throw new HttpError(499, "search deadline reached", false);
    await acquire(); // wait for a slot before the timeout starts counting
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => ctl.abort(), SEARCH.requestTimeoutMs);
    let retryAfter: string | null = null;
    try {
      const res = await fetchImpl(url, {
        method: opts.method ?? "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": USER_AGENT,
          ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        redirect: "follow",
        signal: ctl.signal,
        cache: "no-store",
      });
      if (res.status === 404 || res.status === 410) {
        recordSuccess(host); // the board answered; it just has no such page
        await res.body?.cancel();
        return null;
      }
      if (res.status === 429 || res.status >= 500) {
        retryAfter = res.headers.get("retry-after");
        await res.body?.cancel();
        throw new HttpError(res.status, `HTTP ${res.status}`, true);
      }
      if (!res.ok) {
        await res.body?.cancel();
        throw new HttpError(res.status, `HTTP ${res.status}`, false);
      }
      const text = await readLimited(res, SEARCH.maxResponseBytes);
      let data: T;
      try {
        data = JSON.parse(text) as T;
      } catch {
        throw new HttpError(502, "invalid JSON", false);
      }
      recordSuccess(host);
      return data;
    } catch (e) {
      lastErr = e;
      const aborted = opts.signal?.aborted;
      const retryable = !aborted && (e instanceof HttpError ? e.retryable : true); // network error / timeout
      if (!retryable || attempt === SEARCH.retries) break;
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      release();
    }
    await sleep(backoff(attempt, retryAfter));
  }
  if (!opts.signal?.aborted) recordFailure(host);
  if (lastErr instanceof HttpError) throw lastErr;
  throw new HttpError(0, lastErr instanceof Error ? lastErr.message : "network error", true);
}
