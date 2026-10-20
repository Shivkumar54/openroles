import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  fetchJson,
  setFetch,
  HttpError,
  _resetBreakers,
} from "../lib/sources/http";
import { SourceCache } from "../lib/sources/cache";
import { fetchCompanyJobs, _resetCaches } from "../lib/sources/boards";
import { safeApplyUrl } from "../lib/links";
import { runSearch } from "../lib/search";
import { getRole } from "../lib/roles";
import type { MatchQuery } from "../lib/matcher";
import type { SearchEvent } from "../lib/types";

const ok = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers });
const status = (s: number, headers: Record<string, string> = {}) =>
  new Response("{}", { status: s, headers });

beforeEach(() => {
  _resetBreakers();
  _resetCaches();
});

test("retries 503 then succeeds; does not retry 403; 404 returns null", async () => {
  let calls = 0;
  setFetch((async () =>
    ++calls < 3 ? status(503) : ok({ a: 1 })) as typeof fetch);
  assert.deepEqual(await fetchJson("https://a.example/x"), { a: 1 });
  assert.equal(calls, 3);

  calls = 0;
  setFetch((async () => (calls++, status(403))) as typeof fetch);
  await assert.rejects(
    fetchJson("https://b.example/x"),
    (e: unknown) => e instanceof HttpError && e.status === 403,
  );
  assert.equal(calls, 1);

  setFetch((async () => status(404)) as typeof fetch);
  assert.equal(await fetchJson("https://c.example/x"), null);
});

test("honours Retry-After on 429 (capped) and gives up after retries", async () => {
  let calls = 0;
  const t0 = Date.now();
  setFetch(
    (async () => (
      calls++,
      status(429, { "retry-after": "1" })
    )) as typeof fetch,
  );
  await assert.rejects(fetchJson("https://d.example/x"));
  assert.equal(calls, 3);
  assert.ok(Date.now() - t0 >= 1900, "waited for Retry-After twice");
});

test("timeouts are retried", { timeout: 40_000 }, async () => {
  let calls = 0;
  setFetch(((_: unknown, init?: RequestInit) => {
    calls++;
    if (calls === 1)
      return new Promise((_r, rej) =>
        init?.signal?.addEventListener("abort", () =>
          rej(new DOMException("timeout", "AbortError")),
        ),
      );
    return Promise.resolve(ok({ fine: true }));
  }) as typeof fetch);
  assert.deepEqual(await fetchJson("https://e.example/x"), { fine: true });
  assert.equal(calls, 2);
});

test("circuit breaker opens after repeated failures and skips the host", async () => {
  let calls = 0;
  setFetch((async () => (calls++, status(403))) as typeof fetch);
  for (let i = 0; i < 8; i++)
    await assert.rejects(fetchJson("https://f.example/x"));
  const before = calls;
  await assert.rejects(
    fetchJson("https://f.example/x"),
    (e: unknown) => e instanceof HttpError && e.status === 503,
  );
  assert.equal(calls, before, "no request sent while open");
});

test("oversized and non-JSON responses are rejected", async () => {
  setFetch(
    (async () =>
      new Response("x", {
        status: 200,
        headers: { "content-length": String(50 * 1024 * 1024) },
      })) as typeof fetch,
  );
  await assert.rejects(
    fetchJson("https://g.example/x"),
    (e: unknown) => e instanceof HttpError && e.status === 413,
  );
  setFetch(
    (async () => new Response("<html>", { status: 200 })) as typeof fetch,
  );
  await assert.rejects(
    fetchJson("https://h.example/x"),
    (e: unknown) => e instanceof HttpError && e.status === 502,
  );
});

test("cache: fresh hit, single-flight, stale-if-error, missing remembered", async () => {
  let now = 0;
  const c = new SourceCache<number>(() => now, 10);
  let loads = 0;
  const slow = () =>
    new Promise<number>((r) => setTimeout(() => r(++loads), 20));
  const [a, b] = await Promise.all([
    c.get("k", slow, 1000),
    c.get("k", slow, 1000),
  ]);
  assert.equal(a, 1);
  assert.equal(b, 1);
  assert.equal(loads, 1, "concurrent requests shared one load");
  now = 500;
  assert.equal(await c.get("k", slow, 1000), 1, "fresh");
  now = 5000; // stale: served immediately, refreshed in background
  assert.equal(await c.get("k", slow, 1000), 1);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(await c.get("k", slow, 1000), 2);
  now = 10_000;
  assert.equal(
    await c.get(
      "k",
      async () => {
        throw new Error("down");
      },
      1000,
    ),
    2,
    "stale-if-error",
  );
  assert.equal(await c.get("gone", async () => null, 1000), null);
  assert.equal(
    await c.get("gone", async () => 99, 1000),
    null,
    "404 remembered",
  );
});

