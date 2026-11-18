/**
 * Goals of the terminal sandbox. A goal is a predicate on what the learner did
 * (the shell's event list, its folder and its file system), shown as a short
 * checklist. Goal ids follow `sim:terminal-sandbox#<id>` in the lessons.
 */
import { HOME, getDir, lookup, sameSegs, type PresetName, type Segs } from "./fs";
import type { Shell, ShellEvent } from "./shell";

export interface GoalStep {
  label: string;
  done: boolean;
}

export type GoalId = "pwd-ls" | "find-config" | "mkdir-nested" | "exit-codes" | "skeleton" | "git-version";

const CODE: Segs = [...HOME, "Code"];
const YARD: Segs = [...CODE, "beacon-yard"];
const SHARED: Segs = [...YARD, "src", "shared"];
const SRC: Segs = [...YARD, "src"];

const GOAL_IDS: GoalId[] = ["pwd-ls", "find-config", "mkdir-nested", "exit-codes", "skeleton", "git-version"];

/** Pick the starting preset and the goal from the Sim's `preset` and `goal` props. */
export function pickGoal(preset?: string, goal?: string): { preset: PresetName; id: GoalId } {
  const [name, hash] = (preset ?? "").split("#");
  const p: PresetName = name === "beacon-yard" || name === "git-installed" ? name : "home";
  if (hash && (GOAL_IDS as string[]).includes(hash)) return { preset: p, id: hash as GoalId };
  const g = goal ?? "";
  let id: GoalId | null = null;
  if (/skeleton|README\.md/i.test(g)) id = "skeleton";
  else if (/exit code/i.test(g)) id = "exit-codes";
  else if (/practice/i.test(g)) id = "mkdir-nested";
  else if (/Config\.luau|src\/shared/i.test(g)) id = "find-config";
  else if (/git --version/i.test(g)) id = "git-version";
  else if (/\bpwd\b/i.test(g)) id = "pwd-ls";
  if (!id) id = p === "beacon-yard" ? "find-config" : p === "git-installed" ? "git-version" : "pwd-ls";
  return { preset: p, id };
}

/** Where the learner starts: the exit-code exercise runs `cd src`, so it starts in beacon-yard. */
export function startDir(id: GoalId): Segs {
  return id === "exit-codes" ? [...YARD] : [...HOME];
}

/** True when the line has no path argument (flags only), so it lists the current folder. */
function plain(e: ShellEvent): boolean {
  return e.line
    .trim()
    .split(/\s+/)
    .slice(1)
    .every((w) => w.startsWith("-"));
}

/** Index of the first matching event after `prev`; -1 when `prev` is -1 (an earlier step is missing). */
function firstIndex(events: ShellEvent[], prev: number, test: (e: ShellEvent) => boolean, first = false): number {
  if (prev < 0 && !first) return -1;
  for (let i = prev + 1; i < events.length; i++) if (test(events[i] as ShellEvent)) return i;
  return -1;
}

export function evaluate(id: GoalId, shell: Shell): GoalStep[] {
  const ev = shell.events;
  switch (id) {
    case "pwd-ls": {
      const a = firstIndex(ev, -1, (e) => e.cmd === "pwd" && e.ok && sameSegs(e.cwd, HOME), true);
      const b = firstIndex(ev, a, (e) => e.cmd === "ls" && e.ok && plain(e) && sameSegs(e.cwd, HOME));
      return [
        { label: "Run pwd in your home folder", done: a >= 0 },
        { label: "Then run ls there", done: b >= 0 },
      ];
    }
    case "find-config": {
      const a = firstIndex(ev, -1, (e) => e.cmd === "cd" && e.ok && sameSegs(e.cwd, SHARED), true);
      const b = firstIndex(ev, a, (e) => e.cmd === "ls" && e.ok && plain(e) && sameSegs(e.cwd, SHARED));
      return [
        { label: "Reach Code/beacon-yard/src/shared with cd", done: a >= 0 },
        { label: "Run ls there and spot Config.luau", done: b >= 0 },
      ];
    }
    case "mkdir-nested": {
      const two: Segs = [...CODE, "practice", "one", "two"];
      const single = ev.some((e) => e.ok && e.created.some((c) => sameSegs(c, two)) && e.created.some((c) => sameSegs(c, [...CODE, "practice"])));
      return [
        { label: "Create practice/one/two inside Code with one command", done: single },
        { label: "cd into two", done: single && sameSegs(shell.cwd, two) },
      ];
    }
    case "exit-codes": {
      const fail = firstIndex(ev, -1, (e) => e.cmd === "cd" && !e.ok, true);
      const show1 = firstIndex(ev, fail, (e) => e.shows !== undefined && !e.shows.ok);
      const good = firstIndex(ev, show1, (e) => e.cmd === "cd" && e.ok && sameSegs(e.cwd, SRC));
      const show2 = firstIndex(ev, good, (e) => e.shows !== undefined && e.shows.ok);
      return [
        { label: "Run cd nowhere (it fails)", done: fail >= 0 },
        { label: "Show the exit code", done: show1 >= 0 },
        { label: "Run cd src (it works)", done: good >= 0 },
        { label: "Show the exit code again", done: show2 >= 0 },
      ];
    }
    case "skeleton": {
      const isDir = (segs: Segs) => getDir(shell.root, segs) !== null;
      const readme = lookup(shell.root, [...YARD, "README.md"]);
      const src: Segs = [...YARD, "src"];
      return [
        { label: "server, shared and client exist under Code/beacon-yard/src", done: ["server", "shared", "client"].every((n) => isDir([...src, n])) },
        { label: "An empty README.md exists in Code/beacon-yard", done: readme?.node.kind === "file" && readme.node.content === "" },
        { label: "You used Tab completion in a command", done: ev.some((e) => e.usedTab && e.ok) },
        { label: "You end in Code/beacon-yard", done: sameSegs(shell.cwd, YARD) },
      ];
    }
    case "git-version":
      return [{ label: "Run git --version", done: ev.some((e) => e.cmd === "git" && e.ok && /--version/.test(e.line)) }];
  }
}

export function reached(steps: GoalStep[]): boolean {
  return steps.length > 0 && steps.every((s) => s.done);
}
