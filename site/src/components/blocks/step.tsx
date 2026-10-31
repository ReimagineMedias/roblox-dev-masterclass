import type { ReactNode } from "react";
import { ManualStepLink } from "@/components/lesson/mode-toggle";
import { issueUrl, stepOf, type BlockContext } from "./context";

export interface StepProps {
  id: string;
  title: string;
  children?: ReactNode;
}

export function Step({ ctx, id, title, children }: StepProps & { ctx: BlockContext }) {
  const info = stepOf(ctx, id);
  const number = info?.number ?? 0;
  const total = ctx.lesson.analysis.steps.length;
  const manual = ctx.mode === "manual";
  return (
    <section className="step" id={id} data-step={id} data-step-index={number - 1} aria-labelledby={`${id}-title`}>
      <header className="step-head">
        {manual ? null : (
          <p className="label step-count">
            Step {number} of {total}
          </p>
        )}
        <h2 id={`${id}-title`} tabIndex={-1}>
          {manual ? <span className="section-number">{number}</span> : null}
          {title}
        </h2>
      </header>
      <div className="step-body">{children}</div>
      <p className="step-foot">
        {manual && info ? <><ManualStepLink lessonRef={ctx.lesson.ref} lessonTitle={ctx.lesson.frontmatter.title} index={number - 1} section={{ id, title }} />{" \u00b7 "}</> : null}
        <a href={`#${encodeURIComponent(id)}`}>Link to this step</a>
        {" \u00b7 "}
        <a href={issueUrl(ctx.lesson.ref, id, title)} rel="noopener">
          This confused me
        </a>
      </p>
    </section>
  );
}
