import fs from "node:fs";
import path from "node:path";

/**
 * Id guard. Fails on a literal of 9 or more digits, or on `rbxassetid://`, in
 * the course's content and site code. Real Roblox ids (universes, places,
 * assets, groups, users) belong in the game's own ignored Ids.local file and
 * never in a lesson, a log or a script; a 9-digit number is what one looks like.
 *
 * What is not flagged:
 *   - the digit alphabet 0123456789 (the pass-code alphabet);
 *   - digits inside a URL, except a URL that names a Roblox object by id
 *     (store/asset, library, catalog, games, users, groups, communities,
 *     bundles, badges, game-pass): help-centre article numbers are not project ids.
 * Everything else that is meant goes in scripts/check-ids.allow.json with a reason:
 * hashing constants, the fake ids a lesson teaches with, and evidence logs.
 *
 * Usage: tsx scripts/check-ids.ts
 */
const REPO = path.resolve(process.cwd(), "..");
const ROOTS = ["content", "site/src", "site/scripts"];
const EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".mjs", ".js", ".json", ".mdx", ".md", ".css", ".log", ".txt", ".luau", ".lua", ".toml", ".yml", ".yaml", ".vtt", ".xml", ".rbxmx"]);
const SKIP_DIRS = new Set(["node_modules", ".next", "out", ".git"]);
const ALLOWLIST_FILE = "site/scripts/check-ids.allow.json";
const MAX_BYTES = 2_000_000;

const NUMBER = /(?<![\d.])-?\d{9,}(?![\d.])/g;
const ASSET_URI = /rbxassetid:\/\//g;
const URL_TOKEN = /https?:\/\/[^\s"'`)\]>]+/g;
const ID_BEARING_URL = /\/(store\/asset|library|catalog|games|users|groups|communities|bundles|badges|game-pass|asset)\/?(?:[A-Za-z0-9-]*\/)?\d/;
const DIGIT_ALPHABET = "0123456789";

interface Allow {
  /** Repo-relative path, or "dir/**" for everything under it. */
  file: string;
  /** The exact tokens allowed in that file. Omit to allow the whole file. */
  text?: string[];
  reason: string;
}

const allow: Allow[] = (JSON.parse(fs.readFileSync(path.join(REPO, ALLOWLIST_FILE), "utf8")) as { allow: Allow[] }).allow;
for (const a of allow) {
  if (!a.reason?.trim()) {
    console.error(`${ALLOWLIST_FILE}: the entry for "${a.file}" has no reason.`);
    process.exit(2);
  }
}
const used = new Set<string>();

function allowed(file: string, token: string): boolean {
  for (const [i, a] of allow.entries()) {
    const inScope = a.file.endsWith("/**") ? file.startsWith(a.file.slice(0, -2)) : a.file === file;
    if (!inScope) continue;
    if (!a.text) {
      used.add(`${i}`);
      return true;
    }
    const hit = a.text.findIndex((t) => token === t);
    if (hit >= 0) {
      used.add(`${i}:${hit}`);
      return true;
    }
  }
  return false;
}

interface Hit {
  file: string;
  line: number;
  message: string;
}
const hits: Hit[] = [];
let scanned = 0;

function scan(file: string, text: string) {
  scanned++;
  const lines = text.split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    const urls = [...line.matchAll(URL_TOKEN)].map((m) => ({ start: m.index!, end: m.index! + m[0].length, text: m[0] }));
    for (const m of line.matchAll(NUMBER)) {
      const token = m[0];
      if (token.replace("-", "") === DIGIT_ALPHABET) continue;
      const at = m.index!;
      const url = urls.find((u) => at >= u.start && at < u.end);
      if (url && !ID_BEARING_URL.test(url.text)) continue;
      if (allowed(file, token)) continue;
      hits.push({ file, line: i + 1, message: `${token.replace("-", "").length}-digit literal ${token}${url ? " in a URL that names a Roblox object by id" : ""}` });
    }
    for (const m of line.matchAll(ASSET_URI)) {
      if (allowed(file, m[0])) continue;
      hits.push({ file, line: i + 1, message: "rbxassetid:// (asset ids live in the game's Ids files, not here)" });
    }
  }
}

function walk(dir: string) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) walk(full);
      continue;
    }
    const rel = path.relative(REPO, full).split(path.sep).join("/");
    if (rel === ALLOWLIST_FILE || rel === "site/scripts/check-ids.ts") continue;
    if (!EXTENSIONS.has(path.extname(e.name).toLowerCase())) continue;
    if (fs.statSync(full).size > MAX_BYTES) continue;
    scan(rel, fs.readFileSync(full, "utf8"));
  }
}

for (const root of ROOTS) if (fs.existsSync(path.join(REPO, root))) walk(path.join(REPO, root));

// An allowlist entry that matches nothing is out of date: say so, without failing.
for (const [i, a] of allow.entries()) {
  const stale = a.text ? a.text.filter((_, j) => !used.has(`${i}:${j}`)) : used.has(`${i}`) ? [] : ["(whole file)"];
  if (stale.length) console.log(`warning: ${ALLOWLIST_FILE}: "${a.file}" allows ${stale.join(", ")}, which no longer appears; remove it.`);
}

for (const h of hits) console.error(`${h.file}:${h.line}  [ids]  ${h.message}`);
console.log(`ids: ${scanned} files scanned, ${hits.length} problem${hits.length === 1 ? "" : "s"}${hits.length ? ". Fix it, or add it to the allowlist with a reason if it is a hashing constant or a documented placeholder." : ""}`);
process.exit(hits.length ? 1 : 0);
