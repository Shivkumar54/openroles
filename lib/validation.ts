import { z } from "zod";
import { CITIES, ANY_INDIA, OTHER_LOCATION, REMOTE_INDIA } from "./locations";
import { EXPERIENCE_BANDS, type BandId, type MatchQuery } from "./matcher";
import { OTHER_ROLE, ROLES, customRole, getRole } from "./roles";

/** Letters (any script), digits, spaces and a few separators. Blocks markup, quotes, control chars. */
const SAFE_TEXT = /^[\p{L}\p{N} .,+#&/()'-]*$/u;
const text = (max: number) =>
  z
    .string()
    .max(max)
    .transform((s) => s.normalize("NFKC").replace(/\s+/g, " ").trim())
    .refine((s) => SAFE_TEXT.test(s), { message: "Use letters, numbers and simple punctuation only." });

const roleIds = [...ROLES.map((r) => r.id), OTHER_ROLE] as unknown as [string, ...string[]];
const bandIds = EXPERIENCE_BANDS.map((b) => b.id) as unknown as [BandId, ...BandId[]];
const locationIds = [...CITIES.map((c) => c.id), REMOTE_INDIA, ANY_INDIA, OTHER_LOCATION] as unknown as [string, ...string[]];

export const SearchSchema = z
  .object({
    role: z.enum(roleIds),
    roleOther: text(60).optional().default(""),
    experience: z.enum(bandIds),
    location: z.enum(locationIds),
    locationOther: text(40).optional().default(""),
    workMode: z.enum(["any", "remote", "hybrid", "onsite"]).default("any"),
    postedWithin: z.union([z.literal(0), z.literal(7), z.literal(15), z.literal(30)]).default(30),
    keywords: z.array(text(30)).max(5).default([]),
    excludeCompanies: z.array(text(40)).max(10).default([]),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.role === OTHER_ROLE && v.roleOther.length < 2) ctx.addIssue({ code: "custom", path: ["roleOther"], message: "Type the role you're looking for" });
    if (v.location === OTHER_LOCATION && v.locationOther.length < 2) ctx.addIssue({ code: "custom", path: ["locationOther"], message: "Type a city" });
  });

export type SearchInput = z.input<typeof SearchSchema>;
export type SearchParams = z.output<typeof SearchSchema>;

export function toMatchQuery(p: SearchParams): MatchQuery {
  const role = p.role === OTHER_ROLE ? customRole(p.roleOther) : getRole(p.role)!;
  return {
    role,
    band: p.experience,
    location: p.location,
    locationOther: p.locationOther,
    workMode: p.workMode,
    postedWithinDays: p.postedWithin,
    keywords: [...new Set(p.keywords.map((k) => k.toLowerCase()).filter((k) => k.length >= 2))],
    excludeCompanies: [...new Set(p.excludeCompanies.map((k) => k.toLowerCase()).filter((k) => k.length >= 2))],
  };
}
