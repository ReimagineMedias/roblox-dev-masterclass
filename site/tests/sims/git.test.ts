import assert from "node:assert/strict";
import { test } from "node:test";
import { diffLines, hunks, merge3, splitLines } from "../../src/sims/git/diff";
import { clearMessage, evaluate, pickGoal, reached, type GitGoalId } from "../../src/sims/git/goals";
import { asciiGraph } from "../../src/sims/git/graph";
import { CONFIG_BASE, createSandbox, FILE, setValue } from "../../src/sims/git/presets";
import type { GitSandbox } from "../../src/sims/git/sandbox";

function sh(g: GitSandbox, ...lines: string[]): string {
  let text = "";
  for (const l of lines) text = g.run(l).out.map((e) => e.text).join("\n");
  return text;
}

const edit = (g: GitSandbox, key: string, value: number | string) => g.setWork(FILE, setValue(g.repo.work[FILE] as string, key, value));
const goal = (id: GitGoalId, g: GitSandbox) => reached(evaluate(id, g));

test("status in an empty repository matches the lesson", () => {
  const g = createSandbox("empty");
  assert.equal(
    sh(g, "git status"),
    [
      "On branch main",
      "",
      "No commits yet",
      "",
      "Untracked files:",
      '  (use "git add <file>..." to include in what will be committed)',
      "\tConfig.luau",
      "",
      'nothing added to commit but untracked files present (use "git add" to track)',
    ].join("\n"),
  );
});

test("first commit output, then a clean tree", () => {
  const g = createSandbox("empty");
  sh(g, "git add Config.luau");
  assert.match(sh(g, "git status"), /Changes to be committed:\n {2}\(use "git rm --cached <file>..." to unstage\)\n\tnew file: {3}Config\.luau\n$/);
  const out = sh(g, 'git commit -m "Add Beacon Yard config"');
  assert.match(out, /^\[main \(root-commit\) [0-9a-f]{7}\] Add Beacon Yard config\n 1 file changed, 11 insertions\(\+\)\n create mode 100644 Config\.luau$/);
  assert.equal(sh(g, "git status"), "On branch main\nnothing to commit, working tree clean");
});

test("git diff shows a one-line change like the lesson", () => {
  const g = createSandbox("empty");
  sh(g, "git add Config.luau", 'git commit -m "Add Beacon Yard config"');
  edit(g, "COIN_VALUE", 10);
  const d = sh(g, "git diff").split("\n");
  assert.equal(d[0], "diff --git a/Config.luau b/Config.luau");
  assert.match(d[1] as string, /^index [0-9a-f]{7}\.\.[0-9a-f]{7} 100644$/);
  assert.deepEqual(d.slice(2), [
    "--- a/Config.luau",
    "+++ b/Config.luau",
    "@@ -1,7 +1,7 @@",
    " local Config = {",
    "\tROUND_SECONDS = 40,",
    "\tCOOLDOWN_SECONDS = 8,",
    "-\tCOIN_VALUE = 5,",
    "+\tCOIN_VALUE = 10,",
    "\tCOIN_RESPAWN_SECONDS = 4,",
    "\tWRENCH_DAMAGE = 34,",
    "\tWRENCH_RANGE = 14,",
  ].map((l) => (l.startsWith("\t") ? ` ${l}` : l)));
  assert.match(sh(g, "git status"), /Changes not staged for commit:[\s\S]*modified: {3}Config\.luau[\s\S]*no changes added to commit/);
  assert.equal(sh(g, "git diff --staged"), "");
  sh(g, "git add .");
  assert.equal(sh(g, "git diff"), "");
  assert.match(sh(g, "git diff --staged"), /^diff --git/);
});

test("commit -am, log --oneline and the empty-preset goal", () => {
  const g = createSandbox("empty");
  assert.equal(goal("first-commits", g), false);
  sh(g, "git add Config.luau", 'git commit -m "Add Beacon Yard config"');
  edit(g, "COIN_VALUE", 10);
  assert.match(sh(g, 'git commit -am "Double the coin value for testing"'), /^\[main [0-9a-f]{7}\] Double the coin value for testing\n 1 file changed, 1 insertion\(\+\), 1 deletion\(-\)$/);
  assert.match(sh(g, "git log --oneline"), /^[0-9a-f]{7} \(HEAD -> main\) Double the coin value for testing\n[0-9a-f]{7} Add Beacon Yard config$/);
  assert.equal(goal("first-commits", g), false);
  edit(g, "ROUND_SECONDS", 60);
  sh(g, 'git commit -am "Make rounds 60 seconds"');
  assert.equal(goal("first-commits", g), false, "needs git log --oneline afterwards");
  sh(g, "git log --oneline");
  assert.equal(goal("first-commits", g), true);
});

