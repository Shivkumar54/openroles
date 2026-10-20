import { REQUEST } from "./config";
import { Limiter, type LimitResult } from "./ratelimit";
import { clientIp, readVisitorCookie, sameOrigin, turnstileEnabled } from "./security";

export const API_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
};

export function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...API_HEADERS, "Content-Type": "application/json; charset=utf-8", ...extra } });
}

let limiter: Limiter | null = null;
export function getLimiter(): Limiter {
  limiter ??= new Limiter({ turnstileEnabled: turnstileEnabled() });
  return limiter;
}
export function _setLimiter(l: Limiter | null) {
  limiter = l;
}

/** Checks every POST must pass before we look at the body: method, origin, type, size. */
export async function readJsonBody(req: Request): Promise<{ ok: true; body: unknown } | { ok: false; res: Response }> {
  if (req.method !== "POST") return { ok: false, res: json(405, { code: "method", message: "Use POST." }, { Allow: "POST" }) };
  if (!sameOrigin(req)) return { ok: false, res: json(403, { code: "origin", message: "Requests must come from openroles itself." }) };
  const type = req.headers.get("content-type") || "";
  if (!/^application\/json\b/i.test(type)) return { ok: false, res: json(415, { code: "type", message: "Send JSON." }) };
  const len = Number(req.headers.get("content-length") || 0);
  if (len > REQUEST.maxBodyBytes) return { ok: false, res: json(413, { code: "size", message: "Request too large." }) };
  let text: string;
  try {
    text = await req.text();
  } catch {
    return { ok: false, res: json(400, { code: "body", message: "Couldn't read the request." }) };
  }
  if (text.length > REQUEST.maxBodyBytes) return { ok: false, res: json(413, { code: "size", message: "Request too large." }) };
  try {
    return { ok: true, body: JSON.parse(text) };
  } catch {
    return { ok: false, res: json(400, { code: "json", message: "Invalid JSON." }) };
  }
}

export async function identify(req: Request) {
  const ip = clientIp(req.headers);
  const visitor = await readVisitorCookie(req.headers.get("cookie"));
  return { ip, visitor, subject: visitor ? `v:${visitor}` : `ip:${ip}` };
}

const MESSAGES: Record<Exclude<LimitResult, { ok: true }>["code"], string> = {
  rate_minute: "You're searching quickly. Take a short breather.",
  rate_hour: "You've reached the hourly search limit.",
  rate_day: "You've reached today's search limit. It resets at midnight (India time).",
  challenge: "Please confirm you're human to keep searching.",
  cooldown: "Too many searches in a short time. Please wait a few minutes.",
};

export function limitResponse(r: Exclude<LimitResult, { ok: true }>, canVerify: boolean): Response {
  return json(
    r.code === "challenge" ? 403 : 429,
    { code: r.code, message: MESSAGES[r.code], retryAfterSec: r.retryAfterSec, resetAt: r.resetAt, canVerify },
    { "Retry-After": String(r.retryAfterSec) },
  );
}
