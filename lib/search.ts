import { COMPANIES } from "./companies";
import { SEARCH } from "./config";
import { matchJob, type MatchQuery } from "./matcher";
import { fetchCompanyJobs } from "./sources/boards";
import type { Company, JobResult, SearchEvent } from "./types";

/**
 * Runs one search across every company, yielding events as results arrive.
 * Never throws: failures are counted and reported in the final "done" event.
 * Stops waiting at SEARCH.deadlineMs; slow boards keep loading in the background to warm the cache.
 */
export async function* runSearch(
  q: MatchQuery,
  opts: { companies?: Company[]; signal?: AbortSignal } = {},
): AsyncGenerator<SearchEvent> {
  const started = Date.now();
  const companies = opts.companies ?? COMPANIES;
  const total = companies.length;
  yield { type: "start", total };

  const titleOk = (t: string) =>
    q.role.include.test(t) && !(q.role.exclude && q.role.exclude.test(t));
  const queue: SearchEvent[] = [];
  let wake: (() => void) | null = null;
  const push = (e: SearchEvent) => {
    queue.push(e);
    wake?.();
  };

  let checked = 0,
    failed = 0,
    matches = 0,
    pending = total;
  const seen = new Set<string>();
  let lastProgress = 0;

  for (const c of companies) {
    fetchCompanyJobs(c, q.role.query, titleOk)
      .then((jobs) => {
        if (!jobs || matches >= SEARCH.maxStreamed) return;
        const found: JobResult[] = [];
        for (const j of jobs) {
          if (seen.has(j.id)) continue;
          const r = matchJob(j, q);
          if (r) {
            seen.add(j.id);
            found.push(r);
          }
        }
        found.sort((a, b) => b.score - a.score);
        const room = SEARCH.maxStreamed - matches;
        const take = found.slice(0, room);
        if (take.length) {
          matches += take.length;
          push({ type: "jobs", jobs: take });
        }
      })
      .catch(() => {
        failed++;
      })
      .finally(() => {
        checked++;
        pending--;
        const now = Date.now();
        if (pending === 0 || now - lastProgress > 250) {
          lastProgress = now;
          push({ type: "progress", checked, total, matches });
        }
      });
  }

  const deadline = started + SEARCH.deadlineMs;
  while (true) {
    while (queue.length) yield queue.shift()!;
    if (pending === 0 || opts.signal?.aborted) break;
    const left = deadline - Date.now();
    if (left <= 0) break;
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, Math.min(left, 1000));
      wake = () => {
        clearTimeout(t);
        resolve();
      };
    });
    wake = null;
  }
  while (queue.length) yield queue.shift()!;
  yield {
    type: "done",
    checked,
    total,
    failed,
    timedOut: pending,
    matches,
    tookMs: Date.now() - started,
  };
}
