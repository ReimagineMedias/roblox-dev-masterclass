import { mergeSiteData } from "../src/lib/content/fragments";

/**
 * Build step: folds content/data/fragments/*.json into the shared data and
 * fails on a fragment that breaks its schema or an id defined twice. The site
 * merges the same way when it loads data (src/lib/content/fragments.ts), so
 * this step only reports; it writes nothing.
 *
 * Usage: tsx scripts/merge-data.ts [--quiet]
 */
const report = mergeSiteData();
const quiet = process.argv.includes("--quiet");

if (!quiet) {
  console.log(`data: ${report.fragmentFiles.length} fragment${report.fragmentFiles.length === 1 ? "" : "s"} in content/data/fragments`);
  for (const [key, c] of Object.entries(report.counts)) {
    console.log(`  ${key.padEnd(11)} ${String(c.main).padStart(3)} main + ${String(c.fragments).padStart(3)} from fragments`);
  }
}
for (const w of report.warnings) console.log(`warning: ${w}`);
if (report.errors.length) {
  for (const e of report.errors) console.error(`- ${e}`);
  console.error(`\ndata: ${report.errors.length} problem${report.errors.length === 1 ? "" : "s"}; fix them before building.`);
  process.exit(1);
}
console.log(`data: merged, no conflicting ids${report.warnings.length ? ` (${report.warnings.length} identical duplicate${report.warnings.length === 1 ? "" : "s"} to clean up)` : ""}`);
