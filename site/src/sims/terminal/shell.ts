/**
 * A fake shell for the terminal sandbox. Framework free: the React component
 * only feeds it lines and draws what comes back. Two flavours share one
 * virtual file system: "powershell" (Windows PowerShell 5.1 wording) and "zsh"
 * (macOS). Error messages follow the real shells.
 */
import {
  buildTree,
  cloneNode,
  childKey,
  dir,
  file,
  getDir,
  globToRegExp,
  HOME,
  lookup,
  sameSegs,
  size,
  sortedNames,
  startsWith,
  type DirNode,
  type FileNode,
  type Node,
  type PresetName,
  type Segs,
} from "./fs";

export type Flavour = "powershell" | "zsh";

export interface Entry {
  kind: "out" | "err";
  text: string;
}

export interface RunResult {
  out: Entry[];
  clear: boolean;
  /** Sandbox remarks that are not shell output (safety explanations, hints). */
  notes: string[];
}

export interface ShellEvent {
  line: string;
  /** The command word, lower-cased and alias-resolved (cd, ls, mkdir, echo, ...). */
  cmd: string;
  ok: boolean;
  exit: number;
  cwd: Segs;
  usedTab: boolean;
  created: Segs[];
  /** Set when the line printed an exit status: what it printed. */
  shows?: { ok: boolean; exit: number | null };
}

export interface ShellOptions {
  flavour?: Flavour;
  preset?: string;
  /** Start folder override, as segments from the root. */
  cwd?: Segs;
  /** Width of the screen in characters, for zsh's column listing. */
  columns?: number;
}

interface Tok {
  text: string;
  quoted: "" | "'" | '"';
  start: number;
  end: number;
  op: boolean;
}

interface Parsed {
  flags: Set<string>;
  vals: Record<string, string>;
  pos: Tok[];
  bad?: Tok;
}

interface ParamSpec {
  switches: string[];
  valued: string[];
}

interface Failure {
  msg: string;
  category: string;
  target: string;
  exc: string;
  fqid: string;
}

export interface CompleteState {
  /** The input before the word being completed. */
  head: string;
  matches: string[];
  index: number;
  applied: string;
}

export interface CompleteResult {
  input: string;
  state: CompleteState | null;
  /** zsh lists the candidates below the prompt when they cannot be narrowed. */
  listing: string[];
}

const PS_ALIASES: Record<string, string> = {
  pwd: "Get-Location", gl: "Get-Location", "get-location": "Get-Location",
  cd: "Set-Location", chdir: "Set-Location", sl: "Set-Location", "set-location": "Set-Location",
  ls: "Get-ChildItem", dir: "Get-ChildItem", gci: "Get-ChildItem", "get-childitem": "Get-ChildItem",
  mkdir: "mkdir", md: "mkdir",
  ni: "New-Item", "new-item": "New-Item",
  cat: "Get-Content", type: "Get-Content", gc: "Get-Content", "get-content": "Get-Content",
  echo: "Write-Output", write: "Write-Output", "write-output": "Write-Output", "write-host": "Write-Output",
  cp: "Copy-Item", copy: "Copy-Item", cpi: "Copy-Item", "copy-item": "Copy-Item",
  mv: "Move-Item", move: "Move-Item", mi: "Move-Item", "move-item": "Move-Item",
  rm: "Remove-Item", del: "Remove-Item", erase: "Remove-Item", ri: "Remove-Item", rmdir: "Remove-Item", rd: "Remove-Item", "remove-item": "Remove-Item",
  clear: "Clear-Host", cls: "Clear-Host", "clear-host": "Clear-Host",
  history: "Get-History", h: "Get-History", ghy: "Get-History", "get-history": "Get-History",
  git: "git", rojo: "rojo", exit: "exit",
};

const ZSH_COMMANDS = ["pwd", "cd", "ls", "mkdir", "touch", "cat", "echo", "cp", "mv", "rm", "rmdir", "clear", "history", "git", "rojo", "whoami", "tr", "grep", "head", "exit"];
const PS_COMPLETIONS = ["Clear-Host", "Copy-Item", "Get-ChildItem", "Get-Content", "Get-History", "Get-Location", "Move-Item", "New-Item", "Remove-Item", "Set-Location", "Write-Output", "git", "rojo"];

const PS_PARAMS: Record<string, ParamSpec> = {
  "Get-ChildItem": { switches: ["Force", "Recurse", "Directory", "File", "Name"], valued: ["Path", "LiteralPath", "Filter"] },
  "Set-Location": { switches: ["PassThru"], valued: ["Path", "LiteralPath"] },
  "Get-Location": { switches: [], valued: [] },
  mkdir: { switches: ["Force"], valued: ["Path", "Name"] },
  "New-Item": { switches: ["Force"], valued: ["Path", "Name", "ItemType", "Value"] },
  "Get-Content": { switches: [], valued: ["Path", "LiteralPath", "TotalCount"] },
  "Copy-Item": { switches: ["Recurse", "Force"], valued: ["Path", "Destination", "LiteralPath"] },
  "Move-Item": { switches: ["Force"], valued: ["Path", "Destination", "LiteralPath"] },
  "Remove-Item": { switches: ["Recurse", "Force"], valued: ["Path", "LiteralPath"] },
};

const PS_CLASS: Record<string, string> = {
  "Get-ChildItem": "GetChildItem", "Set-Location": "SetLocation", "Get-Content": "GetContent", "New-Item": "NewItem",
  mkdir: "NewItem", "Copy-Item": "CopyItem", "Move-Item": "MoveItem", "Remove-Item": "RemoveItem",
};

const ZSH_FLAGS: Record<string, string> = { ls: "alAF1h", mkdir: "pv", rm: "rRfvd", cp: "rRfv", mv: "fv", touch: "", cat: "n", rmdir: "" };
const ZSH_USAGE: Record<string, string> = {
  ls: "usage: ls [-@ABCFGHILOPRSTUWabcdefghiklmnopqrstuvwxy1%,] [--color=when] [-D format] [file ...]",
  mkdir: "usage: mkdir [-pv] [-m mode] directory ...",
  rm: "usage: rm [-f | -i] [-dIPRrvWx] file ...\n       unlink [--] file",
  cp: "usage: cp [-R [-H | -L | -P]] [-fi | -n] [-aclpSsvXx] source_file target_file\n       cp [-R [-H | -L | -P]] [-fi | -n] [-aclpSsvXx] source_file ... target_directory",
  mv: "usage: mv [-f | -i | -n] [-hv] source target\n       mv [-f | -i | -n] [-v] source ... directory",
  touch: "usage: touch [-A [-][[hh]mm]SS] [-achm] [-r file] [-t [[CC]YY]MMDDhhmm[.SS]]\n       [-d YYYY-MM-DDThh:mm:SS[.frac][tz]] file ...",
  cat: "usage: cat [-belnstuv] [file ...]",
  rmdir: "usage: rmdir [-pv] directory ...",
};

const CLOCK_START = new Date(2026, 10, 23, 10, 24).getTime();
const ROJO_PORT = 34872;
const PS_CTRL_C = -1073741510;

