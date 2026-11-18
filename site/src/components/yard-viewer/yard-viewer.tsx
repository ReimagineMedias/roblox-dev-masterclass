"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import type { Lighting, YardScene } from "./yard-scene";
import { HOTSPOTS, LAYERS, LAYER_ORDER, hotspotById, type HotspotId, type Layer, type LayerFilter } from "./yard-data";
import { FactRows, Glyph } from "./yard-parts";
import "./yard-viewer.css";

export interface LessonLink {
  title: string;
  href: string;
}

interface YardViewerProps {
  /** Lesson ref to title and link, resolved by the server page so a dead ref fails the build. */
  lessons: Record<string, LessonLink>;
  poster: ReactNode;
}

type Phase = "idle" | "loading" | "ready" | "failed";

function mediaStore(query: string) {
  return {
    subscribe(fn: () => void) {
      const m = window.matchMedia(query);
      m.addEventListener("change", fn);
      return () => m.removeEventListener("change", fn);
    },
    get: () => window.matchMedia(query).matches,
  };
}
const reducedStore = mediaStore("(prefers-reduced-motion: reduce)");

/** The site theme: the html element's data-theme, else the system setting. */
function subscribeTheme(fn: () => void) {
  const obs = new MutationObserver(fn);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const m = window.matchMedia("(prefers-color-scheme: dark)");
  m.addEventListener("change", fn);
  return () => {
    obs.disconnect();
    m.removeEventListener("change", fn);
  };
}
function readTheme(): Lighting {
  const set = document.documentElement.getAttribute("data-theme");
  if (set === "dark") return "dusk";
  if (set === "light") return "day";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dusk" : "day";
}

// ---- Small pieces ----

