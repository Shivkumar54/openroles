import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMode, htmlToText, matchJob, parseYoe, yoeFit, type MatchQuery } from "../lib/matcher";
import { customRole, getRole } from "../lib/roles";
import { isRemoteIndia, matchLocation } from "../lib/locations";
import type { RawJob } from "../lib/types";

const job = (o: Partial<RawJob>): RawJob => ({
  id: "gh:x:1", company: "Acme", title: "Solutions Engineer", location: "Bengaluru, India", text: "3+ years of experience",
  url: "https://job-boards.greenhouse.io/x/jobs/1", ats: "greenhouse", postedAt: new Date().toISOString().slice(0, 10),
  mode: null, yoeMin: 3, yoeLabel: "3+ yrs", comp: "", ...o,
});
const q = (o: Partial<MatchQuery> = {}): MatchQuery => ({
  role: getRole("solutions")!, band: "3-5", location: "bengaluru", locationOther: "", workMode: "any",
  postedWithinDays: 30, keywords: [], excludeCompanies: [], ...o,
});

test("parseYoe reads ranges, minimums and words; ignores company age", () => {
  assert.deepEqual(parseYoe("We need 3-5 years of experience in SaaS."), { min: 3, label: "3–5 yrs" });
  assert.equal(parseYoe("You have 5+ years of professional experience and 2+ years customer-facing experience").min, 5);
  assert.equal(parseYoe("Minimum of three years experience with React").min, 3);
  assert.equal(parseYoe("Founded 10 years ago, we're growing.").min, null);
  assert.equal(parseYoe("4 to 7 years of relevant experience").min, 4);
  assert.equal(parseYoe("").min, null);
});

test("yoeFit bands", () => {
  assert.equal(yoeFit("3-5", 4), "fit");
  assert.equal(yoeFit("3-5", 1), "near");
  assert.equal(yoeFit("3-5", 8), "no");
  assert.equal(yoeFit("0-2", 3), "no");
  assert.equal(yoeFit("8+", 10), "fit");
  assert.equal(yoeFit("8+", null), "unknown");
});

test("htmlToText decodes Greenhouse's escaped HTML and drops scripts", () => {
  assert.equal(htmlToText("&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;script&gt;alert(1)&lt;/script&gt;"), "Hello & welcome");
});

test("detectMode", () => {
  assert.equal(detectMode("Bengaluru", "remote"), "remote");
  assert.equal(detectMode("Bengaluru (Hybrid)"), "hybrid");
  assert.equal(detectMode("Bengaluru"), null);
});

test("role matching: titles, exclusions, seniority by band", () => {
  assert.ok(matchJob(job({}), q()));
  assert.equal(matchJob(job({ title: "Staff Solutions Engineer" }), q()), null);
  assert.equal(matchJob(job({ title: "Account Executive" }), q()), null);
  assert.ok(matchJob(job({ title: "Senior Frontend Engineer", yoeMin: 4 }), q({ role: getRole("frontend")! })));
  assert.equal(matchJob(job({ title: "Senior Frontend Engineer", yoeMin: null }), q({ role: getRole("frontend")!, band: "0-2" })), null);
  assert.equal(matchJob(job({ title: "Backend Engineer" }), q({ role: getRole("frontend")! })), null);
  assert.ok(matchJob(job({ title: "Growth Marketing Manager" }), q({ role: customRole("growth marketing") })));
  assert.equal(matchJob(job({ title: "Marketing Manager" }), q({ role: customRole("growth marketing") })), null);
});

test("experience filter drops roles asking too much", () => {
  assert.equal(matchJob(job({ yoeMin: 8, yoeLabel: "8+ yrs" }), q()), null);
  const r = matchJob(job({ yoeMin: null, yoeLabel: "" }), q());
  assert.ok(r && !r.yoeFit);
});

test("location: city, India-remote, foreign remote, other city", () => {
  const j = (location: string, text = "", mode: string | null = null) => ({ location, text, mode });
  assert.ok(matchLocation("bengaluru", "", j("Bangalore, KA"), true).ok);
  assert.ok(matchLocation("bengaluru", "", j("Remote - India"), true).ok);
  assert.equal(matchLocation("bengaluru", "", j("Remote - India"), false).ok, false);
  assert.equal(matchLocation("remote-india", "", j("Remote (US)"), true).ok, false);
  assert.equal(matchLocation("remote-india", "", j("Remote"), true).ok, false);
  assert.ok(matchLocation("remote-india", "", j("Remote", "work with customers across india"), true).ok);
  assert.ok(matchLocation("delhi-ncr", "", j("Gurugram, Haryana"), true).ok);
  assert.ok(matchLocation("other", "Indore", j("Indore, MP"), true).ok);
  assert.ok(matchLocation("india", "", j("Pune"), true).ok);
  assert.equal(matchLocation("india", "", j("San Francisco, CA"), true).ok, false);
  assert.equal(isRemoteIndia("remote - emea", "", true), false);
  // "Mumbai" shouldn't match a search for "Navi" alone etc: aliases are whole words
  assert.equal(matchLocation("chennai", "", j("Chennaiville, US"), true).ok, false);
});

test("work mode, posted-within, keywords and excluded companies", () => {
  assert.equal(matchJob(job({ mode: "onsite" }), q({ workMode: "remote" })), null);
  assert.ok(matchJob(job({ mode: null }), q({ workMode: "onsite" })));
  const old = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);
  assert.equal(matchJob(job({ postedAt: old }), q({ postedWithinDays: 30 })), null);
  assert.ok(matchJob(job({ postedAt: old }), q({ postedWithinDays: 0 })));
  assert.ok(matchJob(job({ text: "react and saml" }), q({ keywords: ["react", "saml"] })));
  assert.equal(matchJob(job({ text: "react only" }), q({ keywords: ["react", "saml"] })), null);
  assert.equal(matchJob(job({ company: "Whatfix" }), q({ excludeCompanies: ["whatfix"] })), null);
});

test("score prefers squarely-fitting, local, recent jobs", () => {
  const a = matchJob(job({}), q())!;
  const b = matchJob(job({ location: "Remote - India", yoeMin: 1, postedAt: "" }), q())!;
  assert.ok(a.score > b.score);
  assert.ok(a.score <= 100);
});