function tokenize(line: string, ps: boolean): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i] as string;
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    const start = i;
    const two = line.slice(i, i + 2);
    if (two === ">>" || (two === "&&" && !ps)) {
      toks.push({ text: two, quoted: "", start, end: i + 2, op: true });
      i += 2;
      continue;
    }
    if (c === ";" || c === "|" || c === ">" || (c === "," && ps)) {
      toks.push({ text: c, quoted: "", start, end: i + 1, op: true });
      i++;
      continue;
    }
    let text = "";
    let quoted: "" | "'" | '"' = "";
    while (i < line.length) {
      const ch = line[i] as string;
      if (ch === "'" || ch === '"') {
        const close = line.indexOf(ch, i + 1);
        const stop = close === -1 ? line.length : close;
        text += line.slice(i + 1, stop);
        quoted = quoted || ch;
        i = stop + 1;
        continue;
      }
      if (!ps && ch === "\\" && i + 1 < line.length) {
        text += line[i + 1];
        i += 2;
        continue;
      }
      if (ch === " " || ch === "\t" || ch === ";" || ch === "|" || ch === ">" || (ch === "," && ps) || (ch === "&" && line[i + 1] === "&" && !ps)) break;
      text += ch;
      i++;
    }
    toks.push({ text, quoted, start, end: Math.min(i, line.length), op: false });
  }
  return toks;
}

const pad = (n: number, w: number) => String(n).padStart(w, " ");

export class Shell {
  flavour: Flavour;
  root: DirNode;
  cwd: Segs;
  history: string[] = [];
  events: ShellEvent[] = [];
  columns: number;
  running: string | null = null;
  /** A pending question (PowerShell's Confirm), shown in place of the prompt. */
  pending: { text: string; answer: (a: string) => void } | null = null;
  gitInstalled: boolean;
  preset: PresetName;

  private ok = true;
  private exit = 0;
  private lastNative: number | null = null;
  private clock = CLOCK_START;
  private tabApplied = false;
  private buf: Entry[] = [];
  private notes: string[] = [];
  private cleared = false;
  private created: Segs[] = [];
  private line = "";
  private stmtStart = 0;
  private stmtEnd = 0;
  private captured = false;
  private stdin: string[] | null = null;
  private showed: { ok: boolean; exit: number | null } | undefined;

  constructor(opts: ShellOptions = {}) {
    this.flavour = opts.flavour ?? "powershell";
    const p = opts.preset;
    this.preset = p === "beacon-yard" || p === "git-installed" ? p : "home";
    this.gitInstalled = this.preset === "git-installed";
    this.root = buildTree(this.preset);
    this.cwd = opts.cwd ?? [...HOME];
    this.columns = opts.columns ?? 60;
  }

  get ps(): boolean {
    return this.flavour === "powershell";
  }

  setColumns(n: number): void {
    this.columns = n;
  }

  /** Switch flavour without touching the file system or the history. */
  setFlavour(f: Flavour): void {
    this.flavour = f;
  }

  // ---------- display helpers ----------

  fmt(segs: Segs): string {
    return this.ps ? `C:\\${segs.join("\\")}` : `/${segs.join("/")}`;
  }

  prompt(): string {
    if (this.pending) return this.pending.text;
    if (this.ps) return `PS ${this.fmt(this.cwd)}>`;
    const here = sameSegs(this.cwd, HOME) ? "~" : this.cwd.length === 0 ? "/" : (this.cwd[this.cwd.length - 1] as string);
    return `you@mac ${here} %`;
  }

  // ---------- running a line ----------

