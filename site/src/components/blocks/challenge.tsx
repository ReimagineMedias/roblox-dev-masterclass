import Link from "next/link";
import type { ReactNode } from "react";
import { getMilestone } from "@/lib/content/data";
import { canSelfCheck } from "@/lib/challenge-scoring";
import { CodeFrame } from "./code";
import { figureAnchor, type BlockContext } from "./context";
import { ChallengeHints, ChallengePass, ChallengeSolution } from "./challenge-parts";

export interface ChallengeProps {
  id: string;
  title?: string;
  level: 1 | 2 | 3;
  /** Where the learner starts: a milestone tag or a short description. */
  start: string;
  /** Module name for the Studio Course Runner. */
  test?: string;
  /** What "done" means, one line each. */
  criteria: string[];
  /** Progressive hints, revealed one at a time. */
  hints: string[];
  /**
   * Id of a graded <Run> (one with expect or tests) in this lesson. The
   * challenge completes when that cell passes, so a learner without Studio
   * can check their work in the browser. A Studio pass code still works.
   */
  runId?: string;
  /** Solution code, shown only after a confirm. */
  solution?: string;
  solutionLang?: string;
  children?: ReactNode;
}

export const LEVELS = { 1: "Apprentice", 2: "Builder", 3: "Professional" } as const;

const CLIENT_TESTS = new Set(["input-mobile", "input-remap", "remotes", "rotor-spin", "security", "ui"]);

/** A goal with criteria, hints and a way to record completion. */
export async function Challenge({ ctx, id, title, level, start, test, runId, criteria, hints, solution, solutionLang = "luau", children }: ChallengeProps & { ctx: BlockContext }) {
  if (![1, 2, 3].includes(level)) throw new Error(`Challenge "${id}": level must be 1, 2 or 3`);
  const milestone = getMilestone(start);
  const manual = ctx.mode === "manual";
  const runAnchor = runId ? (figureAnchor(ctx, "Run", { id: runId }) ?? `run-${runId}`) : undefined;
  const solutionNode = solution ? <CodeFrame code={solution} lang={solutionLang} /> : null;
  const selfCheck = canSelfCheck(level, test, runId);
  const clientTest = test !== undefined && CLIENT_TESTS.has(test);
  const args = test === id ? JSON.stringify(test) : `${JSON.stringify(test)}, ${JSON.stringify(id)}`;
  return (
    <section className="block challenge" id={`challenge-${id}`} data-level={level} aria-labelledby={`challenge-${id}-title`}>
      <div className="challenge-head">
        <p className="challenge-level">
          <span className="level-pips" aria-hidden="true">
            {[1, 2, 3].map((n) => (
              <span key={n} className={n <= level ? "on" : undefined} />
            ))}
          </span>
          Level {level}, {LEVELS[level]}
        </p>
        <h3 id={`challenge-${id}-title`} className="block-title">
          {title ?? "Challenge"}
        </h3>
      </div>
      <div className="challenge-goal">{children}</div>
      <dl className="challenge-facts">
        <div>
          <dt>Start from</dt>
          <dd>
            {milestone ? (
              <>
                The game at milestone {milestone.tag.split("-")[0]}{" "}
                (<Link href={`/milestones/#${milestone.tag}`}>{milestone.status === "tagged" ? "download" : "details"}</Link>)
              </>
            ) : start}
          </dd>
        </div>
        {runId ? (
          <div>
            <dt>Check it here</dt>
            <dd>
              Run <a href={`#${runAnchor}`}>the code cell</a>
              {manual ? " in the lesson view" : ""}; the challenge completes when it passes. No Studio needed.
            </dd>
          </div>
        ) : null}
        {test ? (
          <div>
            <dt>{runId ? "Or grade it in Studio" : "Grade it"}</dt>
            <dd>
              {/^m(0\d|1[0-3])-/.test(start ?? "") ? <>To grade work from an earlier milestone, apply your challenge changes to a checkout based on <code>m14-ship</code>, which includes the Course Runner.{" "}</> : null}
              In Studio, press Play, then run{" "}
              <code>{clientTest
                ? `require(game.ReplicatedStorage.GameTests.RunChallenge)(${args})`
                : `game.ServerScriptService.RunGameTests:Invoke(${args})`}</code>{" "}
              in the {clientTest ? "client" : "server"} command bar. Copy the pass code from Output.
            </dd>
          </div>
        ) : null}
      </dl>
      <p className="challenge-sub">Done means</p>
      <ul className="challenge-criteria">
        {criteria.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {manual ? (
        <>
          {hints.length ? (
            <>
              <p className="challenge-sub">Hints</p>
              <ol className="challenge-hints-static">
                {hints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ol>
            </>
          ) : null}
          {solutionNode ? (
            <details className="challenge-solution">
              <summary>Solution</summary>
              {solutionNode}
            </details>
          ) : null}
        </>
      ) : (
        <>
          <ChallengeHints hints={hints} challengeId={id} />
          {solutionNode ? <ChallengeSolution challengeId={id}>{solutionNode}</ChallengeSolution> : null}
          <ChallengePass challengeId={id} level={level} studioTest={Boolean(test)} selfCheck={selfCheck} runKey={runId ? `${ctx.lesson.ref}#${runId}` : undefined} />
        </>
      )}
    </section>
  );
}
