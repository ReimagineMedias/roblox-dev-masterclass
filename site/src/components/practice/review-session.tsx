"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { AskCard, ASK_CHECK_EVENT } from "@/components/blocks/ask-card";
import type { AnyAsk } from "@/lib/ask";
import { updateProgress, useProgress } from "@/lib/progress";
import {
  answerCard,
  boxCounts,
  buildEarlyQueue,
  buildQueue,
  BOX_GAP_DAYS,
  countCards,
  dayOf,
  daysBetween,
  describeStreak,
  eligibleReviewIds,
  nextDueDay,
  touchStreak,
  type QueueItem,
} from "@/lib/review";
import "./practice.css";

/** One review question, prepared on the server (highlighting and display order are fixed at build time). */
export interface ReviewQuestion {
  id: string;
  lesson?: string;
  ask: AnyAsk;
  order: number[];
  codeHtml: string[];
  answer: string;
  skills: string[];
  lessonTitle: string | null;
  lessonHref: string | null;
}

const noop = () => () => {};
/** Today's local day on the client, "" on the server so the first paint matches the static HTML. */
function useToday(): string {
  return useSyncExternalStore(noop, () => dayOf(new Date()), () => "");
}

/** True when this browser lets the page save anything. */
function useStorageWorks(): boolean {
  return useSyncExternalStore(
    noop,
    () => {
      try {
        const k = "beacon-yard:probe";
        window.localStorage.setItem(k, "1");
        window.localStorage.removeItem(k);
        return true;
      } catch {
        return false;
      }
    },
    () => true,
  );
}

function when(day: string, today: string): string {
  const n = daysBetween(today, day);
  if (n <= 0) return "today";
  if (n === 1) return "tomorrow";
  return `in ${n} days`;
}

interface Result {
  id: string;
  /** Right on the first try. */
  first: boolean;
}

