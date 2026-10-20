import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { SearchSchema } from "../lib/validation";
import { Limiter, MemoryStore, windows } from "../lib/ratelimit";
import { clientIp, makeVisitorCookie, readVisitorCookie, sameOrigin } from "../lib/security";
import { _setLimiter } from "../lib/api";
import { setFetch } from "../lib/sources/http";
import { _resetCaches } from "../lib/sources/boards";
import { POST, GET } from "../app/api/search/route";

const valid = { role: "solutions", experience: "3-5", location: "bengaluru" };

test("validation: accepts a minimal search and fills defaults", () => {
  const r = SearchSchema.parse(valid);
  assert.equal(r.workMode, "any");
  assert.equal(r.postedWithin, 30);
  assert.deepEqual(r.keywords, []);
});

test("validation: rejects unknown fields, bad enums, markup, oversize input", () => {
  assert.equal(SearchSchema.safeParse({ ...valid, extra: 1 }).success, false);
  assert.equal(SearchSchema.safeParse({ ...valid, role: "hacker" }).success, false);
  assert.equal(SearchSchema.safeParse({ ...valid, experience: "1-100" }).success, false);
  assert.equal(SearchSchema.safeParse({ ...valid, keywords: ["<script>"] }).success, false);
  assert.equal(SearchSchema.safeParse({ ...valid, keywords: ["a", "b", "c", "d", "e", "f"] }).success, false);
  assert.equal(SearchSchema.safeParse({ ...valid, role: "other", roleOther: "x".repeat(61) }).success, false);
  assert.equal(SearchSchema.safeParse({ ...valid, role: "other" }).success, false, "other needs text");
  assert.equal(SearchSchema.safeParse({ ...valid, role: "other", roleOther: "Growth Marketer" }).success, true);
  assert.equal(SearchSchema.safeParse({ ...valid, postedWithin: 9 }).success, false);
  assert.equal(SearchSchema.safeParse({ ...valid, location: "other", locationOther: "Indore" }).success, true);
  assert.equal(SearchSchema.safeParse({ ...valid, keywords: ["c++", "node.js", "c#"] }).success, true);
});

test("rate limits: 5/min, 25/hour, 50/day; blocked attempts count; strikes trigger challenge", async () => {
  let now = Date.UTC(2026, 9, 20, 6, 0, 5);
  const l = new Limiter({ store: new MemoryStore(() => now), now: () => now, turnstileEnabled: true });
  for (let i = 0; i < 5; i++) assert.equal((await l.check("ip:1", "1", false)).ok, true);
  const r6 = await l.check("ip:1", "1", false);
  assert.equal(r6.ok, false);
  if (!r6.ok) {
    assert.equal(r6.code, "rate_minute");
    assert.ok(r6.retryAfterSec > 0 && r6.retryAfterSec <= 60);
  }
  await l.check("ip:1", "1", false); // strike 2
  const r8 = await l.check("ip:1", "1", false); // strike 3 -> flagged
  assert.equal(r8.ok, false);
  const r9 = await l.check("ip:1", "1", false);
  assert.equal(!r9.ok && r9.code, "challenge");
  // A verified browser on the same IP is not blocked by the flag.
  assert.equal((await l.check("v:abc", "1", true)).ok, true);

  // Hour and day limits on a fresh subject, spaced a minute apart.
  const l2 = new Limiter({ store: new MemoryStore(() => now), now: () => now, turnstileEnabled: false });
  let firstBlock: string | null = null;
  for (let i = 0; i < 30 && !firstBlock; i++) {
    for (let k = 0; k < 5 && !firstBlock; k++) {
      const r = await l2.check("ip:2", "2", false);
      if (!r.ok) firstBlock = r.code;
    }
    now += 61_000;
  }
  assert.equal(firstBlock, "rate_hour");
});

test("rate limits: day limit and IST midnight reset", async () => {
  let now = Date.UTC(2026, 9, 20, 10, 0, 0);
  const store = new MemoryStore(() => now);
  const l = new Limiter({ store, now: () => now, turnstileEnabled: false });
  let used = 0, code = "";
  while (used < 60) {
    const r = await l.check("ip:3", "3", false);
    if (!r.ok) { code = r.code; break; }
    used++;
    if (used % 5 === 0) now += 61_000;
    if (used % 25 === 0) now += 3_600_000;
  }
  assert.equal(used, 50);
  assert.equal(code, "rate_day");
  const w = windows(now);
  assert.equal(new Date(w.day.resetAt).toISOString(), "2026-10-20T18:30:00.000Z", "midnight IST");
});