test("the empty goal rejects vague messages and repeated content", () => {
  const g = createSandbox("empty");
  sh(g, "git add .", 'git commit -m "stuff"');
  edit(g, "COIN_VALUE", 10);
  sh(g, 'git commit -am "fix"');
  edit(g, "COIN_VALUE", 11);
  sh(g, 'git commit -am "Raise the coin value"', "git log --oneline");
  assert.equal(goal("first-commits", g), false);
  assert.equal(clearMessage("stuff"), false);
  assert.equal(clearMessage("Raise the coin value"), true);
});

test("commit refuses when there is nothing to commit or no message", () => {
  const g = createSandbox("three-commits");
  const out = g.run('git commit -m "nothing"');
  assert.match(out.out.map((e) => e.text).join("\n"), /nothing to commit, working tree clean/);
  edit(g, "COIN_VALUE", 11);
  assert.match(sh(g, 'git commit -m "x"'), /no changes added to commit/);
  assert.match(sh(g, "git add .", "git commit"), /no text editor/);
  assert.match(sh(g, 'git commit -m ""'), /Aborting commit due to empty commit message/);
});

test("preset three-commits: branch, commit 60, switch back, main still says 40", () => {
  const g = createSandbox("three-commits");
  assert.equal(pickGoal("three-commits").id, "branch-and-back");
  assert.equal(goal("branch-and-back", g), false);
  assert.equal(sh(g, "git switch -c longer-rounds"), "Switched to a new branch 'longer-rounds'");
  edit(g, "ROUND_SECONDS", 60);
  sh(g, 'git commit -am "Make rounds 60 seconds"');
  assert.equal(goal("branch-and-back", g), false);
  assert.equal(sh(g, "git switch main"), "Switched to branch 'main'");
  assert.match(g.repo.work[FILE] as string, /ROUND_SECONDS = 40,/);
  assert.equal(goal("branch-and-back", g), true);
  assert.equal(sh(g, "git branch"), "  longer-rounds\n* main");
  assert.equal(sh(g, "git switch main"), "Already on 'main'");
});

test("goal fails when the 60 commit lands on main", () => {
  const g = createSandbox("three-commits");
  edit(g, "ROUND_SECONDS", 60);
  sh(g, 'git commit -am "Make rounds 60 seconds"', "git branch longer-rounds");
  assert.equal(goal("branch-and-back", g), false);
});

test("fast-forward merge prints the lesson's text", () => {
  const g = createSandbox("three-commits");
  sh(g, "git switch -c longer-rounds");
  edit(g, "ROUND_SECONDS", 60);
  sh(g, 'git commit -am "Make rounds 60 seconds"', "git switch main");
  const out = sh(g, "git merge longer-rounds");
  assert.match(out, /^Updating [0-9a-f]{7}\.\.[0-9a-f]{7}\nFast-forward\n Config\.luau \| 2 \+-\n 1 file changed, 1 insertion\(\+\), 1 deletion\(-\)$/);
  assert.match(g.repo.work[FILE] as string, /ROUND_SECONDS = 60,/);
  assert.equal(sh(g, "git merge longer-rounds"), "Already up to date.");
  assert.match(sh(g, "git branch -d longer-rounds"), /^Deleted branch longer-rounds \(was [0-9a-f]{7}\)\.$/);
});

test("switching with a conflicting uncommitted edit is refused, a harmless one is carried", () => {
  const g = createSandbox("three-commits");
  sh(g, "git switch -c longer-rounds");
  edit(g, "ROUND_SECONDS", 60);
  sh(g, 'git commit -am "Make rounds 60 seconds"', "git switch main");
  edit(g, "ROUND_SECONDS", 99);
  const r = g.run("git switch longer-rounds");
  assert.match(r.out.map((e) => e.text).join("\n"), /Your local changes to the following files would be overwritten by checkout:\n\tConfig\.luau\nPlease commit your changes or stash them before you switch branches\.\nAborting/);
  assert.equal(g.branchName, "main");
  sh(g, "git restore Config.luau", "git switch -c other");
  edit(g, "WALK_SPEED", 20);
  assert.equal(sh(g, "git switch main"), "M\tConfig.luau\nSwitched to branch 'main'");
});

