import type { Metadata } from "next";
import Link from "next/link";
import { displayOrder } from "@/components/blocks/ask";
import { AskCode } from "@/components/blocks/ask-card";
import { ReviewSession, type ReviewQuestion } from "@/components/practice/review-session";
import { answerText, parseAsk } from "@/lib/ask";
import { getQuizReview } from "@/lib/content/data";
import { getEntry, getLessonMetas, lessonHref } from "@/lib/content/lessons";
import { highlightLines } from "@/lib/highlight";
import { pageMetadata } from "@/lib/seo";
import { Ticks } from "@/components/blocks/ticks";

export const metadata: Metadata = pageMetadata({
  title: "Spaced review",
  description: "A few review questions a day, spaced out by how well you knew them. Kept in your browser, no account, no pressure.",
  path: "/practice/review/",
});

async function prepare(): Promise<ReviewQuestion[]> {
  return Promise.all(
    getQuizReview().map(async (item) => {
      const ask = parseAsk(item.id, item.kind, item.data);
      const code =
        ask.kind === "predict" ? ask.data.code : ask.kind === "fix" ? ask.data.lines.join("\n") : null;
      const lang = ask.kind === "predict" || ask.kind === "fix" ? ask.data.lang : "luau";
      const entry = item.lesson ? getEntry(item.lesson) : undefined;
      return {
        id: item.id,
        lesson: item.lesson,
        ask,
        order: displayOrder(item.id, ask),
        codeHtml: code?.trim() ? (await highlightLines(code, lang)).map((l) => l.html) : [],
        answer: answerText(ask),
        skills: item.skills,
        lessonTitle: entry?.title ?? null,
        lessonHref: entry?.meta ? lessonHref(entry.ref) : null,
      };
    }),
  );
}

export default async function ReviewPage() {
  const questions = await prepare();
  const first = getLessonMetas()[0];
  return (
    <div className="page practice-page review-page">
      <header className="page-head">
        <ol className="breadcrumb">
          <li>
            <Link href="/practice/">Practice</Link>
          </li>
        </ol>
        <h1>Spaced review</h1>
        <p className="intro">
          Questions from the lessons, brought back just before you would forget them. A few minutes is plenty, and missing a day costs nothing.
          Your boxes live in this browser; there is no account.
        </p>
      </header>
      <ReviewSession questions={questions} startHref={first ? lessonHref(first.ref) : "/map/"} />
      <section className="review-all" aria-labelledby="review-all-h">
        <h2 id="review-all-h">All {questions.length} review questions</h2>
        <p className="note">The same questions, with answers, for reading without the scheduler.</p>
        <ol className="review-all-list">
          {questions.map((q) => (
            <li key={q.id}>
              <details>
                <summary><Ticks text={q.ask.data.prompt} /></summary>
                {q.codeHtml.length ? <AskCode lines={q.codeHtml} /> : null}
                <p>
                  <strong>{q.answer}.</strong> <Ticks text={q.ask.data.explain} />
                </p>
                {q.lessonHref && q.lessonTitle ? (
                  <p className="note">
                    From <Link href={q.lessonHref}>{q.lessonTitle}</Link>
                  </p>
                ) : null}
              </details>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
