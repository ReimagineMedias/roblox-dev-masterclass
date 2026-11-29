import fs from "node:fs";
import path from "node:path";
import { analyzeLesson, OUT_OF_RHYTHM, type BlockRef, type LessonAnalysis, type Props } from "../src/lib/content/analyze";
import { getAnalogies, getCitations, getGlossary, getMilestone, getModules, getQuizReview } from "../src/lib/content/data";
import { defaultBuildFrom } from "../src/lib/content/milestones";
import { mergeSiteData } from "../src/lib/content/fragments";
import { estimateLesson } from "../src/lib/content/estimate";
import { route, SIDES } from "../src/lib/diagram";
import { OS_LIST } from "../src/lib/os-names";
import { hotspotListSchema } from "../src/lib/schema";
import { entriesForToc, frontmatterNeedsQuotes, getCourse, getEntry, getLessonMetas, readExcerpt, readFrontmatter, readRepoFile, tolerateBrokenLessons } from "../src/lib/content/lessons";
import { LESSON_ROOT, mediaPath, REPO_ROOT } from "../src/lib/content/paths";
import { parseAsk } from "../src/lib/ask";
import { isSimName } from "../src/sims/names";
import { duplicateOrders, recapNextIssues, type OrderEntry, type RecapLink } from "./lint-course-order";

/**
 * Content linter. Fails on:
 * - frontmatter that does not match the schema, or a module/folder mismatch
 * - rhythm rules 1, 2, 3 and 5 (docs/V2_CREATIVE_DIRECTION.md, section 4)
 * - unknown blocks, dangling Term, XRef, Cite, Analogy and review ids
 * - missing media files and Source/Evidence anchors that no longer exist
 * - lesson files that are not in the curriculum (content/data/course.json)
 * - broken data fragments (content/data/fragments/*.json) and duplicate ids
 *
 * Usage: tsx scripts/lint-content.ts [--quiet] [lesson.mdx ...]
 * With lesson paths (npm run lint:lesson -- <path>), only those lessons are
 * linted, and only data problems that involve their fragments are shown.
 */

const KNOWN = new Set([
  "Step", "Concept", "Analogy", "Shot", "Clip", "Ask", "Run", "Sim", "BuildAlong", "Do",
  "Checkpoint", "Challenge", "Recap", "Reference", "Alternatives",
  "Term", "Cite", "XRef", "Source", "Evidence", "Pro", "Deeper", "Narration", "Platforms", "Platform", "Diagram", "Node", "Edge", "Label",
]);
const INLINE = new Set(["Term", "Cite", "XRef"]);
/** Rule 2: a step "ends in an action" when its last block is one of these. BuildAlong ends in Do. */
const ACTIONS = new Set(["Ask", "Run", "Sim", "Do", "BuildAlong"]);
const ARTEFACTS = new Set(["Shot", "Clip", "Evidence", "Source"]);
const HANDS_ON = new Set(["Run", "Sim", "BuildAlong", "Do", "Challenge"]);
const MAX_PROSE_WORDS = 250;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

interface Problem {
  file: string;
  line: number;
  rule: string;
  message: string;
}

const problems: Problem[] = [];
/** Missing captures the writer declared in content/media-requests/: listed, but they do not fail the run. */
const pending: Problem[] = [];
/**
 * Advice that never fails the run: long lessons, minutes that drifted from the
 * estimate, steps outside 1 to 3 minutes, two lessons in a module sharing an
 * order, a recap next that is not the lesson after it.
 */
const warnings: Problem[] = [];
// Lessons with broken frontmatter are reported per file below, not thrown.
tolerateBrokenLessons();
const args = process.argv.slice(2);
const quiet = args.includes("--quiet");
/** Release mode: a declared but missing capture fails like any other missing media. */
const strictMedia = args.includes("--strict-media");
/** Lesson files named on the command line; empty means every lesson. */
const only = args
  .filter((a) => !a.startsWith("--"))
  .map((a) => {
    const fromCwd = path.resolve(process.cwd(), a);
    return fs.existsSync(fromCwd) ? fromCwd : path.resolve(REPO_ROOT, a);
  });
if (args.includes("--lesson") && !only.length) {
  console.error("Usage: npm run lint:lesson -- content/en/<module>/<lesson>.mdx [more.mdx ...]");
  process.exit(2);
}
for (const file of only) {
  if (!fs.existsSync(file) || !file.endsWith(".mdx")) {
    console.error(`No lesson file at ${file}. Pass a path to a content/en/<module>/<lesson>.mdx file.`);
    process.exit(2);
  }
}

