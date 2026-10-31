import fs from "node:fs";
import path from "node:path";
import { parseVtt, type Cue } from "@/components/blocks/clip";
import { HOTSPOTS, type HotspotId, type Layer } from "@/components/yard-viewer/yard-data";
import type { BlockRef, PropValue } from "./analyze";
import { getModules, moduleLabel } from "./data";
import { getCourse, getLesson, getLessonMetas, getModuleEntries, groupEntries, lessonHref, moduleMinutes, type Lesson } from "./lessons";
import { getMilestoneViews } from "./milestones";
import { PUBLIC_MEDIA_ROOT } from "./paths";

/*
 * Build-time data for the homepage. Everything here is read from the content:
 * the sample lesson is real blocks from real lessons, and every lesson a pin or
 * a track names must exist, or the build fails instead of linking nowhere.
 */

export interface LessonLink {
  ref: string;
  title: string;
  href: string;
}

function link(ref: string): LessonLink {
  const meta = getLessonMetas().find((m) => m.ref === ref);
  if (!meta) throw new Error(`Homepage: the lesson "${ref}" does not exist in content/en`);
  return { ref, title: meta.frontmatter.title, href: lessonHref(ref) };
}

/** A block from a lesson, found by name and id. */
export function sampleBlock(ref: string, name: string, id: string): { lesson: Lesson; block: BlockRef; from: LessonLink } {
  const [moduleId, slug] = ref.split("/");
  const lesson = moduleId && slug ? getLesson(moduleId, slug) : undefined;
  if (!lesson) throw new Error(`Homepage sample: the lesson "${ref}" does not exist`);
  const block = lesson.analysis.blocks.find((b) => b.name === name && b.props.id === id);
  if (!block) throw new Error(`Homepage sample: no <${name} id="${id}"> in ${ref}`);
  return { lesson, block, from: link(ref) };
}

/** The text written inside a block (a Challenge's goal), as plain sentences. */
export function blockText(lesson: Lesson, block: BlockRef): string {
  const lines = lesson.source.replace(/\r\n/g, "\n").split("\n");
  const close = `</${block.name}>`;
  const body: string[] = [];
  for (let i = block.line; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim().startsWith(close)) break;
    body.push(line);
  }
  return body
    .join(" ")
    .replace(/\*\*|__|`/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const str = (v: PropValue | undefined): string | undefined => (typeof v === "string" ? v : undefined);
export const strs = (v: PropValue | undefined): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Narration cues for a lesson's media folder. */
export function narrationFor(folder: string): { src: string; cues: Cue[] } {
  const dir = path.join(PUBLIC_MEDIA_ROOT, folder);
  if (!fs.existsSync(path.join(dir, "narration.mp3"))) throw new Error(`Homepage: no narration.mp3 in site/public/media/${folder}`);
  const vtt = path.join(dir, "narration.vtt");
  return { src: `/media/${folder}/narration.mp3`, cues: fs.existsSync(vtt) ? parseVtt(fs.readFileSync(vtt, "utf8")) : [] };
}

/* ---------- The game: pins on the in-game picture ---------- */

export interface GamePin {
  id: string;
  /** Position on the picture, as fractions of its width and height. */
  x: number;
  y: number;
  label: string;
  what: string;
  primary: Layer;
  facts: Partial<Record<Layer, string>>;
  lessons: LessonLink[];
}

/** Pins on site/public/media/marketing/hero.webp. Four reuse the /yard hotspots so both pages say the same thing. */
const PIN_PLACES: { id: HotspotId | "hud"; x: number; y: number; label?: string; what?: string }[] = [
  { id: "hud", x: 0.358, y: 0.2 },
  { id: "pad", x: 0.245, y: 0.56 },
  { id: "beacon", x: 0.5, y: 0.6 },
  { id: "profile", x: 0.775, y: 0.18, label: "Saved coins", what: "The board shows each player's coins. The real number lives in a saved profile." },
  { id: "wrench", x: 0.548, y: 0.935 },
];

const HUD = {
  label: "Coins and round display",
  what: "The panel on each player's screen: coins, the round's state and what to do next.",
  primary: "client" as Layer,
  facts: {
    server: "The server owns the coin count and the round. It changes them, and the new values are copied to every player.",
    client: "Your screen only draws those values. Changing them here would not change a single coin the server counts.",
  },
  lessons: ["m3-client-server/client-server", "m5-ui-audio/ui"],
};

export function getGamePins(): GamePin[] {
  return PIN_PLACES.map((p) => {
    if (p.id === "hud")
      return { id: p.id, x: p.x, y: p.y, label: HUD.label, what: HUD.what, primary: HUD.primary, facts: HUD.facts, lessons: HUD.lessons.map(link) };
    const h = HOTSPOTS.find((x) => x.id === p.id);
    if (!h) throw new Error(`Homepage: no /yard hotspot "${p.id}"`);
    return {
      id: p.id,
      x: p.x,
      y: p.y,
      label: p.label ?? h.label,
      what: p.what ?? h.what,
      primary: h.primary,
      facts: h.facts,
      lessons: [h.lesson, ...h.also].map(link),
    };
  });
}

/* ---------- Modules and versions ---------- */

export interface HomeModule {
  id: string;
  label: string;
  title: string;
  summary: string;
  lessons: { title: string; href: string; written: boolean }[];
  minutes: number;
  /** Course hours before this module starts. */
  before: number;
}

export function getHomeModules(): HomeModule[] {
  let before = 0;
  return getModules().map((m) => {
    const groups = groupEntries(getModuleEntries(m.id).filter((e) => !e.extra));
    const minutes = moduleMinutes(m.id).minutes;
    const item: HomeModule = {
      id: m.id,
      label: moduleLabel(m.id),
      title: m.title,
      summary: m.summary,
      lessons: groups.map((g) => ({ title: g.title, href: lessonHref(g.entries[0]!.ref), written: g.written })),
      minutes,
      before,
    };
    before += minutes;
    return item;
  });
}

export interface HomeVersion {
  n: number;
  tag: string;
  title: string;
  status: "tagged" | "planned";
  /** Course minutes up to and including the last lesson that builds it. */
  minutesIn: number;
  refs: string[];
}

/** The game's versions in the order the course reaches them (not tag order: the crawler comes before the shop's feel pass). */
export function getHomeVersions(): HomeVersion[] {
  const course = getCourse();
  const at = new Map(course.map((e, i) => [e.ref, i]));
  const running: number[] = [];
  course.reduce((sum, e, i) => (running[i] = sum + e.minutes), 0);
  return getMilestoneViews()
    .map((m, i) => {
      const last = Math.max(-1, ...m.entries.map((e) => at.get(e.ref) ?? -1));
      return {
        n: i + 1,
        tag: m.tag,
        title: m.title,
        status: m.status,
        minutesIn: last >= 0 ? (running[last] ?? 0) : 0,
        refs: m.entries.map((e) => e.ref),
      };
    })
    .sort((a, b) => (a.status === b.status ? a.minutesIn - b.minutesIn || a.n - b.n : a.status === "tagged" ? -1 : 1));
}

/** Hours as a short number: 7.5, 12, 111. */
export function hoursShort(minutes: number): string {
  const h = Math.round((minutes / 60) * 2) / 2;
  return h >= 20 ? String(Math.round(h)) : String(h);
}
