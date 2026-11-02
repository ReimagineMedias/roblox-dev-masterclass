import fs from "node:fs";
import type { ReactNode } from "react";
import { mediaPath, mediaUrl } from "@/lib/content/paths";
import { figureAnchor, figureLabel, type BlockContext } from "./context";
import { Gap } from "./gap";
import { ClipPlayer, type Beat } from "./clip-player";

export interface ClipProps {
  /** YouTube video id. Played from youtube-nocookie.com only after a click. */
  youtube?: string;
  /** Local MP4 in content/media/<module>/, for footage not uploaded yet. */
  src?: string;
  start?: number;
  end?: number;
  /** WebVTT file in content/media/<module>/. Rendered as a readable transcript. */
  transcript: string;
  /** Poster image in content/media/<module>/. */
  poster: string;
  /** "Pause and do" beats: at second t, the learner does `do`. */
  beats?: Beat[];
  /** Accessible title of the video. */
  title?: string;
  id?: string;
  children?: ReactNode;
}

export interface Cue {
  start: number;
  end: number;
  text: string;
}

function seconds(stamp: string): number {
  const parts = stamp.trim().split(/\s+/)[0]!.split(":").map(Number);
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

export function parseVtt(text: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of text.replace(/^﻿/, "").replace(/\r/g, "").split(/\n{2,}/)) {
    const lines = block.split("\n");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue;
    const body = lines.slice(at + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    const [from, to] = lines[at]!.split("-->");
    if (body) cues.push({ start: seconds(from!), end: seconds(to ?? from!), text: body });
  }
  return cues;
}

export function stamp(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Real footage behind a click-to-load facade. Nothing loads from YouTube
 * until the learner presses play, and the transcript and beats are in the
 * HTML, so the lesson can be completed where video is blocked.
 */
export function Clip({ ctx, children, ...props }: ClipProps & { ctx: BlockContext }) {
  const moduleId = ctx.lesson.moduleId;
  if (!props.youtube && !props.src) return <Gap what="This video has no source (youtube or src)." />;
  const missing = [props.transcript, props.poster, props.src].filter((x): x is string => Boolean(x)).filter((f) => !fs.existsSync(mediaPath(moduleId, f)));
  if (missing.length) return <Gap what={`Video not recorded yet: ${missing.join(", ")}`} fallback={props.title ?? "Lesson video"}>{children}</Gap>;
  const cues = parseVtt(fs.readFileSync(mediaPath(moduleId, props.transcript), "utf8"));
  const keyProps = { youtube: props.youtube, src: props.src, id: props.id };
  const label = figureLabel(ctx, "Clip", keyProps);
  const beats = props.beats ?? [];
  const title = props.title ?? "Lesson video";
  return (
    <figure className="block clip" id={figureAnchor(ctx, "Clip", keyProps)}>
      <ClipPlayer
        youtube={props.youtube}
        src={props.src ? mediaUrl(moduleId, props.src) : undefined}
        poster={mediaUrl(moduleId, props.poster)}
        start={props.start}
        end={props.end}
        beats={beats}
        title={title}
        track={mediaUrl(moduleId, props.transcript)}
      />
      {children || label ? (
        <figcaption>
          {ctx.mode === "manual" && label ? <span className="figure-label label">Figure {label}. </span> : null}
          {children}
        </figcaption>
      ) : null}
      <details className="clip-transcript" open={ctx.mode === "manual" ? false : undefined}>
        <summary>Transcript</summary>
        <ol>
          {cues.map((c, i) => (
            <li key={i}>
              <span className="label">{stamp(c.start)}</span> {c.text}
            </li>
          ))}
        </ol>
      </details>
    </figure>
  );
}