/** Data problems (fragments, duplicates). Ids cannot be checked against data that failed to merge. */
const merge = mergeSiteData();
const dataOk = merge.errors.length === 0;

/** Files the writers listed as captures still to be made (content/media-requests/<lesson>.json, field "file"). */
const declaredMedia = new Set<string>();
const requestsDir = path.join(REPO_ROOT, "content", "media-requests");
for (const name of fs.existsSync(requestsDir) ? fs.readdirSync(requestsDir).filter((n) => n.endsWith(".json")) : []) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(requestsDir, name), "utf8")) as unknown;
    const items = Array.isArray(data) ? data : [];
    for (const it of items) {
      const f = (it as { file?: unknown }).file;
      if (typeof f === "string") declaredMedia.add(path.resolve(REPO_ROOT, f));
    }
  } catch (error) {
    problems.push({ file: `content/media-requests/${name}`, line: 1, rule: "data", message: `not valid JSON: ${(error as Error).message}` });
  }
}

function warn(file: string, line: number, rule: string, message: string) {
  warnings.push({ file: path.relative(REPO_ROOT, file).replace(/\\/g, "/"), line, rule, message });
}

/** 1-based line of a frontmatter key. */
function frontmatterLine(source: string, key: string): number {
  const at = source.split(/\r?\n/).findIndex((l) => l.startsWith(`${key}:`));
  return at < 0 ? 1 : at + 1;
}

function report(file: string, line: number, rule: string, message: string) {
  problems.push({ file: path.relative(REPO_ROOT, file).replace(/\\/g, "/"), line, rule, message });
}

const str = (p: Props, key: string): string | undefined => (typeof p[key] === "string" ? (p[key] as string) : undefined);

