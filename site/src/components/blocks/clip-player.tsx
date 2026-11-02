"use client";

import { useEffect, useRef, useState } from "react";

export interface Beat {
  /** Seconds into the clip. */
  t: number;
  /** What to do at that moment. */
  do: string;
}

interface ClipPlayerProps {
  youtube?: string;
  src?: string;
  poster: string;
  start?: number;
  end?: number;
  beats: Beat[];
  title: string;
  track: string;
}

function stamp(t: number): string {
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
}

export function ClipPlayer({ youtube, src, poster, start, end, beats, title, track }: ClipPlayerProps) {
  const [loaded, setLoaded] = useState(false);
  const [from, setFrom] = useState(start ?? 0);
  const [paused, setPaused] = useState<number | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());
  const video = useRef<HTMLVideoElement>(null);

  // Local video: pause at each beat once so the learner can do it.
  useEffect(() => {
    const v = video.current;
    if (!v || !beats.length) return;
    const onTime = () => {
      const i = beats.findIndex((b, idx) => !done.has(idx) && v.currentTime >= b.t && v.currentTime < b.t + 0.75);
      if (i >= 0) {
        v.pause();
        setPaused(i);
        setDone((d) => new Set(d).add(i));
      }
    };
    v.addEventListener("timeupdate", onTime);
    return () => v.removeEventListener("timeupdate", onTime);
  }, [beats, done, loaded]);

  const seek = (t: number) => {
    setPaused(null);
    if (src) {
      setLoaded(true);
      window.requestAnimationFrame(() => {
        const v = video.current;
        if (!v) return;
        v.currentTime = t;
        void v.play().catch(() => undefined);
      });
    } else {
      setFrom(t);
      setLoaded(true);
    }
  };

  const ytSrc = youtube
    ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtube)}?autoplay=1&rel=0&modestbranding=1&start=${Math.floor(from)}${end ? `&end=${end}` : ""}`
    : "";

  return (
    <div className="clip-player">
      <div className="clip-stage">
        {!loaded ? (
          <button type="button" className="clip-facade" onClick={() => setLoaded(true)} aria-label={`Play video: ${title}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- poster for a click-to-load facade */}
            <img src={poster} alt="" loading="lazy" decoding="async" />
            <span className="clip-play" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="28" height="28">
                <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
              </svg>
            </span>
            <span className="clip-note">{youtube ? "Plays from youtube-nocookie.com" : "Plays from this site"}</span>
          </button>
        ) : youtube ? (
          <iframe
            src={ytSrc}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        ) : (
          <video ref={video} src={src} poster={poster} controls autoPlay playsInline preload="metadata">
            <track kind="captions" src={track} srcLang="en" label="English" default />
          </video>
        )}
      </div>
      {paused !== null && beats[paused] ? (
        <div className="clip-beat-now" role="status">
          <p>
            <strong>Pause and do.</strong> {beats[paused].do}
          </p>
          <button
            type="button"
            className="button small"
            onClick={() => {
              setPaused(null);
              void video.current?.play().catch(() => undefined);
            }}
          >
            Done, keep playing
          </button>
        </div>
      ) : null}
      {beats.length ? (
        <ol className="clip-beats" aria-label="Pause and do">
          {beats.map((b, i) => (
            <li key={i} className={done.has(i) ? "is-done" : undefined}>
              <button type="button" className="clip-beat" onClick={() => seek(b.t)}>
                <span className="label">{stamp(b.t)}</span>
                <span>{b.do}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