test("two-branches: the merge conflict, the markers and the resolution goal", () => {
  const g = createSandbox("two-branches");
  assert.equal(pickGoal("two-branches#resolved").id, "resolved");
  assert.equal(g.branchName, "long-wrench");
  assert.equal(goal("resolved", g), false);
  sh(g, "git switch main");
  const out = sh(g, "git merge long-wrench");
  assert.equal(out, "Auto-merging Config.luau\nCONFLICT (content): Merge conflict in Config.luau\nAutomatic merge failed; fix conflicts and then commit the result.");
  const file = g.repo.work[FILE] as string;
  assert.match(file, /<<<<<<< HEAD\n\tWRENCH_RANGE = 10,\n=======\n\tWRENCH_RANGE = 20,\n>>>>>>> long-wrench\n/);
  const status = sh(g, "git status");
  assert.match(status, /You have unmerged paths\.\n {2}\(fix conflicts and run "git commit"\)\n {2}\(use "git merge --abort" to abort the merge\)/);
  assert.match(status, /Unmerged paths:\n {2}\(use "git add <file>..." to mark resolution\)\n\tboth modified: {3}Config\.luau/);
  assert.match(sh(g, 'git commit -m "Merge"'), /error: Committing is not possible because you have unmerged files\./);
  g.setWork(FILE, file.replace(/<<<<<<< HEAD\n\tWRENCH_RANGE = 10,\n=======\n\tWRENCH_RANGE = 20,\n>>>>>>> long-wrench\n/, "\tWRENCH_RANGE = 14,\n"));
  assert.equal(goal("resolved", g), false);
  sh(g, "git add Config.luau");
  assert.match(sh(g, "git status"), /All conflicts fixed but you are still merging\./);
  assert.match(sh(g, "git commit -m 'Merge long-wrench, keep 14 studs'"), /^\[main [0-9a-f]{7}\] Merge long-wrench, keep 14 studs$/);
  assert.equal(goal("resolved", g), true);
  const graph = sh(g, "git log --oneline --graph");
  assert.match(graph, /^\*   [0-9a-f]{7} \(HEAD -> main\) Merge long-wrench, keep 14 studs\n\|\\\n\* \| [0-9a-f]{7} Shorten the wrench range to 10\n\| \* [0-9a-f]{7} \(long-wrench\) Lengthen the wrench range to 20\n\|\/\n\* [0-9a-f]{7} Double the coin value for testing\n\* [0-9a-f]{7} Add Beacon Yard config$/);
});

test("the resolved goal fails while markers remain, even if committed", () => {
  const g = createSandbox("two-branches");
  sh(g, "git switch main", "git merge long-wrench", "git add Config.luau", 'git commit -m "Merge long-wrench"');
  assert.equal(goal("resolved", g), false);
});

test("merge --abort restores the pre-merge state", () => {
  const g = createSandbox("two-branches");
  sh(g, "git switch main", "git merge long-wrench");
  sh(g, "git merge --abort");
  assert.equal(g.repo.merge, null);
  assert.match(g.repo.work[FILE] as string, /WRENCH_RANGE = 10,/);
  assert.equal(sh(g, "git status"), "On branch main\nnothing to commit, working tree clean");
  assert.match(sh(g, "git merge --abort"), /There is no merge to abort/);
});

test("a clean merge of different lines makes a merge commit", () => {
  const g = createSandbox("three-commits");
  sh(g, "git switch -c speedy");
  edit(g, "WALK_SPEED", 20);
  sh(g, 'git commit -am "Walk faster"', "git switch main");
  edit(g, "COIN_VALUE", 12);
  sh(g, 'git commit -am "Raise the coin value"');
  const out = sh(g, "git merge speedy");
  assert.match(out, /^Auto-merging Config\.luau\nMerge made by the 'ort' strategy\.\n Config\.luau \| 2 \+-\n 1 file changed, 1 insertion\(\+\), 1 deletion\(-\)$/);
  assert.match(g.repo.work[FILE] as string, /COIN_VALUE = 12,[\s\S]*WALK_SPEED = 20,/);
  assert.match(sh(g, "git log --oneline -1"), /Merge branch 'speedy'/);
  assert.equal(sh(g, "git merge --no-ff speedy"), "Already up to date.");
});