function lintLesson(file: string, moduleId: string, analysis: LessonAnalysis, lessonMilestone?: string) {
  const glossary = new Set(dataOk ? getGlossary().map((t) => t.id) : []);
  const analogies = new Set(dataOk ? getAnalogies().map((a) => a.id) : []);
  const citations = new Set(dataOk ? getCitations().map((c) => c.id) : []);
  const lessons = getLessonMetas();
  const idsKnown = (set: Set<string>, id: string) => !dataOk || set.has(id);
  const all: BlockRef[] = [...analysis.blocks, ...analysis.inline];

  for (const s of analysis.stray) report(file, s.line, "structure", `${s.kind} outside a <Step>. Every block and paragraph belongs to a step.`);
  if (!analysis.steps.length) report(file, 1, "structure", "The lesson has no <Step> blocks.");

  // Unique, slug-shaped step ids.
  const seen = new Set<string>();
  for (const s of analysis.steps) {
    if (!SLUG.test(s.id)) report(file, s.line, "ids", `Step id "${s.id}" must be lowercase-kebab-case.`);
    if (seen.has(s.id)) report(file, s.line, "ids", `Duplicate step id "${s.id}".`);
    if (!s.title) report(file, s.line, "ids", `Step "${s.id}" has no title.`);
    seen.add(s.id);
  }

  // Rule 1: prose between two non-prose blocks.
  for (const s of analysis.steps) {
    let run = 0;
    let start = s.line;
    for (const item of s.sequence) {
      if (item.kind === "prose") {
        if (run === 0) start = item.line;
        run += item.words;
        if (run > MAX_PROSE_WORDS) {
          report(file, start, "rhythm-1", `Step "${s.id}": ${run}+ words of prose without a block (limit ${MAX_PROSE_WORDS}).`);
          run = -Infinity;
        }
      } else {
        run = 0;
      }
    }
  }

  // Rule 2: at least three in four steps end in an action.
  const ending = analysis.steps.map((s) => {
    const last = [...s.sequence].reverse().find((x) => x.kind !== "prose" || x.words > 0);
    return { step: s, ok: Boolean(last && last.kind === "block" && ACTIONS.has(last.name)) };
  });
  const acting = ending.filter((e) => e.ok).length;
  if (analysis.steps.length && acting / analysis.steps.length < 0.75) {
    const missing = ending.filter((e) => !e.ok).map((e) => e.step.id).join(", ");
    report(file, 1, "rhythm-2", `${acting} of ${analysis.steps.length} steps end in an action (need 3 in 4). Not ending in one: ${missing}.`);
  }

  // Rule 3: the same block type never three times in a row (prose between does not break the run).
  const flat = analysis.blocks.filter((b) => !b.nested && b.name !== "Step" && !OUT_OF_RHYTHM.has(b.name));
  for (let i = 2; i < flat.length; i++) {
    const [a, b, c] = [flat[i - 2]!, flat[i - 1]!, flat[i]!];
    if (a.name === b.name && b.name === c.name) {
      report(file, c.line, "rhythm-3", `<${c.name}> appears three times in a row (lines ${a.line}, ${b.line}, ${c.line}).`);
    }
  }

  // Rule 5: an analogy with its breakdown, a real artefact, a hands-on block, a recap.
  const names = new Set(analysis.blocks.map((b) => b.name));
  if (!analysis.blocks.some((b) => b.name === "Analogy" && b.props.stage === "break")) {
    report(file, 1, "rhythm-5", 'No analogy breakdown: add <Analogy id="..." stage="break" />.');
  }
  if (![...ARTEFACTS].some((n) => names.has(n))) report(file, 1, "rhythm-5", "No real artefact: add a Shot, Clip, Source or Evidence.");
  if (![...HANDS_ON].some((n) => names.has(n))) report(file, 1, "rhythm-5", "No hands-on block: add a Run, Sim, BuildAlong or Challenge.");
  if (!names.has("Recap")) report(file, 1, "rhythm-5", "No <Recap>.");

  // Blocks must stand on their own lines; inline they skip the rhythm rules.
  for (const b of analysis.inline) {
    if (!INLINE.has(b.name)) report(file, b.line, "blocks", `<${b.name}> is used inside a paragraph. Put its opening and closing tags on their own lines.`);
  }

  // Block-level checks.
  const askIds = new Set<string>();
  for (const b of all) {
    const p = b.props;
    if (!KNOWN.has(b.name)) {
      report(file, b.line, "blocks", `Unknown component <${b.name}>.`);
      continue;
    }
    switch (b.name) {
      case "Term":
        if (!str(p, "id") || !idsKnown(glossary, str(p, "id")!)) report(file, b.line, "ids", `Term id "${String(p.id)}" is not in the glossary (glossary.json or a fragment).`);
        break;
      case "Cite":
        if (!str(p, "id") || !idsKnown(citations, str(p, "id")!)) report(file, b.line, "ids", `Cite id "${String(p.id)}" is not in the citations (citations.json or a fragment).`);
        break;
      case "Analogy":
        if (!str(p, "id") || !idsKnown(analogies, str(p, "id")!)) report(file, b.line, "ids", `Analogy id "${String(p.id)}" is not in the analogies (analogies.json or a fragment).`);
        if (!["introduce", "use", "break", "retire"].includes(String(p.stage))) report(file, b.line, "props", `Analogy stage "${String(p.stage)}" is not introduce, use, break or retire.`);
        break;
      case "Concept":
        if (p.analogy !== undefined && !idsKnown(analogies, String(p.analogy))) report(file, b.line, "ids", `Concept analogy "${String(p.analogy)}" is not in analogies.json.`);
        break;
      case "XRef": {
        const to = str(p, "to") ?? "";
        const ok = resolveXRef(to, analysis, lessons.map((l) => l.ref));
        if (!ok) report(file, b.line, "ids", `XRef "${to}" does not point at a step, figure or lesson.`);
        break;
      }
      case "Ask": {
        const id = str(p, "id") ?? "";
        if (!SLUG.test(id)) report(file, b.line, "ids", `Ask id "${id}" must be lowercase-kebab-case.`);
        if (askIds.has(id)) report(file, b.line, "ids", `Duplicate Ask id "${id}".`);
        askIds.add(id);
        try {
          parseAsk(id, String(p.kind), p.data);
        } catch (error) {
          report(file, b.line, "props", (error as Error).message);
        }
        break;
      }
      case "Shot":
        checkMedia(file, b, moduleId, ["src"]);
        if (typeof p.hotspots === "string") checkMedia(file, b, moduleId, ["hotspots"]);
        if (!str(p, "alt")) report(file, b.line, "props", "Shot needs alt text.");
        break;
      case "Clip":
        checkMedia(file, b, moduleId, ["poster", "transcript", "src"]);
        if (!str(p, "youtube") && !str(p, "src")) report(file, b.line, "props", "Clip needs youtube or src.");
        if (!str(p, "poster") || !str(p, "transcript")) report(file, b.line, "props", "Clip always needs a poster and a transcript.");
        break;
      case "Sim":
        if (!isSimName(String(p.name))) report(file, b.line, "props", `Sim "${String(p.name)}" is not in src/sims/names.ts.`);
        checkMedia(file, b, moduleId, ["poster"]);
        break;
      case "Source":
      case "Evidence":
        try {
          readExcerpt(String(p.file), String(p.start), String(p.end), str(p, "at"));
        } catch (error) {
          report(file, b.line, "anchors", (error as Error).message);
        }
        break;
      case "Run":
        if (p.file !== undefined) {
          try {
            readRepoFile(String(p.file), str(p, "at"));
          } catch (error) {
            report(file, b.line, "media", `Run file: ${(error as Error).message}`);
          }
        }
        if (p.prelude !== undefined) {
          try {
            readRepoFile(String(p.prelude), str(p, "at"));
          } catch (error) {
            report(file, b.line, "media", `Run prelude: ${(error as Error).message}`);
          }
        }
        if (p.code === undefined && p.file === undefined && !b.fences.some((f) => f.meta !== "tests")) report(file, b.line, "props", "Run needs code: a ```luau fence inside it, code={`...`} or file.");
        if (p.env !== undefined && p.env !== "luau" && p.env !== "roblox-lite") report(file, b.line, "props", `Run env "${String(p.env)}" is not luau or roblox-lite.`);
        if (p.exercise !== undefined && typeof p.exercise !== "boolean") report(file, b.line, "props", "Run exercise must be a boolean.");
        if (!str(p, "id")) report(file, b.line, "props", "Run needs an id (progress and XP are keyed by it).");
        break;
      case "BuildAlong": {
        // from may be left out: the lesson's frontmatter milestone, else the tag before `to`.
        // pending={true} says "a planned milestone": required while any tag is planned, forbidden once all exist.
        const from = str(p, "from") ?? defaultBuildFrom(lessonMilestone, str(p, "to"));
        if (from === undefined) report(file, b.line, "props", "BuildAlong has no from, and there is nothing to default to: add a milestone: line to the lesson's frontmatter, or a to whose previous tag exists.");
        let anyPlanned = false;
        let allKnown = true;
        for (const [key, tag] of [["from", from], ["to", str(p, "to")]] as const) {
          if (tag === undefined) continue;
          const m = getMilestone(tag);
          if (!m) {
            allKnown = false;
            report(file, b.line, "ids", `BuildAlong ${key}="${tag}" is not a milestone in milestones.json${key === "from" && str(p, "from") === undefined ? " (taken from the lesson's frontmatter or the tag before to)" : ""}.`);
          } else if (m.status === "planned") {
            anyPlanned = true;
            if (p.pending !== true) report(file, b.line, "props", `BuildAlong ${key}="${tag}" is a planned milestone with no tag yet; add pending={true}.`);
          }
        }
        if (p.pending === true && allKnown && !anyPlanned && from !== undefined) {
          report(file, b.line, "props", `BuildAlong has pending={true} but ${[from, str(p, "to")].filter(Boolean).join(" and ")} ${str(p, "to") ? "are" : "is"} tagged in the game repo; remove pending.`);
        }
        break;
      }
      case "Platform":
        if (!OS_LIST.includes(String(p.os) as never)) report(file, b.line, "props", `Platform os="${String(p.os)}" is not one of ${OS_LIST.join(", ")}.`);
        if (b.parent?.name !== "Platforms") report(file, b.line, "blocks", "<Platform> belongs inside <Platforms>.");
        break;
      case "Platforms": {
        const panes = analysis.blocks.filter((x) => x.name === "Platform" && x.parent?.name === "Platforms" && x.parent.line === b.line);
        const oses = panes.map((x) => String(x.props.os));
        if (panes.length < 2) report(file, b.line, "blocks", "<Platforms> needs at least two <Platform os=\"...\"> panes; for one system, write the steps plainly.");
        if (new Set(oses).size !== oses.length) report(file, b.line, "blocks", `<Platforms> has two panes for the same system (${oses.join(", ")}).`);
        break;
      }
      case "Diagram": {
        const num = (key: string) => (typeof p[key] === "number" ? (p[key] as number) : NaN);
        if (!SLUG.test(str(p, "id") ?? "")) report(file, b.line, "props", "Diagram needs an id in lowercase-kebab-case (figure numbers and XRef use it).");
        if (!str(p, "title")) report(file, b.line, "props", "Diagram needs a title (its accessible name).");
        if ((str(p, "desc") ?? "").length < 20) report(file, b.line, "props", "Diagram needs a desc of at least 20 characters: say what the picture shows, for a reader who cannot see it.");
        if (!(num("width") > 0) || !(num("height") > 0)) report(file, b.line, "props", "Diagram needs numeric width and height (its drawing units).");
        else if (num("width") > 560) report(file, b.line, "props", `Diagram width ${num("width")} is over 560; text shrinks too far on a phone. Keep it at 480 or less.`);
        const inside = analysis.blocks.filter((x) => x.parent?.name === "Diagram" && x.parent.line === b.line);
        const nodes = inside.filter((x) => x.name === "Node");
        const boxes = new Map<string, { x: number; y: number; w: number; h: number }>();
        for (const nd of nodes) {
          const id = str(nd.props, "id") ?? "";
          if (!SLUG.test(id)) report(file, nd.line, "ids", `Node id "${id}" must be lowercase-kebab-case.`);
          if (boxes.has(id)) report(file, nd.line, "ids", `Duplicate Node id "${id}" in this Diagram.`);
          const box = { x: Number(nd.props.x), y: Number(nd.props.y), w: Number(nd.props.w), h: Number(nd.props.h) };
          if ([box.x, box.y, box.w, box.h].some((v) => !Number.isFinite(v)) || box.w <= 0 || box.h <= 0) report(file, nd.line, "props", `Node "${id}" needs numeric x, y, w and h (w and h above 0).`);
          else if (box.x < 0 || box.y < 0 || box.x + box.w > num("width") || box.y + box.h > num("height")) report(file, nd.line, "props", `Node "${id}" sticks out of the ${num("width")} by ${num("height")} drawing.`);
          if (!str(nd.props, "label")) report(file, nd.line, "props", `Node "${id}" needs a label.`);
          if (nd.props.side !== undefined && !SIDES.includes(String(nd.props.side) as never)) report(file, nd.line, "props", `Node side "${String(nd.props.side)}" is not one of ${SIDES.join(", ")}.`);
          boxes.set(id, box);
        }
        for (const e of inside.filter((x) => x.name === "Edge")) {
          const from = boxes.get(str(e.props, "from") ?? "");
          const to = boxes.get(str(e.props, "to") ?? "");
          if (!from || !to) report(file, e.line, "ids", `Edge ${String(e.props.from)} to ${String(e.props.to)}: both must be Node ids in this Diagram.`);
          else if (!route(from, to)) report(file, e.line, "props", `Edge ${String(e.props.from)} to ${String(e.props.to)} cannot be routed: the boxes overlap, or the gap between them is smaller than their offset (a 45 degree turn needs gap >= offset).`);
        }
        for (const l of inside.filter((x) => x.name === "Label")) {
          if (!str(l.props, "text") || typeof l.props.x !== "number" || typeof l.props.y !== "number") report(file, l.line, "props", "Label needs text and numeric x and y.");
        }
        break;
      }
      case "Node":
      case "Edge":
      case "Label":
        if (b.parent?.name !== "Diagram") report(file, b.line, "blocks", `<${b.name}> belongs inside <Diagram>.`);
        break;
      case "Narration":
        if (analysis.blocks.filter((x) => x.name === "Narration").length > 1 && analysis.blocks.find((x) => x.name === "Narration") === b) {
          report(file, b.line, "blocks", "More than one <Narration>; a lesson has one narration track.");
        }
        break;
      case "Challenge":
        if (![1, 2, 3].includes(Number(p.level))) report(file, b.line, "props", "Challenge level must be 1, 2 or 3.");
        if (p.runId !== undefined) {
          const run = analysis.blocks.find((x) => x.name === "Run" && x.props.id === p.runId);
          if (!run) report(file, b.line, "ids", `Challenge runId "${String(p.runId)}" is not a Run id in this lesson.`);
          else if (run.props.expect === undefined && run.props.tests === undefined && !run.fences.some((f) => f.meta === "tests")) {
            report(file, b.line, "props", `Challenge runId "${String(p.runId)}" names a Run with no expect or tests, which can never pass. Grade it with expect, or with a \`\`\`luau tests fence.`);
          }
        }
        if (!Array.isArray(p.criteria) || !p.criteria.length) report(file, b.line, "props", "Challenge needs criteria.");
        break;
      case "Do":
        if (!str(p, "expect")) report(file, b.line, "props", "Do needs an expect prop: what the learner should see.");
        break;
    }
  }

  // Recap review ids must be asks in this lesson; analogies must exist.
  for (const b of analysis.blocks.filter((x) => x.name === "Recap")) {
    const points = b.props.points;
    if (!Array.isArray(points) || !points.length || !points.every((p) => typeof p === "string")) {
      report(file, b.line, "recap-points", "<Recap> needs points={[...]} with at least one string; a Markdown list inside <Recap> is not rendered.");
    }
    for (const id of Array.isArray(b.props.review) ? b.props.review : []) {
      if (!askIds.has(String(id))) report(file, b.line, "ids", `Recap review "${String(id)}" is not an Ask id in this lesson.`);
    }
    for (const id of Array.isArray(b.props.analogies) ? b.props.analogies : []) {
      if (!idsKnown(analogies, String(id))) report(file, b.line, "ids", `Recap analogy "${String(id)}" is not in analogies.json.`);
    }
    if (typeof b.props.next === "string" && !getEntry(b.props.next) && !entriesForToc(b.props.next).length) {
      report(file, b.line, "ids", `Recap next "${b.props.next}" is not a lesson.`);
    }
  }
}

