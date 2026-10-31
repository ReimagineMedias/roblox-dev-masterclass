import { figureKey, type Props } from "@/lib/content/analyze";
import type { Lesson } from "@/lib/content/lessons";
import { numberedFigureId } from "@/lib/content/step-fragments";

export type ReadingMode = "learn" | "manual";

/** What every block knows about the lesson it renders in. */
export interface BlockContext {
  mode: ReadingMode;
  lesson: Lesson;
}

export function figureLabel(ctx: BlockContext, name: string, props: Props): string | undefined {
  const key = figureKey(name, props);
  return ctx.lesson.analysis.figures.find((f) => f.key === key)?.label;
}

export function figureAnchor(ctx: BlockContext, name: string, props: Props): string | undefined {
  const label = figureLabel(ctx, name, props);
  return label ? numberedFigureId(label) : undefined;
}

export function stepOf(ctx: BlockContext, id: string) {
  return ctx.lesson.analysis.steps.find((s) => s.id === id);
}

export function issueUrl(lessonRef: string, stepId: string, stepTitle: string): string {
  const title = `Confusing step: ${lessonRef}#${stepId}`;
  // Opens the "This lesson confused me" issue form (.github/ISSUE_TEMPLATE/lesson-confused.yml) with its lesson and step boxes filled in.
  const query = new URLSearchParams({ template: "lesson-confused.yml", title, lesson: lessonRef, step: `${stepTitle} (${stepId})` });
  return `https://github.com/ReimagineMedias/roblox-dev-masterclass/issues/new?${query.toString()}`;
}
