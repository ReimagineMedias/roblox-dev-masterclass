import fs from "node:fs";
import type { RootContent } from "mdast";
import type { MdxJsxFlowElement, MdxJsxTextElement } from "mdast-util-mdx-jsx";
import { parseMdx, readProps, type Props, type PropValue } from "./analyze";
import { mediaPath } from "./paths";

/**
 * How long a lesson takes, from what is in it. The numbers are the rule
 * (scripts/estimate-minutes.ts applies it, the linter warns when a lesson's
 * `minutes` drifts from it):
 *
 *   prose           200 words a minute
 *   Ask             30 seconds
 *   Run             90 seconds
 *   Sim             3 minutes
 *   BuildAlong Do   2 minutes a step
 *   Clip            its length (end - start, else the last transcript cue, else 1 minute)
 *   Challenge       level 1: 5, level 2: 15, level 3: 30 minutes
 *
 * Platforms counts its longest pane (a reader follows one operating system).
 * Prose is every paragraph, heading, list and table outside code fences, at
 * any depth (so the text inside Concept, Pro, Deeper and Do counts), plus the
 * written text carried in the props of Alternatives, Reference, Recap and
 * Checkpoint. The Narration script is left out: it repeats the lesson. A
 * lesson's total is rounded to the nearest 5 minutes (at least 5).
 */
export const WORDS_PER_MINUTE = 200;
export const ASK_SECONDS = 30;
export const RUN_SECONDS = 90;
export const SIM_SECONDS = 180;
export const DO_SECONDS = 120;
export const CHALLENGE_MINUTES: Record<number, number> = { 1: 5, 2: 15, 3: 30 };
const CLIP_FALLBACK_SECONDS = 60;
/** Blocks whose props carry text the learner reads. */
const PROP_TEXT_BLOCKS = new Set(["Alternatives", "Reference", "Recap", "Checkpoint"]);

export interface Tally {
  words: number;
  asks: number;
  runs: number;
  sims: number;
  dos: number;
  clipSeconds: number;
  challenges: [number, number, number];
}

export interface StepEstimate {
  id: string;
  minutes: number;
  tally: Tally;
}

export interface LessonEstimate {
  /** Rounded to 5 minutes, at least 5: the value for the `minutes` frontmatter line. */
  minutes: number;
  /** The same, unrounded. */
  raw: number;
  tally: Tally;
  steps: StepEstimate[];
}

function empty(): Tally {
  return { words: 0, asks: 0, runs: 0, sims: 0, dos: 0, clipSeconds: 0, challenges: [0, 0, 0] };
}

function add(into: Tally, from: Tally) {
  into.words += from.words;
  into.asks += from.asks;
  into.runs += from.runs;
  into.sims += from.sims;
  into.dos += from.dos;
  into.clipSeconds += from.clipSeconds;
  for (let i = 0; i < 3; i++) into.challenges[i]! += from.challenges[i]!;
}

export function tallyMinutes(t: Tally): number {
  return (
    t.words / WORDS_PER_MINUTE +
    (t.asks * ASK_SECONDS + t.runs * RUN_SECONDS + t.sims * SIM_SECONDS + t.dos * DO_SECONDS + t.clipSeconds) / 60 +
    t.challenges[0] * CHALLENGE_MINUTES[1]! +
    t.challenges[1] * CHALLENGE_MINUTES[2]! +
    t.challenges[2] * CHALLENGE_MINUTES[3]!
  );
}

export function roundToFive(minutes: number): number {
  return Math.max(5, Math.round(minutes / 5) * 5);
}

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

function propWords(value: PropValue | undefined): number {
  if (typeof value === "string") return words(value);
  if (Array.isArray(value)) return value.reduce((n: number, v) => n + propWords(v), 0);
  if (value && typeof value === "object") return Object.values(value).reduce((n: number, v) => n + propWords(v), 0);
  return 0;
}

/** Length of a clip in seconds, from start/end props or the last cue of its transcript. */
function clipSeconds(props: Props, moduleId: string): number {
  if (typeof props.end === "number") return Math.max(0, props.end - (typeof props.start === "number" ? props.start : 0));
  if (typeof props.transcript === "string") {
    const file = mediaPath(moduleId, props.transcript);
    if (fs.existsSync(file)) {
      const ends = [...fs.readFileSync(file, "utf8").matchAll(/-->\s*([\d:.]+)/g)].map((m) => stamp(m[1]!));
      if (ends.length) return Math.max(...ends);
    }
  }
  return CLIP_FALLBACK_SECONDS;
}

function stamp(text: string): number {
  return text.split(":").map(Number).reduce((acc, n) => acc * 60 + n, 0);
}

type Jsx = MdxJsxFlowElement | MdxJsxTextElement;

function visit(node: RootContent, tally: Tally, moduleId: string) {
  if (node.type === "text" || node.type === "inlineCode") {
    tally.words += words(node.value);
    return;
  }
  if (node.type === "code") return;
  if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
    const el = node as Jsx;
    if (el.name === "Narration") return;
    if (el.name === "Platforms") {
      // The reader sees one operating system's pane: count the longest.
      let longest = empty();
      for (const pane of el.children as RootContent[]) {
        const sub = empty();
        visit(pane, sub, moduleId);
        if (tallyMinutes(sub) > tallyMinutes(longest)) longest = sub;
      }
      add(tally, longest);
      return;
    }
    let props: Props = {};
    try {
      props = readProps(el);
    } catch {
      // A prop that is not a literal is the linter's problem, not the estimate's.
    }
    switch (el.name) {
      case "Ask":
        tally.asks++;
        break;
      case "Run":
        tally.runs++;
        break;
      case "Sim":
        tally.sims++;
        break;
      case "Do":
        tally.dos++;
        break;
      case "Clip":
        tally.clipSeconds += clipSeconds(props, moduleId);
        break;
      case "Challenge": {
        const level = Number(props.level);
        if (level >= 1 && level <= 3) tally.challenges[level - 1]!++;
        break;
      }
    }
    if (el.name && PROP_TEXT_BLOCKS.has(el.name)) {
      for (const [key, v] of Object.entries(props)) {
        // Ids and references are not read: only text-bearing props.
        if (key !== "id" && key !== "review" && key !== "analogies" && key !== "next") tally.words += propWords(v);
      }
    }
  }
  if ("children" in node && Array.isArray(node.children)) for (const c of node.children as RootContent[]) visit(c, tally, moduleId);
}

/** Estimates one lesson from its full source (frontmatter included). */
export function estimateLesson(source: string, moduleId: string): LessonEstimate {
  const tree = parseMdx(source);
  const total = empty();
  const steps: StepEstimate[] = [];
  for (const node of tree.children) {
    if (node.type !== "mdxJsxFlowElement" || node.name !== "Step") continue;
    const tally = empty();
    for (const c of node.children) visit(c, tally, moduleId);
    let id = "";
    try {
      id = String(readProps(node).id ?? "");
    } catch {
      id = "?";
    }
    steps.push({ id, minutes: tallyMinutes(tally), tally });
    add(total, tally);
  }
  const raw = tallyMinutes(total);
  return { minutes: roundToFive(raw), raw, tally: total, steps };
}
