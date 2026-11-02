"use client";

import Link from "next/link";
import { useState } from "react";
import { LAYERS, LAYER_ORDER } from "@/components/yard-viewer/yard-data";
import type { GamePin } from "@/lib/content/home";

interface GamePinsProps {
  pins: GamePin[];
  /** Index of the part open at first. */
  initial: number;
  src: string;
  /** Smaller copies for narrow screens, as an img srcset. */
  srcSet?: string;
  sizes?: string;
  width: number;
  height: number;
  alt: string;
}

/**
 * The game picture with numbered pins, and the same parts as a list beside
 * it. A pin or a list heading opens that part: who runs it (server, client,
 * stored data) and the lessons that build it. Without JavaScript every part
 * is open and the pins jump to their list item.
 */
export function GamePins({ pins, initial, src, srcSet, sizes, width, height, alt }: GamePinsProps) {
  const [active, setActive] = useState(initial);
  return (
    <div className="game-view">
      <figure className="game-shot">
        <div className="game-frame">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export; size is fixed and the picture is below the fold */}
          <img src={src} srcSet={srcSet} sizes={sizes} width={width} height={height} alt={alt} loading="lazy" decoding="async" />
          {pins.map((p, i) => (
            <a
              key={p.id}
              href={`#part-${p.id}`}
              className="game-pin"
              data-side={p.primary}
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
              aria-current={i === active ? "true" : undefined}
              aria-label={`${i + 1}. ${p.label}`}
              onClick={(e) => {
                e.preventDefault();
                setActive(i);
              }}
            >
              {i + 1}
            </a>
          ))}
        </div>
        <figcaption className="game-legend">
          {LAYER_ORDER.map((l) => (
            <span key={l}>
              <span className="home-glyph" data-shape={l} aria-hidden="true" />
              {LAYERS[l].label}: {l === "server" ? "runs on Roblox's computers" : l === "client" ? "runs on each player's device" : "saved between visits"}
            </span>
          ))}
        </figcaption>
      </figure>
      <ol className="game-parts">
        {pins.map((p, i) => (
          <li key={p.id} id={`part-${p.id}`} className="game-part" data-open={i === active ? "" : undefined}>
            <h3 className="game-part-head">
              <button type="button" aria-expanded={i === active} aria-controls={`part-${p.id}-body`} onClick={() => setActive(i)}>
                <span className="game-part-n" data-side={p.primary} aria-hidden="true">
                  {i + 1}
                </span>
                {p.label}
              </button>
            </h3>
            <div className="game-part-body" id={`part-${p.id}-body`}>
              <p className="note">{p.what}</p>
              <dl className="game-facts">
                {LAYER_ORDER.filter((l) => p.facts[l]).map((l) => (
                  <div key={l} data-layer={l}>
                    <dt>
                      <span className="home-glyph" data-shape={l} aria-hidden="true" />
                      {LAYERS[l].label}
                    </dt>
                    <dd>{p.facts[l]}</dd>
                  </div>
                ))}
              </dl>
              <p className="game-built note">
                Built in{" "}
                {p.lessons.map((l, k) => (
                  <span key={l.ref}>
                    {k > 0 ? (k === p.lessons.length - 1 ? " and " : ", ") : ""}
                    <Link href={l.href}>{l.title}</Link>
                  </span>
                ))}
                .
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
