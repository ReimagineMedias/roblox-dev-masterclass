import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { frontmatterSchema, type Frontmatter, type TocLesson } from "../schema";
import { analyzeLesson, type LessonAnalysis } from "./analyze";
import { getModules } from "./data";
import { GAME_DIR, GAME_ROOT, LESSON_ROOT, REPO_ROOT } from "./paths";

export interface LessonMeta {
  /** "module/lesson" */
  ref: string;
  moduleId: string;
  slug: string;
  file: string;
  frontmatter: Frontmatter;
}

export interface Lesson extends LessonMeta {
  /** MDX body without the frontmatter block. */
  body: string;
  source: string;
  analysis: LessonAnalysis;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/**
 * Quotes plain frontmatter values that contain ": " (a summary such as
 * `summary: Studio: panels and shortcuts`, or an objective such as
 * `- Build a model: what must hold`). Unquoted, YAML reads the first as an
 * error and the second as a mapping instead of text. Only `key: value` lines
 * and `- item` lines are touched; every field in a lesson is a string or a
 * list of strings. Returns null when nothing needed quoting.
 */
function quotePlainScalars(yaml: string): string | null {
  let changed = false;
  const lines = yaml.split(/\r?\n/).map((line) => {
    const m = /^([A-Za-z][A-Za-z0-9_-]*:[ \t]+|[ \t]+-[ \t]+)(.+?)[ \t]*$/.exec(line);
    if (!m || /^["'[{|>&*!%@`]/.test(m[2]!) || !m[2]!.includes(": ")) return line;
    changed = true;
    return `${m[1]}${JSON.stringify(m[2])}`;
  });
  return changed ? lines.join("\n") : null;
}

export function splitFrontmatter(source: string): { data: unknown; body: string } {
  const match = FRONTMATTER.exec(source);
  if (!match) return { data: {}, body: source };
  const yaml = match[1] ?? "";
  return { data: parseYaml(quotePlainScalars(yaml) ?? yaml) as unknown, body: source.slice(match[0].length) };
}

/** True when a frontmatter value is only readable because splitFrontmatter quoted it. The linter reports it. */
export function frontmatterNeedsQuotes(source: string): boolean {
  const match = FRONTMATTER.exec(source);
  return match ? quotePlainScalars(match[1] ?? "") !== null : false;
}

export function readFrontmatter(file: string, source: string): Frontmatter {
  let data: unknown;
  try {
    data = splitFrontmatter(source).data;
  } catch (error) {
    throw new Error(`${path.relative(REPO_ROOT, file)}: frontmatter is not valid YAML: ${(error as Error).message.split("\n")[0]}`);
  }
  const result = frontmatterSchema.safeParse(data);
  if (!result.success) {
    throw new Error(`${path.relative(REPO_ROOT, file)}: frontmatter is invalid:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

/** One lesson of the curriculum, written (meta) or still being written. */
export interface CourseEntry {
  /** "module/slug"; the slug is the file name, or the TOC id when no file exists. */
  ref: string;
  moduleId: string;
  slug: string;
  /** The curriculum lesson this entry belongs to. */
  toc: TocLesson;
  /** Set when a long TOC lesson is split into files `<id>-1.mdx`, `<id>-2.mdx`. */
  part?: number;
  title: string;
  minutes: number;
  /** The lesson file, when it exists. */
  meta?: LessonMeta;
  /** A lesson file that is not in course.json (the linter reports it). */
  extra?: boolean;
}

let courseCache: CourseEntry[] | null = null;
/** Lesson files whose frontmatter could not be read, with the reason. */
let courseErrors: { file: string; message: string }[] = [];
let tolerant = false;

/**
 * The linter calls this so a lesson with broken frontmatter is reported as a
 * problem instead of stopping the run. The site build stays strict.
 */
export function tolerateBrokenLessons(): void {
  tolerant = true;
}

export function getCourseErrors(): { file: string; message: string }[] {
  getCourse();
  return courseErrors;
}

function readMeta(moduleId: string, name: string): LessonMeta {
  const file = path.join(LESSON_ROOT, moduleId, name);
  const frontmatter = readFrontmatter(file, fs.readFileSync(file, "utf8"));
  const slug = name.replace(/\.mdx$/, "");
  return { ref: `${moduleId}/${slug}`, moduleId, slug, file, frontmatter };
}

/**
 * The whole course in curriculum order (content/data/course.json). Each TOC
 * lesson becomes one entry, or one entry per part when it is split into
 * `<id>-<n>.mdx` files. Lesson files missing from course.json come last in
 * their module and are flagged as extra.
 */
export function getCourse(): CourseEntry[] {
  if (courseCache) {
    if (courseErrors.length && !tolerant) throw new Error(courseErrors.map((e) => e.message).join("\n"));
    return courseCache;
  }
  const out: CourseEntry[] = [];
  courseErrors = [];
  for (const m of getModules()) {
    const dir = path.join(LESSON_ROOT, m.id);
    const files = (fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => n.endsWith(".mdx")) : []).filter((n) => {
      const file = path.join(dir, n);
      try {
        readFrontmatter(file, fs.readFileSync(file, "utf8"));
        return true;
      } catch (error) {
        courseErrors.push({ file, message: (error as Error).message });
        return false;
      }
    });
    const used = new Set<string>();
    for (const toc of m.lessons) {
      const whole = `${toc.id}.mdx`;
      const parts = files
        .map((n) => ({ n, part: n.startsWith(`${toc.id}-`) ? /^(\d+)\.mdx$/.exec(n.slice(toc.id.length + 1))?.[1] : undefined }))
        .filter((x): x is { n: string; part: string } => x.part !== undefined)
        .sort((a, b) => Number(a.part) - Number(b.part));
      if (files.includes(whole) || !parts.length) {
        const meta = files.includes(whole) ? readMeta(m.id, whole) : undefined;
        if (meta) used.add(whole);
        out.push({
          ref: `${m.id}/${toc.id}`,
          moduleId: m.id,
          slug: toc.id,
          toc,
          title: meta?.frontmatter.title ?? toc.title,
          minutes: meta?.frontmatter.minutes ?? toc.minutes,
          meta,
        });
      }
      if (!files.includes(whole)) {
        for (const { n, part } of parts) {
          const meta = readMeta(m.id, n);
          used.add(n);
          out.push({ ref: meta.ref, moduleId: m.id, slug: meta.slug, toc, part: Number(part), title: meta.frontmatter.title, minutes: meta.frontmatter.minutes, meta });
        }
      }
    }
    const extras = files
      .filter((n) => !used.has(n))
      .map((n) => readMeta(m.id, n))
      .sort((a, b) => a.frontmatter.order - b.frontmatter.order);
    for (const meta of extras) {
      const fm = meta.frontmatter;
      out.push({
        ref: meta.ref,
        moduleId: m.id,
        slug: meta.slug,
        toc: { id: meta.slug, title: fm.title, minutes: fm.minutes, status: "new", from: null, covers: fm.summary },
        title: fm.title,
        minutes: fm.minutes,
        meta,
        extra: true,
      });
    }
  }
  courseCache = out;
  if (courseErrors.length && !tolerant) throw new Error(courseErrors.map((e) => e.message).join("\n"));
  return out;
}

/** One curriculum lesson: a single page, or the parts a long lesson was split into (`<id>-1.mdx`, `<id>-2.mdx`). */
export interface CourseGroup {
  toc: TocLesson;
  moduleId: string;
  /** The curriculum title; a split lesson keeps it and its parts keep their own titles. */
  title: string;
  minutes: number;
  entries: CourseEntry[];
  /** At least one page of it exists. */
  written: boolean;
  split: boolean;
}

/** Groups entries (in order) by curriculum lesson. */
export function groupEntries(entries: CourseEntry[]): CourseGroup[] {
  const groups: CourseGroup[] = [];
  for (const e of entries) {
    const last = groups.at(-1);
    if (last && last.toc.id === e.toc.id && last.moduleId === e.moduleId && !e.extra) {
      last.entries.push(e);
      last.split = true;
      last.minutes += e.minutes;
      last.written ||= Boolean(e.meta);
    } else {
      groups.push({ toc: e.toc, moduleId: e.moduleId, title: e.part === undefined ? e.title : e.toc.title, minutes: e.minutes, entries: [e], written: Boolean(e.meta), split: false });
    }
  }
  return groups;
}

/**
 * Minutes in a module: each written lesson's own `minutes` (computed from its
 * content by scripts/estimate-minutes.ts), and the curriculum figure for a
 * lesson that is not written yet. `estimated` is true when any lesson is still
 * using the curriculum figure.
 */
export function moduleMinutes(moduleId: string): { minutes: number; estimated: boolean } {
  const entries = getCourse().filter((e) => e.moduleId === moduleId);
  return { minutes: entries.reduce((sum, e) => sum + e.minutes, 0), estimated: entries.some((e) => !e.meta) };
}

/** "about 6 hours", rounded to the half hour; under an hour in minutes. */
export function hoursLabel(minutes: number): string {
  const h = Math.round((minutes / 60) * 2) / 2;
  return h < 1 ? `about ${minutes} minutes` : `about ${h} hour${h === 1 ? "" : "s"}`;
}

export function getModuleEntries(moduleId: string): CourseEntry[] {
  return getCourse().filter((e) => e.moduleId === moduleId);
}

export function getEntry(ref: string): CourseEntry | undefined {
  return getCourse().find((e) => e.ref === ref);
}

/** The entries for a curriculum ref "module/tocId": the lesson itself, or its parts. */
export function entriesForToc(ref: string): CourseEntry[] {
  const [moduleId, tocId] = ref.split("/");
  return getCourse().filter((e) => e.moduleId === moduleId && e.toc.id === tocId && !e.extra);
}

/** Every written lesson, in curriculum order. */
export function getLessonMetas(): LessonMeta[] {
  return getCourse().flatMap((e) => (e.meta ? [e.meta] : []));
}

export function getModuleLessons(moduleId: string): LessonMeta[] {
  return getLessonMetas().filter((l) => l.moduleId === moduleId);
}

const lessonCache = new Map<string, Lesson>();

export function getLesson(moduleId: string, slug: string): Lesson | undefined {
  const ref = `${moduleId}/${slug}`;
  const cached = lessonCache.get(ref);
  if (cached) return cached;
  const meta = getLessonMetas().find((l) => l.ref === ref);
  if (!meta) return undefined;
  const source = fs.readFileSync(meta.file, "utf8");
  const { body } = splitFrontmatter(source);
  let analysis: LessonAnalysis;
  try {
    analysis = analyzeLesson(source);
  } catch (error) {
    throw new Error(`content/en/${meta.ref}.mdx: ${(error as Error).message}`);
  }
  const lesson: Lesson = { ...meta, source, body, analysis };
  lessonCache.set(ref, lesson);
  return lesson;
}

/** The entries before and after `ref` in the curriculum, written or not. */
export function getNeighbours(ref: string): { prev?: CourseEntry; next?: CourseEntry } {
  const all = getCourse();
  const i = all.findIndex((l) => l.ref === ref);
  return { prev: i > 0 ? all[i - 1] : undefined, next: i >= 0 ? all[i + 1] : undefined };
}

export function lessonHref(ref: string, mode: "learn" | "manual" = "learn"): string {
  return `/${mode}/${ref}/`;
}

export interface Excerpt {
  file: string;
  startLine: number;
  endLine: number;
  lines: string[];
  /** The milestone tag the file was read at, for `<Source at>`. */
  at?: string;
}

const atCache = new Map<string, string>();

/**
 * A file's text, from the working tree or, with `at`, from a milestone tag of
 * the game submodule (`git show <tag>:<path>` in game/). Paths are relative to
 * the repo root; game files are `game/src/...`.
 */
export function readRepoFile(file: string, at?: string): string {
  const full = path.resolve(REPO_ROOT, file);
  if (!full.startsWith(REPO_ROOT)) throw new Error(`Path escapes the repo: ${file}`);
  const inGame = file.startsWith(`${GAME_DIR}/`);
  if (inGame && !fs.existsSync(path.join(GAME_ROOT, ".git"))) {
    throw new Error(`${file}: the game/ submodule is not checked out. Run: git submodule update --init`);
  }
  if (at === undefined) {
    if (!fs.existsSync(full)) throw new Error(`File not found: ${file}`);
    return fs.readFileSync(full, "utf8");
  }
  if (!inGame) throw new Error(`at="${at}" only works for files in the game submodule (game/...), not ${file}.`);
  if (!/^[A-Za-z0-9._/-]+$/.test(at)) throw new Error(`at="${at}" is not a tag name.`);
  const inner = file.slice(GAME_DIR.length + 1);
  const key = `${at}:${inner}`;
  const hit = atCache.get(key);
  if (hit !== undefined) return hit;
  let text: string;
  try {
    text = execFileSync("git", ["-C", GAME_ROOT, "show", key], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 16 * 1024 * 1024 });
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? "").trim();
    const tags = (() => {
      try {
        return execFileSync("git", ["-C", GAME_ROOT, "tag", "--list", "m*"], { encoding: "utf8" }).trim().split(/\s+/).join(", ");
      } catch {
        return "unknown";
      }
    })();
    throw new Error(`${file} at ${at}: ${stderr || "git show failed"}. Tags in game/: ${tags}.`);
  }
  atCache.set(key, text);
  return text;
}

/**
 * Lines from `file` (relative to the repo root), from the first line that
 * contains `start` through the first later line that contains `end`. A
 * missing file, tag or anchor throws, which fails the build and the linter.
 */
export function readExcerpt(file: string, start: string, end: string, at?: string): Excerpt {
  const where = at ? `${file} at ${at}` : file;
  const lines = readRepoFile(file, at).replace(/\r\n/g, "\n").split("\n");
  const s = lines.findIndex((l) => l.includes(start));
  if (s < 0) throw new Error(`Start anchor "${start}" not found in ${where}`);
  let e = -1;
  for (let i = s; i < lines.length; i++) {
    if (lines[i]!.includes(end)) {
      e = i;
      break;
    }
  }
  if (e < 0) throw new Error(`End anchor "${end}" not found after line ${s + 1} in ${where}`);
  return { file, startLine: s + 1, endLine: e + 1, lines: lines.slice(s, e + 1), at };
}
