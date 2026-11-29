import fs from "node:fs";
import path from "node:path";

/**
 * Offline link check over the static export (out/). Every internal href, src
 * and srcset target must exist as a file, and a #fragment must name an id in
 * the target page. External links are not fetched here: the scheduled
 * workflow checks those with lychee.
 *
 *   npm run check:links [-- --dir out]
 */
const dirFlag = process.argv.indexOf("--dir");
const root = path.resolve(process.cwd(), dirFlag > 0 ? (process.argv[dirFlag + 1] ?? "out") : "out");
if (!fs.existsSync(root)) {
  console.error(`check-links: ${root} does not exist. Run \`npm run build\` first.`);
  process.exit(1);
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith(".html")) out.push(full);
  }
  return out;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

const idCache = new Map<string, Set<string>>();
function idsOf(file: string): Set<string> {
  let ids = idCache.get(file);
  if (!ids) {
    ids = new Set();
    const html = fs.readFileSync(file, "utf8");
    for (const m of html.matchAll(/\sid=(?:"([^"]*)"|'([^']*)')/g)) ids.add(decode(m[1] ?? m[2] ?? ""));
    idCache.set(file, ids);
  }
  return ids;
}

/** Maps a site path to the file the static host would serve, or undefined. */
function resolveFile(pathname: string): string | undefined {
  const clean = decodeURIComponent(pathname).replace(/^\/+/, "");
  const base = path.join(root, clean);
  if (!base.startsWith(root)) return undefined;
  const candidates = clean === "" || clean.endsWith("/") ? [path.join(base, "index.html")] : [base, `${base}.html`, path.join(base, "index.html")];
  return candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
}

const SKIP = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#$)/i;
const problems: string[] = [];
let checked = 0;

for (const page of walk(root)) {
  const rel = path.relative(root, page).split(path.sep).join("/");
  if (rel.startsWith("pagefind/")) continue;
  const pageUrl = "/" + rel.replace(/index\.html$/, "");
  const html = fs.readFileSync(page, "utf8").replace(/<script[\s\S]*?<\/script>/g, "");
  const targets: string[] = [];
  for (const m of html.matchAll(/\s(?:href|src|poster)=(?:"([^"]*)"|'([^']*)')/g)) targets.push(decode(m[1] ?? m[2] ?? ""));
  for (const m of html.matchAll(/\ssrcset=(?:"([^"]*)"|'([^']*)')/g)) {
    for (const part of decode(m[1] ?? m[2] ?? "").split(",")) targets.push(part.trim().split(/\s+/)[0] ?? "");
  }
  for (const raw of targets) {
    if (!raw || SKIP.test(raw)) continue;
    checked++;
    const url = new URL(raw, `http://site.invalid${pageUrl}`);
    const file = resolveFile(url.pathname);
    if (!file) {
      problems.push(`${pageUrl}  ->  ${raw}  (no such file)`);
      continue;
    }
    if (url.hash.length > 1 && file.endsWith(".html")) {
      const id = decodeURIComponent(url.hash.slice(1));
      if (!idsOf(file).has(id)) problems.push(`${pageUrl}  ->  ${raw}  (no element with id "${id}")`);
    }
  }
}

if (problems.length) {
  console.error(`check-links: ${problems.length} broken internal link${problems.length === 1 ? "" : "s"} (${checked} checked)`);
  for (const p of [...new Set(problems)].slice(0, 200)) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`check-links: ${checked} internal links checked, none broken`);