function resolveXRef(to: string, analysis: LessonAnalysis, refs: string[]): boolean {
  if (to.startsWith("fig:")) return analysis.figures.some((f) => f.id === to.slice(4));
  if (!to.includes("/")) return analysis.steps.some((s) => s.id === to);
  const [ref, stepId] = to.split("#");
  if (refs.includes(ref!)) {
    if (!stepId) return true;
    const meta = getLessonMetas().find((l) => l.ref === ref)!;
    return analyzeLesson(fs.readFileSync(meta.file, "utf8")).steps.some((s) => s.id === stepId);
  }
  // Lessons not written yet can be linked, but not their steps.
  return !stepId && Boolean(getEntry(ref!) ?? entriesForToc(ref!)[0]);
}

function checkMedia(file: string, b: BlockRef, moduleId: string, keys: string[]) {
  for (const key of keys) {
    const v = b.props[key];
    if (typeof v !== "string") continue;
    const full = mediaPath(moduleId, v);
    if (!fs.existsSync(full)) {
      const where = v.startsWith("/media/") ? `content${v} or site/public${v}` : `content/media/${moduleId}/`;
      const message = `<${b.name}> ${key}="${v}" is missing from ${where}.`;
      if (declaredMedia.has(path.resolve(full)) && !strictMedia) {
        pending.push({ file: path.relative(REPO_ROOT, file).replace(/\\/g, "/"), line: b.line, rule: "pending-media", message: `${message} (declared in content/media-requests)` });
      } else {
        report(file, b.line, "media", message);
      }
    }
  }
}

