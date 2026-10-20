"use client";

import type { JobResult, SearchEvent } from "../types";
import type { SearchInput } from "../validation";

export interface ApiError {
  status: number;
  code: string;
  message: string;
  retryAfterSec?: number;
  resetAt?: number;
  canVerify?: boolean;
  field?: string;
}

export type StreamOutcome = { ok: true } | { ok: false; error: ApiError };

const CLIENT_TIMEOUT_MS = 45_000;

function isEvent(v: unknown): v is SearchEvent {
  return !!v && typeof v === "object" && typeof (v as { type?: unknown }).type === "string";
}

/** One request to /api/search, reading NDJSON events as they arrive. */
async function once(params: SearchInput, onEvent: (e: SearchEvent) => void, signal: AbortSignal): Promise<StreamOutcome> {
  const ctl = new AbortController();
  const onAbort = () => ctl.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => ctl.abort(), CLIENT_TIMEOUT_MS);
  try {
    const res = await fetch("/api/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
      credentials: "same-origin",
      cache: "no-store",
      signal: ctl.signal,
    });
    if (!res.ok || !res.body) {
      let body: Partial<ApiError> = {};
      try {
        body = (await res.json()) as Partial<ApiError>;
      } catch {
        /* not JSON (e.g. a platform error page) */
      }
      return { ok: false, error: { status: res.status, code: body.code || "http", message: body.message || "Search failed. Please try again.", retryAfterSec: body.retryAfterSec, resetAt: body.resetAt, canVerify: body.canVerify, field: body.field } };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let sawDone = false;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line) continue;
        let ev: unknown;
        try {
          ev = JSON.parse(line);
        } catch {
          continue;
        }
        if (!isEvent(ev)) continue;
        if (ev.type === "done") sawDone = true;
        onEvent(ev);
      }
    }
    if (!sawDone) throw new TypeError("stream ended early");
    return { ok: true };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
}

/**
 * Runs a search with one automatic retry on network failure (keeping jobs already received;
 * the caller de-duplicates by id). Rate limits and validation errors are not retried.
 */
export async function streamSearch(params: SearchInput, onEvent: (e: SearchEvent) => void, signal: AbortSignal): Promise<StreamOutcome> {
  for (let attempt = 0; ; attempt++) {
    try {
      const out = await once(params, onEvent, signal);
      if (!out.ok && out.error.status >= 500 && out.error.code !== "disabled" && attempt === 0 && !signal.aborted) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      return out;
    } catch (e) {
      if (signal.aborted) return { ok: false, error: { status: 0, code: "aborted", message: "" } };
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      return { ok: false, error: { status: 0, code: "network", message: navigator.onLine === false ? "You're offline. Check your connection and try again." : "Couldn't reach openroles. Please try again." } };
    }
  }
}

// ------------------------------------------------------------------ 2-minute cache of the last searches
const CACHE_KEY = "openroles:recent";
const CACHE_MS = 2 * 60_000;
interface Cached { key: string; at: number; jobs: JobResult[]; summary: { checked: number; total: number; failed: number; timedOut: number } }

export function searchKey(p: SearchInput): string {
  return JSON.stringify([p.role, p.roleOther, p.experience, p.location, p.locationOther, p.workMode, p.postedWithin, p.keywords, p.excludeCompanies]);
}

export function readCached(key: string): Cached | null {
  try {
    const all = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "[]") as Cached[];
    const hit = all.find((c) => c.key === key && Date.now() - c.at < CACHE_MS);
    return hit && Array.isArray(hit.jobs) ? hit : null;
  } catch {
    return null;
  }
}

export function writeCached(entry: Cached) {
  try {
    const all = (JSON.parse(sessionStorage.getItem(CACHE_KEY) || "[]") as Cached[]).filter((c) => c.key !== entry.key && Date.now() - c.at < CACHE_MS);
    sessionStorage.setItem(CACHE_KEY, JSON.stringify([entry, ...all].slice(0, 5)));
  } catch {
    /* ignore */
  }
}
