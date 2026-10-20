"use client";

import type { JobResult } from "@/lib/types";
import { BOARD_NAME, MODE_NAME, ageDays, postedLabel } from "@/lib/client/format";
import { ArrowUpRight, Check, EyeOff } from "./icons";

export function JobCard({ job, appliedBefore, onApplied, onHide, onApplyClick }: {
  job: JobResult;
  appliedBefore: boolean;
  onApplied: (j: JobResult) => void;
  onHide: (j: JobResult) => void;
  onApplyClick: (j: JobResult) => void;
}) {
  const age = ageDays(job.postedAt);
  const isNew = age !== null && age <= 3;
  const initial = (job.company.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
  return (
    <article className="card" aria-label={`${job.title} at ${job.company}`}>
      <div className="logo" aria-hidden="true">{initial}</div>
      <div className="card__body">
        <div className="card__company">
          <span>{job.company}</span>
          <span aria-hidden="true" style={{ color: "var(--subtle)" }}>·</span>
          <span className="card__via">via {BOARD_NAME[job.ats]}</span>
          {isNew && <span className="badge-new">New</span>}
          {appliedBefore && <span className="badge-applied">Applied before</span>}
        </div>
        <h3 className="card__title">{job.title}</h3>
        <div className="tags">
          {job.location && <span className="tag" title={job.location}>{job.location}</span>}
          {job.yoeLabel && <span className={job.yoeFit ? "tag tag--fit" : "tag"}>{job.yoeLabel}</span>}
          {job.mode && <span className="tag">{MODE_NAME[job.mode]}</span>}
          {job.comp && <span className="tag">{job.comp}</span>}
          {job.postedAt && <span className="tag tag--plain">{postedLabel(job.postedAt)}</span>}
        </div>
      </div>
      <div className="card__actions">
        <button type="button" className="btn btn--icon" aria-label={`Not interested in ${job.title} at ${job.company}`} title="Not interested" onClick={() => onHide(job)}>
          <EyeOff />
        </button>
        <button type="button" className="btn" onClick={() => onApplied(job)}>
          <Check /> Mark applied
        </button>
        <a className="btn btn--apply" href={job.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={() => onApplyClick(job)}>
          Apply <ArrowUpRight size={15} />
          <span className="sr-only"> (opens {job.company}'s careers page in a new tab)</span>
        </a>
      </div>
    </article>
  );
}

export function SkeletonCard() {
  return (
    <div className="card card--sk" aria-hidden="true">
      <div className="logo sk" style={{ border: 0 }} />
      <div className="card__body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="sk" style={{ width: 110, height: 11 }} />
        <div className="sk" style={{ width: "42%", height: 17 }} />
        <div style={{ display: "flex", gap: 6 }}>
          <div className="sk" style={{ width: 80, height: 20 }} />
          <div className="sk" style={{ width: 64, height: 20 }} />
          <div className="sk" style={{ width: 58, height: 20 }} />
        </div>
      </div>
      <div className="sk" style={{ width: 90, height: 42, borderRadius: 10 }} />
    </div>
  );
}
