/**
 * Request checks shared by the API routes: client IP, same-origin, signed visitor cookie, Turnstile.
 */

export function clientIp(headers: Headers): string {
  // On Vercel, x-real-ip / the first x-forwarded-for entry is set by the platform, not the client.
  const raw = headers.get("x-real-ip") || headers.get("x-vercel-forwarded-for") || headers.get("x-forwarded-for")?.split(",")[0] || "";
  const ip = raw.trim();
  if (/^[0-9a-f:.]{3,45}$/i.test(ip)) {
    // Group IPv6 by /64 so one machine can't rotate through its own address block.
    if (ip.includes(":")) return ip.split(":").slice(0, 4).join(":") + "::/64";
    return ip;
  }
  return "unknown";
}

/**
 * Only our own pages may call the API from a browser. Blocks other sites from using
 * visitors' browsers to run searches (and spend their limits).
 */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  let o: URL;
  try {
    o = new URL(origin);
  } catch {
    return false;
  }
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
  const allowed = (process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return o.host === host || allowed.includes(o.origin);
}

// ------------------------------------------------------------------ signed visitor cookie
export const VISITOR_COOKIE = "or_v";
const enc = new TextEncoder();

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function secret(): string | null {
  const s = process.env.COOKIE_SECRET;
  return s && s.length >= 32 ? s : null;
}

async function hmac(data: string, key: string): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const VISITOR_TTL_SEC = 30 * 24 * 3600;

export async function makeVisitorCookie(now = Date.now()): Promise<string | null> {
  const key = secret();
  if (!key) return null;
  const id = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const exp = Math.floor(now / 1000) + VISITOR_TTL_SEC;
  const payload = `${id}.${exp}`;
  return `${payload}.${await hmac(payload, key)}`;
}

/** Returns the visitor id if the cookie is genuine and unexpired. */
export async function readVisitorCookie(cookieHeader: string | null, now = Date.now()): Promise<string | null> {
  const key = secret();
  if (!key || !cookieHeader) return null;
  const m = new RegExp(`(?:^|;\\s*)${VISITOR_COOKIE}=([A-Za-z0-9_-]{16,32}\\.\\d{9,11}\\.[A-Za-z0-9_-]{40,50})`).exec(cookieHeader);
  if (!m) return null;
  const [id, exp, sig] = m[1]!.split(".") as [string, string, string];
  if (Number(exp) * 1000 < now) return null;
  const expected = await hmac(`${id}.${exp}`, key);
  return timingSafeEqual(sig, expected) ? id : null;
}

export function visitorSetCookie(value: string): string {
  return `${VISITOR_COOKIE}=${value}; Path=/api; Max-Age=${VISITOR_TTL_SEC}; HttpOnly; Secure; SameSite=Strict`;
}

// ------------------------------------------------------------------ Cloudflare Turnstile
export function turnstileEnabled(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY && process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && secret());
}

export async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const key = process.env.TURNSTILE_SECRET_KEY;
  if (!key || !/^[A-Za-z0-9._-]{10,2048}$/.test(token)) return false;
  const body = new URLSearchParams({ secret: key, response: token });
  if (ip !== "unknown" && !ip.endsWith("/64")) body.set("remoteip", ip);
  body.set("idempotency_key", crypto.randomUUID());
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 5000);
    try {
      const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: ctl.signal, cache: "no-store" });
      if (res.status >= 500) continue;
      const data = (await res.json()) as { success?: boolean; action?: string };
      return data.success === true && (!data.action || data.action === "search");
    } catch {
      /* retry once */
    } finally {
      clearTimeout(t);
    }
  }
  return false;
}
