/**
 * The virtual file system of the terminal sandbox. Framework free.
 * A path is a list of segments from the root; the root has no name.
 * PowerShell shows the root as C:\ and zsh shows it as /, over the same tree.
 */

export interface FileNode {
  kind: "file";
  content: string;
  mtime: number;
}

export interface DirNode {
  kind: "dir";
  children: Record<string, Node>;
  mtime: number;
}

export type Node = FileNode | DirNode;
export type Segs = string[];

export const HOME: Segs = ["Users", "you"];
/** 13 Nov 2026, 14:14 local time, the date every preset file carries. */
export const BASE_TIME = new Date(2026, 10, 13, 14, 14).getTime();

export const file = (content = "", mtime = BASE_TIME): FileNode => ({ kind: "file", content, mtime });
export const dir = (children: Record<string, Node> = {}, mtime = BASE_TIME): DirNode => ({ kind: "dir", children, mtime });

export function childKey(d: DirNode, name: string): string | undefined {
  if (Object.hasOwn(d.children, name)) return name;
  const lower = name.toLowerCase();
  return Object.keys(d.children).find((k) => k.toLowerCase() === lower);
}

export interface Found {
  node: Node;
  /** The path with the real capitalisation of every name. */
  canon: Segs;
}

export function lookup(root: DirNode, segs: Segs): Found | null {
  let node: Node = root;
  const canon: Segs = [];
  for (const s of segs) {
    if (node.kind !== "dir") return null;
    const key = childKey(node, s);
    if (key === undefined) return null;
    node = node.children[key] as Node;
    canon.push(key);
  }
  return { node, canon };
}

export function getDir(root: DirNode, segs: Segs): DirNode | null {
  const f = lookup(root, segs);
  return f && f.node.kind === "dir" ? f.node : null;
}

export function sameSegs(a: Segs, b: Segs): boolean {
  return a.length === b.length && a.every((s, i) => s.toLowerCase() === (b[i] ?? "").toLowerCase());
}

export function startsWith(path: Segs, prefix: Segs): boolean {
  return prefix.length <= path.length && prefix.every((s, i) => s.toLowerCase() === (path[i] ?? "").toLowerCase());
}

export function sortedNames(d: DirNode, dirsFirst: boolean): string[] {
  const names = Object.keys(d.children);
  const cmp = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });
  if (!dirsFirst) return names.sort(cmp);
  const isDir = (n: string) => (d.children[n] as Node).kind === "dir";
  return names.sort((a, b) => Number(isDir(b)) - Number(isDir(a)) || cmp(a, b));
}

/** Copy a node and everything under it. */
export function cloneNode(n: Node, mtime: number): Node {
  if (n.kind === "file") return file(n.content, mtime);
  const children: Record<string, Node> = {};
  for (const [k, v] of Object.entries(n.children)) children[k] = cloneNode(v, mtime);
  return dir(children, mtime);
}

export function size(n: Node): number {
  return n.kind === "file" ? new TextEncoder().encode(n.content).length : 0;
}

/** Match a name against a glob with * and ? (case-insensitive). */
export function globToRegExp(glob: string): RegExp {
  const body = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
  return new RegExp(`^${body}$`, "i");
}

const CONFIG = `local Config = {
\tROUND_SECONDS = 40,
\tCOOLDOWN_SECONDS = 8,
\tCOIN_VALUE = 5,
\tCOIN_RESPAWN_SECONDS = 4,
\tWRENCH_DAMAGE = 34,
\tWRENCH_RANGE = 14,
}

return Config
`;

const COIN_SERVICE = `local Config = require(game.ReplicatedStorage.Shared.Config)

local CoinService = {}

function CoinService.award(player)
\tplayer.Coins.Value += Config.COIN_VALUE
end

return CoinService
`;

export type PresetName = "home" | "beacon-yard" | "git-installed";

export function buildTree(preset: PresetName): DirNode {
  const you: Record<string, Node> = {
    Code: dir(),
    Documents: dir(),
    Downloads: dir({ "report.pdf": file("%PDF-1.7 (a pretend report)\n") }),
  };
  if (preset !== "home") {
    (you.Code as DirNode).children["beacon-yard"] = dir({
      "README.md": file("# Beacon Yard\n\nA small Roblox game about collecting coins in a shipyard.\n"),
      "default.project.json": file('{\n  "name": "BeaconYard",\n  "tree": { "$className": "DataModel" }\n}\n'),
      ".gitignore": file("build/\n*.rbxl\nsourcemap.json\n"),
      src: dir({
        server: dir({ "CoinService.luau": file(COIN_SERVICE) }),
        shared: dir({ "Config.luau": file(CONFIG) }),
      }),
    });
  }
  return dir({ Users: dir({ you: dir(you) }) });
}
