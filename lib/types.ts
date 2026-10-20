export type Ats =
  | "greenhouse"
  | "lever"
  | "ashby"
  | "workday"
  | "smartrecruiters"
  | "workable"
  | "recruitee";
export type WorkMode = "remote" | "hybrid" | "onsite";

/** A job as kept in the server cache (compact; descriptions trimmed). */
export interface RawJob {
  /** Stable id: "<ats prefix>:<board>:<job id>". */
  id: string;
  company: string;
  title: string;
  location: string;
  /** Lower-cased, trimmed description used for matching only; never sent to the browser. */
  text: string;
  url: string;
  ats: Ats;
  /** ISO date (YYYY-MM-DD) or "" if unknown. */
  postedAt: string;
  mode: WorkMode | null;
  /** Minimum years asked, parsed from the description; null if not stated. */
  yoeMin: number | null;
  yoeLabel: string;
  /** Cleaned compensation summary if the board publishes one. */
  comp: string;
}

/** A job as sent to the browser. */
export interface JobResult {
  id: string;
  company: string;
  title: string;
  location: string;
  url: string;
  ats: Ats;
  postedAt: string;
  mode: WorkMode | null;
  yoeLabel: string;
  comp: string;
  score: number;
  /** True when the job's experience ask fits the chosen band. */
  yoeFit: boolean;
}

export interface Company {
  name: string;
  ats: Ats | "auto";
  /** Board slug. Workday: "tenant.wdN/SiteName". */
  slug: string;
}

export type SearchEvent =
  | { type: "start"; total: number }
  | { type: "progress"; checked: number; total: number; matches: number }
  | { type: "jobs"; jobs: JobResult[] }
  | {
      type: "done";
      checked: number;
      total: number;
      failed: number;
      timedOut: number;
      matches: number;
      tookMs: number;
    }
  | { type: "error"; code: string; message: string };
