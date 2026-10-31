import Link from "next/link";
import type { ReactNode } from "react";
import { getAnalogy } from "@/lib/content/data";
import { getLessonMetas, lessonHref } from "@/lib/content/lessons";
import type { BlockContext } from "./context";
import { GapInline } from "./gap";

export interface RecapProps {
  /** Three points to keep. */
  points: string[];
  /** Analogy ids used in the lesson; each is shown with where it breaks. */
  analogies?: string[];
  /** Ask ids queued for spaced review. */
  review: string[];
  /** The next lesson, as "module/lesson". */
  next?: string;
}

/** Three points, the analogy and where it breaks, and what is queued for review. */
export function Recap({ ctx, points, analogies = [], review, next }: RecapProps & { ctx: BlockContext }) {
  const asks = new Map(
    ctx.lesson.analysis.blocks
      .filter((b) => b.name === "Ask")
      .map((b) => {
        const data = b.props.data;
        const prompt = data && typeof data === "object" && !Array.isArray(data) && typeof data.prompt === "string" ? data.prompt : String(b.props.id);
        return [String(b.props.id), prompt] as const;
      }),
  );
  const nextMeta = next ? getLessonMetas().find((l) => l.ref === next) : undefined;
  const base = ctx.mode === "manual" ? "manual" : "learn";
  let nextNode: ReactNode = null;
  if (next) {
    nextNode = nextMeta ? <Link href={lessonHref(next, base)}>{nextMeta.frontmatter.title}</Link> : <span>{next} (being written)</span>;
  }
  return (
    <section className="block recap" aria-label="Recap">
      <p className="block-title">Recap</p>
      <ol className="recap-points">
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ol>
      {analogies.length ? (
        <div className="recap-analogies">
          {analogies.map((id) => {
            const a = getAnalogy(id);
            if (!a) return <GapInline key={id} what={`The analogy "${id}" is not defined yet.`}>The analogy &ldquo;{id}&rdquo; is not defined yet.</GapInline>;
            return (
              <p key={id}>
                <strong>{a.concept}</strong> is {a.says.charAt(0).toLowerCase() + a.says.slice(1)}, until {a.breaksWhen.charAt(0).toLowerCase() + a.breaksWhen.slice(1)}.
              </p>
            );
          })}
        </div>
      ) : null}
      {review.length ? (
        <div className="recap-review">
          <p className="recap-sub">Queued for review</p>
          <ul>
            {review.map((id) => {
              const prompt = asks.get(id);
              if (!prompt) return <li key={id}><GapInline what={`The review id "${id}" is not a question in this lesson.`}>{id}</GapInline></li>;
              return (
                <li key={id}>
                  <a href={`#ask-${id}`}>{prompt}</a>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {nextNode ? (
        <p className="recap-next">
          <span className="recap-sub">Next</span> {nextNode}
        </p>
      ) : null}
    </section>
  );
}
