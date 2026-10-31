import Link from "next/link";
import type { ReactNode } from "react";
import { getAnalogy } from "@/lib/content/data";
import { GapInline } from "./gap";

export interface ConceptProps {
  /** An id from content/data/analogies.json. */
  analogy?: string;
  /** Optional name of the idea, shown as the block heading. */
  title?: string;
  children?: ReactNode;
}

/** One idea, tied to an analogy. */
export function Concept({ analogy, title, children }: ConceptProps) {
  const entry = analogy ? getAnalogy(analogy) : undefined;
  return (
    <div className="block concept" data-side={entry?.side}>
      {title ? <h3 className="block-title">{title}</h3> : null}
      <div className="block-body">{children}</div>
      {entry ? (
        <p className="concept-analogy">
          <span className="concept-analogy-key">Think of it as</span>{" "}
          <Link href={`/analogies/#${entry.id}`}>{entry.says}</Link>
        </p>
      ) : analogy ? (
        <GapInline what={`The analogy "${analogy}" is not defined yet.`}>The analogy &ldquo;{analogy}&rdquo; is not defined yet.</GapInline>
      ) : null}
    </div>
  );
}
