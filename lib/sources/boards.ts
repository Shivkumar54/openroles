import { CACHE, SEARCH } from "../config";
import { JOB_ID_RX, SLUG_RX, WORKDAY_SLUG_RX, safeApplyUrl } from "../links";
import { clean, detectMode, htmlToText, parseYoe } from "../matcher";
import type { Ats, Company, RawJob } from "../types";
import { SourceCache } from "./cache";
import { fetchJson } from "./http";

const listCache = new SourceCache<RawJob[]>();
const detailCache = new SourceCache<RawJob>(Date.now, 3000);
const resolved = new Map<string, { ats: Ats | null; at: number }>();

/** Which board an "auto" company resolved to (used by scripts/verify-companies.ts). */
export function resolvedBoard(slug: string): Ats | null | undefined {
  return resolved.get(slug)?.ats;
}

export function _resetCaches() {
  listCache.clear();
  detailCache.clear();
  resolved.clear();
}

function isoDate(v: unknown): string {
  if (typeof v === "number" && Number.isFinite(v))
    return new Date(v).toISOString().slice(0, 10);
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v))
    return v.slice(0, 10);
  return "";
}

function build(p: {
  id: string;
  company: string;
  title: unknown;
  locations: unknown[];
  desc: string;
  url: unknown;
  ats: Ats;
  postedAt: string;
  modeHint?: string | null;
  comp?: unknown;
}): RawJob | null {
  const title = clean(p.title, 160);
  const url = safeApplyUrl(p.url, p.ats);
  if (!title || !url || !JOB_ID_RX.test(p.id.split(":").pop() || ""))
    return null;
  const location = [
    ...new Set(p.locations.map((l) => clean(l, 120)).filter(Boolean)),
  ]
    .join(" · ")
    .slice(0, 240);
  const yoe = parseYoe(p.desc);
  return {
    id: p.id,
    company: p.company,
    title,
    location,
    text: p.desc.slice(0, CACHE.descChars).toLowerCase(),
    url,
    ats: p.ats,
    postedAt: p.postedAt,
    mode: detectMode(location, p.modeHint),
    yoeMin: yoe.min,
    yoeLabel: yoe.label,
    comp: clean(p.comp, 80),
  };
}

// ------------------------------------------------------------------ Greenhouse
interface GhJob {
  id: number;
  title?: string;
  location?: { name?: string };
  offices?: { name?: string; location?: string }[];
  updated_at?: string;
  first_published?: string;
  content?: string;
}
async function greenhouse(
  c: Company,
  signal?: AbortSignal,
): Promise<RawJob[] | null> {
  const data = await fetchJson<{ jobs?: GhJob[] }>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(c.slug)}/jobs?content=true`,
    { signal },
  );
  if (!data) return null;
  if (!Array.isArray(data.jobs))
    throw new Error("unexpected Greenhouse response");
  return data.jobs.flatMap((j) => {
    const r = build({
      id: `gh:${c.slug}:${j.id}`,
      company: c.name,
      title: j.title,
      locations: [
        j.location?.name,
        ...(j.offices ?? []).map((o) => o.location || o.name),
      ],
      desc: htmlToText(j.content),
      url: `https://job-boards.greenhouse.io/${c.slug}/jobs/${j.id}`,
      ats: "greenhouse",
      postedAt: isoDate(j.first_published || j.updated_at),
    });
    return r ? [r] : [];
  });
}

// ------------------------------------------------------------------ Lever
interface LvJob {
  id: string;
  text?: string;
  hostedUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[] };
  descriptionPlain?: string;
  lists?: { text?: string; content?: string }[];
  additionalPlain?: string;
  salaryRange?: {
    min?: number;
    max?: number;
    currency?: string;
    interval?: string;
  };
}
async function lever(
  c: Company,
  signal?: AbortSignal,
): Promise<RawJob[] | null> {
  const data = await fetchJson<LvJob[] | { ok?: boolean }>(
    `https://api.lever.co/v0/postings/${encodeURIComponent(c.slug)}?mode=json`,
    { signal },
  );
  if (!data) return null;
  if (!Array.isArray(data)) return null; // {"ok":false} = unknown company
  return data.flatMap((j) => {
    const desc = [
      j.descriptionPlain,
      ...(j.lists ?? []).map(
        (l) => `${l.text ?? ""}\n${htmlToText(l.content)}`,
      ),
      j.additionalPlain,
    ]
      .filter(Boolean)
      .join("\n");
    const s = j.salaryRange;
    const comp =
      s && s.min && s.max
        ? `${s.currency ?? ""} ${s.min.toLocaleString("en-IN")}–${s.max.toLocaleString("en-IN")}${s.interval ? " " + s.interval.replace(/-/g, " ") : ""}`
        : "";
    const r = build({
      id: `lv:${c.slug}:${j.id}`,
      company: c.name,
      title: j.text,
      locations: [
        j.categories?.location,
        ...(j.categories?.allLocations ?? []),
      ],
      desc,
      url: j.hostedUrl,
      ats: "lever",
      postedAt: isoDate(j.createdAt),
      modeHint: j.workplaceType,
      comp,
    });
    return r ? [r] : [];
  });
}

