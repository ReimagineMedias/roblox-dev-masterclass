"use client";

import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from "react";
import { SIMS, type SimComponentProps, type SimName } from "./names";
import "./sim-host.css";

/** Lazy registry: each simulation is its own chunk, loaded when it scrolls near. */
const REGISTRY: Record<SimName, ComponentType<SimComponentProps>> = {
  broadcast: lazy(() => import("./broadcast")),
  "vector-playground": lazy(() => import("./vector-playground")),
  "udim2-phone": lazy(() => import("./udim2-phone")),
  "pathfinding-grid": lazy(() => import("./pathfinding-grid")),
  "datastore-race": lazy(() => import("./datastore-race")),
  "teleport-flow": lazy(() => import("./teleport-flow")),
  "matchmaking-queue": lazy(() => import("./matchmaking-queue")),
  "terminal-sandbox": lazy(() => import("./terminal-sandbox")),
  "git-graph": lazy(() => import("./git-graph")),
  "hit-feel-bench": lazy(() => import("./hit-feel-bench")),
  "lag-rewind": lazy(() => import("./lag-rewind")),
  "economy-bathtub": lazy(() => import("./economy-bathtub")),
};

interface SimHostProps {
  name: SimName;
  preset?: string;
  goal?: string;
  share?: boolean;
  poster: string;
  anchor: string;
}

export function SimHost({ name, preset, goal, share, poster, anchor }: SimHostProps) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [reached, setReached] = useState(false);
  const [copied, setCopied] = useState(false);
  const Sim = REGISTRY[name];

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // A shared scenario link (#<sim-name>=<scenario>) loads this simulation at once.
    const linked = window.setTimeout(() => {
      if (window.location.hash.startsWith(`#${name}=`)) setNear(true);
    }, 0);
    // Steps hidden by the stepper report no intersection until shown.
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => {
      window.clearTimeout(linked);
      io.disconnect();
    };
  }, [name]);

  const copyLink = async () => {
    try {
      const url = new URL(window.location.href);
      url.hash = encodeURIComponent(anchor);
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  const preview = (
    // eslint-disable-next-line @next/next/no-img-element -- static poster until the chunk loads
    <img className="sim-poster" src={poster} alt={`${SIMS[name].title}: a preview of the simulation`} loading="lazy" />
  );

  return (
    <div className="sim-host" ref={box}>
      <div className="sim-head">
        <p className="sim-goal">
          <span className="sim-goal-key">Goal</span> {goal ?? SIMS[name].goal}
        </p>
        <span className={`sim-status${reached ? " is-done" : ""}`} role="status" aria-live="polite">
          {reached ? "Goal reached" : ""}
        </span>
      </div>
      <div className="sim-stage" data-sim={name}>
        {near ? (
          <Suspense fallback={preview}>
            <Sim preset={preset} goal={goal} onGoal={() => setReached(true)} />
          </Suspense>
        ) : preview}
      </div>
      {share ? (
        <button type="button" className="text-button" onClick={copyLink}>
          {copied ? "Link copied" : "Copy a link to this simulation"}
        </button>
      ) : null}
    </div>
  );
}
