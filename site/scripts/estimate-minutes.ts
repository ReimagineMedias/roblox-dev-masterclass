import fs from "node:fs";
import path from "node:path";
import { estimateLesson } from "../src/lib/content/estimate";
import { getLessonMetas, tolerateBrokenLessons } from "../src/lib/content/lessons";

/**
 * Computes each lesson's minutes from what is in it (the rule is documented in
 * src/lib/content/estimate.ts) and, with --write, rewrites ONLY the `minutes:`
 * line of its frontmatter. Prints a before and after table either way.
 *
 * Usage: tsx scripts/estimate-minutes.ts [--write] [--all] [--modules=m4-gameplay,m5-ui-audio] [lesson.mdx ...]
 *   default   every module except m-1-before-you-start (its lessons are edited by hand until it is done)
 *   --all     include m-1-before-you-start
 *   --modules limit to the listed module ids
 *   paths     limit to the listed lesson files
 */
tolerateBrokenLessons();
const args = process.argv.slice(2);
const write = args.includes("--write");
const all = args.includes("--all");
const moduleArg = args.find((a) => a.startsWith("--modules="))?.slice("--modules=".length).split(",");
const fileArgs = args.filter((a) => !a.startsWith("--")).map((a) => path.resolve(process.cwd(), a));
const SKIPPED_BY_DEFAULT = "m-1-before-you-start";

const FRONTMATTER = /^(---\r?\n)([\s\S]*?)(\r?\n---)/;
const MINUTES_LINE = /^(minutes:[ \t]*)(\d+)([ \t]*)$/m;

interface Row {
  ref: string;
  before: number;
  after: number;
  words: number;
  asks: number;
  runs: number;
  sims: number;
  dos: number;
  clipMin: number;
  challenges: string;
  note: string;
}

const rows: Row[] = [];
const failures: string[] = [];

for (const meta of getLessonMetas()) {
  if (moduleArg ? !moduleArg.includes(meta.moduleId) : !all && meta.moduleId === SKIPPED_BY_DEFAULT) continue;
  if (fileArgs.length && !fileArgs.includes(path.resolve(meta.file))) continue;
  const source = fs.readFileSync(meta.file, "utf8");
  const est = estimateLesson(source, meta.moduleId);
  const before = meta.frontmatter.minutes;
  let note = "";
  if (write && est.minutes !== before) {
    const m = FRONTMATTER.exec(source);
    if (!m || !MINUTES_LINE.test(m[2]!)) {
      failures.push(`${meta.ref}: no "minutes:" line in the frontmatter`);
      continue;
    }
    const block = m[2]!.replace(MINUTES_LINE, (_all, key: string, _n, tail: string) => `${key}${est.minutes}${tail}`);
    fs.writeFileSync(meta.file, source.slice(0, m[1]!.length) + block + source.slice(m[1]!.length + m[2]!.length));
    note = "written";
  }
  const t = est.tally;
  rows.push({
    ref: meta.ref,
    before,
    after: est.minutes,
    words: t.words,
    asks: t.asks,
    runs: t.runs,
    sims: t.sims,
    dos: t.dos,
    clipMin: Math.round(t.clipSeconds / 60),
    challenges: t.challenges.join("/"),
    note,
  });
}

const pad = (s: string | number, n: number) => String(s).padStart(n);
console.log(`${"lesson".padEnd(52)} ${pad("before", 6)} ${pad("after", 6)} ${pad("words", 6)} ${pad("asks", 4)} ${pad("runs", 4)} ${pad("sims", 4)} ${pad("dos", 3)} ${pad("clip", 4)} ${pad("ch1/2/3", 7)}`);
for (const r of rows) {
  const flag = r.before === r.after ? " " : r.after > r.before ? "+" : "-";
  console.log(
    `${r.ref.padEnd(52)} ${pad(r.before, 6)} ${pad(r.after, 6)}${flag}${pad(r.words, 6)} ${pad(r.asks, 4)} ${pad(r.runs, 4)} ${pad(r.sims, 4)} ${pad(r.dos, 3)} ${pad(r.clipMin, 4)} ${pad(r.challenges, 7)}`,
  );
}

const byModule = new Map<string, { before: number; after: number }>();
for (const r of rows) {
  const id = r.ref.split("/")[0]!;
  const sum = byModule.get(id) ?? { before: 0, after: 0 };
  sum.before += r.before;
  sum.after += r.after;
  byModule.set(id, sum);
}
console.log("");
for (const [id, s] of byModule) console.log(`${id.padEnd(30)} ${pad(s.before, 5)} -> ${pad(s.after, 5)} min  (${(s.after / 60).toFixed(1)} h)`);
const changed = rows.filter((r) => r.before !== r.after).length;
console.log(`\n${rows.length} lessons, ${changed} ${write ? "rewritten" : "would change (run with --write)"}, ${rows.length - changed} already right.`);
for (const f of failures) console.error(f);
process.exit(failures.length ? 1 : 0);
