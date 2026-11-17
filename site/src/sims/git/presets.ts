/** Starting repositories for the git-graph sandbox. */
import { emptyRepo, GitSandbox, type Tree } from "./sandbox";

export type GitPreset = "empty" | "three-commits" | "two-branches" | "fresh";

export const CONFIG_BASE = `local Config = {
\tROUND_SECONDS = 40,
\tCOOLDOWN_SECONDS = 8,
\tCOIN_VALUE = 5,
\tCOIN_RESPAWN_SECONDS = 4,
\tWRENCH_DAMAGE = 34,
\tWRENCH_RANGE = 14,
\tWALK_SPEED = 16,
}

return Config
`;

export const FILE = "Config.luau";

/** Replace `KEY = old` with `KEY = value` in a Config.luau text. */
export function setValue(text: string, key: string, value: number | string): string {
  return text.replace(new RegExp(`^(\\t${key} = )[^,\\n]+`, "m"), `$1${value}`);
}

export function normalizePreset(name?: string): GitPreset {
  return name === "three-commits" || name === "two-branches" || name === "fresh" ? name : "empty";
}

/** A sandbox in the starting state of a preset. */
export function createSandbox(preset: GitPreset): GitSandbox {
  if (preset === "fresh") {
    const g = new GitSandbox(emptyRepo(false));
    g.repo.work[FILE] = CONFIG_BASE;
    return g;
  }
  const g = new GitSandbox(emptyRepo(true));
  g.repo.work[FILE] = CONFIG_BASE;
  if (preset === "empty") return g;
  const v1: Tree = { [FILE]: CONFIG_BASE };
  const v2: Tree = { [FILE]: setValue(CONFIG_BASE, "COIN_VALUE", 10) };
  const c1 = g.seed("Add Beacon Yard config", v1, "5b92ddb");
  const c2 = g.seed("Double the coin value for testing", v2, "09fc183", c1.id);
  if (preset === "three-commits") {
    const v3: Tree = { [FILE]: setValue(v2[FILE] as string, "WALK_SPEED", 18) };
    const c3 = g.seed("Raise the walk speed to 18", v3, "e3a41c7", c2.id);
    g.repo.branches.main = c3.id;
    g.repo.work = { ...v3 };
    g.repo.index = { ...v3 };
    return g;
  }
  const vLong: Tree = { [FILE]: setValue(v2[FILE] as string, "WRENCH_RANGE", 20) };
  const vMain: Tree = { [FILE]: setValue(v2[FILE] as string, "WRENCH_RANGE", 10) };
  const cLong = g.seed("Lengthen the wrench range to 20", vLong, "8c05e7a", c2.id);
  const cMain = g.seed("Shorten the wrench range to 10", vMain, "3b1d9f2", c2.id);
  g.repo.branches.main = cMain.id;
  g.repo.branches["long-wrench"] = cLong.id;
  g.repo.head = { branch: "long-wrench" };
  g.repo.work = { ...vLong };
  g.repo.index = { ...vLong };
  return g;
}
