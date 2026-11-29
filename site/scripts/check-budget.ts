import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

/**
 * Performance budget over the static export (out/). Sizes are Brotli bytes,
 * which is what Vercel serves. Run after `npm run build`:
 *
 *   npm run check:budget [-- --dir out]
 *
 * Fails when a page's first load is over budget. Large media only warns:
 * lessons load images and video on demand, and some captures are waiting to be
 * recompressed. Search (Pagefind) and the Luau runner (wasm) load only when a
 * reader opens the dialog or presses Run, so they are not part of first load.
 */
const KB = 1024;
const BUDGET = {
  /** Scripts a page references in its HTML (framework, shared chunks, page chunks). */
  jsBytes: 230 * KB,
  /** Stylesheets a page references. */
  cssBytes: 30 * KB,
  /** The HTML document itself. Lessons carry every step for crawlers and no-JS readers. */
  htmlBytes: 90 * KB,
  /** Largest single file anywhere in the export. */
  fileBytes: 25 * 1024 * KB,
};
const WARN = { imageBytes: 1.5 * 1024 * KB, videoBytes: 15 * 1024 * KB };

const dirFlag = process.argv.indexOf("--dir");
const root = path.resolve(process.cwd(), dirFlag > 0 ? (process.argv[dirFlag + 1] ?? "out") : "out");
if (!fs.existsSync(root)) {
  console.error(`check-budget: ${root} does not exist. Run \`npm run build\` first.`);
  process.exit(1);
}

const brotli = (data: Buffer) => zlib.brotliCompressSync(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }).length;
const cache = new Map<string, number>();
function assetSize(url: string): number {
  const file = path.join(root, decodeURIComponent(url.split("?")[0] ?? "").replace(/^\//, ""));
  let size = cache.get(file);
  if (size === undefined) {
    size = fs.existsSync(file) ? brotli(fs.readFileSync(file)) : 0;
    cache.set(file, size);
  }
  return size;
}

interface Walked {
  pages: string[];
  files: { rel: string; bytes: number }[];
}
function walk(dir: string, acc: Walked = { pages: [], files: [] }): Walked {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else {
      const rel = path.relative(root, full).split(path.sep).join("/");
      acc.files.push({ rel, bytes: fs.statSync(full).size });
      if (entry.name === "index.html" && !rel.startsWith("pagefind/")) acc.pages.push(rel);
    }
  }
  return acc;
}

const { pages, files } = walk(root);
const worst = { js: { bytes: 0, page: "" }, css: { bytes: 0, page: "" }, html: { bytes: 0, page: "" } };
for (const page of pages) {
  const raw = fs.readFileSync(path.join(root, page));
  const html = raw.toString("utf8");
  const scripts = [...new Set([...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1] ?? ""))];
  const styles = [...new Set([...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1] ?? ""))];
  const js = scripts.reduce((n, u) => n + assetSize(u), 0);
  const css = styles.reduce((n, u) => n + assetSize(u), 0);
  const doc = brotli(raw);
  if (js > worst.js.bytes) worst.js = { bytes: js, page };
  if (css > worst.css.bytes) worst.css = { bytes: css, page };
  if (doc > worst.html.bytes) worst.html = { bytes: doc, page };
}

const kb = (n: number) => `${(n / KB).toFixed(0)} KB`;
const failures: string[] = [];
const rows: [string, number, number, string][] = [
  ["JavaScript per page", worst.js.bytes, BUDGET.jsBytes, worst.js.page],
  ["CSS per page", worst.css.bytes, BUDGET.cssBytes, worst.css.page],
  ["HTML per page", worst.html.bytes, BUDGET.htmlBytes, worst.html.page],
];
console.log(`check-budget: ${pages.length} pages, Brotli sizes, worst page for each`);
for (const [name, bytes, limit, page] of rows) {
  const over = bytes > limit;
  console.log(`  ${over ? "FAIL" : "ok  "} ${name.padEnd(22)} ${kb(bytes).padStart(7)} of ${kb(limit)}  (${page})`);
  if (over) failures.push(`${name}: ${kb(bytes)} is over ${kb(limit)} on ${page}`);
}

const heavy = files.filter((f) => f.bytes > BUDGET.fileBytes);
for (const f of heavy) failures.push(`file over ${kb(BUDGET.fileBytes)}: ${f.rel} (${kb(f.bytes)})`);
const warnImages = files.filter((f) => /\.(png|jpe?g|webp|gif)$/i.test(f.rel) && f.bytes > WARN.imageBytes);
const warnVideos = files.filter((f) => /\.(mp4|webm|mov)$/i.test(f.rel) && f.bytes > WARN.videoBytes);
const warned = [...warnImages, ...warnVideos].sort((a, b) => b.bytes - a.bytes);
for (const f of warned.slice(0, 8)) console.warn(`  warn ${f.rel} is ${kb(f.bytes)}; recompress before it ships`);
if (warned.length > 8) console.warn(`  warn and ${warned.length - 8} more large media files`);

if (failures.length) {
  console.error(`check-budget: ${failures.length} over budget`);
  for (const f of failures) console.error(`  ${f}`);
  process.exit(1);
}
console.log(`check-budget: within budget (${warnImages.length} large images and ${warnVideos.length} large videos warned)`);
