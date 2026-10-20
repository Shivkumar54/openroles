"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { LOCATION_OPTIONS, OTHER_LOCATION } from "@/lib/locations";
import { EXPERIENCE_BANDS } from "@/lib/matcher";
import { OTHER_ROLE, ROLES } from "@/lib/roles";
import { SEARCH } from "@/lib/config";
import type { JobResult, SearchEvent, WorkMode } from "@/lib/types";
import { SearchSchema, type SearchInput } from "@/lib/validation";
import {
  appliedStore,
  suppression,
  useAppliedStore,
} from "@/lib/client/applied-store";
import {
  readCached,
  searchKey,
  streamSearch,
  writeCached,
  type ApiError,
} from "@/lib/client/search-client";
import { Chevron, Search, Spinner } from "./icons";
import { JobCard, SkeletonCard } from "./JobCard";
import { LimitNotice } from "./LimitNotice";

// ------------------------------------------------------------------ form
interface Form {
  role: string;
  roleOther: string;
  experience: string;
  location: string;
  locationOther: string;
  workMode: "any" | WorkMode;
  postedWithin: 0 | 7 | 15 | 30;
  keywords: string;
  exclude: string;
}
const DEFAULT_FORM: Form = {
  role: "solutions",
  roleOther: "",
  experience: "3-5",
  location: "bengaluru",
  locationOther: "",
  workMode: "any",
  postedWithin: 30,
  keywords: "",
  exclude: "",
};

const splitList = (s: string, max: number) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, max);
function toInput(f: Form): SearchInput {
  return {
    role: f.role,
    roleOther: f.role === OTHER_ROLE ? f.roleOther.trim() : "",
    experience: f.experience as SearchInput["experience"],
    location: f.location,
    locationOther: f.location === OTHER_LOCATION ? f.locationOther.trim() : "",
    workMode: f.workMode,
    postedWithin: f.postedWithin,
    keywords: splitList(f.keywords, 5),
    excludeCompanies: splitList(f.exclude, 10),
  };
}
function formFromUrl(): Form | null {
  const p = new URLSearchParams(window.location.search);
  if (!p.get("role")) return null;
  const f: Form = {
    ...DEFAULT_FORM,
    role: p.get("role") || DEFAULT_FORM.role,
    roleOther: p.get("q") || "",
    experience: p.get("exp") || DEFAULT_FORM.experience,
    location: p.get("loc") || DEFAULT_FORM.location,
    locationOther: p.get("city") || "",
    workMode: (p.get("mode") as Form["workMode"]) || "any",
    postedWithin: Number(p.get("days") ?? 30) as Form["postedWithin"],
    keywords: p.get("kw") || "",
    exclude: p.get("ex") || "",
  };
  return SearchSchema.safeParse(toInput(f)).success ? f : null;
}
function formToUrl(f: Form) {
  const p = new URLSearchParams({
    role: f.role,
    exp: f.experience,
    loc: f.location,
  });
  if (f.role === OTHER_ROLE && f.roleOther) p.set("q", f.roleOther);
  if (f.location === OTHER_LOCATION && f.locationOther)
    p.set("city", f.locationOther);
  if (f.workMode !== "any") p.set("mode", f.workMode);
  if (f.postedWithin !== 30) p.set("days", String(f.postedWithin));
  if (f.keywords.trim()) p.set("kw", f.keywords.trim());
  if (f.exclude.trim()) p.set("ex", f.exclude.trim());
  window.history.replaceState(null, "", `/?${p.toString()}`);
}

// ------------------------------------------------------------------ search state
interface Summary {
  checked: number;
  total: number;
  failed: number;
  timedOut: number;
  tookMs?: number;
}
type Phase = "idle" | "searching" | "done" | "error";
interface State {
  phase: Phase;
  jobs: JobResult[];
  progress: { checked: number; total: number; matches: number };
  summary: Summary | null;
  error: ApiError | null;
  fromCache: boolean;
}
type Action =
  | { t: "start" }
  | { t: "event"; e: SearchEvent }
  | { t: "cached"; jobs: JobResult[]; summary: Summary }
  | { t: "error"; error: ApiError }
  | { t: "clearError" };
const INITIAL: State = {
  phase: "idle",
  jobs: [],
  progress: { checked: 0, total: 0, matches: 0 },
  summary: null,
  error: null,
  fromCache: false,
};

