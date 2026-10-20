import type { Ats } from "./types";

/** Board slugs and ids we accept from config and from job feeds. Anything else is dropped. */
export const SLUG_RX = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
export const WORKDAY_SLUG_RX =
  /^([a-z0-9][a-z0-9-]{0,62})\.(wd\d{1,3})\/([A-Za-z0-9][A-Za-z0-9_-]{0,80})$/;
export const JOB_ID_RX = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,120}$/;

const HOSTS: Record<Ats, (host: string) => boolean> = {
  greenhouse: (h) =>
    h === "job-boards.greenhouse.io" ||
    h === "boards.greenhouse.io" ||
    h === "job-boards.eu.greenhouse.io",
  lever: (h) => h === "jobs.lever.co" || h === "jobs.eu.lever.co",
  ashby: (h) => h === "jobs.ashbyhq.com",
  workday: (h) => /^[a-z0-9-]+\.wd\d{1,3}\.myworkdayjobs\.com$/.test(h),
  smartrecruiters: (h) => h === "jobs.smartrecruiters.com",
  workable: (h) => h === "apply.workable.com",
  recruitee: (h) => /^[a-z0-9-]+\.recruitee\.com$/.test(h),
};

/**
 * Apply links must be https and point at the job board itself, so a tampered feed
 * can never send a user to a phishing page or a javascript: URL.
 */
export function safeApplyUrl(raw: unknown, ats: Ats): string | null {
  if (typeof raw !== "string" || raw.length > 600) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port)
    return null;
  if (!HOSTS[ats](u.hostname.toLowerCase())) return null;
  u.hash = "";
  return u.toString();
}