// ---------- Length (warnings only) ----------

const LONG_LESSON_MINUTES = 90;
/** A lesson is as long as it needs to be; a step stays between 1 and 3 minutes. */
function lintLength(file: string, moduleId: string, source: string, analysis: LessonAnalysis) {
  let fm;
  try {
    fm = readFrontmatter(file, source);
  } catch {
    return;
  }
  const est = estimateLesson(source, moduleId);
  const at = frontmatterLine(source, "minutes");
  if (fm.minutes > LONG_LESSON_MINUTES) {
    warn(file, at, "length", `The lesson is ${fm.minutes} minutes (over ${LONG_LESSON_MINUTES}). Consider splitting it into parts: <id>-1.mdx, <id>-2.mdx.`);
  }
  if (fm.minutes !== est.minutes) {
    warn(file, at, "minutes", `minutes is ${fm.minutes} but the lesson contains about ${est.minutes}. Run: npm run estimate:minutes -- --write`);
  }
  for (const step of est.steps) {
    const rounded = Math.round(step.minutes * 10) / 10;
    if (rounded >= 1 && rounded <= 3) continue;
    const line = analysis.steps.find((x) => x.id === step.id)?.line ?? 1;
    warn(file, line, "step-length", `Step "${step.id}" is about ${rounded.toFixed(1)} minutes; a step stays between 1 and 3. ${rounded > 3 ? "Split it." : "Merge it with a neighbour."}`);
  }
}

