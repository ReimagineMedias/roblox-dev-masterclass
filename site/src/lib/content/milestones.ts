import type { Milestone } from "../schema";
import { getMilestones, getModule } from "./data";
import { entriesForToc, getCourse, type CourseEntry } from "./lessons";
import { GAME_REPO_URL } from "./paths";

export interface MilestoneView extends Milestone {
  /** The lessons that build it, as course entries (split lessons give several). */
  entries: CourseEntry[];
  /** The module whose lessons finish it (its last lesson in course order). */
  endsIn?: string;
  /** Every module with a lesson that builds it, in course order. */
  modules: string[];
  /** The tag before it, for the diff link. */
  previous?: string;
}

/** Milestones with their lessons resolved against the curriculum. */
export function getMilestoneViews(): MilestoneView[] {
  const order = new Map(getCourse().map((e, i) => [e.ref, i]));
  const all = getMilestones();
  return all.map((m, i) => {
    const entries = m.lessons.flatMap((ref) => entriesForToc(ref)).sort((a, b) => (order.get(a.ref) ?? 0) - (order.get(b.ref) ?? 0));
    const modules = [...new Set(entries.map((e) => e.moduleId))];
    return { ...m, entries, modules, endsIn: entries.at(-1)?.moduleId, previous: all[i - 1]?.tag };
  });
}

/** The milestones a module works on, and which of them it completes. */
export function getModuleMilestones(moduleId: string): { ends: MilestoneView[]; continues: MilestoneView[] } {
  const touching = getMilestoneViews().filter((m) => m.modules.includes(moduleId));
  return { ends: touching.filter((m) => m.endsIn === moduleId), continues: touching.filter((m) => m.endsIn !== moduleId) };
}

/** The milestone a curriculum lesson builds, if any. */
export function getLessonMilestone(entry: CourseEntry): MilestoneView | undefined {
  const ref = `${entry.moduleId}/${entry.toc.id}`;
  return getMilestoneViews().find((m) => m.lessons.includes(ref));
}

export function milestoneDownload(tag: string): string {
  return `${GAME_REPO_URL}/archive/refs/tags/${tag}.zip`;
}

export function milestoneTree(tag: string): string {
  return `${GAME_REPO_URL}/tree/${tag}`;
}

export function milestoneCompare(previous: string | undefined, tag: string): string {
  return previous ? `${GAME_REPO_URL}/compare/${previous}...${tag}` : `${GAME_REPO_URL}/commits/${tag}`;
}

export function moduleTitle(id: string): string {
  return getModule(id)?.title ?? id;
}

/**
 * The tag a BuildAlong starts from when it names none: the lesson's
 * frontmatter `milestone`, else the tag before `to`. Undefined when neither
 * exists, which the linter reports.
 */
export function defaultBuildFrom(lessonMilestone: string | undefined, to?: string): string | undefined {
  if (lessonMilestone) return lessonMilestone;
  if (!to) return undefined;
  const tags = getMilestones().map((m) => m.tag);
  const i = tags.indexOf(to);
  return i > 0 ? tags[i - 1] : undefined;
}