  run(input: string): RunResult {
    this.buf = [];
    this.notes = [];
    this.cleared = false;
    if (this.running) return this.result();
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      p.answer(input.trim().toLowerCase());
      return this.result();
    }
    const line = input.replace(/\s+$/, "");
    if (!line.trim()) return this.result();
    this.line = line;
    if (!this.ps) this.history.push(line);
    const toks = tokenize(line, this.ps);
    let stmt: Tok[] = [];
    const flush = (): void => {
      if (stmt.length) this.statement(stmt);
      stmt = [];
    };
    let skip = false;
    for (const t of toks) {
      if (t.op && (t.text === ";" || t.text === "&&")) {
        if (!skip) flush();
        stmt = [];
        skip = t.text === "&&" && !this.ok;
        continue;
      }
      stmt.push(t);
    }
    if (!skip) flush();
    if (this.ps) this.history.push(line);
    this.tabApplied = false;
    return this.result();
  }

  private result(): RunResult {
    return { out: this.buf, clear: this.cleared, notes: this.notes };
  }

  /** Ctrl+C. Stops a running program; at an idle prompt it only abandons the line. */
  interrupt(): RunResult {
    this.buf = [];
    this.notes = [];
    this.cleared = false;
    if (this.pending) {
      this.pending = null;
      return this.result();
    }
    if (!this.running) return this.result();
    const name = this.running;
    this.running = null;
    this.out("^C");
    this.exit = this.ps ? PS_CTRL_C : 130;
    this.ok = false;
    this.lastNative = this.exit;
    this.events.push({ line: `${name} serve`, cmd: "rojo", ok: false, exit: this.exit, cwd: [...this.cwd], usedTab: false, created: [] });
    return this.result();
  }

  private statement(toks: Tok[]): void {
    this.created = [];
    this.showed = undefined;
    this.stmtStart = (toks[0] as Tok).start;
    this.stmtEnd = (toks[toks.length - 1] as Tok).end;
    const stages: Tok[][] = [[]];
    for (const t of toks) {
      if (t.op && t.text === "|") stages.push([]);
      else (stages[stages.length - 1] as Tok[]).push(t);
    }
    let stdin: string[] | null = null;
    let cmd = "";
    for (let s = 0; s < stages.length; s++) {
      let stage = stages[s] as Tok[];
      let redirect: { to: Tok; append: boolean } | null = null;
      const r = stage.findIndex((t) => t.op && (t.text === ">" || t.text === ">>"));
      if (r !== -1) {
        const to = stage[r + 1];
        if (!to) {
          this.fail("parse error near `\\n'");
          break;
        }
        redirect = { to, append: (stage[r] as Tok).text === ">>" };
        stage = stage.slice(0, r);
      }
      const last = s === stages.length - 1;
      this.captured = !last || redirect !== null;
      this.stdin = stdin;
      const mark = this.buf.length;
      cmd = this.command(stage);
      if (!last || redirect) {
        const mine = this.buf.splice(mark);
        const outs = mine.filter((e) => e.kind === "out").map((e) => e.text);
        this.buf.push(...mine.filter((e) => e.kind === "err"));
        stdin = outs;
        if (redirect) this.writeRedirect(redirect.to.text, outs, redirect.append);
      }
    }
    this.events.push({
      line: this.line.slice(this.stmtStart, this.stmtEnd),
      cmd,
      ok: this.ok,
      exit: this.exit,
      cwd: [...this.cwd],
      usedTab: this.tabApplied,
      created: this.created,
      shows: this.showed,
    });
    this.stdin = null;
    this.captured = false;
  }

  private status(): { ok: boolean; exit: number | null } {
    return { ok: this.ok, exit: this.ps ? this.lastNative : this.exit };
  }

  private writeRedirect(target: string, lines: string[], append: boolean): void {
    const segs = this.resolve(this.expand(target));
    const parent = getDir(this.root, segs.slice(0, -1));
    const name = segs[segs.length - 1];
    if (!parent || name === undefined) {
      this.fail(this.ps ? `Could not find a part of the path '${this.fmt(segs)}'.` : `zsh: no such file or directory: ${target}`);
      return;
    }
    const key = childKey(parent, name);
    const text = lines.length ? `${lines.join("\n")}\n` : "";
    const existing = key !== undefined ? parent.children[key] : undefined;
    if (existing?.kind === "dir") {
      this.fail(this.ps ? `Access to the path '${this.fmt(segs)}' is denied.` : `zsh: is a directory: ${target}`);
      return;
    }
    if (existing && append) existing.content += text;
    else parent.children[key ?? name] = file(text, this.tick());
  }

  // ---------- helpers ----------

  private tick(): number {
    return this.clock;
  }

  private out(...lines: string[]): void {
    for (const l of lines) for (const part of l.split("\n")) this.buf.push({ kind: "out", text: part });
  }

  private errLine(...lines: string[]): void {
    for (const l of lines) for (const part of l.split("\n")) this.buf.push({ kind: "err", text: part });
  }

  private note(text: string): void {
    this.notes.push(text);
  }

  private done(ok = true, exit = ok ? 0 : 1): void {
    this.ok = ok;
    this.exit = exit;
  }

  /** A plain failure line (used where the shells print one line). */
  private fail(text: string, exit = 1): void {
    this.errLine(text);
    this.done(false, exit);
  }

  /** Windows PowerShell 5.1 error block. */
  private psFail(typed: string, f: Failure, col = this.stmtStart, len = this.stmtEnd - this.stmtStart): void {
    this.errLine(
      `${typed} : ${f.msg}`,
      "At line:1 char:" + (col + 1),
      `+ ${this.line}`,
      `+ ${" ".repeat(col)}${"~".repeat(Math.max(1, len))}`,
      `    + CategoryInfo          : ${f.category}: (${f.target}:String) [${f.exc.split("|")[0]}], ${f.exc.split("|")[1]}`,
      `    + FullyQualifiedErrorId : ${f.fqid}`,
    );
    this.done(false, 1);
  }

  private notFound(typed: string, cmdlet: string, target: string): void {
    this.psFail(typed, {
      msg: `Cannot find path '${target}' because it does not exist.`,
      category: "ObjectNotFound",
      target,
      exc: `${cmdlet}|ItemNotFoundException`,
      fqid: `PathNotFound,Microsoft.PowerShell.Commands.${PS_CLASS[cmdlet] ?? "Get"}Command`,
    });
  }

  private expand(text: string): string {
    if (this.ps) {
      return text.replace(/\$(\?|lastexitcode|env:\w+|home|pwd|null)/gi, (_m, name: string) => {
        const n = name.toLowerCase();
        if (n === "?") return this.ok ? "True" : "False";
        if (n === "lastexitcode") return this.lastNative === null ? "" : String(this.lastNative);
        if (n === "home" || n === "pwd") return n === "home" ? this.fmt(HOME) : this.fmt(this.cwd);
        if (n === "null") return "";
        return this.envVar(n.slice(4)) ?? "";
      });
    }
    return text.replace(/\$(\?|HOME|PWD|USER|PATH|\{\w+\})/g, (_m, name: string) => {
      if (name === "?") return String(this.exit);
      const n = name.replace(/[{}]/g, "");
      if (n === "HOME") return this.fmt(HOME);
      if (n === "PWD") return this.fmt(this.cwd);
      return this.envVar(n) ?? "";
    });
  }

  private envVar(name: string): string | undefined {
    const n = name.toLowerCase();
    if (this.ps) {
      if (n === "path")
        return ["C:\\Windows\\system32", "C:\\Windows", ...(this.gitInstalled ? ["C:\\Program Files\\Git\\cmd"] : []), "C:\\Users\\you\\.rokit\\bin"].join(";");
      if (n === "username") return "you";
      if (n === "userprofile") return this.fmt(HOME);
      return undefined;
    }
    if (n === "path") return ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin", "/Users/you/.rokit/bin"].join(":");
    if (n === "user") return "you";
    return undefined;
  }

  /** Turn typed text into an absolute list of names (not yet checked against the file system). */
  resolve(raw: string): Segs {
    let s = this.ps ? raw.replace(/\\/g, "/") : raw;
    let base: Segs = this.cwd;
    if (this.ps && /^[a-z]:/i.test(s)) {
      base = [];
      s = s.slice(2);
    } else if (s === "~" || s.startsWith("~/")) {
      base = HOME;
      s = s.slice(1);
    }
    if (s.startsWith("/")) base = base === HOME ? HOME : [];
    const out = [...base];
    for (const part of s.split("/")) {
      if (part === "" || part === ".") continue;
      if (part === "..") out.pop();
      else out.push(part);
    }
    return out;
  }

  private find(raw: string): { segs: Segs; node: Node | null; canon: Segs } {
    const segs = this.resolve(raw);
    const f = lookup(this.root, segs);
    return { segs, node: f ? f.node : null, canon: f ? f.canon : segs };
  }

  /** Expand * and ? in a path argument against the file system. Returns null when nothing matches. */
  private glob(raw: string): string[] | null {
    if (!/[*?]/.test(raw)) return [raw];
    const cut = Math.max(raw.lastIndexOf("/"), this.ps ? raw.lastIndexOf("\\") : -1);
    const head = raw.slice(0, cut + 1);
    const re = globToRegExp(raw.slice(cut + 1));
    const d = getDir(this.root, this.resolve(head || "."));
    if (!d) return null;
    const names = sortedNames(d, false).filter((n) => re.test(n) && (n[0] !== "." || raw.slice(cut + 1)[0] === "."));
    return names.length ? names.map((n) => head + n) : null;
  }

  private paths(pos: Tok[]): string[] | null {
    const all: string[] = [];
    for (const t of pos) {
      const text = this.expand(t.text);
      const g = t.quoted === "'" ? [text] : this.glob(text);
      if (g === null) {
        if (!this.ps) {
          this.fail(`zsh: no matches found: ${t.text}`);
          return null;
        }
        all.push(text);
      } else all.push(...g);
    }
    return all;
  }

  private parse(args: Tok[], spec: ParamSpec | null, name: string): Parsed {
    const p: Parsed = { flags: new Set(), vals: {}, pos: [] };
    const ps = this.ps;
    for (let i = 0; i < args.length; i++) {
      const t = args[i] as Tok;
      if (t.op && t.text === ",") continue;
      const isParam = !t.quoted && t.text.length > 1 && t.text.startsWith("-") && !/^-\d/.test(t.text);
      if (!isParam) {
        p.pos.push(t);
        continue;
      }
      if (ps && spec) {
        const key = t.text.slice(1).toLowerCase();
        const all = [...spec.switches, ...spec.valued, "ErrorAction", "Verbose", "WhatIf", "Confirm"];
        const hit = all.find((n) => n.toLowerCase() === key) ?? all.find((n) => n.toLowerCase().startsWith(key));
        if (!hit) {
          p.bad = t;
          return p;
        }
        if (spec.valued.includes(hit)) {
          const next = args[i + 1];
          if (!next) {
            p.bad = t;
            p.vals.__missing = hit;
            return p;
          }
          p.vals[hit] = this.expand(next.text);
          i++;
        } else p.flags.add(hit);
      } else if (!ps && !(name in ZSH_FLAGS)) {
        p.pos.push(t);
      } else if (!ps) {
        const allowed = ZSH_FLAGS[name] ?? "";
        for (const ch of t.text.slice(1)) {
          if (!allowed.includes(ch)) {
            p.bad = t;
            p.vals.__flag = ch;
            return p;
          }
          p.flags.add(ch);
        }
      }
    }
    return p;
  }

  // ---------- command dispatch ----------

  private command(stage: Tok[]): string {
    const first = stage[0];
    if (!first) return "";
    const typed = first.text;
    const args = stage.slice(1);
    if (this.ps && typed.startsWith("$")) {
      this.psExpression(stage);
      return "expr";
    }
    let name: string;
    if (this.ps) {
      name = PS_ALIASES[typed.toLowerCase()] ?? "";
      if (name === "git" && !this.gitInstalled) name = "";
      if (name === "") {
        this.unknown(typed, first);
        return typed.toLowerCase();
      }
    } else {
      name = ZSH_COMMANDS.includes(typed) ? typed : "";
      if (name === "git" && !this.gitInstalled) {
        this.zshGitMissing();
        return "git";
      }
      if (name === "") {
        this.unknown(typed, first);
        return typed;
      }
    }
    const canon = name.toLowerCase();
    const spec = this.ps ? (PS_PARAMS[name] ?? null) : null;
    const zname = this.ps ? name : typed;
    const p = ["echo", "write-output", "tr", "grep", "head", "git", "rojo", "exit"].includes(canon) ? null : this.parse(args, spec, zname);
    if (p?.bad) {
      this.badParam(typed, name, p);
      return this.ps ? this.alias(name) : name;
    }
    const ctx = { typed, first, args, p: p as Parsed };
    switch (name) {
      case "pwd": case "Get-Location": this.cmdPwd(); break;
      case "cd": case "Set-Location": this.cmdCd(ctx); break;
      case "ls": case "Get-ChildItem": this.cmdLs(ctx); break;
      case "mkdir": this.cmdMkdir(ctx); break;
      case "New-Item": this.cmdNewItem(ctx); break;
      case "touch": this.cmdTouch(ctx); break;
      case "cat": case "Get-Content": this.cmdCat(ctx); break;
      case "echo": case "Write-Output": this.cmdEcho(ctx); break;
      case "cp": case "Copy-Item": this.cmdCopyMove(ctx, false); break;
      case "mv": case "Move-Item": this.cmdCopyMove(ctx, true); break;
      case "rm": case "Remove-Item": this.cmdRm(ctx); break;
      case "rmdir": this.cmdRmdir(ctx); break;
      case "clear": case "Clear-Host": this.cleared = true; this.done(); break;
      case "history": case "Get-History": this.cmdHistory(); break;
      case "git": this.cmdGit(ctx); break;
      case "rojo": this.cmdRojo(ctx); break;
      case "whoami": this.out("you"); this.done(); break;
      case "tr": this.cmdTr(args); break;
      case "grep": this.cmdGrep(args); break;
      case "head": this.out(...(this.stdin ?? []).slice(0, 10)); this.done(); break;
      case "exit":
        this.note("In a real terminal this closes the window. The sandbox stays open so you can keep practising.");
        this.done();
        break;
      default: this.unknown(typed, first);
    }
    return this.ps ? this.alias(name) : name;
  }

  private alias(name: string): string {
    const map: Record<string, string> = {
      "Get-Location": "pwd", "Set-Location": "cd", "Get-ChildItem": "ls", "New-Item": "new-item", "Get-Content": "cat",
      "Write-Output": "echo", "Copy-Item": "cp", "Move-Item": "mv", "Remove-Item": "rm", "Clear-Host": "clear", "Get-History": "history",
    };
    return map[name] ?? name;
  }

  private unknown(typed: string, tok: Tok): void {
    if (this.ps) {
      this.psFail(
        typed,
        {
          msg: `The term '${typed}' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.`,
          category: "ObjectNotFound",
          target: typed,
          exc: "|CommandNotFoundException",
          fqid: "CommandNotFoundException",
        },
        tok.start,
        tok.end - tok.start,
      );
    } else this.fail(`zsh: command not found: ${typed}`, 127);
    if (typed.toLowerCase() === "git") this.note("Git is not installed in this practice computer yet, so the shell cannot find it. That is exactly what a missing program looks like.");
    if (this.ps && typed === "touch") this.note("touch is a macOS and Linux command. In PowerShell, create an empty file with New-Item.");
    if (!this.ps && /^(dir|cls|type|copy|move|del)$/i.test(typed)) this.note("That is a Windows name. On macOS use ls, clear, cat, cp, mv and rm.");
  }

  private zshGitMissing(): void {
    this.errLine("xcode-select: note: No developer tools were found, requesting install.", "If developer tools are located at a non-default location on disk, use `sudo xcode-select --switch path/to/Developer` to specify the Xcode that you wish to use for command line developer tools, and cancel the installation dialog.", "See `man xcode-select` for more details.");
    this.done(false, 1);
    this.note("On a real Mac a window now offers to install Apple's command line tools, which include Git. The sandbox only shows the text.");
  }

  private badParam(typed: string, name: string, p: Parsed): void {
    const bad = p.bad as Tok;
    if (this.ps) {
      const cmdlet = name === "mkdir" ? "New-Item" : name;
      if (p.vals.__missing) {
        this.psFail(typed, {
          msg: `Missing an argument for parameter '${p.vals.__missing}'. Specify a parameter of type 'System.String' and try again.`,
          category: "InvalidArgument", target: "", exc: `${cmdlet}|ParameterBindingException`,
          fqid: `MissingArgument,Microsoft.PowerShell.Commands.${PS_CLASS[name] ?? "Get"}Command`,
        }, bad.start, bad.end - bad.start);
        return;
      }
      const attr = name === "Get-ChildItem" && bad.text.toLowerCase() === "-a";
      this.psFail(typed, {
        msg: attr
          ? "Missing an argument for parameter 'Attributes'. Specify a parameter of type 'System.Management.Automation.FlagsExpression`1[System.IO.FileAttributes]' and try again."
          : `A parameter cannot be found that matches parameter name '${bad.text.slice(1)}'.`,
        category: "InvalidArgument", target: "", exc: `${cmdlet}|ParameterBindingException`,
        fqid: `${attr ? "MissingArgument" : "NamedParameterNotFound"},Microsoft.PowerShell.Commands.${PS_CLASS[name] ?? "Get"}Command`,
      }, bad.start, bad.end - bad.start);
      if (attr) this.note("PowerShell has no -a. Use -Force to show hidden files, such as .gitignore.");
      if (name === "Remove-Item" && /^-r?f$/i.test(bad.text)) this.note("PowerShell flags are whole words: -Recurse for folders, -Force for hidden or read-only items.");
      return;
    }
    this.errLine(`${name}: illegal option -- ${p.vals.__flag ?? bad.text.slice(1)}`, ZSH_USAGE[name] ?? "");
    this.done(false, 1);
  }

  // ---------- commands ----------

  private cmdPwd(): void {
    if (this.ps) this.out("", "Path", "----", this.fmt(this.cwd), "", "");
    else this.out(this.fmt(this.cwd));
    this.done();
  }

  private cmdCd(c: { typed: string; p: Parsed }): void {
    const target = c.p.vals.Path ?? c.p.vals.LiteralPath ?? (c.p.pos[0] ? this.expand(c.p.pos[0].text) : null);
    if (c.p.pos.length > 1 && !this.ps) {
      this.fail(`cd: string not in pwd: ${this.expand((c.p.pos[0] as Tok).text)}`);
      return;
    }
    if (target === null) {
      if (this.ps) this.note("In Windows PowerShell 5.1, cd on its own stays where you are (PowerShell 7 goes home). Use cd ~ to go home.");
      else this.cwd = [...HOME];
      this.done();
      return;
    }
    const raw = this.ps && target === "-" ? "." : target;
    const f = this.find(raw);
    if (!f.node) {
      if (this.ps) this.notFound(c.typed, "Set-Location", this.fmt(f.segs));
      else this.fail(`cd: no such file or directory: ${raw}`);
      return;
    }
    if (f.node.kind !== "dir") {
      if (this.ps)
        this.psFail(c.typed, { msg: `Cannot set location because path '${this.fmt(f.canon)}' is not a directory.`, category: "InvalidArgument", target: this.fmt(f.canon), exc: "Set-Location|ArgumentException", fqid: "Argument,Microsoft.PowerShell.Commands.SetLocationCommand" });
      else this.fail(`cd: not a directory: ${raw}`);
      return;
    }
    this.cwd = f.canon;
    this.done();
  }

  private psTable(parent: Segs, rows: { name: string; node: Node }[]): string[] {
    const lines = ["", `    Directory: ${this.fmt(parent)}`, "", "", "Mode                LastWriteTime         Length Name", "----                -------------         ------ ----"];
    for (const r of rows) {
      const d = new Date(r.node.mtime);
      const date = `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
      const h = d.getHours() % 12 || 12;
      const time = `${h}:${String(d.getMinutes()).padStart(2, "0")} ${d.getHours() < 12 ? "AM" : "PM"}`;
      const mode = `${r.node.kind === "dir" ? "d" : "-"}${r.node.kind === "file" ? "a" : "-"}${r.name.startsWith(".") ? "-h" : "--"}--`;
      const length = r.node.kind === "file" ? String(size(r.node)) : "";
      lines.push(`${mode.padEnd(14)}${date.padStart(10)}${time.padStart(10)}${length.padStart(15)} ${r.name}`);
    }
    lines.push("", "");
    return lines;
  }

  private cmdLs(c: { typed: string; p: Parsed }): void {
    const targets = c.p.vals.Path ?? c.p.vals.LiteralPath ? [c.p.vals.Path ?? (c.p.vals.LiteralPath as string)] : this.paths(c.p.pos);
    if (targets === null) return;
    if (targets.length === 0) targets.push(".");
    const showAll = c.p.flags.has("Force") || c.p.flags.has("a") || c.p.flags.has("A");
    let failed = false;
    const multi = targets.length > 1;
    for (const raw of targets) {
      const f = this.find(raw);
      if (!f.node) {
        failed = true;
        if (this.ps) this.notFound(c.typed, "Get-ChildItem", this.fmt(f.segs));
        else this.errLine(`ls: ${raw}: No such file or directory`);
        continue;
      }
      if (this.ps) this.psList(f.canon, f.node, showAll, c.p.flags.has("Recurse"), c.p.flags.has("Directory"), c.p.flags.has("File"));
      else this.zshList(raw, f.node, showAll, c.p.flags, multi);
    }
    this.done(!failed, failed ? (this.ps ? 1 : 1) : 0);
  }

  private psList(canon: Segs, node: Node, force: boolean, recurse: boolean, onlyDirs: boolean, onlyFiles: boolean): void {
    if (node.kind === "file") {
      this.out(...this.psTable(canon.slice(0, -1), [{ name: canon[canon.length - 1] as string, node }]));
      return;
    }
    const names = sortedNames(node, true).filter((n) => (force || !n.startsWith(".")) && (!onlyDirs || (node.children[n] as Node).kind === "dir") && (!onlyFiles || (node.children[n] as Node).kind === "file"));
    if (names.length) this.out(...this.psTable(canon, names.map((n) => ({ name: n, node: node.children[n] as Node }))));
    if (recurse) for (const n of sortedNames(node, true)) {
      const child = node.children[n] as Node;
      if (child.kind === "dir" && (force || !n.startsWith("."))) this.psList([...canon, n], child, force, true, onlyDirs, onlyFiles);
    }
  }

  private zshList(raw: string, node: Node, all: boolean, flags: Set<string>, multi: boolean): void {
    if (node.kind === "file") {
      this.out(flags.has("l") ? this.zshLong(raw.split("/").pop() as string, node) : raw);
      return;
    }
    let names = sortedNames(node, false).filter((n) => all || !n.startsWith("."));
    if (flags.has("a")) names = [".", "..", ...names.filter((n) => n.startsWith(".")), ...names.filter((n) => !n.startsWith("."))];
    if (multi) this.out(`${raw}:`);
    const nodeOf = (n: string): Node => (n === "." || n === ".." ? node : (node.children[n] as Node));
    const label = (n: string): string => (flags.has("F") && nodeOf(n).kind === "dir" ? `${n}/` : n);
    if (flags.has("l")) {
      const blocks = names.reduce((s, n) => s + (nodeOf(n).kind === "file" ? 8 : 0), 0);
      if (names.length) this.out(`total ${blocks}`);
      for (const n of names) this.out(this.zshLong(label(n), nodeOf(n)));
    } else if (this.captured || flags.has("1") || names.length === 0) this.out(...names.map(label));
    else {
      const shown = names.map(label);
      const w = Math.max(...shown.map((s) => s.length)) + 2;
      const per = Math.max(1, Math.floor(this.columns / w));
      const rows = Math.ceil(shown.length / per);
      for (let r = 0; r < rows; r++) {
        let line = "";
        for (let col = 0; col < per; col++) {
          const item = shown[col * rows + r];
          if (item !== undefined) line += item.padEnd(w);
        }
        this.out(line.trimEnd());
      }
    }
    if (multi) this.out("");
  }

  private zshLong(name: string, n: Node): string {
    const d = new Date(n.mtime);
    const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
    const stamp = `${month} ${pad(d.getDate(), 2)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const links = n.kind === "dir" ? 2 + Object.values(n.children).filter((x) => x.kind === "dir").length : 1;
    const bytes = n.kind === "dir" ? 32 * (Object.keys(n.children).length + 2) : size(n);
    return `${n.kind === "dir" ? "drwxr-xr-x" : "-rw-r--r--"}  ${links} you  staff  ${pad(bytes, 5)} ${stamp} ${name}`;
  }

  /** Make a directory chain; returns false when a file is in the way. */
  private makeDirs(segs: Segs): boolean {
    let cur: DirNode = this.root;
    const made: Segs = [];
    for (const s of segs) {
      const key = childKey(cur, s);
      made.push(key ?? s);
      if (key === undefined) {
        const n = dir({}, this.tick());
        cur.children[s] = n;
        this.created.push([...made]);
        cur = n;
      } else {
        const n = cur.children[key] as Node;
        if (n.kind !== "dir") return false;
        cur = n;
      }
    }
    return true;
  }

  private cmdMkdir(c: { typed: string; p: Parsed }): void {
    const named = c.p.vals.Name;
    const given = c.p.vals.Path ? [c.p.vals.Path] : this.paths(c.p.pos);
    if (given === null) return;
    const list = named ? given.map((g) => `${g}/${named}`) : given;
    if (list.length === 0) {
      if (this.ps) this.errLine(`${c.typed} : Missing an argument.`);
      else this.errLine(ZSH_USAGE.mkdir ?? "");
      this.done(false, 1);
      return;
    }
    let failed = false;
    const made: { parent: Segs; name: string; node: Node }[] = [];
    for (const raw of list) {
      const segs = this.resolve(raw);
      const f = lookup(this.root, segs);
      if (f) {
        if (c.p.flags.has("p") && f.node.kind === "dir") continue;
        failed = true;
        if (this.ps)
          this.psFail(c.typed, { msg: `An item with the specified name ${this.fmt(f.canon)} already exists.`, category: "ResourceExists", target: this.fmt(f.canon), exc: "New-Item|IOException", fqid: "DirectoryExist,Microsoft.PowerShell.Commands.NewItemCommand" });
        else this.errLine(`mkdir: ${raw}: File exists`);
        continue;
      }
      const parentSegs = segs.slice(0, -1);
      if (!this.ps && !c.p.flags.has("p") && !getDir(this.root, parentSegs)) {
        failed = true;
        this.errLine(`mkdir: ${raw}: No such file or directory`);
        continue;
      }
      if (segs.length === 0 || !this.makeDirs(segs)) {
        failed = true;
        this.errLine(this.ps ? `mkdir : Cannot create '${this.fmt(segs)}'.` : `mkdir: ${raw}: Not a directory`);
        continue;
      }
      const made1 = lookup(this.root, segs) as NonNullable<ReturnType<typeof lookup>>;
      made.push({ parent: made1.canon.slice(0, -1), name: made1.canon[made1.canon.length - 1] as string, node: made1.node });
      if (c.p.flags.has("v")) this.out(raw);
    }
    if (this.ps) {
      let i = 0;
      while (i < made.length) {
        const g = [made[i] as (typeof made)[number]];
        while (made[i + 1] && sameSegs((made[i + 1] as (typeof made)[number]).parent, g[0]?.parent ?? [])) g.push(made[++i] as (typeof made)[number]);
        this.out(...this.psTable(g[0]?.parent ?? [], g.map((m) => ({ name: m.name, node: m.node }))));
        i++;
      }
    }
    this.done(!failed);
  }

  private cmdNewItem(c: { typed: string; p: Parsed }): void {
    const type = (c.p.vals.ItemType ?? "File").toLowerCase();
    const given = c.p.vals.Path ? [c.p.vals.Path] : this.paths(c.p.pos);
    if (given === null) return;
    const name = c.p.vals.Name;
    const list = name ? (given.length ? given.map((g) => `${g}/${name}`) : [name]) : given;
    if (list.length === 0) {
      this.errLine("cmdlet New-Item at command pipeline position 1", "Supply values for the following parameters:", "Path[0]: ");
      this.done(false, 1);
      return;
    }
    const isDir = type.startsWith("dir") || type === "directory";
    if (!isDir && !type.startsWith("file")) {
      this.psFail(c.typed, { msg: `Cannot find type '${c.p.vals.ItemType}'.`, category: "InvalidArgument", target: "", exc: "New-Item|PSNotSupportedException", fqid: "NotSupported,Microsoft.PowerShell.Commands.NewItemCommand" });
      return;
    }
    let failed = false;
    const made: { parent: Segs; name: string; node: Node }[] = [];
    for (const raw of list) {
      const segs = this.resolve(raw);
      const f = lookup(this.root, segs);
      if (f && !c.p.flags.has("Force")) {
        failed = true;
        this.psFail(c.typed, {
          msg: isDir ? `An item with the specified name ${this.fmt(f.canon)} already exists.` : `The file '${this.fmt(f.canon)}' already exists.`,
          category: "ResourceExists", target: this.fmt(f.canon), exc: "New-Item|IOException",
          fqid: `${isDir ? "DirectoryExist" : "NewItemIOError"},Microsoft.PowerShell.Commands.NewItemCommand`,
        });
        continue;
      }
      if (isDir) {
        if (!f && !this.makeDirs(segs)) failed = true;
      } else {
        const parent = getDir(this.root, segs.slice(0, -1));
        const nm = segs[segs.length - 1];
        if (!parent || nm === undefined) {
          failed = true;
          this.psFail(c.typed, { msg: `Could not find a part of the path '${this.fmt(segs)}'.`, category: "WriteError", target: this.fmt(segs), exc: "New-Item|DirectoryNotFoundException", fqid: "NewItemIOError,Microsoft.PowerShell.Commands.NewItemCommand" });
          continue;
        }
        parent.children[childKey(parent, nm) ?? nm] = file(c.p.vals.Value ? `${c.p.vals.Value}\n` : "", this.tick());
      }
      const found = lookup(this.root, segs);
      if (found) {
        if (!isDir) this.created.push(found.canon);
        made.push({ parent: found.canon.slice(0, -1), name: found.canon[found.canon.length - 1] as string, node: found.node });
      }
    }
    for (const m of made) this.out(...this.psTable(m.parent, [{ name: m.name, node: m.node }]));
    this.done(!failed);
  }

  private cmdTouch(c: { p: Parsed }): void {
    const list = this.paths(c.p.pos);
    if (list === null) return;
    if (list.length === 0) {
      this.errLine(ZSH_USAGE.touch ?? "");
      this.done(false, 1);
      return;
    }
    let failed = false;
    for (const raw of list) {
      const segs = this.resolve(raw);
      const f = lookup(this.root, segs);
      if (f) {
        f.node.mtime = this.tick();
        continue;
      }
      const parent = getDir(this.root, segs.slice(0, -1));
      const nm = segs[segs.length - 1];
      if (!parent || nm === undefined) {
        failed = true;
        this.errLine(`touch: ${raw}: No such file or directory`);
        continue;
      }
      parent.children[nm] = file("", this.tick());
      this.created.push([...(lookup(this.root, segs.slice(0, -1))?.canon ?? []), nm]);
    }
    this.done(!failed);
  }

  private cmdCat(c: { typed: string; p: Parsed }): void {
    const list = c.p.vals.Path ?? c.p.vals.LiteralPath ? [c.p.vals.Path ?? (c.p.vals.LiteralPath as string)] : this.paths(c.p.pos);
    if (list === null) return;
    if (list.length === 0) {
      if (this.stdin) this.out(...this.stdin);
      this.done();
      return;
    }
    let failed = false;
    for (const raw of list) {
      const f = this.find(raw);
      if (!f.node) {
        failed = true;
        if (this.ps) this.notFound(c.typed, "Get-Content", this.fmt(f.segs));
        else this.errLine(`cat: ${raw}: No such file or directory`);
      } else if (f.node.kind === "dir") {
        failed = true;
        if (this.ps)
          this.psFail(c.typed, { msg: `Access to the path '${this.fmt(f.canon)}' is denied.`, category: "PermissionDenied", target: this.fmt(f.canon), exc: "Get-Content|UnauthorizedAccessException", fqid: "GetContentReaderUnauthorizedAccessError,Microsoft.PowerShell.Commands.GetContentCommand" });
        else this.errLine(`cat: ${raw}: Is a directory`);
      } else if (f.node.content) this.out(f.node.content.replace(/\n$/, ""));
    }
    this.done(!failed);
  }

  private cmdEcho(c: { args: Tok[] }): void {
    const words = c.args.filter((t) => !(t.op && t.text === ",")).map((t) => (t.quoted === "'" ? t.text : this.expand(t.text)));
    const asks = this.ps ? /\$(\?|lastexitcode)/i : /\$\?/;
    if (c.args.some((t) => t.quoted !== "'" && asks.test(t.text))) this.showed = this.status();
    if (this.ps) this.out(...(words.length ? words : [""]));
    else this.out(words.join(" "));
    this.done();
  }

  private psExpression(stage: Tok[]): void {
    const first = (stage[0] as Tok).text;
    const rest = stage.slice(1);
    const shows = /^\$(\?|lastexitcode)$/i.test(first);
    const value = this.expand(first);
    if (rest.length === 0) {
      if (shows) this.showed = this.status();
      if (/^\$pwd$/i.test(first)) this.out("", "Path", "----", value, "", "");
      else if (value !== "" || first === "$?") this.out(value);
      this.done();
      return;
    }
    const op = rest[0] as Tok;
    if (op.text.toLowerCase() === "-split" && rest[1]) {
      this.out(...value.split(rest[1].text));
      this.done();
      return;
    }
    this.unknown(first, stage[0] as Tok);
  }

  private cmdCopyMove(c: { typed: string; p: Parsed; first: Tok }, move: boolean): void {
    const cmdlet = move ? "Move-Item" : "Copy-Item";
    const zname = move ? "mv" : "cp";
    let srcs: string[];
    let dest: string | undefined = c.p.vals.Destination;
    const listed = c.p.vals.Path ? [c.p.vals.Path] : this.paths(c.p.pos);
    if (listed === null) return;
    if (dest === undefined && !this.ps) {
      dest = listed.pop();
      srcs = listed;
    } else if (dest === undefined) {
      srcs = listed.slice(0, -1);
      dest = listed.length > 1 ? listed[listed.length - 1] : undefined;
      if (listed.length === 1) srcs = listed;
    } else srcs = listed;
    if (!srcs.length || dest === undefined) {
      if (this.ps) {
        this.psFail(c.typed, { msg: `Cannot bind argument to parameter 'Destination' because it is null.`, category: "InvalidData", target: "", exc: `${cmdlet}|ParameterBindingValidationException`, fqid: `ParameterArgumentValidationErrorNullNotAllowed,Microsoft.PowerShell.Commands.${PS_CLASS[cmdlet]}Command` });
      } else {
        this.errLine(ZSH_USAGE[zname] ?? "");
        this.done(false, 1);
      }
      return;
    }
    const recurse = c.p.flags.has("Recurse") || c.p.flags.has("r") || c.p.flags.has("R");
    const d = this.find(dest);
    let failed = false;
    for (const raw of srcs) {
      const s = this.find(raw);
      if (!s.node) {
        failed = true;
        if (this.ps) this.notFound(c.typed, cmdlet, this.fmt(s.segs));
        else this.errLine(`${zname}: ${raw}: No such file or directory`);
        continue;
      }
      if (!move && s.node.kind === "dir" && !recurse && !this.ps) {
        failed = true;
        this.errLine(`cp: ${raw} is a directory (not copied).`);
        continue;
      }
      let targetSegs: Segs;
      if (d.node?.kind === "dir") targetSegs = [...d.canon, s.canon[s.canon.length - 1] as string];
      else if (srcs.length > 1) {
        failed = true;
        this.errLine(this.ps ? `${c.typed} : Cannot overwrite a file with multiple sources.` : `${zname}: ${dest} is not a directory`);
        continue;
      } else targetSegs = d.segs;
      if (startsWith(targetSegs, s.canon) && s.node.kind === "dir") {
        failed = true;
        this.errLine(this.ps ? `${c.typed} : Cannot ${move ? "move" : "copy"} '${this.fmt(s.canon)}' into itself.` : `${zname}: ${raw}: cannot copy a directory into itself`);
        continue;
      }
      const parent = getDir(this.root, targetSegs.slice(0, -1));
      const nm = targetSegs[targetSegs.length - 1];
      if (!parent || nm === undefined) {
        failed = true;
        if (this.ps) this.notFound(c.typed, cmdlet, this.fmt(targetSegs));
        else this.errLine(`${zname}: ${dest}: No such file or directory`);
        continue;
      }
      const existingKey = childKey(parent, nm);
      const existing = existingKey ? (parent.children[existingKey] as Node) : undefined;
      if (existing && this.ps && move && !c.p.flags.has("Force")) {
        failed = true;
        this.psFail(c.typed, { msg: "Cannot create a file when that file already exists.", category: "WriteError", target: this.fmt(s.canon), exc: "Move-Item|IOException", fqid: "MoveItemIOError,Microsoft.PowerShell.Commands.MoveItemCommand" });
        continue;
      }
      const stamp = this.tick();
      let copy: Node;
      if (s.node.kind === "dir" && this.ps && !move && !recurse) copy = dir({}, stamp);
      else copy = cloneNode(s.node, move ? s.node.mtime : stamp);
      if (existing?.kind === "dir" && s.node.kind === "file") {
        failed = true;
        this.errLine(this.ps ? `${c.typed} : Cannot overwrite directory '${this.fmt(targetSegs)}'.` : `${zname}: ${dest}: Is a directory`);
        continue;
      }
      parent.children[existingKey ?? nm] = copy;
      if (move) {
        const sp = getDir(this.root, s.canon.slice(0, -1));
        if (sp) delete sp.children[s.canon[s.canon.length - 1] as string];
        if (startsWith(this.cwd, s.canon)) this.cwd = [...(lookup(this.root, targetSegs)?.canon ?? targetSegs), ...this.cwd.slice(s.canon.length)];
      }
    }
    this.done(!failed);
  }

  private remove(segs: Segs): void {
    const parent = getDir(this.root, segs.slice(0, -1));
    const key = parent ? childKey(parent, segs[segs.length - 1] as string) : undefined;
    if (parent && key !== undefined) delete parent.children[key];
    // Standing inside a deleted folder: the real shells keep the stale path, the sandbox steps up.
    while (this.cwd.length && !lookup(this.root, this.cwd)) this.cwd.pop();
  }

  private cmdRm(c: { typed: string; p: Parsed }): void {
    const list = c.p.vals.Path ?? c.p.vals.LiteralPath ? [c.p.vals.Path ?? (c.p.vals.LiteralPath as string)] : this.paths(c.p.pos);
    if (list === null) return;
    if (list.length === 0) {
      if (this.ps) this.errLine(`${c.typed} : Missing an argument.`);
      else this.errLine(ZSH_USAGE.rm ?? "");
      this.done(false, 1);
      return;
    }
    const recurse = c.p.flags.has("Recurse") || c.p.flags.has("r") || c.p.flags.has("R");
    const force = c.p.flags.has("Force") || c.p.flags.has("f");
    let failed = false;
    let removed = false;
    for (const raw of list) {
      const f = this.find(raw);
      if (raw === "." || raw === ".." || raw.endsWith("/..") || raw.endsWith("/.")) {
        failed = true;
        this.errLine(this.ps ? `${c.typed} : Cannot remove the item at '${this.fmt(f.segs)}' because it is in use.` : `rm: "." and ".." may not be removed`);
        continue;
      }
      if (f.node && startsWith(HOME, f.canon)) {
        failed = true;
        this.errLine(this.ps ? `${c.typed} : Access to the path '${this.fmt(f.canon)}' is denied.` : `rm: ${raw}: Operation not permitted`);
        this.note("The sandbox protects its own home folder. A real computer would let you delete it, with no way back.");
        continue;
      }
      if (!f.node) {
        if (force) continue;
        failed = true;
        if (this.ps) this.notFound(c.typed, "Remove-Item", this.fmt(f.segs));
        else this.errLine(`rm: ${raw}: No such file or directory`);
        continue;
      }
      if (f.node.kind === "dir" && !recurse) {
        const children = Object.keys(f.node.children).length > 0;
        if (this.ps && children) {
          const target = f.canon;
          const rest = list.slice(list.indexOf(raw) + 1);
          this.out("", "Confirm", `The item at ${this.fmt(target)} has children and the Recurse parameter was not specified. If you continue, all children will be removed with the item. Are you sure you want to continue?`);
          this.pending = {
            text: '[Y] Yes  [A] Yes to All  [N] No  [L] No to All  [S] Suspend  [?] Help (default is "Y"):',
            answer: (a) => {
              if (a === "" || a === "y" || a === "a") {
                this.remove(target);
                this.note("Remove-Item deleted that at once. There is no Recycle Bin and no undo from the terminal.");
              }
              void rest;
              this.done();
            },
          };
          this.done(true);
          return;
        }
        if (!this.ps || children) {
          failed = true;
          this.errLine(this.ps ? `${c.typed} : The item has children.` : `rm: ${raw}: is a directory`);
          continue;
        }
      }
      this.remove(f.canon);
      removed = true;
    }
    if (removed)
      this.note(this.ps
        ? "Remove-Item deleted that at once. It does not ask first, there is no Recycle Bin, and the terminal has no undo. Check the path with ls before you press Enter."
        : "rm deleted that at once. It does not ask first, there is no Trash, and the terminal has no undo. Check the path with ls before you press Enter.");
    this.done(!failed);
  }

  private cmdRmdir(c: { p: Parsed }): void {
    const list = this.paths(c.p.pos);
    if (list === null) return;
    let failed = false;
    for (const raw of list) {
      const f = this.find(raw);
      if (!f.node) this.errLine(`rmdir: ${raw}: No such file or directory`);
      else if (f.node.kind !== "dir") this.errLine(`rmdir: ${raw}: Not a directory`);
      else if (Object.keys(f.node.children).length) this.errLine(`rmdir: ${raw}: Directory not empty`);
      else {
        this.remove(f.canon);
        continue;
      }
      failed = true;
    }
    this.done(!failed);
  }

  private cmdHistory(): void {
    if (this.ps) {
      if (this.history.length === 0) return this.done();
      this.out("", "  Id CommandLine", "  -- -----------", ...this.history.map((h, i) => `${pad(i + 1, 4)} ${h}`), "");
    } else this.out(...this.history.map((h, i) => `${pad(i + 1, 5)}  ${h}`));
    this.done();
  }

  private cmdGit(c: { args: Tok[] }): void {
    const a = c.args.map((t) => t.text);
    if (a[0] === "--version" || a[0] === "version") {
      this.out(this.ps ? "git version 2.47.0.windows.1" : "git version 2.39.5 (Apple Git-154)");
      this.done();
    } else if (a.length === 0) {
      this.out("usage: git [-v | --version] [-h | --help] [-C <path>] [-c <name>=<value>]", "           [--exec-path[=<path>]] [--html-path] [--man-path] [--info-path]", "           <command> [<args>]");
      this.done(false, 1);
    } else {
      this.fail(`git: this practice terminal only runs git --version. The Git lesson has its own sandbox for the rest.`);
    }
    this.nativeDone();
  }

  private cmdRojo(c: { args: Tok[] }): void {
    const a = c.args.map((t) => t.text);
    if (a[0] === "--version" || a[0] === "-V") {
      this.out("Rojo 7.4.4");
      this.done();
    } else if (a[0] === "serve") {
      this.out("Rojo server listening:", "  Address: localhost", `  Port:    ${ROJO_PORT}`, "", `Visit http://localhost:${ROJO_PORT}/ in your browser for more info.`);
      this.running = "rojo";
      this.note("rojo serve keeps running and keeps the prompt. Press Ctrl+C (or the Ctrl+C button) to stop it.");
      this.done();
      return;
    } else if (a.length === 0) {
      this.out("Rojo 7.4.4", "", "Usage: rojo [OPTIONS] <COMMAND>");
      this.done();
    } else this.fail(`rojo: this practice terminal only runs rojo --version and rojo serve.`);
    this.nativeDone();
  }

  /** Native programs set $LASTEXITCODE in PowerShell. */
  private nativeDone(): void {
    this.lastNative = this.exit;
  }

  private cmdTr(args: Tok[]): void {
    const unescape = (s: string): string => s.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
    const a = (args[0]?.text ?? "") && unescape(args[0]?.text ?? "");
    const b = unescape(args[1]?.text ?? "");
    const input = (this.stdin ?? []).join("\n");
    let res = "";
    for (const ch of input) {
      const i = a.indexOf(ch);
      res += i === -1 ? ch : (b[Math.min(i, b.length - 1)] ?? "");
    }
    if (this.stdin) this.out(...res.split("\n"));
    this.done();
  }

  private cmdGrep(args: Tok[]): void {
    const needle = args[0]?.text ?? "";
    const hits = (this.stdin ?? []).filter((l) => l.includes(needle));
    this.out(...hits);
    this.done(hits.length > 0, hits.length > 0 ? 0 : 1);
  }

  // ---------- tab completion ----------

  /**
   * Complete the last word of `input`. `state` is what the previous Tab left
   * (null for a fresh press); PowerShell cycles, zsh narrows and then lists.
   */
  complete(input: string, state: CompleteState | null): CompleteResult {
    const none: CompleteResult = { input, state: null, listing: [] };
    if (this.running || this.pending) return none;
    if (state && input === state.applied && this.ps && state.matches.length > 1) {
      const index = (state.index + 1) % state.matches.length;
      const applied = state.head + (state.matches[index] as string);
      this.tabApplied = true;
      return { input: applied, state: { ...state, index, applied }, listing: [] };
    }
    const m = /^(.*?)([^\s]*)$/.exec(input) as RegExpExecArray;
    let head = m[1] as string;
    let word = m[2] as string;
    let open = "";
    const q = /^(.*\s|)(['"])([^'"]*)$/.exec(input);
    if (q) {
      head = q[1] as string;
      open = q[2] as string;
      word = q[3] as string;
    }
    const atCommand = head.trim() === "" || /[;|]\s*$/.test(head) || /&&\s*$/.test(head);
    let candidates: { text: string; isDir: boolean }[];
    if (atCommand) {
      const names = this.ps ? PS_COMPLETIONS : ZSH_COMMANDS;
      candidates = names.filter((n) => n.toLowerCase().startsWith(word.toLowerCase())).map((n) => ({ text: n, isDir: false }));
    } else {
      const cmd = (/(?:^|[;|&]\s*)(\S+)/.exec(head)?.[1] ?? "").toLowerCase();
      const dirsOnly = ["cd", "sl", "chdir", "set-location", "rmdir", "rd"].includes(cmd);
      const cut = Math.max(word.lastIndexOf("/"), this.ps ? word.lastIndexOf("\\") : -1);
      const dirPart = word.slice(0, cut + 1);
      const namePart = word.slice(cut + 1);
      const d = getDir(this.root, this.resolve(dirPart || "."));
      if (!d) return none;
      const prefix = this.ps && dirPart === "" ? ".\\" : dirPart;
      candidates = sortedNames(d, this.ps)
        .filter((n) => n.toLowerCase().startsWith(namePart.toLowerCase()) && (n[0] !== "." || namePart[0] === "."))
        .filter((n) => !dirsOnly || (d.children[n] as Node).kind === "dir")
        .map((n) => {
          const isDir = (d.children[n] as Node).kind === "dir";
          const sep = this.ps ? "\\" : "/";
          const body = `${prefix}${n}${isDir ? sep : ""}`;
          return { text: body, isDir };
        });
    }
    if (candidates.length === 0) return none;
    const decorate = (text: string): string => {
      if (open) return open + text;
      if (/\s/.test(text)) return this.ps ? `'${text}'` : text.replace(/ /g, "\\ ");
      return text;
    };
    if (this.ps) {
      const matches = candidates.map((x) => decorate(x.text));
      const applied = head + (matches[0] as string);
      this.tabApplied = true;
      return { input: applied, state: { head, matches, index: 0, applied }, listing: [] };
    }
    if (candidates.length === 1) {
      const only = candidates[0] as { text: string; isDir: boolean };
      this.tabApplied = true;
      return { input: head + decorate(only.text) + (only.isDir ? "" : " "), state: null, listing: [] };
    }
    let common = candidates[0]?.text ?? "";
    for (const x of candidates) {
      let i = 0;
      while (i < common.length && i < x.text.length && common[i]?.toLowerCase() === x.text[i]?.toLowerCase()) i++;
      common = common.slice(0, i);
    }
    if (common.length > word.length) {
      this.tabApplied = true;
      return { input: head + decorate(common), state: null, listing: [] };
    }
    return { input, state: null, listing: candidates.map((x) => x.text.split("/").filter(Boolean).pop() ?? x.text) };
  }
}

/** Walk history with Up (-1) and Down (+1). index === history.length means the fresh line. */
export function navigateHistory(history: string[], index: number, dir: -1 | 1): number {
  return Math.min(history.length, Math.max(0, index + dir));
}

export type { DirNode, FileNode, Node };
