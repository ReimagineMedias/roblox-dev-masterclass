// Syncs content/data/milestones.json with the git tags of the game repo.
// For every milestone whose tag exists, sets status "tagged" and fills
// files / added / removed from `git diff --shortstat <previous tag> <tag>`.
// Usage: node scripts/sync-milestones.mjs [path-to-game-repo]
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dataPath = resolve(here, "../../content/data/milestones.json");
const gameDirs = [process.argv[2], resolve(here, "../../game"), resolve(here, "../../../beacon-yard")].filter(Boolean);
const game = gameDirs.find((d) => existsSync(join(d, ".git")) || existsSync(join(d, "HEAD")));
if (!game) {
  console.error("No game repo found. Pass its path as the first argument.");
  process.exit(1);
}

const git = (...args) => execFileSync("git", ["-C", game, ...args], { encoding: "utf8" }).trim();
const tags = new Set(git("tag").split(/\r?\n/).filter(Boolean));
const data = JSON.parse(readFileSync(dataPath, "utf8"));

let previous = null;
let changed = 0;
for (const milestone of data.milestones) {
  if (tags.has(milestone.tag)) {
    const next = { ...milestone, status: "tagged" };
    if (previous) {
      const stat = git("diff", "--shortstat", previous, milestone.tag);
      const files = /(\d+) files? changed/.exec(stat);
      const added = /(\d+) insertions?/.exec(stat);
      const removed = /(\d+) deletions?/.exec(stat);
      next.files = files ? Number(files[1]) : 0;
      next.added = added ? Number(added[1]) : 0;
      next.removed = removed ? Number(removed[1]) : 0;
    }
    if (JSON.stringify(next) !== JSON.stringify(milestone)) {
      Object.assign(milestone, next);
      changed += 1;
    }
    previous = milestone.tag;
  }
}
writeFileSync(dataPath, `${JSON.stringify(data, null, 2)}\n`);
console.log(`milestones synced from ${game}: ${changed} updated, ${tags.size} tags in the game repo`);
