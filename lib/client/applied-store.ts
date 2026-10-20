"use client";

import { useSyncExternalStore } from "react";
import type { Ats, JobResult } from "../types";

/**
 * The user's Applied list and hidden jobs, kept in this browser (localStorage).
 * Validated on load, size-capped, synced across tabs, and safe when storage is blocked.
 */
export interface AppliedEntry {
  id: string;
  company: string;
  title: string;
  location: string;
  url: string;
  ats: Ats;
  appliedAt: number;
}
export type Cooldown = 30 | 60;
export interface StoreState {
  cooldownDays: Cooldown;
  applied: Record<string, AppliedEntry>;
  hidden: Record<string, number>;
}

const KEY = "openroles:v1";
const MAX_APPLIED = 2000;
const MAX_HIDDEN = 5000;
const DAY = 86_400_000;
const EMPTY: StoreState = Object.freeze({
  cooldownDays: 30,
  applied: {},
  hidden: {},
}) as StoreState;

let state: StoreState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

const str = (v: unknown, max: number) =>
  typeof v === "string" ? v.slice(0, max) : "";
const ATS = new Set([
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "smartrecruiters",
  "workable",
  "recruitee",
]);

function sanitize(raw: unknown): StoreState {
  const out: StoreState = { cooldownDays: 30, applied: {}, hidden: {} };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  if (r.cooldownDays === 60) out.cooldownDays = 60;
  const now = Date.now();
  if (r.applied && typeof r.applied === "object") {
    for (const [id, e] of Object.entries(
      r.applied as Record<string, unknown>,
    ).slice(0, MAX_APPLIED)) {
      const x = e as Record<string, unknown>;
      const url = str(x?.url, 600);
      const at = Number(x?.appliedAt);
      if (
        !/^https:\/\//.test(url) ||
        !ATS.has(String(x?.ats)) ||
        !Number.isFinite(at) ||
        at > now + DAY
      )
        continue;
      out.applied[id.slice(0, 160)] = {
        id: id.slice(0, 160),
        company: str(x.company, 80),
        title: str(x.title, 160),
        location: str(x.location, 240),
        url,
        ats: x.ats as Ats,
        appliedAt: at,
      };
    }
  }
  if (r.hidden && typeof r.hidden === "object") {
    for (const [id, at] of Object.entries(
      r.hidden as Record<string, unknown>,
    ).slice(-MAX_HIDDEN)) {
      if (Number.isFinite(Number(at)))
        out.hidden[id.slice(0, 160)] = Number(at);
    }
  }
  return out;
}

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    state = raw
      ? sanitize(JSON.parse(raw))
      : { ...EMPTY, applied: {}, hidden: {} };
  } catch {
    state = { ...EMPTY, applied: {}, hidden: {} };
  }
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    try {
      state = e.newValue
        ? sanitize(JSON.parse(e.newValue))
        : { ...EMPTY, applied: {}, hidden: {} };
    } catch {
      return;
    }
    listeners.forEach((l) => l());
  });
}

function commit(next: StoreState) {
  // Keep within caps: drop the oldest entries first.
  const applied = Object.values(next.applied)
    .sort((a, b) => b.appliedAt - a.appliedAt)
    .slice(0, MAX_APPLIED);
  const hidden = Object.entries(next.hidden)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_HIDDEN);
  state = {
    cooldownDays: next.cooldownDays,
    applied: Object.fromEntries(applied.map((a) => [a.id, a])),
    hidden: Object.fromEntries(hidden),
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: keep working in memory for this visit */
  }
  listeners.forEach((l) => l());
}

export const appliedStore = {
  subscribe(l: () => void) {
    load();
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get(): StoreState {
    load();
    return state;
  },
  markApplied(
    j: Pick<JobResult, "id" | "company" | "title" | "location" | "url" | "ats">,
  ) {
    commit({
      ...state,
      applied: {
        ...state.applied,
        [j.id]: {
          id: j.id,
          company: j.company,
          title: j.title,
          location: j.location,
          url: j.url,
          ats: j.ats,
          appliedAt: Date.now(),
        },
      },
    });
  },
  unmarkApplied(id: string) {
    const applied = { ...state.applied };
    delete applied[id];
    commit({ ...state, applied });
  },
  hide(id: string) {
    commit({ ...state, hidden: { ...state.hidden, [id]: Date.now() } });
  },
  unhide(id: string) {
    const hidden = { ...state.hidden };
    delete hidden[id];
    commit({ ...state, hidden });
  },
  clearHidden() {
    commit({ ...state, hidden: {} });
  },
  setCooldown(days: Cooldown) {
    commit({ ...state, cooldownDays: days });
  },
};

export function useAppliedStore(): StoreState {
  return useSyncExternalStore(
    appliedStore.subscribe,
    appliedStore.get,
    () => EMPTY,
  );
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Why a job is hidden from results, if it is. */
export function suppression(
  job: Pick<JobResult, "id" | "company" | "title">,
  s: StoreState,
  now = Date.now(),
): "hidden" | "applied" | null {
  if (s.hidden[job.id]) return "hidden";
  const cooldown = s.cooldownDays * DAY;
  const a = s.applied[job.id];
  if (a && now - a.appliedAt < cooldown) return "applied";
  // The same role at the same company (often reposted under a new id) is hidden too.
  const key = norm(job.company) + "|" + norm(job.title);
  for (const e of Object.values(s.applied)) {
    if (
      now - e.appliedAt < cooldown &&
      norm(e.company) + "|" + norm(e.title) === key
    )
      return "applied";
  }
  return null;
}

export function backInSearchOn(e: AppliedEntry, s: StoreState): number {
  return e.appliedAt + s.cooldownDays * DAY;
}

export function toCsv(entries: AppliedEntry[]): string {
  const esc = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? "'" + v : v; // block spreadsheet formula injection
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = [
    ["Company", "Role", "Location", "Applied on", "Link"].map(esc).join(","),
  ];
  for (const e of entries)
    rows.push(
      [
        e.company,
        e.title,
        e.location,
        new Date(e.appliedAt).toISOString().slice(0, 10),
        e.url,
      ]
        .map(esc)
        .join(","),
    );
  return rows.join("\n");
}
