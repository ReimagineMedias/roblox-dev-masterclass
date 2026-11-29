import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Post-build step: indexes the static export with Pagefind and writes the
 * search bundle to out/pagefind/. Runs offline and reads only out/.
 *
 * Only elements inside <main data-pagefind-body> are indexed (see layout.tsx).
 * The manual view repeats the lesson text, pending lessons are noindex, and
 * 404.html is not a page, so those carry data-pagefind-ignore or are skipped
 * by the glob below.
 */
const out = path.join(process.cwd(), "out");
if (!fs.existsSync(path.join(out, "index.html"))) {
  console.error("build-search: out/index.html is missing. Run `next build` first.");
  process.exit(1);
}

// A bundle from an earlier run holds HTML of its own; start clean so it is not indexed.
fs.rmSync(path.join(out, "pagefind"), { recursive: true, force: true });

const bin = path.join(process.cwd(), "node_modules", "pagefind", "lib", "runner", "bin.cjs");
const args = [bin, "--site", out, "--force-language", "en", "--glob", "{index,*/**/index}.html", "--exclude-selectors", ".breadcrumb", "--quiet"];
const run = spawnSync(process.execPath, args, { stdio: "inherit" });
if (run.status !== 0) {
  console.error("build-search: pagefind failed.");
  process.exit(run.status ?? 1);
}

const bundle = path.join(out, "pagefind", "pagefind.js");
if (!fs.existsSync(bundle)) {
  console.error("build-search: pagefind finished but out/pagefind/pagefind.js is missing.");
  process.exit(1);
}
const entries = fs.readdirSync(path.join(out, "pagefind", "fragment")).length;
console.log(`build-search: indexed ${entries} pages into out/pagefind/`);