// ---------- Hotspot files ----------

/** 1-based line of each top-level array element's opening brace, and of each key inside it. */
function hotspotLines(text: string): { starts: number[]; keyLine: (index: number, key: string) => number } {
  const starts: number[] = [];
  const offsets: number[] = [];
  let depth = 0;
  let inString = false;
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\n") line++;
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "[" || c === "{") {
      depth++;
      if (c === "{" && depth === 2) {
        starts.push(line);
        offsets.push(i);
      }
    } else if (c === "]" || c === "}") depth--;
  }
  return {
    starts,
    keyLine(index, key) {
      const from = offsets[index];
      if (from === undefined) return 1;
      const at = text.indexOf(`"${key}"`, from);
      const next = offsets[index + 1] ?? text.length;
      return at >= 0 && at < next ? text.slice(0, at).split("\n").length : starts[index] ?? 1;
    },
  };
}

/** Every .hotspots.json under site/public/media and content/media must match the schema in src/lib/schema.ts. */
function lintHotspotFiles(): number {
  const roots = [path.join(REPO_ROOT, "site", "public", "media"), path.join(REPO_ROOT, "content", "media")];
  let count = 0;
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name.endsWith(".hotspots.json")) {
        count++;
        const text = fs.readFileSync(full, "utf8");
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch (error) {
          report(full, 1, "hotspots", `not valid JSON: ${(error as Error).message}`);
          continue;
        }
        const result = hotspotListSchema.safeParse(raw);
        if (result.success) continue;
        const lines = hotspotLines(text);
        for (const issue of result.error.issues) {
          const [index, key] = issue.path;
          const at = typeof index === "number" ? lines.keyLine(index, typeof key === "string" ? key : "") : 1;
          const where = typeof index === "number" ? `hotspot ${index + 1}${typeof key === "string" ? `, "${key}"` : ""}` : "the file";
          report(full, at, "hotspots", `${where}: ${issue.message}. Fields: x, y (0 to 1, required), w, h (0 to 1), label (required), body, n (ignored).`);
        }
      }
    }
  };
  for (const r of roots) if (fs.existsSync(r)) walk(r);
  return count;
}