test("restore and restore --staged", () => {
  const g = createSandbox("three-commits");
  edit(g, "COIN_VALUE", 99);
  sh(g, "git add Config.luau");
  assert.match(sh(g, "git status"), /Changes to be committed:/);
  assert.equal(sh(g, "git restore --staged Config.luau"), "");
  assert.match(sh(g, "git status"), /Changes not staged for commit:/);
  assert.match(g.repo.work[FILE] as string, /COIN_VALUE = 99,/);
  const r = g.run("git restore Config.luau");
  assert.match(g.repo.work[FILE] as string, /COIN_VALUE = 10,/);
  assert.ok(r.notes.some((n) => /for good/.test(n)));
  assert.match(sh(g, "git restore nothing.txt"), /error: pathspec 'nothing.txt' did not match any file\(s\) known to git/);
});

test("revert adds a new commit that undoes an old one", () => {
  const g = createSandbox("three-commits");
  const second = Object.values(g.repo.commits).find((c) => c.message.startsWith("Double"))?.id as string;
  assert.match(sh(g, "git revert 09fc183"), /^Auto-merging Config\.luau\n\[main [0-9a-f]{7}\] Revert "Double the coin value for testing"\n Date: .*\n 1 file changed, 1 insertion\(\+\), 1 deletion\(-\)$/);
  assert.match(g.repo.work[FILE] as string, /COIN_VALUE = 5,/);
  assert.equal(sh(g, "git log --oneline").split("\n").length, 4);
  assert.ok(g.repo.commits[second]);
  edit(g, "COIN_VALUE", 1);
  assert.match(sh(g, "git revert HEAD"), /your local changes would be overwritten by revert/);
});

test("reset --soft keeps the work staged, --hard needs a second entry", () => {
  const g = createSandbox("three-commits");
  assert.equal(sh(g, "git reset --soft HEAD~1"), "");
  assert.match(sh(g, "git status"), /Changes to be committed:[\s\S]*modified: {3}Config\.luau/);
  assert.match(g.repo.work[FILE] as string, /WALK_SPEED = 18,/);
  const first = g.run("git reset --hard 5b92ddb");
  assert.deepEqual(first.out.map((e) => [e.kind, e.text]), [["err", "This throws away uncommitted work and moves the branch. Type it again to confirm."]]);
  assert.match(g.repo.work[FILE] as string, /WALK_SPEED = 18,/);
  assert.match(sh(g, "git reset --hard 5b92ddb"), /^HEAD is now at 5b92ddb Add Beacon Yard config$/);
  assert.match(g.repo.work[FILE] as string, /COIN_VALUE = 5,/);
  assert.equal(sh(g, "git log --oneline").split("\n").length, 1);
  g.run("git reset --hard HEAD");
  sh(g, "git status");
  assert.match(sh(g, "git reset --hard HEAD"), /This throws away/, "another command cancels the confirmation");
});

test("mixed reset keeps edits, unstages them", () => {
  const g = createSandbox("three-commits");
  assert.match(sh(g, "git reset HEAD~1"), /^Unstaged changes after reset:\nM\tConfig\.luau$/);
  assert.match(sh(g, "git status"), /Changes not staged for commit:/);
});

test(".gitignore hides files from status and git add .", () => {
  const g = createSandbox("three-commits");
  sh(g, 'echo "build/" > .gitignore', 'echo "*.rbxl" >> .gitignore', "touch test-place.rbxl", "touch build/BeaconYard.rbxlx", "touch notes.txt");
  const s = sh(g, "git status");
  assert.match(s, /Untracked files:[\s\S]*\t\.gitignore\n\tnotes\.txt\n/);
  assert.doesNotMatch(s, /rbxl|build/);
  sh(g, "git add .");
  assert.deepEqual(Object.keys(g.repo.index).sort(), [".gitignore", "Config.luau", "notes.txt"]);
  assert.match(sh(g, "git add test-place.rbxl"), /The following paths are ignored by one of your \.gitignore files:\ntest-place\.rbxl/);
  assert.match(sh(g, "cat .gitignore"), /^build\/\n\*\.rbxl$/);
});

test("branch, switch and error messages", () => {
  const g = createSandbox("three-commits");
  assert.equal(sh(g, "git branch wip"), "");
  assert.match(sh(g, "git branch wip"), /fatal: a branch named 'wip' already exists/);
  assert.match(sh(g, "git switch nope"), /fatal: invalid reference: nope/);
  assert.match(sh(g, "git branch -d wip"), /^Deleted branch wip/);
  sh(g, "git switch -c feature");
  edit(g, "COIN_VALUE", 3);
  sh(g, 'git commit -am "Try a cheaper coin"', "git switch main");
  assert.match(sh(g, "git branch -d feature"), /error: the branch 'feature' is not fully merged\./);
  assert.match(sh(g, "git branch -D feature"), /^Deleted branch feature/);
  assert.match(sh(g, "git comit"), /git: 'comit' is not a git command\. See 'git --help'\.\n\nThe most similar command is\n\tcommit/);
  assert.equal(sh(g, "git checkout -b other"), "Switched to a new branch 'other'");
  assert.match(sh(g, "git log --graph --oneline --all"), /^\* /);
});

