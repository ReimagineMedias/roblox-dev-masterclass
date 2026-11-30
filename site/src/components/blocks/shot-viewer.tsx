"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Hotspot } from "@/lib/schema";

interface ShotViewerProps {
  src: string;
  alt: string;
  width: number;
  height: number;
  app: string;
  spots: Hotspot[];
  tour: boolean;
}

function Pins({ spots, active, onPick, tipId }: { spots: Hotspot[]; active: number | null; onPick: (i: number) => void; tipId: string }) {
  return (
    <>
      {spots.map((s, i) => (
        <button
          key={i}
          type="button"
          className={`pin${active === i ? " is-active" : ""}${s.w && s.h ? " has-area" : ""}`}
          style={{
            // A point pin is centred on its spot, so keep the whole badge inside the frame near an edge.
            left: s.w ? `${s.x * 100}%` : `clamp(16px, ${s.x * 100}%, calc(100% - 16px))`,
            top: s.h ? `${s.y * 100}%` : `clamp(16px, ${s.y * 100}%, calc(100% - 16px))`,
            width: s.w ? `${s.w * 100}%` : undefined,
            height: s.h ? `${s.h * 100}%` : undefined,
          }}
          aria-pressed={active === i}
          aria-describedby={active === i ? tipId : undefined}
          aria-label={`${i + 1}. ${s.label}`}
          onClick={() => onPick(i)}
        >
          <span
            className="pin-dot"
            aria-hidden="true"
            // An area that starts at the frame edge carries its badge just inside the corner instead of cut off outside it.
            style={s.w && s.h ? { left: s.x < 0.03 ? 4 : undefined, top: s.y < 0.04 ? 4 : undefined } : undefined}
          >
            {i + 1}
          </span>
        </button>
      ))}
    </>
  );
}

/** The pin caption. A screenshot with no hotspots has nothing to select, so it shows no hint at all. */
function Tip({ spot, index, id, live, hasSpots }: { spot: Hotspot | undefined; index: number | null; id: string; live?: boolean; hasSpots: boolean }) {
  if (!hasSpots) return null;
  return (
    <p className="shot-tip" id={id} aria-live={live ? "polite" : undefined}>
      {spot && index !== null ? (
        <>
          <strong>
            {index + 1}. {spot.label}.
          </strong>{" "}
          {spot.body}
        </>
      ) : (
        <span className="shot-tip-empty">Select a numbered pin, or a row below, to read what it marks.</span>
      )}
    </p>
  );
}

export function ShotViewer({ src, alt, width, height, app, spots, tour }: ShotViewerProps) {
  const [active, setActive] = useState<number | null>(null);
  const [touring, setTouring] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const current = active === null ? undefined : spots[active];

  const pick = (i: number) => {
    setTouring(false);
    setActive((a) => (a === i ? null : i));
  };

  // The tour advances one pin every 3.2s; the learner can stop it or pick a pin.
  useEffect(() => {
    if (!touring) return;
    const t = window.setTimeout(
      () => {
        const next = active === null ? 0 : active + 1;
        if (next >= spots.length) setTouring(false);
        else setActive(next);
      },
      active === null ? 0 : 3200,
    );
    return () => window.clearTimeout(t);
  }, [touring, active, spots.length]);

  const close = () => dialog.current?.close();

  return (
    <div className="shot-viewer">
      <div className="shot-bar">
        <span className="label">{app}</span>
        <span className="shot-actions">
          {tour && spots.length > 1 ? (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                if (touring) setTouring(false);
                else {
                  setActive(null);
                  setTouring(true);
                }
              }}
            >
              {touring ? "Stop the tour" : "Tour the pins"}
            </button>
          ) : null}
          <button type="button" className="text-button" onClick={() => dialog.current?.showModal()}>
            Enlarge
          </button>
        </span>
      </div>
      <div className="shot-frame" style={{ aspectRatio: `${width} / ${height}` }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static export; size comes from build-time metadata */}
        <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" />
        <Pins spots={spots} active={active} onPick={pick} tipId={`${id}-tip`} />
      </div>
      <Tip spot={current} index={active} id={`${id}-tip`} live hasSpots={spots.length > 0} />
      {spots.length ? (
        <ol className="shot-legend">
          {spots.map((s, i) => (
            <li key={i}>
              <button type="button" className={active === i ? "is-active" : undefined} aria-pressed={active === i} onClick={() => pick(i)}>
                <span className="legend-n" aria-hidden="true">
                  {i + 1}
                </span>
                <span>{s.label}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={`${alt} (enlarged)`}
        onClick={(e) => {
          if (e.target === dialog.current) close();
        }}
      >
        <div className="lightbox-inner">
          <div className="lightbox-bar">
            <span className="label">{app}</span>
            <button type="button" className="button small quiet" onClick={close}>
              Close
            </button>
          </div>
          <div className="shot-frame" style={{ aspectRatio: `${width} / ${height}` }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- same image at full size */}
            <img src={src} alt="" width={width} height={height} />
            <Pins spots={spots} active={active} onPick={pick} tipId={`${id}-lb-tip`} />
          </div>
          <Tip spot={current} index={active} id={`${id}-lb-tip`} hasSpots={spots.length > 0} />
        </div>
      </dialog>
    </div>
  );
}
