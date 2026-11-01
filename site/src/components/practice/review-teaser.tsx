"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useProgress } from "@/lib/progress";
import { buildQueue, dayOf, describeStreak, eligibleReviewIds } from "@/lib/review";
import "./practice.css";

const noop = () => () => {};

/** The review card on the practice hub: how many questions are waiting, said gently. */
export function ReviewTeaser({ questions }: { questions: { id: string; lesson?: string }[] }) {
  const progress = useProgress();
  const today = useSyncExternalStore(noop, () => dayOf(new Date()), () => "");
  const { cards, streak } = progress.review;
  const ids = eligibleReviewIds(questions, progress);
  const waiting = today ? buildQueue(ids, cards, today).length : 0;
  const note = today ? describeStreak(streak, today).text : "";
  const heading = !today || ids.length === 0 ? "Review what you have read" : waiting > 0 ? `${waiting} question${waiting === 1 ? "" : "s"} ready` : "Nothing due today";
  return (
    <section className="review-teaser" aria-labelledby="review-teaser-h">
      <div>
        <p className="label">Spaced review</p>
        <h2 id="review-teaser-h">{heading}</h2>
        <p className="note">{note || "A few questions a day, brought back just before you would forget them."}</p>
      </div>
      <Link className="button" href="/practice/review/">
        {waiting > 0 ? "Start review" : "Open review"}
      </Link>
    </section>
  );
}
