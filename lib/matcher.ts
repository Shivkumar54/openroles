import type { JobResult, RawJob, WorkMode } from "./types";
import type { RoleDef } from "./roles";
import { matchLocation } from "./locations";

// ------------------------------------------------------------------ text helpers
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", bull: "•" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : " ";
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** HTML (possibly entity-escaped, as Greenhouse sends it) to plain text. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  let s = decodeEntities(String(html));
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<(br|\/p|\/li|\/div|\/h\d|\/tr)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  return s.replace(/[ \t\r\f\v]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}

// Control, zero-width and bidi-override characters (spoofing / layout tricks).
const CONTROL_CHARS = new RegExp("[\\u0000-\\u001f\\u007f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]", "g");

/** Strip control characters and cap length; used on every string that reaches the browser. */
export function clean(s: unknown, max = 200): string {
  if (typeof s !== "string") return "";
  return s.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

// ------------------------------------------------------------------ years of experience
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15 };
const NUM = "(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)";
const RANGE_RX = new RegExp(`${NUM}\\s*\\+?\\s*(?:-|–|—|to)\\s*${NUM}\\s*\\+?\\s*(?:years|yrs|year)`, "gi");
const MIN_RX = new RegExp(`${NUM}\\s*(?:\\+|plus)?\\s*(?:\\(\\d+\\)\\s*)?(?:years|yrs|year)`, "gi");

function toNum(tok: string): number | null {
  const t = tok.toLowerCase();
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return WORD_NUM[t] ?? null;
}

/** The minimum years a posting asks for (the highest "at least N" it states), or null. */
export function parseYoe(text: string): { min: number | null; label: string } {
  if (!text) return { min: null, label: "" };
  const found: { min: number; label: string }[] = [];
  for (const m of text.matchAll(RANGE_RX)) {
    const a = toNum(m[1]!), b = toNum(m[2]!);
    if (a === null || b === null || a > 15 || b > 20 || b < a) continue;
    const tail = text.slice(m.index! + m[0].length, m.index! + m[0].length + 90).toLowerCase();
    if (/experience|exp\b|industry|work|professional|relevant/.test(tail)) found.push({ min: a, label: `${a}–${b} yrs` });
  }
  for (const m of text.matchAll(MIN_RX)) {
    const a = toNum(m[1]!);
    if (a === null || a > 15) continue;
    const before = text.slice(Math.max(0, m.index! - 6), m.index!);
    if (/(-|–|—|to)\s*$/.test(before)) continue; // upper end of a range already counted
    const tail = text.slice(m.index! + m[0].length, m.index! + m[0].length + 90).toLowerCase();
    const head = text.slice(Math.max(0, m.index! - 40), m.index!).toLowerCase();
    if (/experience|of exp/.test(tail) || /experience/.test(head)) found.push({ min: a, label: `${a}+ yrs` });
  }
  if (!found.length) return { min: null, label: "" };
  const best = found.reduce((x, y) => (y.min > x.min ? y : x));
  return { min: best.min, label: best.label };
}

// ------------------------------------------------------------------ experience bands
export const EXPERIENCE_BANDS = [
  { id: "0-2", label: "0–2 years", lo: 0, hi: 2 },
  { id: "2-4", label: "2–4 years", lo: 2, hi: 4 },
  { id: "3-5", label: "3–5 years", lo: 3, hi: 5 },
  { id: "5-8", label: "5–8 years", lo: 5, hi: 8 },
  { id: "8+", label: "8+ years", lo: 8, hi: 40 },
] as const;
export type BandId = (typeof EXPERIENCE_BANDS)[number]["id"];

const SENIORITY_BLOCK: Record<BandId, RegExp> = {
  "0-2": /\b(senior|sr\.?|staff|principal|lead|manager|director|head|vp|vice president|chief|architect|distinguished)\b/i,
  "2-4": /\b(staff|principal|director|head of|vp|vice president|chief|distinguished|senior manager|intern|internship)\b/i,
  "3-5": /\b(staff|principal|director|head of|vp|vice president|chief|distinguished|senior manager|intern|internship)\b/i,
  "5-8": /\b(intern|internship|junior|jr\.?|graduate|new grad|entry[\s-]level|director|vp|vice president|chief)\b/i,
  "8+": /\b(intern|internship|junior|jr\.?|graduate|new grad|entry[\s-]level|associate)\b/i,
};

