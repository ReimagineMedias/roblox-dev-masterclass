import Link from "next/link";
import type { ReactNode } from "react";
import { hashSeed } from "@/lib/ask";
import { defaultBuildFrom } from "@/lib/content/milestones";
import type { BlockContext } from "./context";
import { DoCheck } from "./progress-checks";

export interface BuildAlongProps {
  /**
   * Milestone tag the learner starts from, for example m00-baseplate. Leave it
   * out to use the lesson's frontmatter `milestone`, or else the tag before `to`.
   */
  from?: string;
  /** Milestone tag the steps arrive at. */
  to?: string;
  /** Files the steps touch, relative to the game repo. */
  files?: string[];
  /** The tag is planned (creative direction, section 7) and not in the game repo yet. */
  pending?: boolean;
  children?: ReactNode;
}

/** Numbered Studio or editor steps, each with the result to expect. */
export function BuildAlong({ ctx, from: named, to, files = [], pending = false, children }: BuildAlongProps & { ctx: BlockContext }) {
  const from = named ?? defaultBuildFrom(ctx.lesson.frontmatter.milestone, to);
  return (
    <div className="block build-along">
      <div className="build-head">
        <p className="build-title">Build along</p>
        <p className="label">
          {from ? <Link href={`/milestones/#${from}`}>{from}</Link> : null}
          {to ? (
            <>
              {" to "}
              <Link href={`/milestones/#${to}`}>{to}</Link>
            </>
          ) : null}
          {pending ? <span className="build-pending"> (planned milestone, not tagged yet)</span> : null}
        </p>
      </div>
      {files.length ? (
        <ul className="build-files" aria-label="Files you will touch">
          {files.map((f) => (
            <li key={f}>
              <code>{f}</code>
            </li>
          ))}
        </ul>
      ) : null}
      <ol className="build-steps">{children}</ol>
    </div>
  );
}

export interface DoProps {
  /** What the learner should see when the step worked. */
  expect: string;
  children?: ReactNode;
}

/** One action inside a BuildAlong. */
export function Do({ ctx, expect, children }: DoProps & { ctx: BlockContext }) {
  const key = `${ctx.lesson.ref}#do-${hashSeed(expect).toString(36)}`;
  return (
    <li className="do">
      <div className="do-body">
        <div className="do-text">{children}</div>
        <p className="do-expect">
          <span className="do-expect-key">You should see</span> {expect}
        </p>
      </div>
      {ctx.mode === "learn" ? <DoCheck storeKey={key} /> : null}
    </li>
  );
}