test("apply links only point at the job boards over https", () => {
  assert.ok(safeApplyUrl("https://jobs.lever.co/acme/123", "lever"));
  assert.equal(safeApplyUrl("javascript:alert(1)", "lever"), null);
  assert.equal(safeApplyUrl("http://jobs.lever.co/acme/123", "lever"), null);
  assert.equal(safeApplyUrl("https://jobs.lever.co.evil.com/x", "lever"), null);
  assert.equal(safeApplyUrl("https://user:pw@jobs.lever.co/x", "lever"), null);
  assert.ok(
    safeApplyUrl(
      "https://acme.wd5.myworkdayjobs.com/en-US/ext/job/x",
      "workday",
    ),
  );
  assert.equal(
    safeApplyUrl("https://evil.com/acme.wd5.myworkdayjobs.com", "workday"),
    null,
  );
});

test("boards: Greenhouse normalised, unsafe links and bad slugs dropped, auto-detect falls through", async () => {
  setFetch((async (url: string | URL) => {
    const u = String(url);
    if (u.includes("boards-api.greenhouse.io/v1/boards/acme/")) {
      return ok({
        jobs: [
          {
            id: 1,
            title: "Solutions Engineer",
            location: { name: "Bengaluru" },
            first_published: "2026-10-18T00:00:00Z",
            content: "&lt;p&gt;3+ years of experience&lt;/p&gt;",
          },
          { id: "<script>", title: "Bad id", location: { name: "Bengaluru" } },
        ],
      });
    }
    if (u.includes("api.lever.co/v0/postings/levco")) {
      return ok([
        {
          id: "a1",
          text: "TAM",
          hostedUrl: "https://evil.example/phish",
          categories: { location: "Hyderabad" },
        },
        {
          id: "a2",
          text: "Technical Account Manager",
          hostedUrl: "https://jobs.lever.co/levco/a2",
          categories: { location: "Hyderabad" },
          workplaceType: "hybrid",
        },
      ]);
    }
    return status(404);
  }) as typeof fetch);
  const gh = await fetchCompanyJobs(
    { name: "Acme", ats: "greenhouse", slug: "acme" },
    "x",
    () => true,
  );
  assert.equal(gh!.length, 1);
  assert.equal(gh![0]!.yoeMin, 3);
  assert.equal(gh![0]!.url, "https://job-boards.greenhouse.io/acme/jobs/1");
  const lv = await fetchCompanyJobs(
    { name: "Lev", ats: "auto", slug: "levco" },
    "x",
    () => true,
  );
  assert.equal(lv!.length, 1, "phishing link dropped");
  assert.equal(lv![0]!.mode, "hybrid");
  assert.equal(
    await fetchCompanyJobs(
      { name: "Bad", ats: "greenhouse", slug: "../etc" },
      "x",
      () => true,
    ),
    null,
  );
  assert.equal(
    await fetchCompanyJobs(
      { name: "None", ats: "auto", slug: "nobody" },
      "x",
      () => true,
    ),
    null,
  );
});

test(
  "search: streams results, counts failures, respects deadline",
  { timeout: 40_000 },
  async () => {
    setFetch((async (url: string | URL) => {
      const u = String(url);
      if (u.includes("/boards/good/"))
        return ok({
          jobs: [
            {
              id: 7,
              title: "Solutions Engineer",
              location: { name: "Bangalore" },
              content: "4+ years of experience",
            },
          ],
        });
      if (u.includes("/boards/broken/")) return status(403);
      if (u.includes("/boards/slow/")) return new Promise<Response>(() => {}); // never answers
      return status(404);
    }) as typeof fetch);
    const q: MatchQuery = {
      role: getRole("solutions")!,
      band: "3-5",
      location: "bengaluru",
      locationOther: "",
      workMode: "any",
      postedWithinDays: 0,
      keywords: [],
      excludeCompanies: [],
    };
    const events: SearchEvent[] = [];
    const t0 = Date.now();
    for await (const e of runSearch(q, {
      companies: [
        { name: "Good", ats: "greenhouse", slug: "good" },
        { name: "Broken", ats: "greenhouse", slug: "broken" },
        { name: "Slow", ats: "greenhouse", slug: "slow" },
        { name: "Missing", ats: "greenhouse", slug: "missing" },
      ],
    }))
      events.push(e);
    const took = Date.now() - t0;
    const jobs = events.flatMap((e) => (e.type === "jobs" ? e.jobs : []));
    const done = events.at(-1)!;
    assert.equal(events[0]!.type, "start");
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0]!.company, "Good");
    assert.equal(done.type, "done");
    if (done.type === "done") {
      assert.equal(done.failed, 1);
      assert.equal(done.timedOut, 1);
      assert.equal(done.checked, 3);
    }
    assert.ok(took < 22_000, "stopped at the deadline");
  },
);

