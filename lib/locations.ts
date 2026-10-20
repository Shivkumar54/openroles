export interface LocationDef {
  id: string;
  label: string;
  /** Lower-case fragments that identify this place inside a job's location text. */
  aliases: string[];
}

export const CITIES: LocationDef[] = [
  { id: "bengaluru", label: "Bengaluru", aliases: ["bengaluru", "bangalore", "blr"] },
  { id: "hyderabad", label: "Hyderabad", aliases: ["hyderabad", "secunderabad", "hitec city", "gachibowli"] },
  { id: "pune", label: "Pune", aliases: ["pune"] },
  { id: "chennai", label: "Chennai", aliases: ["chennai", "madras"] },
  { id: "mumbai", label: "Mumbai", aliases: ["mumbai", "bombay", "navi mumbai", "thane"] },
  { id: "delhi-ncr", label: "Delhi NCR", aliases: ["delhi", "new delhi", "gurgaon", "gurugram", "noida", "ghaziabad", "faridabad", "ncr"] },
  { id: "kolkata", label: "Kolkata", aliases: ["kolkata", "calcutta"] },
  { id: "ahmedabad", label: "Ahmedabad", aliases: ["ahmedabad", "gandhinagar", "gift city"] },
  { id: "kochi", label: "Kochi", aliases: ["kochi", "cochin", "trivandrum", "thiruvananthapuram"] },
  { id: "jaipur", label: "Jaipur", aliases: ["jaipur"] },
];

export const REMOTE_INDIA = "remote-india";
export const ANY_INDIA = "india";
export const OTHER_LOCATION = "other";

export const LOCATION_OPTIONS: { id: string; label: string }[] = [
  ...CITIES.map(({ id, label }) => ({ id, label })),
  { id: REMOTE_INDIA, label: "Remote · India" },
  { id: ANY_INDIA, label: "Anywhere in India" },
  { id: OTHER_LOCATION, label: "Other city…" },
];

const ALL_INDIA_ALIASES = ["india", ...CITIES.flatMap((c) => c.aliases)];
const FOREIGN = /\b(united states|usa|u\.s\.|us only|us-remote|canada|united kingdom|\buk\b|europe|emea|germany|france|spain|netherlands|ireland|poland|israel|latam|brazil|mexico|australia|japan|singapore|philippines|americas|north america|london|new york|san francisco|seattle|toronto|berlin|paris|dublin|amsterdam|sydney|tokyo)\b/i;

function has(loc: string, aliases: string[]): boolean {
  return aliases.some((a) => new RegExp(`(^|[^a-z])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(loc));
}

export function isIndia(loc: string): boolean {
  return has(loc.toLowerCase(), ALL_INDIA_ALIASES);
}

/** Remote that someone in India can take: says India / APAC / Asia, or plain "remote" with India mentioned in the description. */
export function isRemoteIndia(loc: string, text: string, isRemote: boolean): boolean {
  const l = loc.toLowerCase();
  const remote = isRemote || /\bremote\b|anywhere|work from home|\bwfh\b/.test(l);
  if (!remote) return false;
  if (/\bindia\b|\bapac\b|asia|\bist\b/.test(l) || has(l, ALL_INDIA_ALIASES)) return true;
  if (FOREIGN.test(l)) return false;
  if (/worldwide|anywhere|global/.test(l)) return true;
  return /\bindia\b|\bapac\b|\bist\b|indian standard time/.test(text);
}

export interface LocationMatch {
  ok: boolean;
  /** 0–20 score contribution. */
  score: number;
}

/**
 * Does a job's location satisfy the user's choice?
 * City searches also accept India-remote roles (scored lower) unless the user chose a non-remote work mode.
 */
export function matchLocation(
  choice: string,
  otherText: string,
  job: { location: string; text: string; mode: string | null },
  allowRemote: boolean,
): LocationMatch {
  const loc = job.location.toLowerCase();
  const remoteIndia = isRemoteIndia(loc, job.text, job.mode === "remote");
  if (choice === REMOTE_INDIA) return { ok: remoteIndia, score: remoteIndia ? 20 : 0 };
  if (choice === ANY_INDIA) {
    if (isIndia(loc)) return { ok: true, score: 20 };
    return { ok: remoteIndia, score: remoteIndia ? 16 : 0 };
  }
  let aliases: string[];
  if (choice === OTHER_LOCATION) {
    const t = otherText.trim().toLowerCase();
    if (!t) return { ok: false, score: 0 };
    const known = CITIES.find((c) => c.aliases.includes(t) || c.label.toLowerCase() === t);
    aliases = known ? known.aliases : [t];
  } else {
    const city = CITIES.find((c) => c.id === choice);
    if (!city) return { ok: false, score: 0 };
    aliases = city.aliases;
  }
  if (has(loc, aliases)) return { ok: true, score: 20 };
  if (allowRemote && remoteIndia) return { ok: true, score: 12 };
  return { ok: false, score: 0 };
}
