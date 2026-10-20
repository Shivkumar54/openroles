import { setFetch } from "./sources/http";

/**
 * Local development only: OPENROLES_MOCK=1 replaces the network with generated job feeds
 * (including slow, failing and missing boards) so the UI can be tried offline.
 * Ignored in production builds.
 */
export function enableMockIfRequested() {
  if (
    process.env.OPENROLES_MOCK !== "1" ||
    process.env.NODE_ENV === "production"
  )
    return;
  setFetch(mockFetch as typeof fetch);
  console.warn(
    "[openroles] OPENROLES_MOCK=1: using generated job data, not real careers pages.",
  );
}

const TITLES = [
  "Solutions Engineer",
  "Senior Solutions Engineer",
  "Technical Solutions Engineer",
  "Forward Deployed Engineer",
  "Frontend Engineer",
  "Senior Frontend Engineer",
  "Software Engineer, Frontend",
  "Full Stack Engineer",
  "Customer Success Manager",
  "Technical Account Manager",
  "Implementation Engineer",
  "Implementation Manager",
  "Sales Engineer",
  "Solutions Architect",
  "Backend Engineer",
  "Product Manager",
  "Staff Software Engineer",
  "Data Analyst",
  "Account Executive",
  "Recruiter",
];
const PLACES = [
  "Bengaluru, India",
  "Bangalore",
  "Hyderabad, Telangana",
  "Remote - India",
  "Pune",
  "Remote (US)",
  "Gurugram",
  "San Francisco, CA",
  "Mumbai",
  "Chennai",
];
const YEARS = [
  "2+ years of experience",
  "3-5 years of relevant experience",
  "4+ years of professional experience",
  "5+ years of experience",
  "8+ years of experience",
  "",
  "minimum of three years experience",
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function jobsFor(board: string, n: number) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const h = hash(board + i);
    out.push({
      id: String(100000 + (h % 900000)),
      title: TITLES[h % TITLES.length]!,
      place: PLACES[(h >> 5) % PLACES.length]!,
      years: YEARS[(h >> 9) % YEARS.length]!,
      ageDays: (h >> 13) % 40,
      skills: [
        "React",
        "TypeScript",
        "SAML",
        "Node.js",
        "Python",
        "SQL",
        "APIs",
      ]
        .filter((_, k) => (h >> (17 + k)) & 1)
        .join(", "),
    });
  }
  return out;
}

const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