const hotspotFiles = lintHotspotFiles();
if (!quiet && !only.length) console.log(`Checked ${hotspotFiles} hotspot file${hotspotFiles === 1 ? "" : "s"}`);

// ---------- Run ----------

const modules = new Set(getModules().map((m) => m.id));
const course = getCourse();
const files: { file: string; moduleId: string }[] = [];
for (const dir of fs.existsSync(LESSON_ROOT) ? fs.readdirSync(LESSON_ROOT) : []) {
  const full = path.join(LESSON_ROOT, dir);
  if (!fs.statSync(full).isDirectory()) continue;
  if (!modules.has(dir) && !only.length) report(full, 1, "structure", `Folder "${dir}" is not a module in course.json.`);
  for (const name of fs.readdirSync(full).filter((n) => n.endsWith(".mdx"))) files.push({ file: path.join(full, name), moduleId: dir });
}
const targets = only.length ? files.filter((f) => only.includes(path.resolve(f.file))) : files;
for (const file of only) {
  if (!targets.some((t) => path.resolve(t.file) === file)) report(file, 1, "structure", "This file is not in content/en/<module>/, so the site never shows it.");
  else if (!modules.has(path.basename(path.dirname(file)))) report(file, 1, "structure", `Folder "${path.basename(path.dirname(file))}" is not a module in course.json.`);
}

// Data: fragments and duplicate ids. With lesson paths, only problems that name their fragments.
const fragmentNames = targets.map((t) => `content/data/fragments/${path.basename(t.file, ".mdx")}.json`);
const relevant = only.length ? merge.errors.filter((e) => fragmentNames.some((f) => e.includes(f))) : merge.errors;
for (const e of relevant) {
  const m = /content\/data\/[^\s:()]+\.json/.exec(e);
  report(path.join(REPO_ROOT, m ? m[0] : "content/data"), 1, "data", e);
}
if (only.length && merge.errors.length > relevant.length) {
  console.log(`(${merge.errors.length - relevant.length} data problem(s) in other fragments; npm run lint:data lists them)`);
}
if (dataOk && !only.length) {
  for (const q of getQuizReview()) {
    if (q.lesson && !getEntry(q.lesson) && !entriesForToc(q.lesson).length) {
      report(path.join(REPO_ROOT, "content/data/fragments"), 1, "data", `quizReview "${q.id}": lesson "${q.lesson}" is not in course.json.`);
    }
  }
}

