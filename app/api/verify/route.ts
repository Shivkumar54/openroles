import { getLimiter, json, readJsonBody } from "@/lib/api";
import { clientIp, makeVisitorCookie, turnstileEnabled, verifyTurnstile, visitorSetCookie } from "@/lib/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Exchanges a Cloudflare Turnstile token for a signed, HttpOnly visitor cookie with its own search allowance. */
export async function POST(req: Request): Promise<Response> {
  if (!turnstileEnabled()) return json(404, { code: "unavailable", message: "Verification isn't set up." });

  const body = await readJsonBody(req);
  if (!body.ok) return body.res;

  const ip = clientIp(req.headers);
  if (!(await getLimiter().checkVerify(ip))) {
    return json(429, { code: "rate_verify", message: "Too many verification attempts. Try again in an hour." }, { "Retry-After": "3600" });
  }

  const token = (body.body as { token?: unknown } | null)?.token;
  if (typeof token !== "string" || !(await verifyTurnstile(token, ip))) {
    return json(403, { code: "verify_failed", message: "Verification didn't go through. Please try again." });
  }

  const cookie = await makeVisitorCookie();
  if (!cookie) return json(500, { code: "config", message: "Verification isn't set up correctly." });
  return json(200, { ok: true }, { "Set-Cookie": visitorSetCookie(cookie) });
}

export function GET(): Response {
  return json(405, { code: "method", message: "Use POST." }, { Allow: "POST" });
}
