"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { appliedStore, backInSearchOn, toCsv, useAppliedStore } from "@/lib/client/applied-store";
import { shortDate } from "@/lib/client/format";
import { ArrowUpRight } from "./icons";

export function AppliedPage() {
  const store = useAppliedStore();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []); // the list lives in this browser; render it after hydration
  const entries = Object.values(store.applied).sort((a, b) => b.appliedAt - a.appliedAt);
  const hiddenCount = Object.keys(store.hidden).length;
  const now = Date.now();

  const exportCsv = () => {
    const blob = new Blob([toCsv(entries)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `openroles-applied-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <h1>Applied</h1>
          <p>{ready ? `${entries.length} ${entries.length === 1 ? "job" : "jobs"}.` : " "} They stay out of your searches until the date shown.</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 14, color: "var(--muted)" }}>Show again after</span>
          <div className="seg" role="group" aria-label="Hide applied jobs from search for">
            {([30, 60] as const).map((d) => (
              <button key={d} type="button" className="seg__item" aria-pressed={store.cooldownDays === d} onClick={() => appliedStore.setCooldown(d)}>{d} days</button>
            ))}
          </div>
        </div>
      </div>

      <div className="table" role="table" aria-label="Jobs you applied to">
        <div className="row row--head" role="row">
          <span role="columnheader">Role</span><span role="columnheader">Applied</span><span role="columnheader">Back in search</span><span role="columnheader"><span className="sr-only">Actions</span></span>
        </div>
        {ready && entries.map((e) => {
          const back = backInSearchOn(e, store);
          return (
            <div className="row" role="row" key={e.id}>
              <div className="row__role" role="cell">
                <div className="logo" aria-hidden="true">{(e.company.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase()}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="row__title">{e.title}</div>
                  <div className="row__sub">{e.company}{e.location ? ` · ${e.location}` : ""}</div>
                </div>
              </div>
              <div className="mono" role="cell" style={{ fontSize: 13 }}>{shortDate(e.appliedAt)}</div>
              <div role="cell"><span className="tag mono">{back <= now ? "Showing again" : shortDate(back)}</span></div>
              <div className="row__actions" role="cell">
                <a className="btn btn--sm" href={e.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Posting <ArrowUpRight size={14} w={2.2} /></a>
                <button type="button" className="btn btn--sm" style={{ color: "var(--muted)" }} onClick={() => appliedStore.unmarkApplied(e.id)} aria-label={`Remove ${e.title} at ${e.company} from Applied`}>Remove</button>
              </div>
            </div>
          );
        })}
        {ready && entries.length === 0 && (
          <div className="empty" style={{ margin: 0, border: 0, borderRadius: 0 }}>
            <h2>Nothing here yet</h2>
            <p>Jobs you mark as applied show up here. <Link href="/">Start a search</Link>.</p>
          </div>
        )}
      </div>

      <div className="storage-note">
        <span>Saved in this browser only. Clearing browser data erases this list.</span>
        <div>
          {hiddenCount > 0 && <button type="button" className="btn btn--sm" onClick={() => appliedStore.clearHidden()}>Show {hiddenCount} hidden {hiddenCount === 1 ? "job" : "jobs"} again</button>}
          <button type="button" className="btn btn--sm" onClick={exportCsv} disabled={!entries.length}>Export CSV</button>
        </div>
      </div>
    </main>
  );
}