test("git commands outside a repository, and git init", () => {
  const g = createSandbox("fresh");
  assert.equal(sh(g, "git status"), "fatal: not a git repository (or any of the parent directories): .git");
  assert.equal(sh(g, "git init -b main"), "Initialized empty Git repository in /Users/you/Code/practice/.git/");
  assert.match(sh(g, "git init"), /^Reinitialized existing Git repository/);
  assert.equal(goal("init-commit", g), false);
  sh(g, "git add .", 'git commit -m "Add the config"');
  assert.equal(goal("init-commit", g), true);
  assert.equal(sh(g, "git --version"), "git version 2.47.0");
  assert.equal(sh(g, "git log -1 --oneline").split("\n").length, 1);
});

test("git commit --amend rewrites the last message", () => {
  const g = createSandbox("three-commits");
  assert.match(sh(g, 'git commit --amend -m "Slow the respawn to six seconds"'), /^\[main [0-9a-f]{7}\] Slow the respawn to six seconds\n Date: /);
  assert.match(sh(g, "git log --oneline -1"), /Slow the respawn to six seconds/);
  assert.equal(sh(g, "git log --oneline").split("\n").length, 3);
});

test("full git log and show", () => {
  const g = createSandbox("three-commits");
  const log = sh(g, "git log -1");
  assert.match(log, /^commit [0-9a-f]{40} \(HEAD -> main\)\nAuthor: You <you@example\.com>\nDate: {3}\w{3} \w{3} \d+ [\d:]{8} 2026 \+0000\n\n {4}Raise the walk speed to 18$/);
  assert.match(sh(g, "git show HEAD"), /^commit [0-9a-f]{40}[\s\S]*diff --git a\/Config\.luau/);
});

test("tab completion for git words, branches and files", () => {
  const g = createSandbox("three-commits");
  assert.equal(g.complete("git sw").input, "git switch ");
  assert.deepEqual(g.complete("git s").options, ["show", "status", "switch"]);
  assert.equal(g.complete("git switch ma").input, "git switch main ");
  assert.equal(g.complete("git add Con").input, "git add Config.luau ");
});

test("diff helpers: hunks merge close changes, merge3 is line based", () => {
  assert.deepEqual(diffLines(["a", "b"], ["a", "c"]).map((o) => o.t), [" ", "-", "+"]);
  assert.equal(hunks("a\n", "a\n").length, 0);
  assert.deepEqual(hunks("", "x\ny\n"), ["@@ -0,0 +1,2 @@", "+x", "+y"]);
  const m = merge3(splitLines("a\nb\nc\nd\n"), splitLines("a\nB\nc\nd\n"), splitLines("a\nb\nc\nD\n"), { ours: "HEAD", theirs: "x" });
  assert.deepEqual(m.lines, ["a", "B", "c", "D"]);
  assert.equal(m.conflict, false);
  const c = merge3(splitLines("a\nb\nc\n"), splitLines("a\nB\nc\n"), splitLines("a\nZ\nc\n"), { ours: "HEAD", theirs: "x" });
  assert.deepEqual(c.lines, ["a", "<<<<<<< HEAD", "B", "=======", "Z", ">>>>>>> x", "c"]);
  assert.equal(CONFIG_BASE.split("\n").length, 12);
});

test("asciiGraph draws a fork that is not merged", () => {
  const rows = asciiGraph([
    { id: "s1", parents: ["base"] },
    { id: "m1", parents: ["base"] },
    { id: "base", parents: [] },
  ]);
  assert.deepEqual(rows.map((r) => [r.prefix.trimEnd(), r.after.map((x) => x.trimEnd())]), [["*", []], ["| *", ["|/"]], ["*", []]]);
});

test("unknown commands and helpers", () => {
  const g = createSandbox("empty");
  assert.equal(sh(g, "foo"), "zsh: command not found: foo");
  assert.equal(sh(g, "ls"), "Config.luau");
  assert.match(sh(g, "cat Config.luau"), /^local Config = \{/);
  assert.equal(sh(g, "cat nothing"), "cat: nothing: No such file or directory");
  assert.equal(g.run("clear").clear, true);
});
