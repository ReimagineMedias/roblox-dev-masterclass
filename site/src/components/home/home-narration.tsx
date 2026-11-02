"use client";

import { useRef, useState } from "react";
import type { Cue } from "@/components/blocks/clip";

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * A lesson's narration with a transcript you can click: each sentence seeks
 * the audio to where it is spoken, and the sentence being spoken is marked.
 * Nothing plays or downloads until the reader presses play.
 */
export function HomeNarration({ src, cues }: { src: string; cues: Cue[] }) {
  const audio = useRef<HTMLAudioElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [now, setNow] = useState(-1);

  const follow = (t: number) => {
    const i = cues.findIndex((c) => t >= c.start && t < c.end);
    if (i === now) return;
    setNow(i);
    const box = list.current;
    const item = i >= 0 ? box?.children[i] : undefined;
    // Scroll the transcript box only, never the page.
    if (box && item instanceof HTMLElement && (item.offsetTop < box.scrollTop || item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight)) {
      box.scrollTop = item.offsetTop - box.clientHeight / 3;
    }
  };

  const seek = (c: Cue) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = c.start;
    void a.play().catch(() => undefined);
    follow(c.start);
  };

  return (
    <div className="home-narration">
      <audio
        ref={audio}
        controls
        preload="none"
        src={src}
        onTimeUpdate={(e) => follow(e.currentTarget.currentTime)}
        onSeeked={(e) => follow(e.currentTarget.currentTime)}
        onEnded={() => setNow(-1)}
      >
        Your browser cannot play this audio. The transcript below has every word.
      </audio>
      <ol className="home-cues" ref={list} aria-label="Transcript. Choose a sentence to play from there.">
        {cues.map((c, i) => (
          <li key={c.start}>
            <button type="button" className="home-cue" aria-current={i === now ? "true" : undefined} onClick={() => seek(c)}>
              <span className="home-cue-time label">{clock(c.start)}</span>
              <span>{c.text}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
