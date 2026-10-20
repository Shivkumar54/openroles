/**
 * Role catalog shown in the dropdown. Each role knows which job titles count as a match.
 * Shared by the browser (labels) and the server (matching).
 */
export interface RoleDef {
  id: string;
  label: string;
  group: string;
  /** Title must match this. */
  include: RegExp;
  /** Title must not match this (e.g. "Backend" for Frontend). */
  exclude?: RegExp;
  /** Text sent to Workday's own search box. */
  query: string;
}

export const ROLES: RoleDef[] = [
  // Engineering
  {
    id: "frontend",
    label: "Frontend Developer",
    group: "Engineering",
    include:
      /front[\s-]*end|\bui (engineer|developer)\b|\breact(\.?js)? (engineer|developer)\b|\bweb (engineer|developer)\b|javascript (engineer|developer)/i,
    exclude: /back[\s-]*end only/i,
    query: "Frontend",
  },
  {
    id: "fullstack",
    label: "Full Stack Developer",
    group: "Engineering",
    include: /full[\s-]*stack/i,
    query: "Full Stack",
  },
  {
    id: "backend",
    label: "Backend Developer",
    group: "Engineering",
    include: /back[\s-]*end|\bapi engineer\b|server[\s-]side/i,
    query: "Backend",
  },
  {
    id: "software",
    label: "Software Engineer (any)",
    group: "Engineering",
    include:
      /software (engineer|developer|development engineer)|\bsde\b|\bswe\b|member of technical staff|\bmts\b|product engineer|application (engineer|developer)/i,
    exclude: /manager|test|qa\b|quality|support|sales/i,
    query: "Software Engineer",
  },
  {
    id: "mobile",
    label: "Mobile Developer",
    group: "Engineering",
    include:
      /\bios\b|android|mobile (engineer|developer)|react native|flutter/i,
    query: "Mobile",
  },
  {
    id: "devops",
    label: "DevOps / SRE / Platform",
    group: "Engineering",
    include:
      /devops|site reliability|\bsre\b|platform engineer|infrastructure engineer|cloud engineer|devsecops/i,
    query: "DevOps",
  },
  {
    id: "qa",
    label: "QA / Test Engineer",
    group: "Engineering",
    include:
      /\bqa\b|quality (assurance|engineer)|\bsdet\b|test (engineer|automation)|automation engineer/i,
    query: "QA",
  },
  {
    id: "data-eng",
    label: "Data Engineer",
    group: "Engineering",
    include: /data engineer|analytics engineer|etl|big data/i,
    query: "Data Engineer",
  },
  {
    id: "ml",
    label: "ML / AI Engineer",
    group: "Engineering",
    include:
      /machine learning|\bml\b|\bai\b (engineer|scientist)|applied scientist|\bllm\b|deep learning|computer vision|\bnlp\b|ai engineer|research engineer/i,
    query: "Machine Learning",
  },
  {
    id: "security",
    label: "Security Engineer",
    group: "Engineering",
    include:
      /security (engineer|analyst)|appsec|application security|cyber ?security|penetration|detection engineer/i,
    query: "Security Engineer",
  },

  // Customer-facing technical
  {
    id: "fde",
    label: "Forward Deployed Engineer",
    group: "Customer-facing technical",
    include:
      /forward[\s-]*deployed|deployed engineer|deployment (engineer|strategist)|field engineer/i,
    query: "Forward Deployed",
  },
  {
    id: "solutions",
    label: "Solutions Engineer",
    group: "Customer-facing technical",
    include:
      /solutions? engineer|technical solutions?|customer engineer|integrations? engineer|partner engineer/i,
    query: "Solutions Engineer",
  },
  {
    id: "presales",
    label: "Sales Engineer / Pre-sales",
    group: "Customer-facing technical",
    include:
      /sales engineer|pre[\s-]*sales|solutions? consultant|value engineer|technical sales/i,
    query: "Sales Engineer",
  },
  {
    id: "architect",
    label: "Solutions Architect",
    group: "Customer-facing technical",
    include:
      /solutions? architect|cloud architect|technical architect|enterprise architect/i,
    query: "Solutions Architect",
  },
  {
    id: "implementation",
    label: "Implementation / Onboarding",
    group: "Customer-facing technical",
    include:
      /implementation|onboarding (engineer|specialist|manager|consultant)|professional services|technical consultant|delivery (engineer|consultant)/i,
    query: "Implementation",
  },
  {
    id: "tam",
    label: "Technical Account Manager",
    group: "Customer-facing technical",
    include: /technical account (manager|lead|engineer)|\btam\b/i,
    query: "Technical Account Manager",
  },
  {
    id: "csm",
    label: "Customer Success Manager",
    group: "Customer-facing technical",
    include: /customer success|\bcsm\b|client success|account success/i,
    exclude: /\b(sales|operations analyst)\b/i,
    query: "Customer Success",
  },
  {
    id: "support",
    label: "Technical Support Engineer",
    group: "Customer-facing technical",
    include:
      /support engineer|technical support|product support|application support|customer support engineer/i,
    query: "Support Engineer",
  },

  // Product & data
  {
    id: "pm",
    label: "Product Manager",
    group: "Product, design & data",
    include:
      /product (manager|owner)|\bapm\b|group product|technical product manager/i,
    exclude: /marketing/i,
    query: "Product Manager",
  },
  {
    id: "design",
    label: "Product Designer / UX",
    group: "Product, design & data",
    include:
      /product designer|\bux\b|\bui\/ux\b|ux designer|interaction designer|design(er)?,? (product|ux)|visual designer/i,
    query: "Designer",
  },
  {
    id: "data",
    label: "Data Analyst / Data Scientist",
    group: "Product, design & data",
    include:
      /data (analyst|scientist)|business analyst|analytics (manager|lead)|decision scientist|business intelligence|\bbi\b (analyst|developer)/i,
    query: "Data",
  },
];

