"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ASK_CHECK_EVENT } from "@/components/blocks/ask-card";
import { totalXp, updateProgress, useProgress } from "@/lib/progress";
import { fragmentId, type StepFragments } from "@/lib/content/step-fragments";
import { FinishFigure, type FinishModule, type FinishMilestone } from "./lesson-finish";

interface StepSummary {
  id: string;
  title: string;
  /** Ask ids in this step, from the build-time analysis. */
  asks: string[];
}

interface LessonStepperProps {
  lessonRef: string;
  title: string;
  steps: StepSummary[];
  fragments: StepFragments;
  askIds: string[];
  challengeIds: string[];
  checkpointIds: string[];
  next?: { href: string; title: string };
  /** What the finish panel shows: the module's plot, what the lesson taught, and the milestone it completes. */
  finish: { objectives: string[]; module: FinishModule; milestone?: FinishMilestone };
  manualHref: string;
  children: ReactNode;
}

const noop = () => () => {};
const readHash = () => window.location.hash;
const emptyHash = () => "";

function subscribeHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function isTyping(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}

/**
 * Shows one step at a time. Every step is already in the HTML; this only
 * hides the inactive ones with a style rule, so no-JS readers, crawlers and
 * print see the whole lesson.
 */
export function LessonStepper({ lessonRef, title, steps, fragments, askIds, challengeIds, checkpointIds, next, finish, manualHref, children }: LessonStepperProps) {
  const progress = useProgress();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const hash = useSyncExternalStore(subscribeHash, readHash, emptyHash);
  const fragment = fragmentId(hash);
  const linked = Object.hasOwn(fragments, fragment) ? fragments[fragment] : undefined;
  const stored = progress.steps[lessonRef] ?? 0;
  const index = linked ?? Math.min(Math.max(stored, 0), steps.length);
  const finished = index >= steps.length;
  const container = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const routeHistory = useRef<unknown>(null);
  const [askState, setAskState] = useState<{ step: string; canCheck: boolean; tried: boolean } | null>(null);
  const [headingAbove, setHeadingAbove] = useState<string | null>(null);
  // True only for a learner who has just finished the lesson on this page: the finish panel moves for them, and only them.
  const [arrived, setArrived] = useState(false);

  // The pre-paint style from the inline script hands over to ours.
  useEffect(() => {
    if (hydrated) document.getElementById("stepper-prepaint")?.remove();
  }, [hydrated]);

  useEffect(() => {
    if (hydrated && window.history.state != null) routeHistory.current = window.history.state;
  }, [hash, hydrated]);

  useEffect(() => {
    if (!hydrated || linked === undefined) return;
    const target = document.getElementById(fragment);
    if (target && container.current?.contains(target)) target.scrollIntoView({ block: "start", behavior: "instant" });
  }, [fragment, hydrated, linked]);

  const currentStep = steps[index];

  // A question is settled once its first result is saved, so the count of
  // open questions in this step comes straight from stored progress.
  const pending = hydrated && currentStep ? currentStep.asks.filter((id) => !progress.asks[`${lessonRef}#${id}`]).length : 0;
  const canCheck = askState?.step === currentStep?.id && askState?.canCheck;
  const showSkip = pending > 0 && (headingAbove === currentStep?.id || (askState?.step === currentStep?.id && askState?.tried));

  const announce = !hydrated ? "" : finished ? `Lesson complete: ${title}` : currentStep ? `Step ${index + 1} of ${steps.length}: ${currentStep.title}` : "";

  const go = useCallback(
    (to: number) => {
      const target = Math.min(Math.max(to, 0), steps.length);
      moved.current = target !== index || linked !== undefined;
      setArrived(target >= steps.length && index < steps.length);
      updateProgress((d) => {
        d.steps[lessonRef] = target;
        if (target >= steps.length) d.completed[lessonRef] ??= new Date().toISOString();
        const s = steps[Math.min(target, steps.length - 1)];
        d.last = { lesson: lessonRef, step: target, title, stepTitle: target < steps.length ? (s?.title ?? "") : "", at: new Date().toISOString() };
      });
      if (linked !== undefined) {
        // A native fragment jump can create an entry without the router state.
        window.history.replaceState(window.history.state ?? routeHistory.current, "", window.location.pathname + window.location.search);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      }
    },
    [index, lessonRef, linked, steps, title],
  );

  // After a move, bring the new step into view and put focus on its heading.
  useEffect(() => {
    if (!moved.current || !hydrated) return;
    moved.current = false;
    const el = container.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const top = el.getBoundingClientRect().top + window.scrollY - 96;
    if (window.scrollY > top) window.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
    if (finished) {
      el.querySelector<HTMLElement>(".lesson-done h2")?.focus({ preventScroll: true });
    } else if (currentStep) {
      el.querySelector<HTMLElement>(`#${CSS.escape(currentStep.id)}-title`)?.focus({ preventScroll: true });
    }
  }, [index, finished, currentStep, hash, hydrated]);

  useEffect(() => {
    if (!hydrated || !currentStep || pending === 0) return;
    const section = container.current?.querySelector(`[data-step="${CSS.escape(currentStep.id)}"]`);
    const heading = section?.querySelector(`#${CSS.escape(currentStep.id)}-title`);
    if (!section || !heading) return;

    const syncAsk = () => {
      const ask = section.querySelector(".ask:not([data-settled])");
      const canCheck = Boolean(ask?.querySelector(".ask-foot .button:enabled"));
      const tried = Boolean(section.querySelector(".ask.is-hint, .ask[data-settled]"));
      setAskState((previous) =>
        previous?.step === currentStep.id && previous.canCheck === canCheck && previous.tried === tried
          ? previous
          : { step: currentStep.id, canCheck, tried },
      );
    };
    const syncHeading = () => {
      const headerBottom = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
      setHeadingAbove(heading.getBoundingClientRect().bottom <= headerBottom ? currentStep.id : null);
    };
    const observer = new MutationObserver(syncAsk);
    observer.observe(section, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["disabled", "class", "data-settled"],
    });
    syncAsk();
    syncHeading();
    window.addEventListener("scroll", syncHeading, { passive: true });
    window.addEventListener("resize", syncHeading);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", syncHeading);
      window.removeEventListener("resize", syncHeading);
    };
  }, [currentStep, hydrated, pending]);

  const primary = useCallback(() => {
    if (finished) return;
    if (pending > 0) {
      const el = container.current;
      const section = el?.querySelector(`[data-step="${CSS.escape(currentStep!.id)}"]`);
      const ask = section?.querySelector(".ask:not([data-settled])");
      if (!ask) return;
      // An unanswered ask cannot be checked; take the learner to it instead.
      if (ask.querySelector(".ask-foot .button:disabled")) {
        ask.scrollIntoView({ block: "center" });
        ask.querySelector<HTMLElement>("input, select, button")?.focus({ preventScroll: true });
        return;
      }
      ask.dispatchEvent(new CustomEvent(ASK_CHECK_EVENT));
      return;
    }
    go(index + 1);
  }, [finished, pending, currentStep, go, index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.target instanceof HTMLElement && e.target.closest("dialog")) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        primary();
      } else if (e.key === "ArrowLeft" && index > 0) {
        e.preventDefault();
        go(index - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [primary, go, index]);

  const xp = totalXp(progress, lessonRef);
  const firstTry = askIds.filter((id) => {
    const a = progress.asks[`${lessonRef}#${id}`];
    return a?.ok && a.attempts === 1;
  }).length;
  const answered = askIds.filter((id) => progress.asks[`${lessonRef}#${id}`]).length;
  const passed = challengeIds.filter((id) => progress.challenges[id]?.passed).length;
  const checked = checkpointIds.filter((id) => (progress.checkpoints[`${lessonRef}#${id}`] ?? []).some(Boolean)).length;
  const pct = Math.round((index / steps.length) * 100);

  const hideRule = hydrated
    ? finished
      ? `.lesson-steps [data-step]{display:none}`
      : `.lesson-steps [data-step]:not([data-step="${CSS.escape(currentStep?.id ?? "")}"]){display:none}`
    : "";

  return (
    <div className="stepper" data-ready={hydrated ? "" : undefined} ref={container}>
      {hideRule ? <style>{hideRule}</style> : null}
      <div className="lesson-progress" role="progressbar" aria-label="Lesson progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={index} aria-valuetext={finished ? "Finished" : `Step ${index + 1} of ${steps.length}`}>
        <span style={{ width: `${hydrated ? pct : 0}%` }} />
      </div>
      <div className="stepper-bar" hidden={!hydrated || finished}>
        <div className="stepper-bar-inner">
          <button type="button" className="button quiet small" onClick={() => go(index - 1)} disabled={index === 0}>
            Back
          </button>
          <span className="stepper-count label" aria-hidden="true">
            {Math.min(index + 1, steps.length)} / {steps.length}
            <kbd className="stepper-shortcut">→</kbd>
          </span>
          <span className="stepper-spacer" />
          {showSkip ? (
            <button type="button" className="text-button" onClick={() => go(index + 1)}>
              Skip
            </button>
          ) : null}
          <button type="button" className="button small stepper-primary" onClick={primary} aria-keyshortcuts="ArrowRight">
            {pending > 0 ? (canCheck ? "Check" : "Continue") : index === steps.length - 1 ? "Finish" : "Continue"}
          </button>
        </div>
      </div>
      <div className="lesson-layout">
        <div className="lesson-steps">
          {children}
          {hydrated && finished ? (
            <section className="lesson-done" aria-labelledby="lesson-done-title">
              <div className="done-grid">
                <div className="done-copy">
                  <p className="label">Lesson complete</p>
                  <h2 id="lesson-done-title" tabIndex={-1}>
                    {title}
                  </h2>
                  {finish.objectives.length ? (
                    <div className="done-can">
                      <p>You can now:</p>
                      <ul>
                        {finish.objectives.map((o) => (
                          <li key={o}>{o}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {finish.milestone ? (
                    <div className="done-milestone">
                      <p>
                        <b>You just built {finish.milestone.tag}</b>, {finish.milestone.title}.
                      </p>
                      <a className="button small quiet" href={finish.milestone.href}>
                        Download this version
                      </a>
                    </div>
                  ) : null}
                  <p className="note done-stats">
                    {xp} XP earned. {firstTry} of {askIds.length} questions right first time
                    {checkpointIds.length ? `, ${checked} of ${checkpointIds.length} checkpoints ticked` : ""}
                    {challengeIds.length ? `, ${passed} of ${challengeIds.length} challenges passed` : ""}.
                  </p>
                  {answered < askIds.length ? <p className="note">You skipped {askIds.length - answered} question{askIds.length - answered === 1 ? "" : "s"}. They wait in the steps for you.</p> : null}
                  <div className="done-actions">
                    {next ? (
                      <Link className="button" href={next.href}>
                        Next: {next.title}
                      </Link>
                    ) : (
                      <Link className="button" href="/map/">
                        Back to the lesson list
                      </Link>
                    )}
                    <div className="done-links">
                      <Link className="text-button" href={manualHref}>
                        Read it as a manual
                      </Link>
                      <button type="button" className="text-button" onClick={() => go(0)}>
                        Start the lesson again
                      </button>
                    </div>
                  </div>
                </div>
                <FinishFigure module={finish.module} milestone={Boolean(finish.milestone)} animate={arrived} />
              </div>
            </section>
          ) : null}
        </div>
        <nav className="lesson-rail" aria-label="Lesson outline">
          <p className="label">Outline</p>
          <ol>
            {steps.map((s, i) => (
              <li key={s.id} className={i === index ? "is-current" : i < index ? "is-done" : undefined}>
                <a
                  href={`#${encodeURIComponent(s.id)}`}
                  aria-current={i === index ? "step" : undefined}
                  onClick={(e) => {
                    if (!hydrated || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    go(i);
                  }}
                >
                  <span className="rail-n" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{s.title}</span>
                </a>
              </li>
            ))}
          </ol>
          <p className="rail-count label">
            {finished ? steps.length : hydrated ? index : 0} of {steps.length} steps done
          </p>
        </nav>
      </div>
      <p className="visually-hidden" role="status" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
