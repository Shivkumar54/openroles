"use client";

import { useEffect, useRef, useState } from "react";
import type { ApiError } from "@/lib/client/search-client";
import { clock, countdown } from "@/lib/client/format";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (id: string) => void;
    };
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

function loadTurnstile(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
    const s = existing ?? document.createElement("script");
    s.addEventListener("load", () => resolve(), { once: true });
    s.addEventListener("error", () => reject(new Error("Turnstile failed to load")), { once: true });
    if (!existing) {
      s.src = SCRIPT;
      s.async = true;
      document.head.appendChild(s);
    }
  });
}

function HumanCheck({ onVerified }: { onVerified: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    let id: string | null = null;
    let cancelled = false;
    loadTurnstile()
      .then(() => {
        if (cancelled || !box.current || !window.turnstile) return;
        id = window.turnstile.render(box.current, {
          sitekey: SITE_KEY,
          action: "search",
          theme: document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light",
          callback: async (token: string) => {
            setMsg("Checking…");
            try {
              const res = await fetch("/api/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), credentials: "same-origin" });
              if (res.ok) onVerified();
              else setMsg(((await res.json().catch(() => ({}))) as { message?: string }).message || "Verification failed. Please try again.");
            } catch {
              setMsg("Couldn't reach openroles. Please try again.");
            }
          },
          "error-callback": () => setMsg("The check couldn't load. Refresh the page and try again."),
        });
      })
      .catch(() => setMsg("The check couldn't load. Try disabling blockers for this site."));
    return () => {
      cancelled = true;
      if (id && window.turnstile) window.turnstile.remove(id);
    };
  }, [onVerified]);
  return (
    <div>
      <div ref={box} />
      {msg && <p style={{ marginTop: 8, fontSize: 14 }} role="status">{msg}</p>}
    </div>
  );
}

/** Explains a rate limit with a live countdown; offers the human check where allowed. */
export function LimitNotice({ error, onReady, onVerified }: { error: ApiError; onReady: () => void; onVerified: () => void }) {
  const until = useRef(Date.now() + (error.retryAfterSec ?? 60) * 1000);
  const [left, setLeft] = useState(error.retryAfterSec ?? 60);
  useEffect(() => {
    until.current = Date.now() + (error.retryAfterSec ?? 60) * 1000;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((until.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        clearInterval(t);
        onReady();
      }
    }, 1000);
    return () => clearInterval(t);
  }, [error, onReady]);

  const showCheck = error.canVerify && SITE_KEY && (error.code === "challenge" || error.code === "rate_day");
  let when = "";
  if (error.code === "rate_minute" || error.code === "cooldown") when = `You can search again in ${countdown(left)}.`;
  else if (error.code === "rate_hour" && error.resetAt) when = `You can search again at ${clock(error.resetAt)}.`;
  else if (error.code === "rate_day") when = "Your searches reset at midnight.";

  return (
    <div className="notice" role="alert">
      <div>
        <p><strong>{error.message}</strong></p>
        {when && <p style={{ marginTop: 4 }}>{when}</p>}
        {showCheck && (
          <p style={{ marginTop: 4 }}>
            {error.code === "challenge" ? "Complete this quick check to continue." : "On a shared network (office or college)? Complete this quick check to get your own searches."}
          </p>
        )}
      </div>
      {showCheck && <HumanCheck onVerified={onVerified} />}
    </div>
  );
}