function reducer(s: State, a: Action): State {
  switch (a.t) {
    case "start":
      return { ...INITIAL, phase: "searching" };
    case "cached":
      return {
        ...INITIAL,
        phase: "done",
        jobs: a.jobs,
        summary: a.summary,
        fromCache: true,
        progress: {
          checked: a.summary.checked,
          total: a.summary.total,
          matches: a.jobs.length,
        },
      };
    case "error":
      return { ...s, phase: s.jobs.length ? "done" : "error", error: a.error };
    case "clearError":
      return {
        ...s,
        error: null,
        phase: s.phase === "error" ? "idle" : s.phase,
      };
    case "event": {
      const e = a.e;
      if (e.type === "start")
        return { ...s, progress: { ...s.progress, total: e.total } };
      if (e.type === "progress")
        return {
          ...s,
          progress: { checked: e.checked, total: e.total, matches: e.matches },
        };
      if (e.type === "jobs") {
        const have = new Set(s.jobs.map((j) => j.id));
        const fresh = e.jobs.filter(
          (j) => j && typeof j.id === "string" && !have.has(j.id),
        );
        return fresh.length ? { ...s, jobs: [...s.jobs, ...fresh] } : s;
      }
      if (e.type === "done")
        return {
          ...s,
          phase: "done",
          summary: {
            checked: e.checked,
            total: e.total,
            failed: e.failed,
            timedOut: e.timedOut,
            tookMs: e.tookMs,
          },
        };
      if (e.type === "error")
        return {
          ...s,
          phase: s.jobs.length ? "done" : "error",
          error: { status: 500, code: e.code, message: e.message },
        };
      return s;
    }
  }
}

