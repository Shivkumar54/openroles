# openroles

**Every open role, straight from the source.** Pick a role, experience and location; openroles checks
150+ company careers pages live (Greenhouse, Lever, Ashby, Workday) and gives you the direct link to apply.
Mark a job applied and it moves to your Applied list, out of future searches for 30 or 60 days.

No accounts, no database, no resume upload. Applied jobs are stored in the visitor's own browser.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · plain CSS (light/dark themes) · Geist fonts · Zod ·
Upstash Redis (rate limits, optional) · Cloudflare Turnstile (bot check, optional) · Vercel Analytics.

## Deploy to Vercel (about 10 minutes)

1. **GitHub:** create an empty repository (no README), then in this folder:
   ```bash
   git remote add origin https://github.com/<you>/openroles.git
   git push -u origin main
   ```
2. **Vercel:** *Add New → Project → Import* the repo. Keep the defaults (framework: Next.js) and click **Deploy**.
   The site is live at `https://<project>.vercel.app`.
3. **Rate limits shared across servers (recommended):** in the Vercel project open
   *Storage → Marketplace → Upstash for Redis → Create* (free plan) and connect it to the project.
   It adds `KV_REST_API_URL` / `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`) automatically; both are supported.
   Without it, limits still work but are counted per server instance.
4. **Human check (optional, free):** Cloudflare dashboard → *Turnstile → Add widget* for your domain.
   Add these environment variables in Vercel (*Settings → Environment Variables*), then redeploy:
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` — the site key
   - `TURNSTILE_SECRET_KEY` — the secret key
   - `COOKIE_SECRET` — any random 32+ character string (`openssl rand -base64 48`)
5. **Firewall (recommended):** Vercel → *Firewall → Bot Protection: On*, and optionally a rate-limit rule on
   `/api/search` as an outer safety net.
6. Run `npm run verify-companies` once on your machine (see below) and pin the boards it finds.

## Run locally

```bash
npm install
cp .env.example .env.local        # all values optional for local use
OPENROLES_MOCK=1 npm run dev      # generated job data, works offline
npm run dev                       # real careers pages
npm test                          # unit + API tests
npm run typecheck
npm run verify-companies          # which company slugs resolve, and on which board
```

## How a search works

1. The browser validates the form (same Zod schema as the server) and POSTs to `/api/search`.
2. The API checks method, origin, content type, body size and the schema, then the visitor's rate limits.
3. It fetches every company's job list in parallel (16 at a time), matches titles, experience, location,
   work mode, posting date and keywords, scores each match, and **streams** results back as NDJSON.
4. The page shows the shimmer while results arrive, keeps the best 100, and shows 10 at a time.
5. Repeating the same search within 2 minutes is served from the browser, with no request at all.

## Protection, retries and limits

| Layer | What it does | Where |
|---|---|---|
| Rate limits | **5 / minute, 25 / hour, 50 / day** per visitor (resets at midnight IST). Every attempt counts. | `lib/config.ts`, `lib/ratelimit.ts` |
| Bot detection | Hitting the per-minute limit 3× in 10 min flags the IP: it must pass Turnstile (or wait 10 min if Turnstile isn't set up) | `lib/ratelimit.ts` |
| Shared networks | Visitors over the daily limit can pass Turnstile to get their own signed allowance, with a 400/day ceiling per IP | `app/api/verify`, `lib/security.ts` |
| Request checks | POST only, same-origin only, JSON only, ≤ 2 KB body, strict schema (enums, lengths, safe characters, no unknown fields) | `lib/api.ts`, `lib/validation.ts` |
| Outbound retries | 8 s timeout per attempt, 2 retries with exponential backoff + jitter, honours `Retry-After`; only network errors, timeouts, 429 and 5xx are retried | `lib/sources/http.ts` |
| Circuit breaker | 8 consecutive failures on a board pauses it for 60 s (cached results are served meanwhile) | `lib/sources/http.ts` |
| Caching | Job lists cached 30 min; stale lists served up to 6 h if a board is down; missing boards remembered 24 h; concurrent requests share one fetch | `lib/sources/cache.ts` |
| Deadline | A search stops waiting after 20 s and returns what it has; slow boards keep warming the cache | `lib/search.ts` |
| Response safety | 15 MB cap per board response; apply links must be `https` on the job board's own domain; ids and slugs whitelisted; text stripped of control characters | `lib/links.ts`, `lib/matcher.ts` |
| Browser security | Nonce-based Content Security Policy, HSTS, no framing, nosniff, strict referrer, locked-down permissions | `proxy.ts`, `next.config.ts` |
| Client retries | One automatic retry on network failure or 5xx (keeps results already received), 45 s timeout, aborts old searches | `lib/client/search-client.ts` |
| Local data | Applied list validated on load, size-capped, synced across tabs, CSV export guarded against formula injection | `lib/client/applied-store.ts` |
| Kill switch | `SEARCH_DISABLED=1` pauses searching with a friendly message | `app/api/search/route.ts` |

Change any number in `lib/config.ts`.

## Adding companies

Edit `lib/companies.ts`. `ats: "auto"` tries Greenhouse → Lever → Ashby and remembers the answer for 24 h.
Pin known boards (`ats: "greenhouse"`) for faster first searches after a deploy.
Workday entries use `tenant.wdN/Site` from `https://tenant.wdN.myworkdayjobs.com/Site`.

## Costs

Free on Vercel's Hobby plan + Upstash free tier + Turnstile. Vercel Hobby is for personal, non-commercial
projects; move to Pro if you add ads or payments.

## Not covered (v1)

Companies whose careers sites aren't on Greenhouse, Lever, Ashby or Workday (e.g. Google, Amazon, Microsoft),
and companies not in `lib/companies.ts`.