test("client IP parsing and IPv6 grouping", () => {
  assert.equal(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" })), "1.2.3.4");
  assert.equal(clientIp(new Headers({ "x-real-ip": "2001:db8:1:2:3:4:5:6" })), "2001:db8:1:2::/64");
  assert.equal(clientIp(new Headers({ "x-real-ip": "<script>" })), "unknown");
});

test("same-origin check", () => {
  const mk = (h: Record<string, string>) => new Request("https://openroles.app/api/search", { method: "POST", headers: h });
  assert.equal(sameOrigin(mk({ host: "openroles.app", origin: "https://openroles.app", "sec-fetch-site": "same-origin" })), true);
  assert.equal(sameOrigin(mk({ host: "openroles.app", origin: "https://evil.com" })), false);
  assert.equal(sameOrigin(mk({ host: "openroles.app", origin: "https://openroles.app", "sec-fetch-site": "cross-site" })), false);
  assert.equal(sameOrigin(mk({ host: "openroles.app" })), false);
});

test("visitor cookie: signed, tamper-proof, expires", async () => {
  process.env.COOKIE_SECRET = "x".repeat(40);
  const c = (await makeVisitorCookie())!;
  assert.ok(await readVisitorCookie(`a=b; or_v=${c}`));
  const tampered = c.slice(0, -2) + (c.endsWith("A") ? "BB" : "AA");
  assert.equal(await readVisitorCookie(`or_v=${tampered}`), null);
  assert.equal(await readVisitorCookie(`or_v=${c}`, Date.now() + 31 * 86_400_000), null);
  process.env.COOKIE_SECRET = "y".repeat(40);
  assert.equal(await readVisitorCookie(`or_v=${c}`), null, "other secret rejects");
  delete process.env.COOKIE_SECRET;
});

// ------------------------------------------------------------------ route handler end to end
const req = (body: unknown, h: Record<string, string> = {}) =>
  new Request("https://openroles.app/api/search", {
    method: "POST",
    headers: { host: "openroles.app", origin: "https://openroles.app", "sec-fetch-site": "same-origin", "content-type": "application/json", "x-real-ip": "9.9.9.9", ...h },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

beforeEach(() => {
  _setLimiter(new Limiter({ store: new MemoryStore(), turnstileEnabled: false }));
  _resetCaches();
  setFetch((async (url: string | URL) => {
    if (String(url).includes("boards-api.greenhouse.io")) {
      return new Response(JSON.stringify({ jobs: [{ id: 11, title: "Solutions Engineer", location: { name: "Bengaluru" }, content: "3+ years of experience" }] }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch);
});

test("route: rejects wrong method, origin, content type, size, JSON and schema", async () => {
  assert.equal(GET().status, 405);
  assert.equal((await POST(req(valid, { origin: "https://evil.com", "sec-fetch-site": "cross-site" }))).status, 403);
  assert.equal((await POST(req(valid, { "content-type": "text/plain" }))).status, 415);
  assert.equal((await POST(req("{" + " ".repeat(3000) + "}"))).status, 413);
  assert.equal((await POST(req("{nope"))).status, 400);
  const bad = await POST(req({ ...valid, role: "nope" }));
  assert.equal(bad.status, 400);
  assert.equal(((await bad.json()) as { code: string }).code, "invalid");
  assert.equal(bad.headers.get("cache-control"), "no-store");
});

test("route: streams NDJSON results, then rate-limits with Retry-After", { timeout: 60_000 }, async () => {
  const res = await POST(req(valid));
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type")!, /ndjson/);
  const lines = (await res.text()).trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines[0].type, "start");
  assert.equal(lines.at(-1).type, "done");
  const jobs = lines.filter((l) => l.type === "jobs").flatMap((l) => l.jobs);
  assert.ok(jobs.length >= 1);
  assert.equal(jobs[0].text, undefined, "descriptions never leave the server");
  for (let i = 0; i < 4; i++) await (await POST(req(valid))).text();
  const limited = await POST(req(valid));
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  const body = (await limited.json()) as { code: string; message: string };
  assert.equal(body.code, "rate_minute");
});

test("route: kill switch", async () => {
  process.env.SEARCH_DISABLED = "1";
  assert.equal((await POST(req(valid))).status, 503);
  delete process.env.SEARCH_DISABLED;
});