export function ReviewSession({ questions, startHref }: { questions: ReviewQuestion[]; startHref: string }) {
  const progress = useProgress();
  const today = useToday();
  const storageWorks = useStorageWorks();
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const ids = useMemo(() => eligibleReviewIds(questions, progress), [questions, progress]);

  const [queue, setQueue] = useState<QueueItem[] | null>(null);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [settled, setSettled] = useState<Result | null>(null);
  const [announce, setAnnounce] = useState("");
  const nextRef = useRef<HTMLButtonElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const startHeadingRef = useRef<HTMLHeadingElement>(null);

  const { cards, streak } = progress.review;
  const counts = useMemo(() => (today ? countCards(ids, cards, today) : null), [ids, cards, today]);
  const boxes = useMemo(() => boxCounts(ids, cards), [ids, cards]);
  const streakNote = today ? describeStreak(streak, today) : null;
  const next = useMemo(() => nextDueDay(ids, cards), [ids, cards]);
  /** What a sitting started now would hold; the same call `start` makes. */
  const pending = useMemo(() => (today ? buildQueue(ids, cards, today) : []), [ids, cards, today]);

  const start = (early: boolean) => {
    if (!today) return;
    const q = early ? buildEarlyQueue(ids, cards, today) : buildQueue(ids, cards, today);
    setQueue(q);
    setIndex(0);
    setResults([]);
    setSettled(null);
    setAnnounce("");
  };

  const current = queue ? queue[index] : undefined;
  const question = current ? byId.get(current.id) : undefined;
  const finished = queue !== null && index >= queue.length;

  const onSettle = useCallback(
    (ok: boolean, attempts: number) => {
      if (!current || !today) return;
      const first = ok && attempts === 1;
      const result: Result = { id: current.id, first };
      setSettled(result);
      setResults((r) => [...r, result]);
      if (current.state !== "retry") {
        updateProgress((d) => {
          d.review.cards[current.id] = answerCard(d.review.cards[current.id], first, today);
          d.review.streak = touchStreak(d.review.streak, today);
        });
      }
      const gap = first ? BOX_GAP_DAYS[Math.min(5, (cards[current.id]?.box ?? 1) + 1)] ?? 1 : 1;
      setAnnounce(
        current.state === "retry"
          ? ok
            ? "That one is yours now."
            : "Still tricky. It stays on tomorrow's list."
          : first
            ? `Right. You will see this one again in about ${gap} days.`
            : "Not this time. It comes back tomorrow.",
      );
      // A miss gets one more look at the end of this sitting.
      if (!first && current.state !== "retry") setQueue((q) => (q ? [...q, { id: current.id, state: "retry", box: 1 }] : q));
    },
    [current, today, cards],
  );

  // Move focus to the next action once an answer is in, so the keyboard never lands on <body>.
  useEffect(() => {
    if (settled) nextRef.current?.focus();
  }, [settled]);
  // A new question puts focus on its first control, so the number keys and Enter work at once.
  const questionKey = current && !finished ? `${current.id}-${index}` : "";
  useEffect(() => {
    if (!questionKey) return;
    sectionRef.current?.querySelector<HTMLElement>(".ask input:not(:disabled), .ask select:not(:disabled), .ask button:not(:disabled)")?.focus();
  }, [questionKey]);
  useEffect(() => {
    if (finished) headingRef.current?.focus();
  }, [finished]);

  const advance = () => {
    setSettled(null);
    setAnnounce("");
    setIndex((i) => i + 1);
  };

  const returnToStart = () => {
    setQueue(null);
    requestAnimationFrame(() => startHeadingRef.current?.focus());
  };

  /** Enter checks the answer, then moves on. Buttons, selects and text fields keep their own Enter. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.key !== "Enter" || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.target as HTMLElement;
    if (t.tagName === "BUTTON" || t.tagName === "A" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
    if (t.tagName === "INPUT" && (t as HTMLInputElement).type === "text") return;
    if (settled) {
      e.preventDefault();
      advance();
    } else {
      const card = e.currentTarget.querySelector(".ask");
      if (card) {
        e.preventDefault();
        card.dispatchEvent(new CustomEvent(ASK_CHECK_EVENT));
      }
    }
  };

  if (ids.length === 0) {
    const href = progress.last ? `/learn/${progress.last.lesson}/` : startHref;
    return (
      <section className="review-panel" aria-labelledby="review-empty">
        <h2 id="review-empty">No review questions yet</h2>
        <p>Finish your first lesson and its questions start arriving here.</p>
        <Link className="button quiet" href={href}>
          Continue learning
        </Link>
      </section>
    );
  }

  // ---- in a sitting ----
  if (queue && !finished && question && current) {
    const total = queue.length;
    return (
      <section ref={sectionRef} className="review-panel review-run" aria-label="Review sitting" onKeyDown={onKeyDown}>
        <div className="review-progress">
          <p className="label">
            Question {index + 1} of {total}
            {current.state === "retry" ? ", a second look" : current.state === "new" ? ", new" : ""}
          </p>
          <div className="review-meter" role="presentation" aria-hidden="true">
            <span style={{ width: `${(index / total) * 100}%` }} />
          </div>
          <button type="button" className="text-button" onClick={returnToStart}>
            Stop here
          </button>
        </div>
        {question.lessonTitle ? (
          <p className="note review-from">
            From{" "}
            {question.lessonHref ? <Link href={question.lessonHref}>{question.lessonTitle}</Link> : question.lessonTitle}
          </p>
        ) : null}
        <AskCard
          key={`${current.id}-${index}`}
          lessonRef="review"
          id={question.id}
          ask={question.ask}
          order={question.order}
          codeHtml={question.codeHtml}
          skills={question.skills}
          answer={question.answer}
          review={{ onSettle }}
        />
        <div className="review-next">
          {settled ? (
            <button ref={nextRef} type="button" className="button" onClick={advance}>
              {index + 1 >= total ? "Finish" : "Next question"}
            </button>
          ) : (
            <p className="note">
              Press <kbd>1</kbd> to <kbd>4</kbd> to choose, <kbd>Enter</kbd> to check.
            </p>
          )}
        </div>
        <p className="visually-hidden" role="status" aria-live="polite">
          {announce}
        </p>
      </section>
    );
  }

  // ---- end of a sitting ----
  if (queue && finished) {
    const firstResult = new Map<string, boolean>();
    for (const result of results) {
      if (!firstResult.has(result.id)) firstResult.set(result.id, result.first);
    }
    const firsts = [...firstResult.values()].filter(Boolean).length;
    const toRevisit = [...firstResult].flatMap(([id, first]) => !first && cards[id] ? [id] : []);
    const caughtUp = pending.length === 0;
    // One link per lesson, however many of its questions were missed.
    const revisitLinks: { key: string; href: string | null; text: string }[] = [];
    for (const id of toRevisit) {
      const q = byId.get(id);
      if (!q) continue;
      const key = q.lessonHref ?? id;
      if (!revisitLinks.some((r) => r.key === key)) revisitLinks.push({ key, href: q.lessonHref, text: q.lessonHref && q.lessonTitle ? q.lessonTitle : q.ask.data.prompt });
    }
    return (
      <section className="review-panel review-done" aria-labelledby="review-done-h">
        <h2 id="review-done-h" ref={headingRef} tabIndex={-1}>
          That is a sitting
        </h2>
        <p>
          {firstResult.size === 0
            ? "You stopped before answering anything, which is fine."
            : `${firsts} of ${firstResult.size} right first time.${toRevisit.length ? " The rest come back tomorrow." : ""}`}
        </p>
        {toRevisit.length ? (
          <>
            <p className="label">Worth a second read</p>
            <ul className="review-revisit">
              {revisitLinks.map((r) => (
                <li key={r.key}>{r.href ? <Link href={r.href}>{r.text}</Link> : r.text}</li>
              ))}
            </ul>
          </>
        ) : null}
        {streakNote ? <p className="note review-streak" data-tone={streakNote.tone}>{streakNote.text}</p> : null}
        <p className="note">{next && today ? `Next questions come due ${when(next, today)}.` : ""}</p>
        <div className="review-actions">
          {!caughtUp ? (
            <button type="button" className="button" onClick={() => start(false)}>
              Another round
            </button>
          ) : null}
          <button type="button" className="button quiet" onClick={returnToStart}>
            Back to review
          </button>
          <Link className="button quiet" href="/practice/">
            Practice hub
          </Link>
        </div>
      </section>
    );
  }

  // ---- the start screen ----
  const dueNow = counts?.due ?? 0;
  const fresh = counts?.new ?? 0;
  const sitting = pending.length;
  const caughtUp = counts !== null && sitting === 0;
  return (
    <section className="review-panel" aria-labelledby="review-start-h">
      <h2 id="review-start-h" ref={startHeadingRef} tabIndex={-1}>Today</h2>
      {streakNote ? <p className="review-streak" data-tone={streakNote.tone}>{streakNote.text}</p> : <p className="review-streak">&nbsp;</p>}
      {counts ? (
        <dl className="review-counts">
          <div>
            <dt>Due today</dt>
            <dd>{dueNow}</dd>
          </div>
          <div>
            <dt>New</dt>
            <dd>{fresh}</dd>
          </div>
          <div>
            <dt>Settled</dt>
            <dd>{counts.settled}</dd>
          </div>
          <div>
            <dt>In the deck</dt>
            <dd>{counts.total}</dd>
          </div>
        </dl>
      ) : null}
      <div className="review-boxes" role="img" aria-label={`Cards by box, from box 1 to box 5: ${boxes.join(", ")}`}>
        {boxes.map((n, i) => (
          <div key={i} className="review-box" aria-hidden="true">
            <span className="review-box-bar" style={{ height: `${Math.max(6, (n / Math.max(1, ...boxes)) * 56)}px` }} />
            <span className="label">Box {i + 1}</span>
            <span className="review-box-n">{n}</span>
          </div>
        ))}
      </div>
      <p className="note">
        Right the first time and a card moves to a longer gap (1, 2, 4, 8, 16 days). Anything else puts it back in box 1 for tomorrow.
      </p>
      <div className="review-actions">
        {caughtUp ? (
          <>
            <p className="review-caught">
              You are all caught up.{next && today ? ` The next question is due ${when(next, today)}.` : ""}
            </p>
            {next ? (
              <button type="button" className="button quiet" onClick={() => start(true)}>
                Practise ahead anyway
              </button>
            ) : null}
          </>
        ) : (
          <button type="button" className="button" disabled={!today} onClick={() => start(false)}>
            Start review{sitting ? ` (${sitting} question${sitting === 1 ? "" : "s"})` : ""}
          </button>
        )}
      </div>
      {!storageWorks ? (
        <p className="note review-storage" role="note">
          This browser is blocking storage, so your boxes last only until you close this tab. Review still works.
        </p>
      ) : null}
    </section>
  );
}
