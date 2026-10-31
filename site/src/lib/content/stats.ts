import { SIMS } from "@/sims/names";
import { getAnalogies, getCitations, getGlossary, getMilestones, getModules } from "./data";
import { getLesson, getModuleEntries, groupEntries, moduleMinutes } from "./lessons";

export interface CourseStats {
  lessonsPlanned: number;
  lessonsWritten: number;
  steps: number;
  minutes: number;
  /** True while any lesson still uses the curriculum estimate of its minutes. */
  estimated: boolean;
  milestonesTagged: number;
  milestonesTotal: number;
  asks: number;
  runs: number;
  challenges: number;
  /** Challenges graded in Studio by a test that prints a pass code. */
  studioChallenges: number;
  /** Cited sources, and how many of them are Roblox's own documentation (create.roblox.com). */
  citations: number;
  robloxDocs: number;
  sims: number;
  glossary: number;
  analogies: number;
}

/** Counts read from the content when the site is built; nothing here is typed by hand. */
export function getCourseStats(): CourseStats {
  let lessonsPlanned = 0;
  let lessonsWritten = 0;
  let steps = 0;
  let minutes = 0;
  let estimated = false;
  let asks = 0;
  let runs = 0;
  let challenges = 0;
  let studioChallenges = 0;
  for (const m of getModules()) {
    const entries = getModuleEntries(m.id);
    const groups = groupEntries(entries);
    lessonsPlanned += groups.length;
    lessonsWritten += groups.filter((g) => g.written).length;
    const time = moduleMinutes(m.id);
    minutes += time.minutes;
    estimated ||= time.estimated;
    for (const e of entries) {
      if (!e.meta) continue;
      const lesson = getLesson(e.moduleId, e.slug);
      if (!lesson) continue;
      steps += lesson.analysis.steps.length;
      for (const b of lesson.analysis.blocks) {
        if (b.name === "Ask") asks += 1;
        else if (b.name === "Run") runs += 1;
        else if (b.name === "Challenge") {
          challenges += 1;
          if (typeof b.props.test === "string") studioChallenges += 1;
        }
      }
    }
  }
  const milestones = getMilestones();
  const citations = getCitations();
  return {
    lessonsPlanned,
    lessonsWritten,
    steps,
    minutes,
    estimated,
    milestonesTagged: milestones.filter((m) => m.status === "tagged").length,
    milestonesTotal: milestones.length,
    asks,
    runs,
    challenges,
    studioChallenges,
    citations: citations.length,
    robloxDocs: citations.filter((c) => new URL(c.url).hostname === "create.roblox.com").length,
    sims: Object.keys(SIMS).length,
    glossary: getGlossary().length,
    analogies: getAnalogies().length,
  };
}