// ------------------------------------------------------------------ component
export function SearchPage() {
  const [form, setForm] = useState<Form>(DEFAULT_FORM);
  const [fieldError, setFieldError] = useState("");
  const [state, dispatch] = useReducer(reducer, INITIAL);
  const [blocked, setBlocked] = useState(false);
  const [sort, setSort] = useState<"best" | "newest">("best");
  const [modeChip, setModeChip] = useState<"all" | WorkMode>("all");
  const [shown, setShown] = useState(10);
  const [toast, setToast] = useState<{
    text: string;
    undo?: () => void;
    action?: { label: string; run: () => void };
  } | null>(null);
  const store = useAppliedStore();
  const abortRef = useRef<AbortController | null>(null);
  const lastInput = useRef<SearchInput | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const searching = state.phase === "searching";

  const run = useCallback(
    async (f: Form, opts: { skipCache?: boolean } = {}) => {
      const input = toInput(f);
      const parsed = SearchSchema.safeParse(input);
      if (!parsed.success) {
        setFieldError(parsed.error.issues[0]?.message || "Check your search.");
        return;
      }
      setFieldError("");
      lastInput.current = input;
      formToUrl(f);
      setShown(10);
      setModeChip("all");
      const key = searchKey(input);
      const cached = opts.skipCache ? null : readCached(key);
      if (cached) {
        dispatch({ t: "cached", jobs: cached.jobs, summary: cached.summary });
        return;
      }
      abortRef.current?.abort();
      const ctl = new AbortController();
      abortRef.current = ctl;
      dispatch({ t: "start" });
      const got: JobResult[] = [];
      let summary: Summary | null = null;
      const outcome = await streamSearch(
        input,
        (e) => {
          if (ctl.signal.aborted) return;
          if (e.type === "jobs") got.push(...e.jobs);
          if (e.type === "done")
            summary = {
              checked: e.checked,
              total: e.total,
              failed: e.failed,
              timedOut: e.timedOut,
              tookMs: e.tookMs,
            };
          dispatch({ t: "event", e });
        },
        ctl.signal,
      );
      if (ctl.signal.aborted) return;
      if (!outcome.ok) {
        if (outcome.error.code === "aborted") return;
        dispatch({ t: "error", error: outcome.error });
        if (
          [
            "rate_minute",
            "rate_hour",
            "rate_day",
            "challenge",
            "cooldown",
          ].includes(outcome.error.code)
        )
          setBlocked(true);
        return;
      }
      if (summary)
        writeCached({ key, at: Date.now(), jobs: dedupe(got), summary });
    },
    [],
  );

  // Restore a search from the URL (shared link or refresh); the 2-minute cache avoids re-spending limits.
  useEffect(() => {
    const f = formFromUrl();
    if (f) {
      setForm(f);
      void run(f);
    }
    return () => abortRef.current?.abort();
  }, [run]);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searching || blocked) return;
    void run(form);
    setTimeout(
      () =>
        resultsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        }),
      50,
    );
  };

  // Visible list: drop applied/hidden, filter by chip, sort, cap at 100.
  const now = Date.now();
  const { visible, suppressedCount, appliedBefore } = useMemo(() => {
    let suppressedCount = 0;
    const appliedBefore = new Set<string>();
    const list = state.jobs.filter((j) => {
      const why = suppression(j, store, now);
      if (why) {
        suppressedCount++;
        return false;
      }
      if (store.applied[j.id]) appliedBefore.add(j.id); // applied longer ago than the cooldown
      return modeChip === "all" || j.mode === modeChip;
    });
    list.sort(
      sort === "newest"
        ? (a, b) =>
            (b.postedAt || "").localeCompare(a.postedAt || "") ||
            b.score - a.score
        : (a, b) =>
            b.score - a.score ||
            (b.postedAt || "").localeCompare(a.postedAt || ""),
    );
    return {
      visible: list.slice(0, SEARCH.maxResults),
      suppressedCount,
      appliedBefore,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.jobs, store, sort, modeChip]);

  const markApplied = (j: JobResult) => {
    appliedStore.markApplied(j);
    setToast({
      text: `Moved ${j.company} to Applied`,
      undo: () => appliedStore.unmarkApplied(j.id),
    });
  };
  const hide = (j: JobResult) => {
    appliedStore.hide(j.id);
    setToast({
      text: "Hidden. You won't see this job again.",
      undo: () => appliedStore.unhide(j.id),
    });
  };
  const askApplied = (j: JobResult) => {
    setToast({
      text: `Applied at ${j.company}?`,
      action: { label: "Mark applied", run: () => markApplied(j) },
    });
  };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.action ? 12_000 : 6_000);
    return () => clearTimeout(t);
  }, [toast]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const pct = state.progress.total
    ? Math.round((state.progress.checked / state.progress.total) * 100)
    : 4;
  const idle = state.phase === "idle" && !state.error;
  const skeletons = searching
    ? Math.max(0, Math.min(4, shown - visible.length))
    : 0;
  const s = state.summary;
  const unanswered = s ? s.failed + s.timedOut : 0;

  const searchForm = (
    <form
      className="search"
      onSubmit={onSubmit}
      aria-label="Job search"
      noValidate
    >
      <div className="field field--role">
        <label htmlFor="role">Role</label>
        <select
          id="role"
          value={form.role}
          onChange={(e) => set("role", e.target.value)}
        >
          {[...new Set(ROLES.map((r) => r.group))].map((g) => (
            <optgroup key={g} label={g}>
              {ROLES.filter((r) => r.group === g).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </optgroup>
          ))}
          <option value={OTHER_ROLE}>Other — type a role</option>
        </select>
        <span className="field__chev">
          <Chevron />
        </span>
      </div>
      {form.role === OTHER_ROLE && (
        <div className="field">
          <label htmlFor="roleOther">Your role</label>
          <input
            id="roleOther"
            value={form.roleOther}
            maxLength={60}
            placeholder="e.g. Growth Marketer"
            autoComplete="off"
            onChange={(e) => set("roleOther", e.target.value)}
          />
        </div>
      )}
      <div className="field">
        <label htmlFor="exp">Experience</label>
        <select
          id="exp"
          value={form.experience}
          onChange={(e) => set("experience", e.target.value)}
        >
          {EXPERIENCE_BANDS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        <span className="field__chev">
          <Chevron />
        </span>
      </div>
      <div className="field">
        <label htmlFor="loc">Location</label>
        <select
          id="loc"
          value={form.location}
          onChange={(e) => set("location", e.target.value)}
        >
          {LOCATION_OPTIONS.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        <span className="field__chev">
          <Chevron />
        </span>
      </div>
      {form.location === OTHER_LOCATION && (
        <div className="field">
          <label htmlFor="city">City</label>
          <input
            id="city"
            value={form.locationOther}
            maxLength={40}
            placeholder="e.g. Indore"
            autoComplete="off"
            onChange={(e) => set("locationOther", e.target.value)}
          />
        </div>
      )}
      <button
        type="submit"
        className="btn-primary"
        disabled={searching || blocked}
        aria-busy={searching}
      >
        {searching ? <Spinner size={18} /> : <Search />}{" "}
        {searching ? "Searching…" : "Find jobs"}
      </button>
    </form>
  );

  const filters = (
    <div className="filters">
      <span className="filters__label">Filters</span>
      <span className="chip-select">
        <label htmlFor="mode" className="sr-only">
          Work mode
        </label>
        <select
          id="mode"
          value={form.workMode}
          onChange={(e) => set("workMode", e.target.value as Form["workMode"])}
        >
          <option value="any">Work mode: Any</option>
          <option value="remote">Remote</option>
          <option value="hybrid">Hybrid</option>
          <option value="onsite">Onsite</option>
        </select>
        <Chevron />
      </span>
      <span className="chip-select">
        <label htmlFor="days" className="sr-only">
          Posted within
        </label>
        <select
          id="days"
          value={form.postedWithin}
          onChange={(e) =>
            set("postedWithin", Number(e.target.value) as Form["postedWithin"])
          }
        >
          <option value={7}>Posted: last 7 days</option>
          <option value={15}>Posted: last 15 days</option>
          <option value={30}>Posted: last 30 days</option>
          <option value={0}>Posted: any time</option>
        </select>
        <Chevron />
      </span>
      <label htmlFor="kw" className="sr-only">
        Keywords
      </label>
      <input
        id="kw"
        className="chip-input"
        value={form.keywords}
        maxLength={160}
        placeholder="Keywords, e.g. React, SAML"
        onChange={(e) => set("keywords", e.target.value)}
      />
      <label htmlFor="ex" className="sr-only">
        Exclude companies
      </label>
      <input
        id="ex"
        className="chip-input"
        value={form.exclude}
        maxLength={200}
        placeholder="Exclude companies, comma-separated"
        onChange={(e) => set("exclude", e.target.value)}
      />
    </div>
  );

  return (
    <main>
      {idle ? (
        <div className="dots">
          <div className="container">
            <section className="hero">
              <span className="pill">
                <span className="live-dot" aria-hidden="true" /> Live from
                hundreds of company careers pages
              </span>
              <h1>
                Every open role.
                <br />
                <span>Straight from the source.</span>
              </h1>
              <p>
                Pick a role, your experience and a city. We check company
                careers pages in real time and give you the direct link to
                apply. No job boards in between.
              </p>
            </section>
            {searchForm}
            {fieldError && (
              <p className="field-error" role="alert">
                {fieldError}
              </p>
            )}
            {filters}
            <div className="features">
              <div>
                <div className="k">01 — No accounts</div>
                <div className="t">Search in seconds</div>
                <div className="d">
                  No sign-up, no resume upload. Just tell us what you're looking
                  for.
                </div>
              </div>
              <div>
                <div className="k">02 — Live</div>
                <div className="t">Only roles that are open</div>
                <div className="d">
                  Pulled right now from careers pages on Greenhouse, Lever,
                  Ashby, Workday, SmartRecruiters, Workable and Recruitee.
                </div>
              </div>
              <div>
                <div className="k">03 — Track</div>
                <div className="t">Never see it twice</div>
                <div className="d">
                  Mark a job applied and it moves to your Applied list, out of
                  future searches.
                </div>
              </div>
            </div>
            <p className="footnote">
              We don't store your searches. Your applied list lives in this
              browser only.
            </p>
          </div>
        </div>
      ) : (
        <div className="container results" ref={resultsRef}>
          {searchForm}
          {fieldError && (
            <p className="field-error" role="alert">
              {fieldError}
            </p>
          )}
          {filters}

          {state.error &&
            ([
              "rate_minute",
              "rate_hour",
              "rate_day",
              "challenge",
              "cooldown",
            ].includes(state.error.code) ? (
              <LimitNotice
                error={state.error}
                onReady={() => setBlocked(false)}
                onVerified={() => {
                  setBlocked(false);
                  dispatch({ t: "clearError" });
                  void run(form, { skipCache: true });
                }}
              />
            ) : (
              <div className="notice" role="alert">
                <p>
                  <strong>{state.error.message || "Search failed."}</strong>
                </p>
                {state.error.code !== "invalid" && (
                  <button
                    type="button"
                    className="btn btn--sm"
                    onClick={() => void run(form, { skipCache: true })}
                    disabled={searching || blocked}
                  >
                    Try again
                  </button>
                )}
              </div>
            ))}

          {searching && (
            <section className="status" aria-live="polite">
              <div className="status__title">
                <Spinner />
                <h1>Finding active jobs…</h1>
              </div>
              <div className="status__meta">
                <span>Checking company careers pages</span>
                <span>
                  <b>{state.progress.checked}</b>/{state.progress.total || "…"}{" "}
                  pages · <b>{state.progress.matches}</b> matches
                </span>
              </div>
              <div
                className="progress"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-label="Search progress"
              >
                <div style={{ width: `${Math.max(4, pct)}%` }} />
              </div>
            </section>
          )}

          {state.phase === "done" && (
            <>
              <div className="toolbar">
                <div>
                  <h1>
                    {visible.length === 1
                      ? "1 open role"
                      : `${visible.length} open roles`}
                  </h1>
                  <div className="toolbar__meta">
                    {s ? `${s.checked} careers pages checked` : ""}
                    {suppressedCount
                      ? ` · ${suppressedCount} you applied to or hid are hidden`
                      : ""}
                    {state.fromCache
                      ? " · from your last search"
                      : s?.tookMs
                        ? ` · ${(s.tookMs / 1000).toFixed(1)}s`
                        : ""}
                  </div>
                </div>
                <div className="seg" role="group" aria-label="Sort">
                  <button
                    type="button"
                    className="seg__item"
                    aria-pressed={sort === "best"}
                    onClick={() => setSort("best")}
                  >
                    Best match
                  </button>
                  <button
                    type="button"
                    className="seg__item"
                    aria-pressed={sort === "newest"}
                    onClick={() => setSort("newest")}
                  >
                    Newest
                  </button>
                </div>
              </div>
              <div
                className="chips"
                role="group"
                aria-label="Filter by work mode"
              >
                {(["all", "hybrid", "remote", "onsite"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="chip"
                    aria-pressed={modeChip === m}
                    onClick={() => {
                      setModeChip(m);
                      setShown(10);
                    }}
                  >
                    {m === "all" ? "All" : m[0]!.toUpperCase() + m.slice(1)}
                  </button>
                ))}
              </div>
              {unanswered > 0 && (
                <div className="notice notice--info" role="status">
                  <p>
                    {unanswered} careers {unanswered === 1 ? "page" : "pages"}{" "}
                    couldn't be checked just now (slow or temporarily down).
                    Results from the rest are below; searching again in a minute
                    may find more.
                  </p>
                </div>
              )}
            </>
          )}

          <div className="list" aria-live="polite">
            {visible.slice(0, shown).map((j) => (
              <JobCard
                key={j.id}
                job={j}
                appliedBefore={appliedBefore.has(j.id)}
                onApplied={markApplied}
                onHide={hide}
                onApplyClick={askApplied}
              />
            ))}
            {Array.from({ length: skeletons }, (_, i) => (
              <SkeletonCard key={`sk${i}`} />
            ))}
          </div>

          {state.phase === "done" && visible.length === 0 && !state.error && (
            <div className="empty">
              <h2>No open roles match right now</h2>
              <p>
                Try a nearby experience band, "Anywhere in India", a longer
                "Posted" window, or fewer keywords.
              </p>
            </div>
          )}

          {visible.length > shown && (
            <div className="more">
              <button
                type="button"
                className="btn"
                onClick={() => setShown((n) => n + 10)}
              >
                Load {Math.min(10, visible.length - shown)} more
              </button>
            </div>
          )}
          {state.phase === "done" &&
            visible.length >= SEARCH.maxResults &&
            shown >= visible.length && (
              <p className="footnote" style={{ paddingBottom: 0 }}>
                Showing the best {SEARCH.maxResults}. Add keywords or narrow the
                location to see others.
              </p>
            )}
        </div>
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              onClick={() => {
                toast.undo!();
                setToast(null);
              }}
            >
              Undo
            </button>
          )}
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action!.run();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </main>
  );
}

function dedupe(jobs: JobResult[]): JobResult[] {
  const seen = new Set<string>();
  return jobs.filter((j) => (seen.has(j.id) ? false : (seen.add(j.id), true)));
}