function Chevron({ dir }: { dir: "left" | "right" | "up" | "down" }) {
  const rotate = { right: 0, down: 90, left: 180, up: 270 }[dir];
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" style={{ transform: `rotate(${rotate}deg)` }}>
      <path d="M9 5.5 15.5 12 9 18.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function YardViewer({ lessons, poster }: YardViewerProps) {
  const theme = useSyncExternalStore<Lighting | null>(subscribeTheme, readTheme, () => null);
  const reduced = useSyncExternalStore<boolean>(reducedStore.subscribe, reducedStore.get, () => false);

  const [lightingChoice, setLightingChoice] = useState<Lighting | null>(null);
  const [motionChoice, setMotionChoice] = useState<boolean | null>(null);
  const [layer, setLayer] = useState<LayerFilter>("all");
  const [selected, setSelected] = useState<HotspotId | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);

  const lighting: Lighting = lightingChoice ?? theme ?? "dusk";
  const animate = motionChoice ?? !reduced;

  const launchRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pinRefs = useRef(new Map<HotspotId, HTMLElement>());
  const sceneRef = useRef<YardScene | null>(null);
  const latest = useRef({ lighting, layer, animate });
  useEffect(() => {
    latest.current = { lighting, layer, animate };
  }, [lighting, layer, animate]);

  const select = useCallback((id: HotspotId | null) => {
    setSelected(id);
    if (id) sceneRef.current?.focus(id);
  }, []);
  const wantsScene = phase === "loading" || phase === "ready";
  const ready = phase === "ready";

  // Load three.js and the models only when the viewer is wanted: a dynamic import, so no other page pays for it.
  useEffect(() => {
    if (!wantsScene) return;
    const canvas = canvasRef.current;
    const frame = frameRef.current;
    if (!canvas || !frame) return;
    let cancelled = false;
    let scene: YardScene | null = null;
    const finish = (next: "ready" | "failed") => {
      if (document.activeElement === launchRef.current) frame.focus({ preventScroll: true });
      setPhase(next);
    };
    import("./yard-scene")
      .then((mod) => {
        if (cancelled) return;
        return mod.createYardScene({
          canvas,
          frame,
          pins: pinRefs.current,
          lighting: latest.current.lighting,
          layer: latest.current.layer,
          animate: latest.current.animate,
          onPick: select,
          onProgress: (loaded, total) => {
            if (!cancelled) setProgress(loaded / total);
          },
          onLost: () => {
            if (!cancelled) finish("failed");
          },
        });
      })
      .then((s) => {
        if (!s) return;
        if (cancelled) {
          s.dispose();
          return;
        }
        scene = s;
        sceneRef.current = s;
        finish("ready");
      })
      .catch(() => {
        if (!cancelled) finish("failed");
      });
    return () => {
      cancelled = true;
      sceneRef.current = null;
      scene?.dispose();
    };
  }, [select, wantsScene]);

  useEffect(() => sceneRef.current?.setLighting(lighting), [lighting, phase]);
  useEffect(() => sceneRef.current?.setLayer(layer), [layer, phase]);
  useEffect(() => sceneRef.current?.setAnimate(animate), [animate, phase]);
  useEffect(() => sceneRef.current?.setSelected(selected), [selected, phase]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const s = sceneRef.current;
    if (!s || e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 3 : 1;
    switch (e.key) {
      case "ArrowLeft":
        s.nudge(-6 * step, 0, 1);
        break;
      case "ArrowRight":
        s.nudge(6 * step, 0, 1);
        break;
      case "ArrowUp":
        s.nudge(0, 4 * step, 1);
        break;
      case "ArrowDown":
        s.nudge(0, -4 * step, 1);
        break;
      case "+":
      case "=":
        s.nudge(0, 0, 0.88);
        break;
      case "-":
      case "_":
        s.nudge(0, 0, 1.14);
        break;
      case "0":
      case "Home":
        s.resetView();
        setSelected(null);
        break;
      case "Escape":
        setSelected(null);
        return;
      default:
        return;
    }
    e.preventDefault();
  };

  const chosen = selected ? hotspotById(selected) : null;

  return (
    <section className="yard-viewer" data-state={phase} aria-label="Interactive 3D view of the yard">
      <div className="yard-stage">
        <div
          ref={frameRef}
          className={`yard-frame${ready ? " is-live" : ""}`}
          tabIndex={ready ? 0 : -1}
          role={ready ? "group" : undefined}
          aria-roledescription={ready ? "3D view" : undefined}
          aria-label={ready ? "The Beacon Yard in 3D. Arrow keys turn and tilt, plus and minus zoom, 0 resets." : undefined}
          onKeyDown={onKeyDown}
        >
          {poster}
          {wantsScene && (
            <canvas ref={canvasRef} className="yard-canvas" aria-hidden="true" />
          )}
          {wantsScene && (
            <>
              <div className="yard-pins">
                {HOTSPOTS.map((h) => {
                  const inLayer = layer === "all" || h.facts[layer] !== undefined;
                  const colour: Layer = layer === "all" ? h.primary : layer;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      ref={(el) => {
                        if (el) pinRefs.current.set(h.id, el);
                        else pinRefs.current.delete(h.id);
                      }}
                      className="yard-pin"
                      data-layer={colour}
                      data-selected={selected === h.id ? "1" : "0"}
                      hidden={!inLayer}
                      aria-pressed={selected === h.id}
                      aria-label={`${h.label}: ${h.what}`}
                      onClick={() => select(selected === h.id ? null : h.id)}
                    >
                      <span className="yard-pin-dot" aria-hidden="true" />
                      <span className="yard-pin-label">{h.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="yard-controls" role="group" aria-label="View controls">
                <button type="button" aria-label="Turn left" onClick={() => sceneRef.current?.nudge(-12, 0, 1)}>
                  <Chevron dir="left" />
                </button>
                <button type="button" aria-label="Tilt up" onClick={() => sceneRef.current?.nudge(0, 8, 1)}>
                  <Chevron dir="up" />
                </button>
                <button type="button" aria-label="Tilt down" onClick={() => sceneRef.current?.nudge(0, -8, 1)}>
                  <Chevron dir="down" />
                </button>
                <button type="button" aria-label="Turn right" onClick={() => sceneRef.current?.nudge(12, 0, 1)}>
                  <Chevron dir="right" />
                </button>
                <button type="button" aria-label="Zoom in" onClick={() => sceneRef.current?.nudge(0, 0, 0.8)}>
                  +
                </button>
                <button type="button" aria-label="Zoom out" onClick={() => sceneRef.current?.nudge(0, 0, 1.25)}>
                  −
                </button>
                <button
                  type="button"
                  className="yard-reset"
                  onClick={() => {
                    sceneRef.current?.resetView();
                    setSelected(null);
                  }}
                >
                  Reset
                </button>
              </div>
            </>
          )}
          {theme !== null && (phase === "idle" || phase === "loading") && (
            <div className="yard-status yard-status--action">
              <button
                ref={launchRef}
                type="button"
                className="button small"
                aria-disabled={phase === "loading"}
                onClick={() => setPhase("loading")}
              >
                Explore in 3D
              </button>
              {phase === "loading" && (
                <p role="status">Loading the yard{progress > 0 ? ` (${Math.round(progress * 100)}%)` : ""}</p>
              )}
            </div>
          )}
          {phase === "failed" && (
            <p className="yard-status" role="status">
              This browser could not start the 3D view, so here is a picture. Everything in it is in the list below.
            </p>
          )}
        </div>

        {wantsScene && (
          <aside className="yard-panel" aria-label="Selected part of the yard">
            {chosen ? (
              <div className="yard-detail" data-layer={chosen.primary}>
                <p className="label">Selected</p>
                <h2>{chosen.label}</h2>
                <p className="note">{chosen.what}</p>
                <FactRows hotspot={chosen} active={layer} />
                <p className="yard-learn">
                  <Link className="button small" href={lessons[chosen.lesson]?.href ?? "/map/"}>
                    Learn it: {lessons[chosen.lesson]?.title ?? "the lesson"}
                  </Link>
                </p>
                {chosen.also.length > 0 && (
                  <p className="note">
                    Also:{" "}
                    {chosen.also.map((ref, i) => (
                      <span key={ref}>
                        {i > 0 && ", "}
                        <Link href={lessons[ref]?.href ?? "/map/"}>{lessons[ref]?.title ?? ref}</Link>
                      </span>
                    ))}
                  </p>
                )}
              </div>
            ) : (
              <div className="yard-detail">
                <p className="label">Pick a pin</p>
                <h2>Three kinds of thing</h2>
                <dl className="yard-facts">
                  {LAYER_ORDER.map((l) => (
                    <div key={l} className="yard-fact" data-layer={l} data-dim={layer !== "all" && layer !== l ? "1" : "0"}>
                      <dt>
                        <Glyph layer={l} />
                        {LAYERS[l].label}
                      </dt>
                      <dd>{LAYERS[l].role}</dd>
                    </div>
                  ))}
                </dl>
                <p className="note">Select a pin, or click a part in the view, to see which of the three it is and which lesson teaches it.</p>
              </div>
            )}
          </aside>
        )}
      </div>

      {wantsScene && (
        <div className="yard-toolbar" inert={!ready}>
          <div className="yard-group" role="radiogroup" aria-labelledby="yard-show">
            <span id="yard-show" className="label">
              Show
            </span>
            {(["all", ...LAYER_ORDER] as const).map((l) => (
              <label key={l} className="yard-choice" data-layer={l}>
                <input type="radio" name="yard-layer" value={l} checked={layer === l} onChange={() => setLayer(l)} />
                <span>
                  {l !== "all" && <Glyph layer={l} />}
                  {l === "all" ? "Everything" : l === "stored" ? "Stored data" : `${LAYERS[l].label} things`}
                </span>
              </label>
            ))}
          </div>
          <div className="yard-group" role="radiogroup" aria-labelledby="yard-light">
            <span id="yard-light" className="label">
              Light
            </span>
            {(["dusk", "day"] as const).map((l) => (
              <label key={l} className="yard-choice">
                <input type="radio" name="yard-light" value={l} checked={lighting === l} onChange={() => setLightingChoice(l)} />
                <span>{l === "dusk" ? "Dusk" : "Day"}</span>
              </label>
            ))}
          </div>
          <button type="button" className="yard-toggle" aria-pressed={!animate} onClick={() => setMotionChoice(!animate)}>
            {animate ? "Pause motion" : "Play motion"}
          </button>
        </div>
      )}

      {wantsScene && (
        <p className="note yard-hint">
          Drag to turn the view, <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> to turn and tilt, <kbd>+</kbd> <kbd>−</kbd> to zoom (click the view first to zoom with the wheel), <kbd>0</kbd> to reset. <kbd>Tab</kbd> moves between the pins.
        </p>
      )}
      <p className="visually-hidden" aria-live="polite">
        {phase === "ready" && chosen ? `${chosen.label} selected.` : ""}
      </p>
    </section>
  );
}
