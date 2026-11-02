"use client";

import { useId, useState, type ReactNode } from "react";
import type { Cue } from "./clip";

interface NarrationPlayerProps {
  src: string;
  cues: Cue[];
  /** Manual mode starts with the transcript open. */
  manual: boolean;
  /** The script, shown as the transcript. */
  children?: ReactNode;
}

function cueAt(cues: Cue[], t: number): string {
  for (const c of cues) if (t >= c.start && t < c.end) return c.text;
  return "";
}

/**
 * Audio with a caption line and a transcript, ported from the v1 voice.js:
 * nothing autoplays or preloads, the caption follows currentTime, and the
 * transcript is the script (or the joined cues when there is no script).
 */
export function NarrationPlayer({ src, cues, manual, children }: NarrationPlayerProps) {
  const [caption, setCaption] = useState("");
  const [open, setOpen] = useState(manual);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const paint = (e: { currentTarget: HTMLAudioElement }) => setCaption(cueAt(cues, e.currentTarget.currentTime || 0));

  return (
    <div className="narration-player">
      <p className="narration-kicker label">Listen to this lesson</p>
      <audio controls preload="none" src={src} onTimeUpdate={paint} onSeeked={paint} onEnded={() => setCaption("")}>
        Your browser cannot play this audio. The transcript below has every word.
      </audio>
      {cues.length ? (
        <p className="narration-caption" aria-live="off">
          {caption}
        </p>
      ) : null}
      <button type="button" className="text-button" aria-expanded={open} aria-controls={`${uid}-transcript`} onClick={() => setOpen((o) => !o)}>
        {open ? "Hide transcript" : "Transcript"}
      </button>
      <div id={`${uid}-transcript`} className="narration-transcript" hidden={!open}>
        {children ?? cues.map((c, i) => <p key={i}>{c.text}</p>)}
      </div>
    </div>
  );
}