if (!quiet) console.log(`Linting ${targets.length} lesson${targets.length === 1 ? "" : "s"} in content/en`);
/** Each <Recap> of the lessons being linted, for the course-order rule below. */
const recaps: RecapLink[] = [];
for (const { file, moduleId } of targets) {
  const source = fs.readFileSync(file, "utf8");
  let lessonMilestone: string | undefined;
  try {
    const fm = readFrontmatter(file, source);
    lessonMilestone = fm.milestone;
    if (frontmatterNeedsQuotes(source)) {
      report(file, 2, "frontmatter", "A frontmatter value contains \": \" and is not quoted, which is invalid YAML or reads as a mapping (the site repairs it when building). Wrap the value in double quotes.");
    }
    if (fm.module !== moduleId) report(file, 2, "frontmatter", `module is "${fm.module}" but the file is in ${moduleId}/.`);
    if (!SLUG.test(path.basename(file, ".mdx"))) report(file, 1, "frontmatter", "File name must be lowercase-kebab-case.");
    if (fm.milestone && !getMilestone(fm.milestone)) report(file, 2, "frontmatter", `milestone "${fm.milestone}" is not in milestones.json.`);
    for (const ref of fm.prereqs) {
      if (!getEntry(ref) && !entriesForToc(ref).length) report(file, 2, "frontmatter", `prereq "${ref}" is not a lesson in course.json.`);
    }
    const entry = course.find((e) => e.meta && path.resolve(e.meta.file) === path.resolve(file));
    if (entry?.extra) {
      report(
        file,
        1,
        "structure",
        `"${entry.slug}" is not a lesson of ${moduleId} in content/data/course.json. Name the file after its curriculum id (<id>.mdx), or <id>-1.mdx, <id>-2.mdx for a lesson split into parts.`,
      );
    }
  } catch (error) {
    report(file, 1, "frontmatter", (error as Error).message);
  }
  let analysis: LessonAnalysis;
  try {
    analysis = analyzeLesson(source);
  } catch (error) {
    report(file, 1, "parse", (error as Error).message);
    continue;
  }
  lintLesson(file, moduleId, analysis, lessonMilestone);
  lintLength(file, moduleId, source, analysis);
  const ref = `${moduleId}/${path.basename(file, ".mdx")}`;
  for (const b of analysis.blocks.filter((x) => x.name === "Recap")) recaps.push({ ref, line: b.line, next: str(b.props, "next") });
  if (!quiet) {
    const steps = analysis.steps.length;
    const blocks = analysis.blocks.filter((b) => b.name !== "Step").length;
    console.log(`  ${path.relative(REPO_ROOT, file).replace(/\\/g, "/")}: ${steps} steps, ${blocks} blocks`);
  }
}

// ---------- Course order and recap links (warnings only) ----------

const metas = getLessonMetas();
const lessonFiles = new Map(metas.map((m) => [m.ref, m.file]));
const orderEntries: OrderEntry[] = metas.map((m) => ({
  ref: m.ref,
  moduleId: m.moduleId,
  order: m.frontmatter.order,
  line: frontmatterLine(fs.readFileSync(m.file, "utf8"), "order"),
}));
const targetRefs = new Set(targets.map((t) => `${t.moduleId}/${path.basename(t.file, ".mdx")}`));
for (const issue of duplicateOrders(orderEntries)) {
  if (only.length && !targetRefs.has(issue.ref)) continue;
  const file = lessonFiles.get(issue.ref);
  if (file) warn(file, issue.line, "order-duplicate", issue.message);
}
// Course order is the site's own (getCourse), so the two never disagree.
const links = course.map((e) => ({ ref: e.ref, moduleId: e.moduleId, tocId: e.toc.id }));
for (const issue of recapNextIssues(links, recaps)) {
  // A next that names no lesson already fails the run under the ids rule; one report is enough.
  if (issue.kind === "nonexistent") continue;
  const file = lessonFiles.get(issue.ref);
  if (file) warn(file, issue.line, "recap-next", issue.message);
}

for (const p of problems) console.error(`${p.file}:${p.line}  [${p.rule}]  ${p.message}`);
// One lesson: list every warning. Whole course: list all but step-length, which is summarised per lesson.
const detailed = warnings.filter((w) => only.length > 0 || w.rule !== "step-length");
if (!quiet) for (const w of detailed) console.log(`warning ${w.file}:${w.line}  [${w.rule}]  ${w.message}`);
const stepWarnings = warnings.filter((w) => w.rule === "step-length");
if (!quiet && !only.length && stepWarnings.length) {
  const lessons = new Set(stepWarnings.map((w) => w.file));
  console.log(`warning: ${stepWarnings.length} steps in ${lessons.size} lessons are outside 1 to 3 minutes (npm run lint:lesson -- <file> lists them)`);
}
if (warnings.length) {
  const byRule = new Map<string, number>();
  for (const w of warnings) byRule.set(w.rule, (byRule.get(w.rule) ?? 0) + 1);
  console.log(`${warnings.length} warning${warnings.length === 1 ? "" : "s"} (${[...byRule].map(([r, n]) => `${n} ${r}`).join(", ")}); warnings never fail the run`);
}
if (pending.length && !quiet) for (const p of pending) console.log(`${p.file}:${p.line}  [${p.rule}]  ${p.message}`);
if (pending.length) console.log(`${pending.length} pending capture${pending.length === 1 ? "" : "s"} declared in content/media-requests (they fail only with --strict-media)`);
console.log(`${problems.length} problem${problems.length === 1 ? "" : "s"}`);
process.exit(problems.length ? 1 : 0);
