import type { LessonAnalysis } from "./analyze";

export type StepFragments = Partial<Record<string, number>>;

export function numberedFigureId(label: string): string {
  return `fig-${label.replace(/\./g, "-")}`;
}

export function buildStepFragments({ steps, figures, blocks }: LessonAnalysis): StepFragments {
  const indices = new Map(steps.map(({ id }, index) => [id, index]));
  const fragments = new Map(indices);
  for (const { label, stepId } of figures) {
    const index = stepId === null ? undefined : indices.get(stepId);
    if (index !== undefined) fragments.set(numberedFigureId(label), index);
  }
  for (const { name, props, stepId } of blocks) {
    const index = stepId === null ? undefined : indices.get(stepId);
    if (name === "Ask" && typeof props.id === "string" && index !== undefined) {
      fragments.set(`ask-${props.id}`, index);
    }
  }
  return Object.fromEntries(fragments);
}

export function fragmentId(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return "";
  }
}
