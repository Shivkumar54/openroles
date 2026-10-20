import { API_HEADERS, getLimiter, identify, json, limitResponse, readJsonBody } from "@/lib/api";
import { enableMockIfRequested } from "@/lib/mock";
import { runSearch } from "@/lib/search";
import { turnstileEnabled } from "@/lib/security";
import { SearchSchema, toMatchQuery } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

enableMockIfRequested();

export async function POST(req: Request): Promise<Response> {
  if (process.env.SEARCH_DISABLED === "1") {
    return json(503, { code: "disabled", message: "Search is paused for maintenance. Please try again in a little while." });
  }

  const body = await readJsonBody(req);
  if (!body.ok) return body.res;

  const parsed = SearchSchema.safeParse(body.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return json(400, { code: "invalid", field: issue?.path.join(".") || "", message: issue?.message || "Check your search and try again." });
  }

  const who = await identify(req);
  const limit = await getLimiter().check(who.subject, who.ip, Boolean(who.visitor));
  if (!limit.ok) {
    const canVerify = turnstileEnabled() && !who.visitor && (limit.code === "rate_day" || limit.code === "challenge");
    return limitResponse(limit, canVerify);
  }

  const query = toMatchQuery(parsed.data);
  const abort = new AbortController();
  const events = runSearch(query, { signal: abort.signal });
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await events.next();
        if (done) {
          controller.close();
          return;
        }
        controller.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
      } catch (e) {
        console.error("[search] stream failed:", e instanceof Error ? e.message : e);
        controller.enqueue(encoder.encode(JSON.stringify({ type: "error", code: "internal", message: "Something went wrong while searching." }) + "\n"));
        controller.close();
      }
    },
    cancel() {
      abort.abort(); // the browser went away; stop waiting
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...API_HEADERS,
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "X-Accel-Buffering": "no",
      "X-Searches-Left-Today": String(limit.remainingToday),
    },
  });
}

export function GET(): Response {
  return json(405, { code: "method", message: "Use POST." }, { Allow: "POST" });
}
