/**
 * A pretend Git for the git-graph sandbox. One repository, a flat working
 * folder of text files, and the commands the Git lesson teaches. Output text
 * follows Git 2.4x/2.5x. Framework free.
 */
import { diffLines, hasMarkers, hunks, merge3, splitLines, stat } from "./diff";
import { asciiGraph } from "./graph";

export type Tree = Record<string, string>;

export interface Commit {
  id: string;
  message: string;
  parents: string[];
  tree: Tree;
  seq: number;
}

export interface MergeState {
  kind: "merge" | "revert";
  /** The commit being merged in or reverted. */
  other: string;
  label: string;
  message: string;
  conflicts: string[];
}

export interface Repo {
  init: boolean;
  commits: Record<string, Commit>;
  branches: Record<string, string>;
  head: { branch: string } | { commit: string };
  work: Tree;
  index: Tree;
  merge: MergeState | null;
  seq: number;
  /** The `git reset --hard` line waiting for a second, identical entry. */
  confirm: string | null;
  config: Record<string, string>;
}

export interface Entry {
  kind: "out" | "err";
  text: string;
}

export interface GitResult {
  out: Entry[];
  notes: string[];
  clear: boolean;
}

export interface GitEvent {
  line: string;
  args: string[];
  ok: boolean;
  /** Commits printed by a log command. */
  printed: number;
}

const CLOCK_START = Date.UTC(2026, 10, 23, 10, 0, 0);
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const GIT_COMMANDS = ["add", "branch", "checkout", "commit", "config", "diff", "init", "log", "merge", "reset", "restore", "revert", "show", "status", "switch"];

export function sha40(input: string): string {
  let out = "";
  for (let k = 0; k < 5; k++) {
    let h = (0x811c9dc5 ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    h ^= h >>> 12;
    out += (h >>> 0).toString(16).padStart(8, "0");
  }
  return out;
}

export const short = (id: string): string => id.slice(0, 7);
const blobId = (text: string): string => sha40(`blob ${text}`).slice(0, 7);
const firstLine = (m: string): string => m.split("\n")[0] ?? "";
const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? "" : "s"}`;

function fmtDate(seq: number): string {
  const d = new Date(CLOCK_START + seq * 4 * 60_000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} ${d.getUTCFullYear()} +0000`;
}

function tokenize(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let have = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i] as string;
    if (c === '"' || c === "'") {
      const end = line.indexOf(c, i + 1);
      cur += line.slice(i + 1, end === -1 ? line.length : end);
      have = true;
      i = end === -1 ? line.length : end;
    } else if (c === "\\" && line[i + 1] !== undefined && line[i + 1] !== "\\") {
      cur += line[i + 1];
      have = true;
      i++;
    } else if (/\s/.test(c)) {
      if (have) out.push(cur);
      cur = "";
      have = false;
    } else if (c === ">" || c === ";") {
      if (have) out.push(cur);
      cur = "";
      have = false;
      if (c === ">" && line[i + 1] === ">") {
        out.push(">>");
        i++;
      } else out.push(c);
    } else {
      cur += c;
      have = true;
    }
  }
  if (have) out.push(cur);
  return out;
}

function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) (d[0] as number[])[j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      (d[i] as number[])[j] = Math.min(((d[i - 1] as number[])[j] as number) + 1, ((d[i] as number[])[j - 1] as number) + 1, ((d[i - 1] as number[])[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1));
  return (d[a.length] as number[])[b.length] as number;
}

function globToRe(glob: string): RegExp {
  const body = glob.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]");
  return new RegExp(body);
}

export class GitSandbox {
  repo: Repo;
  events: GitEvent[] = [];
  private buf: Entry[] = [];
  private notes: string[] = [];
  private cleared = false;
  private ok = true;
  private printed = 0;

  constructor(repo: Repo) {
    this.repo = repo;
  }

  // ---------- plumbing ----------

  private out(...lines: string[]): void {
    for (const l of lines) for (const part of l.split("\n")) this.buf.push({ kind: "out", text: part });
  }

  private err(...lines: string[]): void {
    for (const l of lines) for (const part of l.split("\n")) this.buf.push({ kind: "err", text: part });
  }

  private note(text: string): void {
    this.notes.push(text);
  }

  private fail(...lines: string[]): void {
    this.err(...lines);
    this.ok = false;
  }

  get headId(): string | undefined {
    const h = this.repo.head;
    return "branch" in h ? this.repo.branches[h.branch] : h.commit;
  }

  get branchName(): string | null {
    return "branch" in this.repo.head ? this.repo.head.branch : null;
  }

  private commit(id: string | undefined): Commit | undefined {
    return id ? this.repo.commits[id] : undefined;
  }

  headTree(): Tree {
    return this.commit(this.headId)?.tree ?? {};
  }