test("boards: SmartRecruiters (search + details), Workable and Recruitee are normalised", async () => {
  const seen: string[] = [];
  setFetch((async (url: string | URL) => {
    const u = String(url);
    seen.push(u);
    if (
      u.startsWith(
        "https://api.smartrecruiters.com/v1/companies/Acme/postings?",
      )
    ) {
      return ok({
        totalFound: 2,
        content: [
          {
            id: "744000001",
            name: "Solutions Engineer",
            releasedDate: "2026-10-15T10:00:00.000Z",
            location: { city: "Bengaluru", country: "in", remote: false },
          },
          {
            id: "744000002",
            name: "Accountant",
            location: { city: "Bengaluru", country: "in" },
          },
        ],
      });
    }
    if (
      u ===
      "https://api.smartrecruiters.com/v1/companies/Acme/postings/744000001"
    ) {
      return ok({
        jobAd: {
          sections: {
            jobDescription: { text: "<p>Work with customers</p>" },
            qualifications: {
              text: "<ul><li>4+ years of experience</li></ul>",
            },
          },
        },
      });
    }
    if (
      u.startsWith("https://apply.workable.com/api/v1/widget/accounts/wkco")
    ) {
      return ok({
        jobs: [
          {
            title: "Customer Success Manager",
            shortcode: "AB12CD34",
            url: "https://apply.workable.com/j/AB12CD34",
            published_on: "2026-10-10",
            telecommuting: true,
            country: "India",
            description: "<p>3+ years in SaaS</p>",
          },
        ],
      });
    }
    if (u === "https://rcco.recruitee.com/api/offers/") {
      return ok({
        offers: [
          {
            id: 55,
            slug: "implementation-engineer",
            title: "Implementation Engineer",
            location: "Hyderabad, India",
            careers_url: "https://careers.evil.example/x",
            published_at: "2026-10-01 10:00:00 UTC",
            status: "published",
            hybrid: true,
            description: "<p>2-4 years of experience</p>",
          },
          { id: 56, title: "Draft", status: "draft" },
        ],
      });
    }
    return status(404);
  }) as typeof fetch);

  const sr = await fetchCompanyJobs(
    { name: "Acme", ats: "smartrecruiters", slug: "Acme" },
    "Solutions Engineer",
    (t) => /solutions/i.test(t),
  );
  assert.equal(sr!.length, 1, "details fetched only for matching titles");
  assert.equal(sr![0]!.yoeMin, 4);
  assert.equal(sr![0]!.url, "https://jobs.smartrecruiters.com/Acme/744000001");
  assert.match(sr![0]!.location, /Bengaluru, India/);
  assert.ok(
    !seen.some((u) => u.endsWith("/744000002")),
    "no detail call for a non-matching title",
  );

  const wk = await fetchCompanyJobs(
    { name: "WkCo", ats: "workable", slug: "wkco" },
    "x",
    () => true,
  );
  assert.equal(wk!.length, 1);
  assert.equal(wk![0]!.mode, "remote");
  assert.equal(wk![0]!.yoeMin, 3);
  assert.equal(wk![0]!.url, "https://apply.workable.com/j/AB12CD34");

  const rc = await fetchCompanyJobs(
    { name: "RcCo", ats: "recruitee", slug: "rcco" },
    "x",
    () => true,
  );
  assert.equal(rc!.length, 1, "drafts skipped");
  assert.equal(
    rc![0]!.url,
    "https://rcco.recruitee.com/o/implementation-engineer",
    "off-site link replaced with the board's own page",
  );
  assert.equal(rc![0]!.mode, "hybrid");
  assert.equal(rc![0]!.postedAt, "2026-10-01");
});

test("auto-detect skips a board that answers with an empty list and keeps looking", async () => {
  setFetch((async (url: string | URL) => {
    const u = String(url);
    if (u.includes("api.lever.co/v0/postings/emptyco")) return ok([]);
    if (u.includes("api.ashbyhq.com/posting-api/job-board/emptyco"))
      return ok({
        jobs: [
          {
            id: "x1",
            title: "Solutions Engineer",
            location: "Bengaluru",
            jobUrl: "https://jobs.ashbyhq.com/emptyco/x1",
          },
        ],
      });
    return status(404);
  }) as typeof fetch);
  const jobs = await fetchCompanyJobs(
    { name: "EmptyCo", ats: "auto", slug: "emptyco" },
    "x",
    () => true,
  );
  assert.equal(jobs!.length, 1, "found on Ashby after Lever's empty answer");
});
