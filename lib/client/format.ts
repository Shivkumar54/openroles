const DAY = 86_400_000;

export function ageDays(iso: string, now = Date.now()): number | null {
  if (!iso) return null;
  const t = Date.parse(iso + "T00:00:00Z");
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / DAY)) : null;
}

export function postedLabel(iso: string): string {
  const d = ageDays(iso);
  if (d === null) return "";
  if (d === 0) return "Posted today";
  if (d === 1) return "Posted yesterday";
  if (d < 7) return `Posted ${d} days ago`;
  if (d < 14) return "Posted last week";
  if (d < 60) return `Posted ${Math.floor(d / 7)} weeks ago`;
  return `Posted ${Math.floor(d / 30)} months ago`;
}

export function shortDate(ms: number): string {
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year:
      new Date(ms).getFullYear() === new Date().getFullYear()
        ? undefined
        : "numeric",
  });
}

export function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function countdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    r = s % 60;
  return h
    ? `${h}h ${String(m).padStart(2, "0")}m`
    : `${m}:${String(r).padStart(2, "0")}`;
}

export const BOARD_NAME = {
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  workday: "Workday",
  smartrecruiters: "SmartRecruiters",
  workable: "Workable",
  recruitee: "Recruitee",
} as const;
export const MODE_NAME = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "Onsite",
} as const;