  ancestors(id: string): Set<string> {
    const seen = new Set<string>();
    const stack = [id];
    while (stack.length) {
      const cur = stack.pop() as string;
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...(this.commit(cur)?.parents ?? []));
    }
    return seen;
  }

  /** First-parent chain from a commit, newest first. */
  chain(id: string | undefined): Commit[] {
    const out: Commit[] = [];
    for (let c = this.commit(id); c; c = this.commit(c.parents[0])) out.push(c);
    return out;
  }

  private mergeBase(a: string, b: string): string | undefined {
    const other = this.ancestors(b);
    let best: Commit | undefined;
    for (const id of this.ancestors(a)) {
      const c = this.commit(id);
      if (c && other.has(id) && (!best || c.seq > best.seq)) best = c;
    }
    return best?.id;
  }

  /** Turn a branch name, HEAD, HEAD~2, main^ or a commit id prefix into a commit id. */
  resolveRev(spec: string): string | null {
    const m = /^(.*?)((?:[~^]\d*)*)$/.exec(spec) as RegExpExecArray;
    const base = m[1] as string;
    let id: string | undefined;
    if (base === "HEAD" || base === "@") id = this.headId;
    else if (Object.hasOwn(this.repo.branches, base)) id = this.repo.branches[base];
    else if (/^[0-9a-f]{4,40}$/i.test(base)) {
      const hits = Object.keys(this.repo.commits).filter((k) => k.startsWith(base.toLowerCase()));
      if (hits.length === 1) id = hits[0];
    }
    if (!id) return null;
    for (const [, kind, n] of (m[2] as string).matchAll(/([~^])(\d*)/g)) {
      const c = this.commit(id);
      if (!c) return null;
      const count = n === "" ? 1 : Number(n);
      if (kind === "~") for (let i = 0; i < count && id; i++) id = this.commit(id)?.parents[0];
      else id = count === 0 ? id : c.parents[count - 1];
      if (!id) return null;
    }
    return id;
  }

  private newCommit(message: string, parents: string[], tree: Tree, pin?: string): Commit {
    const seq = ++this.repo.seq;
    const full = sha40(`${parents.join(",")}|${JSON.stringify(tree)}|${message}|${seq}`);
    const id = pin ? pin + full.slice(pin.length) : full;
    const c: Commit = { id, message, parents, tree: { ...tree }, seq };
    this.repo.commits[id] = c;
    return c;
  }

  /** Add a commit directly (presets). */
  seed(message: string, tree: Tree, pin: string, parent?: string): Commit {
    return this.newCommit(message, parent ? [parent] : [], tree, pin);
  }

  private moveHead(id: string): void {
    const h = this.repo.head;
    if ("branch" in h) this.repo.branches[h.branch] = id;
    else this.repo.head = { commit: id };
  }

  // ---------- working folder ----------

  setWork(path: string, text: string): void {
    this.repo.work[path] = text;
  }

  ignored(path: string): boolean {
    const rules = splitLines(this.repo.work[".gitignore"] ?? "").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !l.startsWith("!"));
    return rules.some((rule) => {
      const dirOnly = rule.endsWith("/");
      const pat = rule.replace(/\/$/, "").replace(/^\//, "");
      const anchored = rule.replace(/\/$/, "").includes("/");
      const re = globToRe(pat).source;
      const test = new RegExp(`${anchored ? "^" : "(^|/)"}${re}${dirOnly ? "/.+" : "(/.*)?"}$`);
      return test.test(path);
    });
  }

  private matches(path: string, spec: string): boolean {
    if (spec === "." || spec === "./") return true;
    const clean = spec.replace(/^\.\//, "").replace(/\/$/, "");
    if (/[*?]/.test(clean)) return new RegExp(`^${globToRe(clean).source}$`).test(path) || new RegExp(`^${globToRe(clean).source}/`).test(path);
    return path === clean || path.startsWith(`${clean}/`);
  }

  // ---------- status computations ----------

  private staged(): { path: string; kind: "new file" | "modified" | "deleted" }[] {
    const head = this.headTree();
    const paths = new Set([...Object.keys(head), ...Object.keys(this.repo.index)]);
    const rows: { path: string; kind: "new file" | "modified" | "deleted" }[] = [];
    for (const p of [...paths].sort()) {
      if (this.repo.merge?.conflicts.includes(p)) continue;
      const h = head[p];
      const i = this.repo.index[p];
      if (h === undefined && i !== undefined) rows.push({ path: p, kind: "new file" });
      else if (h !== undefined && i === undefined) rows.push({ path: p, kind: "deleted" });
      else if (h !== i) rows.push({ path: p, kind: "modified" });
    }
    return rows;
  }

  private unstaged(): { path: string; kind: "modified" | "deleted" }[] {
    const rows: { path: string; kind: "modified" | "deleted" }[] = [];
    for (const p of Object.keys(this.repo.index).sort()) {
      if (this.repo.merge?.conflicts.includes(p)) continue;
      const w = this.repo.work[p];
      if (w === undefined) rows.push({ path: p, kind: "deleted" });
      else if (w !== this.repo.index[p]) rows.push({ path: p, kind: "modified" });
    }
    return rows;
  }

  private untracked(): string[] {
    const tracked = Object.keys(this.repo.index);
    const files = Object.keys(this.repo.work)
      .filter((p) => this.repo.index[p] === undefined && !this.ignored(p))
      .sort();
    const shown = new Set<string>();
    for (const p of files) {
      const top = p.split("/")[0] as string;
      const grouped = p.includes("/") && !tracked.some((t) => t.startsWith(`${top}/`));
      shown.add(grouped ? `${top}/` : p);
    }
    return [...shown];
  }

  /** True when nothing differs between HEAD, the index and the working folder. */
  clean(): boolean {
    return this.staged().length === 0 && this.unstaged().length === 0 && this.untracked().length === 0 && !this.repo.merge;
  }

  /** True when tracked files match the last commit everywhere. */
  treesMatch(): boolean {
    return this.staged().length === 0 && this.unstaged().length === 0 && !this.repo.merge;
  }

  private statusLines(): string[] {
    const r = this.repo;
    const lines: string[] = [];
    const b = this.branchName;
    lines.push(b ? `On branch ${b}` : `HEAD detached at ${short(this.headId ?? "")}`);
    const unborn = this.headId === undefined;
    if (unborn) lines.push("", "No commits yet", "");
    const staged = this.staged();
    const unstaged = this.unstaged();
    const untracked = this.untracked();
    if (r.merge) {
      if (r.merge.conflicts.length) {
        lines.push("You have unmerged paths.", `  (fix conflicts and run "git ${r.merge.kind === "revert" ? "revert --continue" : "commit"}")`, `  (use "git ${r.merge.kind} --abort" to abort the ${r.merge.kind})`, "");
      } else {
        lines.push(`All conflicts fixed but you are still ${r.merge.kind === "revert" ? "reverting" : "merging"}.`, `  (use "git ${r.merge.kind === "revert" ? "revert --continue" : "commit"}" to conclude ${r.merge.kind === "revert" ? "revert" : "merge"})`, "");
      }
    }
    if (staged.length) {
      lines.push("Changes to be committed:", unborn ? '  (use "git rm --cached <file>..." to unstage)' : '  (use "git restore --staged <file>..." to unstage)');
      for (const s of staged) lines.push(`\t${(s.kind + ":").padEnd(12)}${s.path}`);
      lines.push("");
    }
    if (r.merge?.conflicts.length) {
      lines.push("Unmerged paths:", '  (use "git add <file>..." to mark resolution)');
      for (const p of r.merge.conflicts) lines.push(`\t${"both modified:".padEnd(17)}${p}`);
      lines.push("");
    }
    if (unstaged.length) {
      lines.push("Changes not staged for commit:", '  (use "git add <file>..." to update what will be committed)', '  (use "git restore <file>..." to discard changes in working directory)');
      for (const s of unstaged) lines.push(`\t${(s.kind + ":").padEnd(12)}${s.path}`);
      lines.push("");
    }
    if (untracked.length) {
      lines.push("Untracked files:", '  (use "git add <file>..." to include in what will be committed)');
      for (const p of untracked) lines.push(`\t${p}`);
      lines.push("");
    }
    if (staged.length || r.merge) return lines;
    if (unstaged.length) lines.push('no changes added to commit (use "git add" and/or "git commit -a")');
    else if (untracked.length) lines.push('nothing added to commit but untracked files present (use "git add" to track)');
    else if (unborn) lines.push('nothing to commit (create/copy files and use "git add" to track)');
    else lines.push("nothing to commit, working tree clean");
    return lines;
  }

  // ---------- running a line ----------

  run(input: string): GitResult {
    this.buf = [];
    this.notes = [];
    this.cleared = false;
    const line = input.trim();
    if (!line) return this.result();
    const confirm = this.repo.confirm;
    this.repo.confirm = null;
    const toks = tokenize(line);
    const stmts: string[][] = [[]];
    for (const t of toks) {
      if (t === ";") stmts.push([]);
      else (stmts[stmts.length - 1] as string[]).push(t);
    }
    for (const stmt of stmts) {
      if (!stmt.length) continue;
      this.ok = true;
      this.printed = 0;
      this.statement(stmt, confirm, line);
      this.events.push({ line: stmt.join(" "), args: stmt, ok: this.ok, printed: this.printed });
    }
    return this.result();
  }

  private result(): GitResult {
    return { out: this.buf, notes: this.notes, clear: this.cleared };
  }

  private statement(stmt: string[], confirm: string | null, line: string): void {
    const redirect = stmt.findIndex((t) => t === ">" || t === ">>");
    let args = stmt;
    let target: { path: string; append: boolean } | null = null;
    if (redirect !== -1) {
      const to = stmt[redirect + 1];
      if (!to) return this.fail("zsh: parse error near `\\n'");
      target = { path: to, append: stmt[redirect] === ">>" };
      args = stmt.slice(0, redirect);
    }
    const [cmd, ...rest] = args as [string, ...string[]];
    switch (cmd) {
      case "git":
        this.git(rest, confirm, line);
        return;
      case "ls": {
        const all = rest.includes("-a") || rest.includes("-la");
        const names = new Set<string>();
        for (const p of Object.keys(this.repo.work)) {
          const top = p.split("/")[0] as string;
          if (all || !top.startsWith(".")) names.add(p.includes("/") ? `${top}/` : top);
        }
        if (all) this.out(".  ..  " + [...names].sort().join("  "));
        else this.out([...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })).join("  "));
        return;
      }
      case "cat": {
        for (const f of rest) {
          const text = this.repo.work[f];
          if (text === undefined) this.fail(`cat: ${f}: No such file or directory`);
          else this.out(text.replace(/\n$/, ""));
        }
        return;
      }
      case "touch":
        for (const f of rest) if (this.repo.work[f] === undefined) this.repo.work[f] = "";
        return;
      case "echo": {
        const text = rest.join(" ");
        if (!target) return this.out(text);
        const old = this.repo.work[target.path];
        this.repo.work[target.path] = target.append && old !== undefined ? `${old}${text}\n` : `${text}\n`;
        return;
      }
      case "rm": {
        const recursive = rest.some((a) => /^-[a-z]*[rR]/.test(a));
        for (const f of rest.filter((a) => !a.startsWith("-"))) {
          const keys = Object.keys(this.repo.work).filter((k) => k === f || (recursive && k.startsWith(`${f.replace(/\/$/, "")}/`)));
          if (!keys.length) this.fail(`rm: ${f}: No such file or directory`);
          for (const k of keys) delete this.repo.work[k];
        }
        if (this.ok) this.note("rm deleted the file from the working folder at once. If it was committed, git restore brings it back.");
        return;
      }
      case "clear":
        this.cleared = true;
        return;
      case "help":
        this.out("This practice repository understands:", "  git init | status | add | commit | log | diff | show | branch | switch | checkout", "      merge | restore | revert | reset | config", "  and the helpers ls, cat <file>, touch <file>, echo text > <file>, rm <file>, clear");
        return;
      default:
        this.fail(`zsh: command not found: ${cmd}`);
    }
  }

  // ---------- git ----------

  private git(args: string[], confirm: string | null, line: string): void {
    const [sub, ...rest] = args;
    if (sub === undefined) {
      this.out("usage: git [-v | --version] [-h | --help] <command> [<args>]", "", "These are common Git commands used in various situations:", "", "start a working area", "   init       Create an empty Git repository", "", "work on the current change", "   add        Add file contents to the index", "   restore    Restore working tree files", "", "examine the history and state", "   diff       Show changes between commits, commit and working tree, etc", "   log        Show commit logs", "   status     Show the working tree status", "", "grow, mark and tweak your common history", "   branch     List, create, or delete branches", "   commit     Record changes to the repository", "   merge      Join two or more development histories together", "   reset      Reset current HEAD to the specified state", "   switch     Switch branches");
      return;
    }
    if (sub === "--version" || sub === "version") return this.out("git version 2.47.0");
    if (!GIT_COMMANDS.includes(sub)) {
      this.fail(`git: '${sub}' is not a git command. See 'git --help'.`);
      const close = GIT_COMMANDS.filter((c) => lev(c, sub) <= 2);
      if (close.length) this.err("", `The most similar command${close.length > 1 ? "s are" : " is"}`, ...close.map((c) => `\t${c}`));
      return;
    }
    if (sub === "init") return this.cmdInit(rest);
    if (sub === "config") return this.cmdConfig(rest);
    if (!this.repo.init) return this.fail("fatal: not a git repository (or any of the parent directories): .git");
    switch (sub) {
      case "status": return this.cmdStatus(rest);
      case "add": return this.cmdAdd(rest);
      case "commit": return this.cmdCommit(rest);
      case "log": return this.cmdLog(rest);
      case "diff": return this.cmdDiff(rest);
      case "show": return this.cmdShow(rest);
      case "branch": return this.cmdBranch(rest);
      case "switch": return this.cmdSwitch(rest, false);
      case "checkout": return this.cmdSwitch(rest, true);
      case "merge": return this.cmdMerge(rest);
      case "restore": return this.cmdRestore(rest);
      case "revert": return this.cmdRevert(rest);
      case "reset": return this.cmdReset(rest, confirm, line);
    }
  }

  private cmdInit(a: string[]): void {
    const r = this.repo;
    const bi = a.findIndex((x) => x === "-b" || x === "--initial-branch");
    const name = bi !== -1 ? a[bi + 1] : (a.find((x) => x.startsWith("--initial-branch="))?.split("=")[1] ?? undefined);
    if (r.init) {
      this.out("Reinitialized existing Git repository in /Users/you/Code/practice/.git/");
      return;
    }
    r.init = true;
    r.head = { branch: name ?? "main" };
    this.out("Initialized empty Git repository in /Users/you/Code/practice/.git/");
    if (!name) this.note("Git used its default first branch name here. The lesson command is git init -b main.");
  }

  private cmdConfig(a: string[]): void {
    const rest = a.filter((x) => x !== "--global" && x !== "--local");
    const [key, value] = rest;
    if (!key) return this.fail("usage: git config [<options>]");
    if (value === undefined) {
      const v = this.repo.config[key];
      if (v === undefined) this.ok = false;
      else this.out(v);
      return;
    }
    this.repo.config[key] = value;
  }

  private cmdStatus(a: string[]): void {
    if (a.includes("-s") || a.includes("--short")) {
      const rows = new Map<string, [string, string]>();
      const mark = (k: string) => (k === "new file" ? "A" : k === "deleted" ? "D" : "M");
      for (const s of this.staged()) rows.set(s.path, [mark(s.kind), " "]);
      for (const s of this.unstaged()) rows.set(s.path, [rows.get(s.path)?.[0] ?? " ", mark(s.kind)]);
      for (const p of this.repo.merge?.conflicts ?? []) rows.set(p, ["U", "U"]);
      for (const [p, [x, y]] of [...rows].sort(([p1], [p2]) => p1.localeCompare(p2))) this.out(`${x}${y} ${p}`);
      for (const p of this.untracked()) this.out(`?? ${p}`);
      return;
    }
    this.out(...this.statusLines());
  }

  private cmdAdd(a: string[]): void {
    const r = this.repo;
    const flags = a.filter((x) => x.startsWith("-"));
    const specs = a.filter((x) => !x.startsWith("-"));
    const all = flags.includes("-A") || flags.includes("--all");
    const update = flags.includes("-u") || flags.includes("--update");
    for (const f of flags) if (!["-A", "--all", "-u", "--update", "-f", "--force"].includes(f)) return this.fail(`error: unknown option \`${f.replace(/^-+/, "")}'`, "usage: git add [<options>] [--] <pathspec>...");
    if (!specs.length && !all && !update) return this.fail("Nothing specified, nothing added.", 'hint: Maybe you wanted to say \'git add .\'?', 'hint: Turn this message off by running', 'hint: "git config advice.addEmptyPathspec false"');
    const force = flags.includes("-f") || flags.includes("--force");
    const ignoredHit: string[] = [];
    const targets = all || update ? ["."] : specs;
    let touched = false;
    for (const spec of targets) {
      const paths = new Set([...Object.keys(r.work), ...Object.keys(r.index)].filter((p) => this.matches(p, spec)));
      if (paths.size === 0) return this.fail(`fatal: pathspec '${spec}' did not match any files`);
      for (const p of paths) {
        const w = r.work[p];
        if (update && r.index[p] === undefined) continue;
        if (w === undefined) {
          delete r.index[p];
          touched = true;
        } else if (r.index[p] === undefined && this.ignored(p) && !force) {
          if (spec !== "." && !all) ignoredHit.push(p);
        } else {
          r.index[p] = w;
          touched = true;
        }
        const m = r.merge;
        if (m && m.conflicts.includes(p)) {
          m.conflicts = m.conflicts.filter((c) => c !== p);
          if (w !== undefined && hasMarkers(w)) this.note(`${p} still has conflict marker lines (<<<<<<<, =======, >>>>>>>). Git staged it anyway; edit the file first, then add it again.`);
        }
      }
    }
    void touched;
    if (ignoredHit.length) {
      this.fail("The following paths are ignored by one of your .gitignore files:", ...ignoredHit, "hint: Use -f if you really want to add them.", "hint: Turn this message off by running", 'hint: "git config advice.addIgnoredFile false"');
    }
  }

  private statLines(from: Tree, to: Tree, withModes: boolean): string[] {
    const paths = [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((p) => from[p] !== to[p]).sort();
    if (!paths.length) return [];
    const lines: string[] = [];
    let ins = 0;
    let del = 0;
    const rows = paths.map((p) => {
      const s = stat(from[p] ?? "", to[p] ?? "");
      ins += s.ins;
      del += s.del;
      return { p, s };
    });
    if (!withModes) {
      const w = Math.max(...rows.map((r) => r.p.length));
      const nw = Math.max(...rows.map((r) => String(r.s.ins + r.s.del).length));
      for (const { p, s } of rows) lines.push(` ${p.padEnd(w)} | ${String(s.ins + s.del).padStart(nw)} ${"+".repeat(s.ins)}${"-".repeat(s.del)}`);
    }
    lines.push(` ${plural(paths.length, "file")} changed${ins ? `, ${plural(ins, "insertion")}(+)` : ""}${del ? `, ${plural(del, "deletion")}(-)` : ""}`);
    if (withModes) {
      for (const p of paths) {
        if (from[p] === undefined) lines.push(` create mode 100644 ${p}`);
        else if (to[p] === undefined) lines.push(` delete mode 100644 ${p}`);
      }
    }
    return lines;
  }

  private cmdCommit(a: string[]): void {
    const r = this.repo;
    let all = false;
    let amend = false;
    let noEdit = false;
    let allowEmpty = false;
    const messages: string[] = [];
    for (let i = 0; i < a.length; i++) {
      const t = a[i] as string;
      if (t === "--amend") amend = true;
      else if (t === "--no-edit") noEdit = true;
      else if (t === "--allow-empty") allowEmpty = true;
      else if (t === "--message") messages.push(a[++i] ?? "");
      else if (t.startsWith("--message=")) messages.push(t.slice(10));
      else if (t === "--all") all = true;
      else if (t.startsWith("-") && !t.startsWith("--")) {
        const letters = t.slice(1);
        for (let k = 0; k < letters.length; k++) {
          const ch = letters[k];
          if (ch === "a") all = true;
          else if (ch === "m") {
            const rest = letters.slice(k + 1);
            messages.push(rest || (a[++i] ?? ""));
            break;
          } else return this.fail(`error: unknown switch \`${ch}'`);
        }
      } else if (t.startsWith("--")) return this.fail(`error: unknown option \`${t.slice(2)}'`);
    }
    const m = r.merge;
    if (m?.conflicts.length) {
      return this.fail(...m.conflicts.map((p) => `U\t${p}`), "error: Committing is not possible because you have unmerged files.", "hint: Fix them up in the work tree, and then use 'git add/rm <file>'", "hint: as appropriate to mark resolution and make a commit.", "fatal: Exiting because of an unresolved conflict.");
    }
    if (all) {
      for (const p of Object.keys(r.index)) {
        const w = r.work[p];
        if (w === undefined) delete r.index[p];
        else r.index[p] = w;
      }
    }
    const headCommit = this.commit(this.headId);
    const head = this.headTree();
    const changed = this.staged().length > 0;
    if (!changed && !m && !allowEmpty && !(amend && headCommit)) {
      this.out(...this.statusLines());
      this.ok = false;
      return;
    }
    let message = messages.join("\n\n").trim();
    if (!message) {
      if (m) message = m.message;
      else if (amend && noEdit && headCommit) message = headCommit.message;
      else if (messages.length === 0) {
        return this.fail('hint: The sandbox has no text editor. Add -m "your message" to the command.', "Aborting commit due to empty commit message.");
      } else return this.fail("Aborting commit due to empty commit message.");
    }
    if (amend && !headCommit) return this.fail("fatal: You have nothing to amend.");
    const parents = amend && headCommit ? headCommit.parents : m?.kind === "merge" ? [this.headId as string, m.other] : this.headId ? [this.headId] : [];
    const parentTree = amend && headCommit ? (this.commit(headCommit.parents[0])?.tree ?? {}) : head;
    const c = this.newCommit(message, parents, { ...r.index });
    this.moveHead(c.id);
    r.merge = null;
    const b = this.branchName;
    const where = b ?? "detached HEAD";
    const root = parents.length === 0 ? " (root-commit)" : "";
    this.out(`[${where}${root} ${short(c.id)}] ${firstLine(message)}`);
    if (amend) this.out(` Date: ${fmtDate(c.seq)}`);
    if (parents.length < 2) this.out(...this.statLines(parentTree, c.tree, true));
  }

  private decorations(id: string): string {
    const refs: string[] = [];
    const h = this.repo.head;
    const names = Object.keys(this.repo.branches).filter((n) => this.repo.branches[n] === id).sort();
    if ("branch" in h) {
      if (this.repo.branches[h.branch] === id) refs.push(`HEAD -> ${h.branch}`);
      refs.push(...names.filter((n) => n !== h.branch));
    } else {
      if (h.commit === id) refs.push("HEAD");
      refs.push(...names);
    }
    return refs.length ? ` (${refs.join(", ")})` : "";
  }

  private cmdLog(a: string[]): void {
    const flags = a.filter((x) => x.startsWith("-"));
    const oneline = flags.includes("--oneline");
    const graph = flags.includes("--graph");
    const everything = flags.includes("--all");
    let limit = Infinity;
    for (let i = 0; i < a.length; i++) {
      const t = a[i] as string;
      if (t === "-n") limit = Number(a[i + 1]);
      else if (/^-\d+$/.test(t)) limit = Number(t.slice(1));
      else if (t.startsWith("--max-count=")) limit = Number(t.slice(12));
    }
    const known = ["--oneline", "--graph", "--all", "--decorate", "-n", "--max-count"];
    for (const f of flags) if (!known.includes(f.split("=")[0] as string) && !/^-\d+$/.test(f)) return this.fail(`fatal: unrecognized argument: ${f}`);
    const revs = a.filter((x, i) => !x.startsWith("-") && a[i - 1] !== "-n");
    const starts: string[] = [];
    if (everything) starts.push(...Object.values(this.repo.branches), ...(this.headId ? [this.headId] : []));
    for (const rv of revs) {
      const id = this.resolveRev(rv);
      if (!id) return this.fail(`fatal: ambiguous argument '${rv}': unknown revision or path not in the working tree.`, "Use '--' to separate paths from revisions, like this:", "'git <command> [<revision>...] -- [<file>...]'");
      starts.push(id);
    }
    if (!starts.length) {
      if (!this.headId) return this.fail(`fatal: your current branch '${this.branchName ?? "HEAD"}' does not have any commits yet`);
      starts.push(this.headId);
    }
    const reach = new Set<string>();
    for (const s of starts) for (const id of this.ancestors(s)) reach.add(id);
    const list = [...reach].map((id) => this.repo.commits[id] as Commit).sort((x, y) => y.seq - x.seq).slice(0, limit);
    this.printed = list.length;
    const rows = graph ? asciiGraph(list) : [];
    list.forEach((c, i) => {
      const prefix = graph ? (rows[i] as { prefix: string }).prefix : "";
      if (oneline) this.out(`${prefix}${short(c.id)}${this.decorations(c.id)} ${firstLine(c.message)}`);
      else {
        const lines = [`${prefix}commit ${c.id}${this.decorations(c.id)}`];
        if (c.parents.length > 1) lines.push(`${prefix}Merge: ${c.parents.map(short).join(" ")}`);
        lines.push(`${prefix}Author: You <you@example.com>`, `${prefix}Date:   ${fmtDate(c.seq)}`, prefix.trimEnd(), ...c.message.split("\n").map((l) => `${prefix}    ${l}`.trimEnd()));
        if (!graph && i < list.length - 1) lines.push("");
        this.out(...lines);
      }
      if (graph) for (const extra of (rows[i] as { after: string[] }).after) this.out(extra.trimEnd());
    });
  }

  private diffTrees(from: Tree, to: Tree, only: string[] = []): string[] {
    const out: string[] = [];
    const paths = [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((p) => from[p] !== to[p] && (only.length === 0 || only.some((s) => this.matches(p, s)))).sort();
    for (const p of paths) {
      const o = from[p];
      const n = to[p];
      out.push(`diff --git a/${p} b/${p}`);
      if (o === undefined) out.push("new file mode 100644", `index 0000000..${blobId(n as string)}`);
      else if (n === undefined) out.push("deleted file mode 100644", `index ${blobId(o)}..0000000`);
      else out.push(`index ${blobId(o)}..${blobId(n)} 100644`);
      out.push(o === undefined ? "--- /dev/null" : `--- a/${p}`, n === undefined ? "+++ /dev/null" : `+++ b/${p}`, ...hunks(o ?? "", n ?? ""));
    }
    return out;
  }

  private cmdDiff(a: string[]): void {
    const staged = a.includes("--staged") || a.includes("--cached");
    const dash = a.indexOf("--");
    const words = a.filter((x) => !x.startsWith("-"));
    const revs: string[] = [];
    const paths: string[] = dash === -1 ? [] : a.slice(dash + 1);
    for (const w of dash === -1 ? words : a.slice(0, dash).filter((x) => !x.startsWith("-"))) {
      const id = this.resolveRev(w);
      if (id && revs.length < 2) revs.push(id);
      else paths.push(w);
    }
    for (const f of a.filter((x) => x.startsWith("-") && x !== "--")) if (!["--staged", "--cached"].includes(f)) return this.fail(`fatal: invalid option: ${f}`);
    const r = this.repo;
    const conflicts = r.merge?.conflicts ?? [];
    let from: Tree;
    let to: Tree;
    if (revs.length === 2) {
      from = { ...this.commit(revs[0])?.tree };
      to = { ...this.commit(revs[1])?.tree };
    } else if (revs.length === 1) {
      from = { ...this.commit(revs[0])?.tree };
      to = this.trackedWork();
    } else if (staged) {
      from = { ...this.headTree() };
      to = { ...r.index };
    } else {
      from = { ...r.index };
      to = this.trackedWork();
    }
    for (const p of conflicts) {
      this.out(`* Unmerged path ${p}`);
      delete from[p];
      delete to[p];
    }
    this.out(...this.diffTrees(from, to, paths));
  }

  /** Working folder files that Git tracks (are in the index). */
  private trackedWork(): Tree {
    const t: Tree = {};
    for (const p of Object.keys(this.repo.index)) {
      const w = this.repo.work[p];
      if (w !== undefined) t[p] = w;
    }
    return t;
  }

  private cmdShow(a: string[]): void {
    const id = a[0] ? this.resolveRev(a[0]) : (this.headId ?? null);
    if (!id) return this.fail(a[0] ? `fatal: ambiguous argument '${a[0]}': unknown revision or path not in the working tree.` : "fatal: your current branch 'main' does not have any commits yet");
    const c = this.commit(id) as Commit;
    this.out(`commit ${c.id}${this.decorations(c.id)}`);
    if (c.parents.length > 1) this.out(`Merge: ${c.parents.map(short).join(" ")}`);
    this.out("Author: You <you@example.com>", `Date:   ${fmtDate(c.seq)}`, "", ...c.message.split("\n").map((l) => `    ${l}`.trimEnd()), "");
    if (c.parents.length < 2) this.out(...this.diffTrees(this.commit(c.parents[0])?.tree ?? {}, c.tree));
  }

  private validBranch(name: string): boolean {
    return /^[^\s~^:?*[\\]+$/.test(name) && !name.includes("..") && !name.startsWith("-") && !name.endsWith("/") && !name.endsWith(".lock") && name !== "HEAD";
  }

  private cmdBranch(a: string[]): void {
    const r = this.repo;
    const del = a.includes("-d") || a.includes("--delete");
    const force = a.includes("-D");
    const verbose = a.includes("-v") || a.includes("-vv");
    const names = a.filter((x) => !x.startsWith("-"));
    if (a.includes("--show-current")) {
      if (this.branchName) this.out(this.branchName);
      return;
    }
    if (a.includes("-m") || a.includes("-M")) {
      const [from, to] = names.length > 1 ? names : [this.branchName ?? "", names[0] ?? ""];
      if (!to || !from || (r.branches[from] === undefined && !(this.branchName === from && !this.headId))) return this.fail(`error: refname refs/heads/${from} not found`, "fatal: Branch rename failed");
      if (r.branches[to] !== undefined) return this.fail(`fatal: a branch named '${to}' already exists`);
      if (!this.validBranch(to)) return this.fail(`fatal: '${to}' is not a valid branch name`);
      const tip = r.branches[from];
      if (tip) {
        r.branches[to] = tip;
        delete r.branches[from];
      }
      if (this.branchName === from) r.head = { branch: to };
      return;
    }
    if (del || force) {
      if (!names.length) return this.fail("fatal: branch name required");
      for (const n of names) {
        const tip = r.branches[n];
        if (!tip) {
          this.fail(`error: branch '${n}' not found.`);
          continue;
        }
        if (this.branchName === n) {
          this.fail(`error: Cannot delete branch '${n}' checked out at '/Users/you/Code/practice'`);
          continue;
        }
        const cur = this.headId;
        if (!force && cur && !this.ancestors(cur).has(tip)) {
          this.fail(`error: the branch '${n}' is not fully merged.`, `If you are sure you want to delete it, run 'git branch -D ${n}'.`);
          continue;
        }
        delete r.branches[n];
        this.out(`Deleted branch ${n} (was ${short(tip)}).`);
      }
      return;
    }
    if (names.length) {
      const [name, start] = names as [string, string?];
      if (!this.validBranch(name)) return this.fail(`fatal: '${name}' is not a valid branch name`);
      if (r.branches[name] !== undefined) return this.fail(`fatal: a branch named '${name}' already exists`);
      const id = start ? this.resolveRev(start) : (this.headId ?? null);
      if (!id) return this.fail(start ? `fatal: not a valid object name: '${start}'` : `fatal: not a valid object name: '${this.branchName ?? "HEAD"}'`);
      r.branches[name] = id;
      return;
    }
    const all = Object.keys(r.branches).sort();
    const cur = this.branchName;
    if (cur && !all.includes(cur)) all.push(cur);
    all.sort();
    const detached = this.branchName === null && this.headId;
    if (detached) this.out(`* (HEAD detached at ${short(this.headId as string)})`);
    for (const n of all) {
      const tip = r.branches[n];
      const label = verbose && tip ? ` ${short(tip)} ${firstLine((this.commit(tip) as Commit).message)}` : "";
      this.out(`${n === cur ? "* " : "  "}${n}${label}`);
    }
  }

  /** Move HEAD to `target` and update the working folder and index, or explain why not. */
  private checkout(targetTree: Tree, verb: "switch branches" | "merge"): boolean {
    const r = this.repo;
    const head = this.headTree();
    const blocked: string[] = [];
    const untracked: string[] = [];
    const paths = new Set([...Object.keys(head), ...Object.keys(targetTree)]);
    const moved: string[] = [];
    for (const p of paths) {
      if (head[p] === targetTree[p]) continue;
      moved.push(p);
      const inIndex = r.index[p] !== undefined;
      if (head[p] === undefined && r.work[p] !== undefined && !inIndex && r.work[p] !== targetTree[p]) untracked.push(p);
      else if (r.work[p] !== head[p] || r.index[p] !== head[p]) {
        if (!(r.work[p] === targetTree[p] && r.index[p] === targetTree[p])) blocked.push(p);
      }
    }
    if (blocked.length) {
      this.fail(`error: Your local changes to the following files would be overwritten by ${verb === "merge" ? "merge" : "checkout"}:`, ...blocked.sort().map((p) => `\t${p}`), `Please commit your changes or stash them before you ${verb}.`, "Aborting");
      return false;
    }
    if (untracked.length) {
      this.fail(`error: The following untracked working tree files would be overwritten by ${verb === "merge" ? "merge" : "checkout"}:`, ...untracked.sort().map((p) => `\t${p}`), `Please move or remove them before you ${verb}.`, "Aborting");
      return false;
    }
    const carried: string[] = [];
    for (const p of Object.keys(r.work)) if (head[p] === targetTree[p] && r.work[p] !== head[p] && r.index[p] !== undefined) carried.push(p);
    for (const p of moved) {
      const t = targetTree[p];
      if (t === undefined) {
        delete r.work[p];
        delete r.index[p];
      } else {
        r.work[p] = t;
        r.index[p] = t;
      }
    }
    if (verb === "switch branches") for (const p of carried.sort()) this.out(`M\t${p}`);
    return true;
  }

  private cmdSwitch(a: string[], isCheckout: boolean): void {
    const r = this.repo;
    const create = a.includes("-c") || a.includes("-b") || a.includes("-C") || a.includes("-B");
    const detach = a.includes("--detach") || a.includes("-d");
    const names = a.filter((x) => !x.startsWith("-"));
    const dash = a.indexOf("--");
    if (isCheckout && dash !== -1) return this.restorePaths(a.slice(dash + 1), false, true);
    if (r.merge) return this.fail("error: you need to resolve your current index first");
    if (!names.length) return isCheckout ? undefined : this.fail("fatal: missing branch or commit argument");
    const [name, start] = names as [string, string?];
    if (create) {
      if (!this.validBranch(name)) return this.fail(`fatal: '${name}' is not a valid branch name`);
      if (r.branches[name] !== undefined || (this.branchName === name && !this.headId)) return this.fail(`fatal: a branch named '${name}' already exists`);
      const id = start ? this.resolveRev(start) : (this.headId ?? null);
      if (start && !id) return this.fail(`fatal: invalid reference: ${start}`);
      if (id) {
        if (id !== this.headId && !this.checkout(this.commit(id)?.tree ?? {}, "switch branches")) return;
        r.branches[name] = id;
      }
      r.head = { branch: name };
      this.out(`Switched to a new branch '${name}'`);
      return;
    }
    if (Object.hasOwn(r.branches, name)) {
      if (this.branchName === name) return this.out(`Already on '${name}'`);
      const tip = r.branches[name] as string;
      if (!this.checkout(this.commit(tip)?.tree ?? {}, "switch branches")) return;
      r.head = { branch: name };
      this.out(`Switched to branch '${name}'`);
      return;
    }
    const id = this.resolveRev(name);
    if (!id) {
      if (isCheckout && (r.work[name] !== undefined || r.index[name] !== undefined)) return this.restorePaths([name], false, true);
      return this.fail(isCheckout ? `error: pathspec '${name}' did not match any file(s) known to git` : `fatal: invalid reference: ${name}`);
    }
    if (!isCheckout && !detach) return this.fail(`fatal: a branch is expected, got commit '${name}'`, "hint: If you want to detach HEAD at the commit, try again with the --detach option.");
    if (!this.checkout(this.commit(id)?.tree ?? {}, "switch branches")) return;
    r.head = { commit: id };
    const c = this.commit(id) as Commit;
    this.out(`Note: switching to '${name}'.`, "", "You are in 'detached HEAD' state. You can look around, make experimental", "changes and commit them, and you can discard any commits you make in this", "state without impacting any branches by switching back to a branch.", "", "If you want to create a new branch to retain commits you create, you may", "do so (now or later) by using -c with the switch command. Example:", "", "  git switch -c <new-branch-name>", "", "Or undo this operation with:", "", "  git switch -", "", `HEAD is now at ${short(c.id)} ${firstLine(c.message)}`);
  }

  /** Three-way merge of whole trees. */
  private threeWay(base: Tree, ours: Tree, theirs: Tree, labels: { ours: string; theirs: string }): { tree: Tree; work: Tree; conflicts: string[]; auto: string[] } {
    const tree: Tree = {};
    const work: Tree = {};
    const conflicts: string[] = [];
    const auto: string[] = [];
    for (const p of [...new Set([...Object.keys(base), ...Object.keys(ours), ...Object.keys(theirs)])].sort()) {
      const b = base[p];
      const o = ours[p];
      const t = theirs[p];
      let result: string | undefined;
      if (o === t) result = o;
      else if (b === o) result = t;
      else if (b === t) result = o;
      else if (o !== undefined && t !== undefined) {
        auto.push(p);
        const m = merge3(splitLines(b ?? ""), splitLines(o), splitLines(t), labels);
        if (m.conflict) {
          conflicts.push(p);
          work[p] = m.lines.join("\n") + "\n";
          if (o !== undefined) tree[p] = o;
          continue;
        }
        result = m.lines.join("\n") + "\n";
      } else {
        conflicts.push(p);
        const keep = o ?? t;
        if (keep !== undefined) {
          work[p] = keep;
          tree[p] = keep;
        }
        continue;
      }
      if (result !== undefined) {
        tree[p] = result;
        work[p] = result;
      }
    }
    return { tree, work, conflicts, auto };
  }

  private cmdMerge(a: string[]): void {
    const r = this.repo;
    if (a.includes("--abort")) return this.abortMerge("merge");
    const noff = a.includes("--no-ff");
    const mi = a.indexOf("-m");
    const custom = mi !== -1 ? a[mi + 1] : undefined;
    const name = a.find((x, i) => !x.startsWith("-") && a[i - 1] !== "-m");
    for (const f of a.filter((x) => x.startsWith("-"))) if (!["--no-ff", "--ff", "--no-edit", "--abort", "-m"].includes(f)) return this.fail(`error: unknown option \`${f.replace(/^-+/, "")}'`);
    if (!name) return this.fail("fatal: No remote for the current branch.");
    if (r.merge) return this.fail("error: You have not concluded your merge (MERGE_HEAD exists).", "hint: Please, commit your changes before merging.", "fatal: Exiting because of unfinished merge.");
    const target = Object.hasOwn(r.branches, name) ? r.branches[name] : this.resolveRev(name);
    if (!target) return this.fail(`merge: ${name} - not something we can merge`);
    const head = this.headId;
    if (!head) return this.fail("fatal: Cannot merge into a branch with no commits yet.");
    if (this.ancestors(head).has(target)) return this.out("Already up to date.");
    const cur = this.branchName;
    const label = Object.hasOwn(r.branches, name) ? name : name;
    const message = custom ?? `Merge branch '${label}'${cur && cur !== "main" && cur !== "master" ? ` into ${cur}` : ""}`;
    const targetTree = (this.commit(target) as Commit).tree;
    const headTree = this.headTree();
    if (this.ancestors(target).has(head) && !noff) {
      if (!this.checkout(targetTree, "merge")) return;
      this.out(`Updating ${short(head)}..${short(target)}`, "Fast-forward", ...this.statLines(headTree, targetTree, false));
      this.moveHead(target);
      return;
    }
    const base = this.mergeBase(head, target);
    const baseTree = base ? (this.commit(base) as Commit).tree : {};
    const res = this.threeWay(baseTree, headTree, targetTree, { ours: "HEAD", theirs: label });
    const blocked = Object.keys({ ...res.work, ...res.tree }).filter((p) => (res.tree[p] !== headTree[p] || res.work[p] !== headTree[p]) && (r.work[p] !== headTree[p] || r.index[p] !== headTree[p]));
    if (blocked.length) return this.fail("error: Your local changes to the following files would be overwritten by merge:", ...blocked.sort().map((p) => `\t${p}`), "Please commit your changes or stash them before you merge.", "Aborting");
    for (const p of res.auto) this.out(`Auto-merging ${p}`);
    for (const p of Object.keys(res.work)) r.work[p] = res.work[p] as string;
    for (const p of Object.keys({ ...headTree, ...targetTree })) if (res.work[p] === undefined && res.tree[p] === undefined) {
      delete r.work[p];
      delete r.index[p];
    }
    if (res.conflicts.length) {
      for (const p of Object.keys(res.tree)) if (!res.conflicts.includes(p)) r.index[p] = res.tree[p] as string;
      for (const p of res.conflicts) if (res.tree[p] !== undefined) r.index[p] = res.tree[p] as string;
      r.merge = { kind: "merge", other: target, label, message, conflicts: res.conflicts };
      for (const p of res.conflicts) this.out(`CONFLICT (content): Merge conflict in ${p}`);
      this.fail("Automatic merge failed; fix conflicts and then commit the result.");
      return;
    }
    r.index = { ...res.tree };
    const c = this.newCommit(message, [head, target], res.tree);
    this.moveHead(c.id);
    this.out("Merge made by the 'ort' strategy.", ...this.statLines(headTree, res.tree, false));
    this.note("Real Git may open your editor to confirm the merge message. The sandbox accepts it as is.");
  }

  private abortMerge(kind: "merge" | "revert"): void {
    const r = this.repo;
    if (!r.merge || r.merge.kind !== kind) return this.fail(kind === "merge" ? "fatal: There is no merge to abort (MERGE_HEAD missing)." : "error: no revert in progress");
    const head = this.headTree();
    r.work = { ...r.work, ...head };
    for (const p of Object.keys(r.work)) if (head[p] === undefined && r.index[p] !== undefined) delete r.work[p];
    r.index = { ...head };
    r.merge = null;
  }

  private restorePaths(specs: string[], staged: boolean, fromIndexMsg = false): void {
    const r = this.repo;
    const head = this.headTree();
    let count = 0;
    for (const spec of specs) {
      const hits = [...new Set([...Object.keys(r.work), ...Object.keys(r.index), ...(staged ? Object.keys(head) : [])])].filter((p) => this.matches(p, spec));
      if (!hits.length || (spec !== "." && !hits.some((p) => (staged ? head[p] !== undefined || r.index[p] !== undefined : r.index[p] !== undefined)))) {
        return this.fail(`error: pathspec '${spec}' did not match any file(s) known to git`);
      }
      for (const p of hits) {
        if (r.merge?.conflicts.includes(p)) {
          this.fail(`error: path '${p}' is unmerged`);
          continue;
        }
        if (staged) {
          if (head[p] === undefined) delete r.index[p];
          else r.index[p] = head[p] as string;
          count++;
        } else if (r.index[p] !== undefined) {
          if (r.work[p] !== r.index[p]) count++;
          r.work[p] = r.index[p] as string;
        }
      }
    }
    if (fromIndexMsg) this.out(`Updated ${plural(count, "path")} from the index`);
    else if (!staged && count) this.note("git restore threw away those uncommitted edits for good: they were never saved in a commit.");
  }

  private cmdRestore(a: string[]): void {
    const staged = a.includes("--staged") || a.includes("-S");
    const worktree = a.includes("--worktree") || a.includes("-W");
    for (const f of a.filter((x) => x.startsWith("-"))) if (!["--staged", "-S", "--worktree", "-W"].includes(f)) return this.fail(`error: unknown option \`${f.replace(/^-+/, "")}'`);
    const specs = a.filter((x) => !x.startsWith("-"));
    if (!specs.length) return this.fail("fatal: you must specify path(s) to restore");
    if (staged) this.restorePaths(specs, true);
    if (worktree || !staged) {
      if (!this.ok) return;
      this.restorePaths(specs, false);
    }
  }

  private cmdRevert(a: string[]): void {
    const r = this.repo;
    if (a.includes("--abort")) return this.abortMerge("revert");
    if (a.includes("--continue")) return this.cmdCommit([]);
    const spec = a.find((x) => !x.startsWith("-"));
    if (!spec) return this.fail("error: Nothing to revert.", "usage: git revert [--no-edit] <commit>...");
    const id = this.resolveRev(spec);
    if (!id) return this.fail(`fatal: bad revision '${spec}'`);
    const c = this.commit(id) as Commit;
    if (c.parents.length > 1) return this.fail(`error: commit ${c.id} is a merge but no -m option was given.`, "fatal: revert failed");
    const head = this.headTree();
    if (this.staged().length || this.unstaged().length) return this.fail("error: your local changes would be overwritten by revert.", "hint: commit your changes or stash them to proceed.", "fatal: revert failed");
    const parentTree = this.commit(c.parents[0])?.tree ?? {};
    const res = this.threeWay(c.tree, head, parentTree, { ours: "HEAD", theirs: `parent of ${short(c.id)} ${firstLine(c.message)}` });
    const message = `Revert "${firstLine(c.message)}"\n\nThis reverts commit ${c.id}.`;
    for (const p of res.auto) this.out(`Auto-merging ${p}`);
    for (const p of Object.keys(r.work)) if (res.work[p] === undefined && res.tree[p] === undefined && head[p] !== undefined) delete r.work[p];
    for (const p of Object.keys(res.work)) r.work[p] = res.work[p] as string;
    if (res.conflicts.length) {
      for (const p of Object.keys(res.tree)) r.index[p] = res.tree[p] as string;
      r.merge = { kind: "revert", other: c.id, label: short(c.id), message, conflicts: res.conflicts };
      for (const p of res.conflicts) this.out(`CONFLICT (content): Merge conflict in ${p}`);
      this.fail(`error: could not revert ${short(c.id)}... ${firstLine(c.message)}`, "hint: After resolving the conflicts, mark them with", 'hint: "git add/rm <pathspec>", then run', 'hint: "git revert --continue".', 'hint: You can instead skip this commit with "git revert --skip".', "hint: To abort and get back to the state before \"git revert\",", 'hint: run "git revert --abort".');
      return;
    }
    r.index = { ...res.tree };
    const n = this.newCommit(message, [this.headId as string], res.tree);
    this.moveHead(n.id);
    this.out(`[${this.branchName ?? "detached HEAD"} ${short(n.id)}] ${firstLine(message)}`, ` Date: ${fmtDate(n.seq)}`, ...this.statLines(head, res.tree, true));
    this.note("Real Git opens your editor to confirm the revert message. The sandbox accepts it as is. The old commit stays in the history; revert adds a new one.");
  }

  private cmdReset(a: string[], confirm: string | null, line: string): void {
    const r = this.repo;
    const hard = a.includes("--hard");
    const soft = a.includes("--soft");
    const mixed = a.includes("--mixed");
    for (const f of a.filter((x) => x.startsWith("-"))) if (!["--hard", "--soft", "--mixed", "-q", "--quiet"].includes(f)) return this.fail(`error: unknown option \`${f.replace(/^-+/, "")}'`);
    const words = a.filter((x) => !x.startsWith("-"));
    let target = this.headId;
    let paths: string[] = [];
    if (words.length) {
      const id = this.resolveRev(words[0] as string);
      if (id) target = id;
      else if (!hard && !soft) paths = words;
      else return this.fail(`fatal: ambiguous argument '${words[0]}': unknown revision or path not in the working tree.`, "Use '--' to separate paths from revisions, like this:", "'git <command> [<revision>...] -- [<file>...]'");
      if (id) paths = words.slice(1);
    }
    if (paths.length) {
      const head = this.headTree();
      for (const spec of paths) {
        const hits = [...new Set([...Object.keys(r.index), ...Object.keys(head)])].filter((p) => this.matches(p, spec));
        if (!hits.length) return this.fail(`fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.`, "Use '--' to separate paths from revisions, like this:", "'git <command> [<revision>...] -- [<file>...]'");
        for (const p of hits) {
          const t = (this.commit(target)?.tree ?? {})[p];
          if (t === undefined) delete r.index[p];
          else r.index[p] = t;
        }
      }
      const rows = this.unstaged();
      if (rows.length) this.out("Unstaged changes after reset:", ...rows.map((x) => `${x.kind === "deleted" ? "D" : "M"}\t${x.path}`));
      return;
    }
    if (!target) return this.fail("fatal: Failed to resolve 'HEAD' as a valid ref.");
    if (hard) {
      const norm = line.replace(/\s+/g, " ").trim();
      if (confirm !== norm) {
        this.repo.confirm = norm;
        this.fail("This throws away uncommitted work and moves the branch. Type it again to confirm.");
        return;
      }
      const tree = (this.commit(target) as Commit).tree;
      const keepUntracked = Object.keys(r.work).filter((p) => r.index[p] === undefined);
      const untrackedFiles: Tree = {};
      for (const p of keepUntracked) untrackedFiles[p] = r.work[p] as string;
      r.work = { ...tree, ...untrackedFiles };
      r.index = { ...tree };
      r.merge = null;
      this.moveHead(target);
      const c = this.commit(target) as Commit;
      this.out(`HEAD is now at ${short(c.id)} ${firstLine(c.message)}`);
      this.note("reset --hard moved the branch and threw away every uncommitted change to tracked files. The commits after it are not shown in git log any more.");
      return;
    }
    this.moveHead(target);
    r.merge = null;
    if (soft) {
      this.note("--soft moved only the branch. Your files and the staging area are untouched, so the undone work is staged and ready to commit again.");
      return;
    }
    void mixed;
    r.index = { ...(this.commit(target) as Commit).tree };
    const rows = this.unstaged();
    if (rows.length) this.out("Unstaged changes after reset:", ...rows.map((x) => `${x.kind === "deleted" ? "D" : "M"}\t${x.path}`));
    this.note("A plain git reset moved the branch and emptied the staging area, but kept your edits in the working folder.");
  }

  // ---------- tab completion ----------

  complete(input: string): { input: string; options: string[] } {
    const m = /^(.*?)([^\s]*)$/.exec(input) as RegExpExecArray;
    const head = m[1] as string;
    const word = m[2] as string;
    const words = head.trim() ? head.trim().split(/\s+/) : [];
    let pool: string[];
    if (words.length === 0) pool = ["git", "ls", "cat", "touch", "echo", "rm", "clear", "help"];
    else if (words[0] === "git" && words.length === 1) pool = GIT_COMMANDS;
    else if (words[0] === "git" && ["switch", "checkout", "merge", "branch", "log", "reset", "revert", "show", "diff"].includes(words[1] as string)) pool = [...Object.keys(this.repo.branches), "HEAD"];
    else pool = Object.keys(this.repo.work);
    if (words[0] === "git" && ["add", "restore", "diff"].includes(words[1] as string)) pool = [...pool, ...Object.keys(this.repo.work)];
    const hits = [...new Set(pool)].filter((p) => p.startsWith(word) && p !== word).sort();
    if (hits.length === 0) return { input, options: [] };
    if (hits.length === 1) return { input: `${head}${hits[0]} `, options: [] };
    let common = hits[0] as string;
    for (const h of hits) while (!h.startsWith(common)) common = common.slice(0, -1);
    return { input: common.length > word.length ? head + common : input, options: hits };
  }
}

export function emptyRepo(init: boolean): Repo {
  return { init, commits: {}, branches: {}, head: { branch: "main" }, work: {}, index: {}, merge: null, seq: 0, confirm: null, config: {} };
}

export { diffLines };
