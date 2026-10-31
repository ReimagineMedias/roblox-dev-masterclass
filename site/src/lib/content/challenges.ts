import type { MdxJsxFlowElement } from "mdast-util-mdx-jsx";
import { parseMdx, readProps } from "./analyze";
import { getModule, moduleLabel } from "./data";
import { getLesson, getLessonMetas, type Lesson, type LessonMeta } from "./lessons";

/**
 * Every Challenge in the course, for the practice hub and the standalone
 * challenge pages. Level, criteria, hints and the rest come from the lesson
 * analysis; `blocks` holds the lesson's own MDX for the Challenge and, when it
 * names one, the Run it is checked by, so a challenge page renders the same
 * blocks as the lesson and the progress keys (`challenge id`, `lesson#runId`)
 * stay identical in both places.
 */

/** Where a challenge is graded: a code cell in the browser, a test in Studio, or by the learner. */
export type ChallengeKind = "browser" | "studio" | "self";

export interface ChallengeEntry {
  id: string;
  title: string;
  level: 1 | 2 | 3;
  start: string;
  test?: string;
  runId?: string;
  criteria: string[];
  hints: string[];
  kind: ChallengeKind;
  lesson: LessonMeta;
  moduleLabel: string;
  moduleTitle: string;
  /** "1 of 3": this challenge's place among the ones in its lesson. */
  ordinal: number;
  siblings: number;
  /** Lesson MDX for the Challenge, and for its Run when there is one, in the order the lesson has them. */
  blocks: { name: "Challenge" | "Run"; source: string }[];
}

function jsxNodes(tree: unknown, out: MdxJsxFlowElement[] = []): MdxJsxFlowElement[] {
  const node = tree as { type: string; children?: unknown[] };
  if (node.type === "mdxJsxFlowElement") out.push(node as unknown as MdxJsxFlowElement);
  if (Array.isArray(node.children)) for (const c of node.children) jsxNodes(c, out);
  return out;
}

function sliceOf(lesson: Lesson, node: MdxJsxFlowElement): string {
  const from = node.position?.start.offset;
  const to = node.position?.end.offset;
  if (from === undefined || to === undefined) throw new Error(`content/en/${lesson.ref}.mdx: a ${node.name ?? "block"} has no source position.`);
  return lesson.source.slice(from, to);
}

function entriesOf(lesson: Lesson): ChallengeEntry[] {
  const challenges = lesson.analysis.blocks.filter((b) => b.name === "Challenge");
  if (!challenges.length) return [];
  const nodes = jsxNodes(parseMdx(lesson.source));
  const mod = getModule(lesson.moduleId);
  return challenges.map((b, i) => {
    const id = String(b.props.id);
    const runId = typeof b.props.runId === "string" ? b.props.runId : undefined;
    const test = typeof b.props.test === "string" ? b.props.test : undefined;
    const challengeNode = nodes.find((n) => n.name === "Challenge" && readProps(n).id === id);
    if (!challengeNode) throw new Error(`content/en/${lesson.ref}.mdx: could not find the source of challenge "${id}".`);
    const blocks: ChallengeEntry["blocks"] = [{ name: "Challenge", source: sliceOf(lesson, challengeNode) }];
    if (runId) {
      const runNode = nodes.find((n) => n.name === "Run" && readProps(n).id === runId);
      if (!runNode) throw new Error(`content/en/${lesson.ref}.mdx: challenge "${id}" names Run "${runId}", which is not in the lesson.`);
      const run = { name: "Run" as const, source: sliceOf(lesson, runNode) };
      const runFirst = (runNode.position?.start.offset ?? 0) < (challengeNode.position?.start.offset ?? 0);
      blocks.splice(runFirst ? 0 : 1, 0, run);
    }
    const stepTitle = lesson.analysis.steps.find((step) => step.id === b.stepId)?.title;
    const criterion = Array.isArray(b.props.criteria) ? b.props.criteria.find((item) => typeof item === "string") : undefined;
    const title = typeof b.props.title === "string" && b.props.title.trim()
      ? b.props.title.trim()
      : stepTitle && !/^challenge\s*\d*$/i.test(stepTitle) && challenges.filter((block) => block.stepId === b.stepId).length === 1
        ? stepTitle
        : typeof criterion === "string" ? criterion : `Challenge ${i + 1}: ${lesson.frontmatter.title}`;
    return {
      id,
      title,
      level: Number(b.props.level) as 1 | 2 | 3,
      start: String(b.props.start ?? ""),
      test,
      runId,
      criteria: Array.isArray(b.props.criteria) ? b.props.criteria.map(String) : [],
      hints: Array.isArray(b.props.hints) ? b.props.hints.map(String) : [],
      kind: runId ? "browser" : test ? "studio" : "self",
      lesson,
      moduleLabel: moduleLabel(lesson.moduleId),
      moduleTitle: mod?.title ?? lesson.moduleId,
      ordinal: i + 1,
      siblings: challenges.length,
      blocks,
    };
  });
}

let cache: ChallengeEntry[] | null = null;

/** All challenges in course order. A challenge id used twice keeps its first lesson. */
export function getChallenges(): ChallengeEntry[] {
  if (cache) return cache;
  const seen = new Set<string>();
  const all: ChallengeEntry[] = [];
  for (const meta of getLessonMetas()) {
    const lesson = getLesson(meta.moduleId, meta.slug);
    if (!lesson) continue;
    for (const entry of entriesOf(lesson)) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      all.push(entry);
    }
  }
  cache = all;
  return all;
}

export function getChallenge(id: string): ChallengeEntry | undefined {
  return getChallenges().find((c) => c.id === id);
}

export const KIND_LABEL: Record<ChallengeKind, string> = {
  browser: "In your browser",
  studio: "In Studio",
  self: "Check it yourself",
};

export const KIND_HELP: Record<ChallengeKind, string> = {
  browser: "A code cell with the real Luau runner grades it. No Studio needed.",
  studio: "A test in Studio grades it and prints a pass code.",
  self: "You compare your work with the list of what done means.",
};
