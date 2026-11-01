import type { ReactNode } from "react";
import { readRepoFile } from "@/lib/content/lessons";
import type { LuauEnv } from "@/lib/luau/check";
import { CodeFrame } from "./code";
import { figureAnchor, figureLabel, type BlockContext } from "./context";
import { Gap } from "./gap";
import { RunCell } from "./run-cell";

export interface RunProps {
  id: string;
  /**
   * Starting code for one-liners. Multi-line code goes in a ```luau fence
   * inside <Run>: MDX strips the indentation of multi-line attribute values.
   */
  code?: string;
  /** A file from the repo root to start from (game files are game/src/...). */
  file?: string;
  /** With file or prelude: read it at a game milestone tag. */
  at?: string;
  /**
   * A file from the repo root that runs in front of the cell, in the same
   * chunk, and never shows in the editor (game/dist/season-wargame.luau, for
   * example). Error lines are counted from the learner's first line.
   */
  prelude?: string;
  /** Exact expected output: print and warn lines joined by newlines. Trailing spaces are ignored. */
  expect?: string;
  /**
   * Luau run after the cell in the same chunk, so it sees the cell's
   * top-level locals. Use assert(condition, "message"); any error fails it.
   * Multi-line tests go in a ```luau tests fence inside <Run>.
   */
  tests?: string;
  /** "luau" (default): the language only. "roblox-lite": adds task, Vector3, CFrame, Instance, Signal, game:GetService. */
  env?: LuauEnv;
  /** This cell intentionally ships with code that the learner must fix. */
  exercise?: boolean;
  /** The fences, read from the lesson's analysis rather than rendered. */
  children?: ReactNode;
}

const trim = (text: string) => text.replace(/\r\n/g, "\n").replace(/^\n+|\s+$/g, "");

/** A runnable Luau cell, run in the browser by src/lib/luau. */
export async function Run({ ctx, id, code, file, at, prelude, expect, tests, env = "luau" }: RunProps & { ctx: BlockContext }) {
  const fences = ctx.lesson.analysis.blocks.find((b) => b.name === "Run" && b.props.id === id)?.fences ?? [];
  const fenceCode = fences.find((f) => f.meta !== "tests")?.value;
  const fenceTests = fences.find((f) => f.meta === "tests")?.value;
  let fileText = "";
  if (file) {
    try {
      fileText = readRepoFile(file, at);
    } catch (error) {
      return <Gap what={`Code not available: ${(error as Error).message}`} />;
    }
  }
  let preludeText: string | undefined;
  if (prelude) {
    try {
      preludeText = readRepoFile(prelude, at);
    } catch (error) {
      return <Gap what={`Prelude not available: ${(error as Error).message}`} />;
    }
  }
  const source = trim(file ? fileText : (code ?? fenceCode ?? ""));
  const checks = tests ?? fenceTests;
  const keyProps = { id };
  const label = figureLabel(ctx, "Run", keyProps);
  const anchor = figureAnchor(ctx, "Run", keyProps) ?? `run-${id}`;

  if (ctx.mode === "manual") {
    return (
      <figure className="block run run-manual" id={anchor}>
        <CodeFrame code={source} lang="luau" firstLine={1} caption={env === "roblox-lite" ? "Luau with roblox-lite (not Roblox)" : "Luau"} />
        <figcaption>
          {label ? <span className="figure-label label">Figure {label}. </span> : null}
          {expect ? (
            <>
              Expected output: <code>{expect}</code>
            </>
          ) : (
            "Run it in the lesson view or in the Studio command bar."
          )}
          {checks ? " The lesson view checks it with tests." : ""}
          {prelude ? <> It runs after <code>{prelude}</code>{at ? <> at {at}</> : null}, which the lesson view loads for you.</> : null}
        </figcaption>
      </figure>
    );
  }

  return (
    <figure className="block run" id={anchor}>
      <RunCell lessonRef={ctx.lesson.ref} id={id} initial={source} expect={expect} tests={checks ? trim(checks) : undefined} env={env} prelude={preludeText} />
    </figure>
  );
}