/** Does the posting's ask fit the band? "fit" = squarely inside; "near" = close enough to show. */
export function yoeFit(band: BandId, yoeMin: number | null): "fit" | "near" | "unknown" | "no" {
  if (yoeMin === null) return "unknown";
  const b = EXPERIENCE_BANDS.find((x) => x.id === band)!;
  if (yoeMin >= b.lo && yoeMin <= b.hi) return "fit";
  if (yoeMin < b.lo && yoeMin >= Math.max(0, b.lo - 3)) return "near"; // asks a little less than you have
  return "no";
}

// ------------------------------------------------------------------ work mode
export function detectMode(location: string, hint?: string | null): WorkMode | null {
  const h = (hint || "").toLowerCase();
  if (h.includes("remote")) return "remote";
  if (h.includes("hybrid")) return "hybrid";
  if (h.includes("onsite") || h.includes("on-site") || h.includes("in office") || h.includes("in-office")) return "onsite";
  const l = location.toLowerCase();
  if (/\bhybrid\b/.test(l)) return "hybrid";
  if (/\bremote\b|work from home|\bwfh\b/.test(l)) return "remote";
  if (/on[\s-]?site|in[\s-]office/.test(l)) return "onsite";
  return null;
}

// ------------------------------------------------------------------ query + match
export interface MatchQuery {
  role: RoleDef;
  band: BandId;
  location: string;
  locationOther: string;
  workMode: "any" | WorkMode;
  postedWithinDays: number; // 0 = any
  keywords: string[]; // lower-case
  excludeCompanies: string[]; // lower-case
}

const DAY = 86_400_000;

export function matchJob(job: RawJob, q: MatchQuery, now = Date.now()): JobResult | null {
  const title = job.title;
  if (!q.role.include.test(title)) return null;
  if (q.role.exclude && q.role.exclude.test(title)) return null;
  if (SENIORITY_BLOCK[q.band].test(title)) return null;
  if (q.excludeCompanies.some((c) => job.company.toLowerCase().includes(c))) return null;

  if (q.workMode !== "any" && job.mode !== q.workMode) {
    // An unlabelled job is most often office-based; let it through only for "onsite".
    if (!(q.workMode === "onsite" && job.mode === null)) return null;
  }

  const loc = matchLocation(q.location, q.locationOther, job, q.workMode === "any" || q.workMode === "remote");
  if (!loc.ok) return null;

  const fit = yoeFit(q.band, job.yoeMin);
  if (fit === "no") return null;

  let ageDays: number | null = null;
  if (job.postedAt) {
    const t = Date.parse(job.postedAt + "T00:00:00Z");
    if (Number.isFinite(t)) ageDays = Math.max(0, Math.floor((now - t) / DAY));
  }
  if (q.postedWithinDays > 0 && ageDays !== null && ageDays > q.postedWithinDays) return null;

  if (q.keywords.length) {
    const hay = (title + " " + job.text).toLowerCase();
    if (!q.keywords.every((k) => hay.includes(k))) return null;
  }

  // Score out of 100.
  let score = 40; // title matched the role
  score += fit === "fit" ? 25 : fit === "near" ? 15 : 10;
  score += loc.score;
  score += ageDays === null ? 3 : ageDays <= 3 ? 10 : ageDays <= 7 ? 8 : ageDays <= 14 ? 6 : ageDays <= 30 ? 4 : 1;
  score += q.keywords.length ? 5 : 0;

  return {
    id: job.id,
    company: job.company,
    title: job.title,
    location: job.location,
    url: job.url,
    ats: job.ats,
    postedAt: job.postedAt,
    mode: job.mode,
    yoeLabel: job.yoeLabel,
    comp: job.comp,
    score: Math.min(100, score),
    yoeFit: fit === "fit",
  };
}
