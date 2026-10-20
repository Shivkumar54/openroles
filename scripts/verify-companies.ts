/**
 * Checks every company in lib/companies.ts against the live job boards and prints
 * which board each one is on, how many jobs it has, and which slugs don't resolve.
 *
 *   npm run verify-companies
 *
 * Then edit lib/companies.ts: pin `ats` for the ones found (faster cold starts) and fix or delete the rest.
 */
import { COMPANIES } from "../lib/companies";
import { fetchCompanyJobs, resolvedBoard } from "../lib/sources/boards";

async function main() {
  const rows: { name: string; slug: string; board: string; jobs: number | string }[] = [];
  let i = 0;
  await Promise.all(
    COMPANIES.map(async (c) => {
      try {
        const jobs = await fetchCompanyJobs(c, "Engineer", () => true);
        const board = c.ats === "auto" ? resolvedBoard(c.slug) ?? "—" : c.ats;
        rows.push({ name: c.name, slug: c.slug, board: jobs ? String(board) : "NOT FOUND", jobs: jobs ? jobs.length : "" });
      } catch (e) {
        rows.push({ name: c.name, slug: c.slug, board: "ERROR", jobs: e instanceof Error ? e.message : String(e) });
      }
      process.stderr.write(`\rchecked ${++i}/${COMPANIES.length}`);
    }),
  );
  process.stderr.write("\n");
  rows.sort((a, b) => (a.board === "NOT FOUND" ? 1 : 0) - (b.board === "NOT FOUND" ? 1 : 0) || a.name.localeCompare(b.name));
  console.table(rows);
  const found = rows.filter((r) => !["NOT FOUND", "ERROR"].includes(r.board));
  console.log(`\n${found.length} of ${rows.length} companies resolved.`);
  console.log("\nPinned entries you can paste into lib/companies.ts:\n");
  for (const r of found) console.log(`  { name: ${JSON.stringify(r.name)}, ats: "${r.board}", slug: ${JSON.stringify(r.slug)} },`);
}

main();
