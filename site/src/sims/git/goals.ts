/**
 * Goals of the git-graph sandbox: predicates on the repository, shown as a
 * short checklist. Ids follow `sim:git-graph#<id>` in the lessons.
 */
import { hasMarkers } from "./diff";
import { FILE, normalizePreset, type GitPreset } from "./presets";
import type { GitSandbox } from "./sandbox";

export interface GoalStep {
  label: string;
  done: boolean;
}

export type GitGoalId = "first-commits" | "branch-and-back" | "resolved" | "init-commit";

const IDS: GitGoalId[] = ["first-commits", "branch-and-back", "resolved", "init-commit"];

export function pickGoal(preset?: string, goal?: string): { preset: GitPreset; id: GitGoalId } {
  const [name, hash] = (preset ?? "").split("#");
  const p = normalizePreset(name);
  if (hash && (IDS as string[]).includes(hash)) return { preset: p, id: hash as GitGoalId };
  if (hash === "resolved") return { preset: p, id: "resolved" };
  const g = goal ?? "";
  if (name === undefined || name === "") {
    if (/longer-rounds/i.test(g)) return { preset: "three-commits", id: "branch-and-back" };
    if (/conflict|long-wrench/i.test(g)) return { preset: "two-branches", id: "resolved" };
  }
  const byPreset: Record<GitPreset, GitGoalId> = { empty: "first-commits", "three-commits": "branch-and-back", "two-branches": "resolved", fresh: "init-commit" };
  return { preset: p, id: byPreset[p] };
}

const GENERIC = /^(fix|fixed|wip|stuff|changes?|update|updated|test|tmp|asdf|commit|edit|misc|\.+)$/i;

/** A message a future reader can use: at least two words and not a placeholder. */
export function clearMessage(m: string): boolean {
  const first = (m.split("\n")[0] ?? "").trim();
  return first.split(/\s+/).length >= 2 && first.length >= 8 && !GENERIC.test(first);
}

export function evaluate(id: GitGoalId, g: GitSandbox): GoalStep[] {
  const r = g.repo;
  const main = r.branches.main;
  switch (id) {
    case "first-commits": {
      const chain = g.chain(main).reverse();
      const changes = chain.length > 0 && chain.every((c, i) => c.tree[FILE] !== undefined && (i === 0 || c.tree[FILE] !== (chain[i - 1] as typeof c).tree[FILE]));
      return [
        { label: `Three commits on main (${Math.min(chain.length, 3)} of 3)`, done: chain.length >= 3 },
        { label: "Each one changes Config.luau differently", done: chain.length >= 3 && changes },
        { label: "Each message says what changed (two or more words)", done: chain.length >= 3 && chain.every((c) => clearMessage(c.message)) },
        { label: "Run git log --oneline", done: chain.length >= 3 && g.events.some((e) => e.ok && e.args[1] === "log" && e.args.includes("--oneline") && e.printed >= 3) },
      ];
    }
    case "branch-and-back": {
      const tip = r.branches["longer-rounds"];
      const tipTree = tip ? r.commits[tip]?.tree : undefined;
      const mainTree = main ? r.commits[main]?.tree : undefined;
      const has60 = (t?: Record<string, string>) => /ROUND_SECONDS = 60\b/.test(t?.[FILE] ?? "");
      return [
        { label: "A branch called longer-rounds exists", done: tip !== undefined },
        { label: "It has a commit with ROUND_SECONDS = 60 that main lacks", done: tip !== undefined && tip !== main && has60(tipTree) && !has60(mainTree) },
        { label: "You are back on main", done: g.branchName === "main" },
        { label: "main still says ROUND_SECONDS = 40", done: g.branchName === "main" && /ROUND_SECONDS = 40\b/.test(r.work[FILE] ?? "") && /ROUND_SECONDS = 40\b/.test(mainTree?.[FILE] ?? "") },
      ];
    }
    case "resolved": {
      const long = r.branches["long-wrench"];
      const tip = main ? r.commits[main] : undefined;
      const text = tip?.tree[FILE] ?? "";
      const joined = long !== undefined && main !== undefined && g.ancestors(main).has(long);
      return [
        { label: "main contains the work from long-wrench", done: joined },
        { label: "Config.luau says WRENCH_RANGE = 14 with no marker lines", done: /^\tWRENCH_RANGE = 14,$/m.test(text) && !hasMarkers(text) && !hasMarkers(r.work[FILE] ?? "") },
        { label: "The merge is committed", done: joined && (tip?.parents.length ?? 0) > 1 && r.merge === null && g.treesMatch() && g.branchName === "main" },
      ];
    }
    case "init-commit":
      return [
        { label: "Run git init", done: r.init },
        { label: "Make a first commit", done: Object.keys(r.commits).length > 0 },
      ];
  }
}

export function reached(steps: GoalStep[]): boolean {
  return steps.length > 0 && steps.every((s) => s.done);
}
