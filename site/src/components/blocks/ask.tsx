import { answerText, parseAsk, seededOrder, type AnyAsk } from "@/lib/ask";
import { highlightLines } from "@/lib/highlight";
import { CodeFrame } from "./code";
import type { BlockContext } from "./context";
import { AskCard } from "./ask-card";
import { Ticks } from "./ticks";

export interface AskProps {
  id: string;
  kind: string;
  data: unknown;
  /** Skill tags, used by spaced review later. */
  skills?: string[];
}

export function displayOrder(id: string, ask: AnyAsk): number[] {
  switch (ask.kind) {
    case "mcq":
    case "predict":
      return seededOrder(ask.data.options.length, `${id}:options`);
    case "multi":
      return seededOrder(ask.data.options.length, `${id}:options`);
    case "order":
      return seededOrder(ask.data.items.length, `${id}:order`, true);
    case "match":
      return seededOrder(ask.data.pairs.length, `${id}:match`, true);
    default:
      return [];
  }
}

/** A question with a hint on the first miss and the explanation on the second. */
export async function Ask({ ctx, id, kind, data, skills = [] }: AskProps & { ctx: BlockContext }) {
  const ask = parseAsk(id, kind, data);

  if (ctx.mode === "manual") {
    const options =
      ask.kind === "mcq" || ask.kind === "predict" || ask.kind === "multi"
        ? ask.data.options
        : ask.kind === "order"
          ? displayOrder(id, ask).map((i) => ask.data.items[i]!)
          : ask.kind === "match"
            ? ask.data.pairs.map(([l]) => l)
            : [];
    return (
      <div className="block ask-manual" id={`ask-${id}`}>
        <p className="ask-q">
          <span className="ask-q-mark" aria-hidden="true">Q</span>
          <span><Ticks text={ask.data.prompt} /></span>
        </p>
        {ask.kind === "predict" && ask.data.code?.trim() ? <CodeFrame code={ask.data.code} lang={ask.data.lang} copy={false} /> : null}
        {ask.kind === "fix" ? <CodeFrame code={ask.data.lines.join("\n")} lang={ask.data.lang} firstLine={1} copy={false} /> : null}
        {options.length ? (
          <ol className="ask-manual-options" type={ask.kind === "order" ? "1" : "a"}>
            {options.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ol>
        ) : null}
        <details className="ask-manual-answer">
          <summary>Answer</summary>
          <p>
            <span className="ask-q-mark" aria-hidden="true">A</span>
            <span>
              <strong>{answerText(ask)}.</strong> <Ticks text={ask.data.explain} />
            </span>
          </p>
        </details>
      </div>
    );
  }

  const codeHtml =
    ask.kind === "predict" && ask.data.code?.trim()
      ? (await highlightLines(ask.data.code, ask.data.lang)).map((l) => l.html)
      : ask.kind === "fix"
        ? (await highlightLines(ask.data.lines.join("\n"), ask.data.lang)).map((l) => l.html)
        : [];

  return (
    <AskCard
      lessonRef={ctx.lesson.ref}
      id={id}
      ask={ask}
      order={displayOrder(id, ask)}
      codeHtml={codeHtml}
      skills={skills}
      answer={answerText(ask)}
    />
  );
}
