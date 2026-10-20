/**
 * Every tunable number in one place. Change limits here.
 */
export const LIMITS = {
  /** Searches allowed per visitor (IP, or verified browser). */
  perMinute: 5,
  perHour: 25,
  perDay: 50,
  /** Ceiling for one IP even when several verified browsers share it (offices, colleges). */
  ipPerMinute: 20,
  ipPerDay: 400,
  /** Hitting the per-minute limit this many times in 10 minutes = suspected bot. */
  strikesBeforeChallenge: 3,
  strikeWindowSec: 600,
  /** How long a suspected bot must verify (or, without Turnstile, wait). */
  challengeTtlSec: 3600,
  cooldownWithoutTurnstileSec: 600,
  /** Human verification endpoint. */
  verifyPerHour: 10,
} as const;

export const SEARCH = {
  /** Hard stop for one search; whatever has arrived by then is returned. */
  deadlineMs: 20_000,
  /** Max matches the browser shows (best first). */
  maxResults: 100,
  /** Max matches streamed for one search, so the browser can pick the best 100. */
  maxStreamed: 300,
  /** Outbound requests in flight at once, per server instance. */
  concurrency: 24,
  /** Per-attempt timeout for a careers-page request. */
  requestTimeoutMs: 12_000,
  /** Retries after the first attempt (network errors, timeouts, 429, 5xx only). */
  retries: 2,
  retryBaseDelayMs: 300,
  retryMaxDelayMs: 3_000,
  /** Largest careers-page response we will read. */
  maxResponseBytes: 15 * 1024 * 1024,
  /** Workday: details fetched per company, max. */
  workdayDetailsPerCompany: 8,
} as const;

export const CACHE = {
  /** A company's job list is reused for this long. */
  freshMs: 30 * 60_000,
  /** If a refresh fails, the old list may still be served for this long. */
  staleMs: 6 * 60 * 60_000,
  /** A board that doesn't exist (404) is not retried for this long. */
  missingMs: 24 * 60 * 60_000,
  /** A board that errored is not retried for this long. */
  errorMs: 5 * 60_000,
  /** Max companies kept in memory per server instance. */
  maxEntries: 400,
  /** Characters of each job description kept for experience and keyword matching. */
  descChars: 2500,
} as const;

export const BREAKER = {
  /** Consecutive failures against one job board before pausing it. */
  failureThreshold: 8,
  /** How long a paused board is skipped (stale cache is served meanwhile). */
  openMs: 60_000,
} as const;

export const REQUEST = {
  maxBodyBytes: 2048,
} as const;

/** Day-limit windows reset at midnight India time. */
export const TIMEZONE_OFFSET_MIN = 330;

export const USER_AGENT =
  "openroles/1.0 (job search; reads public job board feeds)";