async function mockFetch(
  input: string | URL,
  init?: RequestInit,
): Promise<Response> {
  const url = new URL(String(input));
  const board = url.pathname.split("/").filter(Boolean).slice(-2).join("/");
  const h = hash(url.host + board);
  await new Promise((r) => setTimeout(r, 120 + (h % 1800))); // realistic latency spread
  if (init?.signal?.aborted) throw new DOMException("aborted", "AbortError");
  if (h % 9 === 0) return respond(404, { error: "not found" });
  if (h % 23 === 0) return respond(503, { error: "unavailable" }); // exercises retries + breaker

  if (url.host === "boards-api.greenhouse.io") {
    const slug = url.pathname.split("/")[3]!;
    return respond(200, {
      jobs: jobsFor(slug, 6 + (h % 30)).map((j) => ({
        id: Number(j.id),
        title: j.title,
        location: { name: j.place },
        updated_at: day(j.ageDays),
        first_published: day(j.ageDays),
        absolute_url: `https://example.com/${slug}/${j.id}`,
        content: `&lt;p&gt;We need ${j.years}. Skills: ${j.skills}.&lt;/p&gt;`,
      })),
    });
  }
  if (url.host === "api.lever.co") {
    const slug = url.pathname.split("/")[3]!;
    if (h % 2) return respond(404, { ok: false });
    return respond(
      200,
      jobsFor(slug, 5 + (h % 15)).map((j) => ({
        id: `${j.id}-abc`,
        text: j.title,
        hostedUrl: `https://jobs.lever.co/${slug}/${j.id}-abc`,
        createdAt: Date.now() - j.ageDays * 86_400_000,
        categories: { location: j.place },
        workplaceType: j.place.includes("Remote") ? "remote" : "hybrid",
        descriptionPlain: `You bring ${j.years}. Tools: ${j.skills}.`,
        lists: [],
        additionalPlain: "",
      })),
    );
  }
  if (url.host === "api.ashbyhq.com") {
    const slug = url.pathname.split("/")[3]!;
    return respond(200, {
      jobs: jobsFor(slug, 4 + (h % 12)).map((j) => ({
        id: `ab-${j.id}`,
        title: j.title,
        location: j.place,
        isRemote: j.place.includes("Remote"),
        publishedAt: day(j.ageDays),
        jobUrl: `https://jobs.ashbyhq.com/${slug}/ab-${j.id}`,
        descriptionPlain: `${j.years}. ${j.skills}.`,
        isListed: true,
        compensation: { compensationTierSummary: h % 3 ? "" : "₹30L – ₹45L" },
      })),
    });
  }
  if (url.host.endsWith(".myworkdayjobs.com")) {
    const tenant = url.host.split(".")[0]!;
    if (init?.method === "POST") {
      return respond(200, {
        jobPostings: jobsFor(tenant, 6).map((j) => ({
          title: j.title,
          externalPath: `/job/${j.place.split(",")[0]!.replace(/\W+/g, "-")}/${j.title.replace(/\W+/g, "-")}_R${j.id}`,
          postedOn: `Posted ${j.ageDays} Days Ago`,
        })),
      });
    }
    const id = url.pathname.split("_R").pop();
    const j =
      jobsFor(tenant, 6).find((x) => x.id === id) ?? jobsFor(tenant, 1)[0]!;
    const parts = url.pathname.split("/").filter(Boolean); // wday/cxs/<tenant>/<site>/job/...
    const externalUrl = `https://${url.host}/en-US/${parts[3]}/${parts.slice(4).join("/")}`;
    return respond(200, {
      jobPostingInfo: {
        jobDescription: `<p>${j.years}</p>`,
        location: j.place,
        jobReqId: `R${j.id}`,
        externalUrl,
      },
    });
  }
  if (url.host === "api.smartrecruiters.com") {
    const parts = url.pathname.split("/").filter(Boolean); // v1/companies/<id>/postings[/<postingId>]
    const list = jobsFor(parts[2]!, 8);
    if (parts.length === 4)
      return respond(200, {
        totalFound: list.length,
        content: list.map((j) => ({
          id: j.id,
          name: j.title,
          releasedDate: day(j.ageDays),
          location: {
            city: j.place.split(",")[0],
            country: "in",
            remote: j.place.includes("Remote"),
          },
        })),
      });
    const j = list.find((x) => x.id === parts[4]) ?? list[0]!;
    return respond(200, {
      jobAd: {
        sections: {
          jobDescription: { text: `<p>${j.skills}</p>` },
          qualifications: { text: `<p>${j.years}</p>` },
        },
      },
    });
  }
  if (url.host === "apply.workable.com") {
    const slug = url.pathname.split("/").filter(Boolean).pop()!;
    return respond(200, {
      jobs: jobsFor(slug, 6).map((j) => ({
        title: j.title,
        shortcode: `W${j.id}`,
        url: `https://apply.workable.com/j/W${j.id}`,
        published_on: day(j.ageDays).slice(0, 10),
        telecommuting: j.place.includes("Remote"),
        city: j.place.split(",")[0],
        country: "India",
        description: `<p>${j.years}</p>`,
      })),
    });
  }
  if (url.host.endsWith(".recruitee.com")) {
    const slug = url.host.split(".")[0]!;
    return respond(200, {
      offers: jobsFor(slug, 6).map((j) => ({
        id: Number(j.id),
        slug: `job-${j.id}`,
        title: j.title,
        location: j.place,
        status: "published",
        published_at: day(j.ageDays),
        remote: j.place.includes("Remote"),
        description: `<p>${j.years}</p>`,
      })),
    });
  }
  return respond(404, {});
}