export const OTHER_ROLE = "other";

export function getRole(id: string): RoleDef | undefined {
  return ROLES.find((r) => r.id === id);
}

const STOP = new Set([
  "the",
  "of",
  "for",
  "a",
  "an",
  "in",
  "role",
  "roles",
  "job",
  "jobs",
  "position",
]);
const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Turn free text into a title matcher.
 *  - "QA and SDET", "QA / SDET", "QA, SDET", "QA or SDET" = any of these roles
 *  - within one role every word must appear: "Growth Marketer" needs both words
 *  - a role that names a catalog role ("SDET", "tester", "SRE") also uses that role's synonyms
 */
export function customRole(text: string): RoleDef {
  const phrases = text
    .toLowerCase()
    .split(/\s*(?:,|\/|&|\+(?=\s)|\band\b|\bor\b|\|)\s*/)
    .map((p) =>
      p
        .replace(/[^a-z0-9+#.\s-]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 1 && !STOP.has(w)),
    )
    .filter((words) => words.length)
    .slice(0, 5);
  const parts: string[] = [];
  const excludes: string[] = [];
  for (const words of phrases) {
    const phrase = words.join(" ");
    parts.push(words.map((w) => `(?=.*\\b${esc(w)}s?(?![a-z]))`).join(""));
    const catalog = ROLES.find((r) => r.include.test(phrase));
    if (catalog) {
      parts.push(`(?=.*(?:${catalog.include.source}))`);
      if (catalog.exclude && phrases.length === 1)
        excludes.push(catalog.exclude.source);
    }
  }
  const include = parts.length
    ? new RegExp(parts.map((p) => `(?:^${p})`).join("|"), "i")
    : /(?!)/;
  return {
    id: OTHER_ROLE,
    label: text,
    group: "Other",
    include,
    exclude: excludes.length ? new RegExp(excludes.join("|"), "i") : undefined,
    query: (phrases[0] ?? []).join(" ").slice(0, 40) || text.slice(0, 40),
  };
}
