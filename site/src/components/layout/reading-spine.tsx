"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { YardPlan, type PlanModule } from "@/components/yard/yard-plan";
import { clampStep, groupState, lessonCount, lessonsDone, locate, readout, refFromPath, stepFraction, type SpineModule } from "@/lib/position";
import { useProgress } from "@/lib/progress";
import { useReading } from "@/lib/reading";

/**
 * One tick per lesson of the course, grouped by module, under the header on
 * every page: gold when finished, and on a lesson page the one you are in
 * fills as you read it. The same position is spoken by the button's name and
 * shown as text on hover, focus and whenever the step changes; the button
 * opens the course plan with your module marked.
 */
export function ReadingSpine({ spine, plan }: { spine: SpineModule[]; plan: PlanModule[] }) {
  const pathname = usePathname();
  const progress = useProgress();
  const reading = useReading();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const popId = useId();
  // The plan closes by itself when the page changes: it is open only on the page where it was opened.
  const open = openOn === pathname;
  const setOpen = (next: boolean) => setOpenOn(next ? pathname : null);

  const ref = refFromPath(pathname);
  const place = ref ? locate(spine, ref) : undefined;
  const total = reading && reading.ref === ref ? reading.total : undefined;
  const saved = ref ? (progress.steps[ref] ?? 0) : undefined;
  const step = total !== undefined && saved !== undefined ? clampStep(saved, total) : undefined;
  const finished = lessonsDone(spine, progress);
  const count = lessonCount(spine);
  const where = place ? readout(spine, place, step, total) : "";
  const text = place ? where : `${finished} of ${count} lessons finished`;
  const label = `Course progress: ${text}. ${place ? `${finished} of ${count} lessons finished. ` : ""}Show the course overview.`;

  // A change of step (or of lesson) shows the readout for a moment, so the position is always one glance away.
  const key = place ? `${place.flat}:${step ?? ""}` : "";
  const last = useRef(key);
  useEffect(() => {
    const el = root.current;
    if (last.current === key) return;
    last.current = key;
    if (!key || !el) return;
    el.classList.add("is-show");
    const timer = window.setTimeout(() => el.classList.remove("is-show"), 2200);
    return () => window.clearTimeout(timer);
  }, [key]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOpenOn(null);
      button.current?.focus({ preventScroll: true });
    };
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpenOn(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [open]);

  return (
    <div className="spine" ref={root}>
      <button type="button" className="spine-bar" ref={button} aria-expanded={open} aria-controls={popId} aria-label={label} onClick={() => setOpen(!open)}>
        {spine.map((m, mi) => (
          <span key={m.id} className="spine-mod" style={{ "--n": m.groups.length } as React.CSSProperties}>
            {m.groups.map((refs, li) => {
              const current = place?.module === mi && place.lesson === li;
              const state = groupState(refs, progress);
              const fraction = current ? (state === "done" ? 1 : total !== undefined && saved !== undefined ? stepFraction(saved, total) : 0) : 0;
              return (
                <span key={li} className={`spine-t is-${state}${current ? " is-cur" : ""}`}>
                  {current ? <i style={{ "--f": `${Math.round(fraction * 100)}%` } as React.CSSProperties} /> : null}
                </span>
              );
            })}
          </span>
        ))}
      </button>
      <span className="spine-read" aria-hidden="true">
        {text}
      </span>
      <div className="spine-pop" id={popId} hidden={!open}>
        <YardPlan modules={plan} variant="map" numbers="above" active={place?.module ?? null} className="yard-plan-pop" />
        <p className="note">{place ? `You are at ${spine[place.module]?.label}, ${spine[place.module]?.title}, lesson ${place.lesson + 1} of ${spine[place.module]?.groups.length}.` : `${finished} of ${count} lessons finished. Each module fills in as you finish its lessons.`}</p>
        <Link href={place ? `/map/#${spine[place.module]?.id}` : "/map/"}>{place ? "Show this module in the lesson list" : "Open the lesson list"}</Link>
      </div>
    </div>
  );
}