// ------------------------------------------------------------------ Ashby
interface AbJob {
  id: string;
  title?: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  isRemote?: boolean;
  workplaceType?: string;
  publishedAt?: string;
  jobUrl?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  isListed?: boolean;
  compensation?: { compensationTierSummary?: string };
}
async function ashby(
  c: Company,
  signal?: AbortSignal,
): Promise<RawJob[] | null> {
  const data = await fetchJson<{ jobs?: AbJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(c.slug)}?includeCompensation=true`,
    { signal },
  );
  if (!data) return null;
  if (!Array.isArray(data.jobs)) return null;
  return data.jobs.flatMap((j) => {
    if (j.isListed === false) return [];
    const r = build({
      id: `ab:${c.slug}:${j.id}`,
      company: c.name,
      title: j.title,
      locations: [
        j.location,
        ...(j.secondaryLocations ?? []).map((s) => s.location),
      ],
      desc: j.descriptionPlain || htmlToText(j.descriptionHtml),
      url: j.jobUrl,
      ats: "ashby",
      postedAt: isoDate(j.publishedAt),
      modeHint: j.isRemote ? "remote" : j.workplaceType,
      comp: j.compensation?.compensationTierSummary,
    });
    return r ? [r] : [];
  });
}

// ------------------------------------------------------------------ Workday (searched per role, details only for matches)
interface WdList {
  jobPostings?: {
    title?: string;
    externalPath?: string;
    locationsText?: string;
    postedOn?: string;
  }[];
}
interface WdDetail {
  jobPostingInfo?: {
    jobDescription?: string;
    location?: string;
    additionalLocations?: string[];
    remoteType?: string;
    startDate?: string;
    externalUrl?: string;
    jobReqId?: string;
  };
}

function workdayPosted(text?: string): string {
  const t = (text || "").toLowerCase();
  const days = t.includes("today")
    ? 0
    : t.includes("yesterday")
      ? 1
      : Number(/(\d+)/.exec(t)?.[1] ?? NaN);
  return Number.isFinite(days)
    ? new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
    : "";
}

async function workday(
  c: Company,
  query: string,
  titleOk: (t: string) => boolean,
  signal?: AbortSignal,
): Promise<RawJob[] | null> {
  const m = WORKDAY_SLUG_RX.exec(c.slug);
  if (!m) return null;
  const [, tenant, wd, site] = m;
  const host = `https://${tenant}.${wd}.myworkdayjobs.com`;
  const api = `${host}/wday/cxs/${tenant}/${site}`;
  const posts: NonNullable<WdList["jobPostings"]> = [];
  for (let offset = 0; offset < 40; offset += 20) {
    const page = await fetchJson<WdList>(`${api}/jobs`, {
      method: "POST",
      body: { appliedFacets: {}, limit: 20, offset, searchText: query },
      signal,
    });
    if (!page) return offset === 0 ? null : [];
    const list = page.jobPostings ?? [];
    posts.push(...list);
    if (list.length < 20) break;
  }
  const wanted = posts
    .filter(
      (p) =>
        p.externalPath &&
        /^\/job\/[^?#]+$/.test(p.externalPath) &&
        titleOk(p.title || ""),
    )
    .slice(0, SEARCH.workdayDetailsPerCompany);
  const out: RawJob[] = [];
  await Promise.all(
    wanted.map(async (p) => {
      const key = `wd:${tenant}:${p.externalPath}`;
      try {
        const job = await detailCache.get(
          key,
          async () => {
            const d = await fetchJson<WdDetail>(`${api}${p.externalPath}`, {
              signal,
            });
            const info = d?.jobPostingInfo;
            if (!info) return null;
            const reqId =
              clean(info.jobReqId, 60).replace(/[^A-Za-z0-9_.-]/g, "") ||
              p
                .externalPath!.split("_")
                .pop()!
                .replace(/[^A-Za-z0-9_.-]/g, "");
            return build({
              id: `wd:${tenant}:${reqId}`,
              company: c.name,
              title: p.title,
              locations: [info.location, ...(info.additionalLocations ?? [])],
              desc: htmlToText(info.jobDescription),
              url: info.externalUrl || `${host}/en-US/${site}${p.externalPath}`,
              ats: "workday",
              postedAt: isoDate(info.startDate) || workdayPosted(p.postedOn),
              modeHint: info.remoteType,
            });
          },
          6 * 60 * 60_000,
        );
        if (job) out.push(job);
      } catch {
        /* one posting failing doesn't fail the company */
      }
    }),
  );
  return out;
}

// ------------------------------------------------------------------ SmartRecruiters (searched per role, details only for matches)
interface SrPosting {
  id?: string;
  name?: string;
  releasedDate?: string;
  location?: {
    city?: string;
    region?: string;
    country?: string;
    remote?: boolean;
    hybrid?: boolean;
    fullLocation?: string;
  };
  typeOfEmployment?: { label?: string };
}
interface SrDetail {
  jobAd?: { sections?: Record<string, { text?: string } | undefined> };
}

async function smartrecruiters(
  c: Company,
  query: string,
  titleOk: (t: string) => boolean,
  signal?: AbortSignal,
): Promise<RawJob[] | null> {
  const base = `https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(c.slug)}/postings`;
  const posts: SrPosting[] = [];
  for (let offset = 0; offset < 300; offset += 100) {
    const page = await fetchJson<{
      content?: SrPosting[];
      totalFound?: number;
    }>(`${base}?limit=100&offset=${offset}&q=${encodeURIComponent(query)}`, {
      signal,
    });
    if (!page) return offset === 0 ? null : posts.length ? [] : null;
    const list = Array.isArray(page.content) ? page.content : [];
    posts.push(...list);
    if (list.length < 100) break;
  }
  const wanted = posts
    .filter((p) => p.id && JOB_ID_RX.test(p.id) && titleOk(p.name || ""))
    .slice(0, SEARCH.workdayDetailsPerCompany * 2);
  const out: RawJob[] = [];
  await Promise.all(
    wanted.map(async (p) => {
      try {
        const job = await detailCache.get(
          `sr:${c.slug}:${p.id}`,
          async () => {
            const d = await fetchJson<SrDetail>(
              `${base}/${encodeURIComponent(p.id!)}`,
              { signal },
            );
            const sections = d?.jobAd?.sections ?? {};
            const desc = [
              "jobDescription",
              "qualifications",
              "additionalInformation",
            ]
              .map((k) => htmlToText(sections[k]?.text))
              .join("\n");
            const l = p.location ?? {};
            return build({
              id: `sr:${c.slug}:${p.id}`,
              company: c.name,
              title: p.name,
              locations: [
                l.fullLocation ||
                  [
                    l.city,
                    l.region,
                    l.country?.toUpperCase() === "IN" ? "India" : l.country,
                  ]
                    .filter(Boolean)
                    .join(", "),
                l.remote ? "Remote" : "",
              ],
              desc,
              url: `https://jobs.smartrecruiters.com/${encodeURIComponent(c.slug)}/${encodeURIComponent(p.id!)}`,
              ats: "smartrecruiters",
              postedAt: isoDate(p.releasedDate),
              modeHint: l.remote ? "remote" : l.hybrid ? "hybrid" : null,
            });
          },
          6 * 60 * 60_000,
        );
        if (job) out.push(job);
      } catch {
        /* one posting failing doesn't fail the company */
      }
    }),
  );
  return out;
}

// ------------------------------------------------------------------ Workable (public widget feed, includes descriptions)
interface WkJob {
  title?: string;
  shortcode?: string;
  url?: string;
  published_on?: string;
  created_at?: string;
  telecommuting?: boolean;
  city?: string;
  state?: string;
  country?: string;
  locations?: {
    city?: string;
    region?: string;
    country?: string;
    hidden?: boolean;
  }[];
  description?: string;
  workplace_type?: string;
  experience?: string;
}

async function workable(
  c: Company,
  signal?: AbortSignal,
): Promise<RawJob[] | null> {
  const data = await fetchJson<{ jobs?: WkJob[] }>(
    `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(c.slug)}?details=true`,
    { signal },
  );
  if (!data) return null;
  if (!Array.isArray(data.jobs)) return null;
  return data.jobs.flatMap((j) => {
    if (!j.shortcode || !/^[A-Za-z0-9]{4,20}$/.test(j.shortcode)) return [];
    const locs = (j.locations ?? [])
      .filter((l) => !l.hidden)
      .map((l) => [l.city, l.region, l.country].filter(Boolean).join(", "));
    const r = build({
      id: `wk:${c.slug}:${j.shortcode}`,
      company: c.name,
      title: j.title,
      locations: [
        ...locs,
        [j.city, j.state, j.country].filter(Boolean).join(", "),
        j.telecommuting ? "Remote" : "",
      ],
      desc: htmlToText(j.description),
      url:
        safeApplyUrl(j.url, "workable") ??
        `https://apply.workable.com/${encodeURIComponent(c.slug)}/j/${j.shortcode}/`,
      ats: "workable",
      postedAt: isoDate(j.published_on || j.created_at),
      modeHint: j.telecommuting ? "remote" : j.workplace_type,
    });
    return r ? [r] : [];
  });
}

// ------------------------------------------------------------------ Recruitee
interface RcOffer {
  id?: number;
  slug?: string;
  title?: string;
  description?: string;
  requirements?: string;
  location?: string;
  city?: string;
  country?: string;
  remote?: boolean;
  hybrid?: boolean;
  on_site?: boolean;
  careers_url?: string;
  published_at?: string;
  status?: string;
  locations?: { city?: string; country?: string; name?: string }[];
}

async function recruitee(
  c: Company,
  signal?: AbortSignal,
): Promise<RawJob[] | null> {
  const data = await fetchJson<{ offers?: RcOffer[] }>(
    `https://${c.slug.toLowerCase()}.recruitee.com/api/offers/`,
    { signal },
  );
  if (!data) return null;
  if (!Array.isArray(data.offers)) return null;
  return data.offers.flatMap((o) => {
    if (!o.id || (o.status && o.status !== "published")) return [];
    const offerSlug = (o.slug || "").replace(/[^A-Za-z0-9-]/g, "");
    const r = build({
      id: `rc:${c.slug}:${o.id}`,
      company: c.name,
      title: o.title,
      locations: [
        o.location,
        ...(o.locations ?? []).map(
          (l) => l.name || [l.city, l.country].filter(Boolean).join(", "),
        ),
        o.remote ? "Remote" : "",
      ],
      desc: htmlToText(`${o.description ?? ""}\n${o.requirements ?? ""}`),
      url:
        safeApplyUrl(o.careers_url, "recruitee") ??
        `https://${c.slug.toLowerCase()}.recruitee.com/o/${offerSlug}`,
      ats: "recruitee",
      postedAt: isoDate(o.published_at),
      modeHint: o.remote
        ? "remote"
        : o.hybrid
          ? "hybrid"
          : o.on_site
            ? "onsite"
            : null,
    });
    return r ? [r] : [];
  });
}

// ------------------------------------------------------------------ entry point
const RESOLVE_TTL = 24 * 60 * 60_000;
type ListBoard = "greenhouse" | "lever" | "ashby" | "workable" | "recruitee";
const LIST_BOARDS: Record<
  ListBoard,
  (c: Company, signal?: AbortSignal) => Promise<RawJob[] | null>
> = { greenhouse, lever, ashby, workable, recruitee };

async function fixedBoard(ats: ListBoard, c: Company, signal?: AbortSignal) {
  return listCache.get(`${ats}:${c.slug}`, () => LIST_BOARDS[ats](c, signal));
}

/**
 * All current jobs for one company. For Workday and SmartRecruiters (searched per role), only jobs
 * whose titles pass `titleOk`. Returns null when the company's board can't be found.
 */
export async function fetchCompanyJobs(
  c: Company,
  query: string,
  titleOk: (t: string) => boolean,
  signal?: AbortSignal,
): Promise<RawJob[] | null> {
  if (c.ats === "workday") {
    if (!WORKDAY_SLUG_RX.test(c.slug)) return null;
    return listCache.get(`workday:${c.slug}:${query.toLowerCase()}`, () =>
      workday(c, query, titleOk, signal),
    );
  }
  if (!SLUG_RX.test(c.slug)) return null;
  if (c.ats === "smartrecruiters") {
    return listCache.get(
      `smartrecruiters:${c.slug}:${query.toLowerCase()}`,
      () => smartrecruiters(c, query, titleOk, signal),
    );
  }
  if (c.ats !== "auto") return fixedBoard(c.ats, c, signal);

  const known = resolved.get(c.slug);
  if (known && Date.now() - known.at < RESOLVE_TTL)
    return known.ats ? fixedBoard(known.ats as ListBoard, c, signal) : null;
  let firstError: unknown = null;
  let emptyBoard: ListBoard | null = null; // some boards answer an unknown company with an empty list
  for (const ats of ["greenhouse", "lever", "ashby"] as const) {
    try {
      const jobs = await fixedBoard(ats, c, signal);
      if (jobs && jobs.length) {
        resolved.set(c.slug, { ats, at: Date.now() });
        return jobs;
      }
      if (jobs) emptyBoard ??= ats;
    } catch (e) {
      firstError ??= e;
    }
  }
  if (firstError && !emptyBoard) throw firstError; // don't remember "missing" when a board was just down
  if (emptyBoard) return []; // found but empty (or unknown): check again next time instead of pinning
  resolved.set(c.slug, { ats: null, at: Date.now() });
  return null;
}
