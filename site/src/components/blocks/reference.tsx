import type { ReactNode } from "react";
import type { BlockContext } from "./context";

export interface ApiEntry {
  name: string;
  signature?: string;
  summary: string;
}

export interface ReferenceProps {
  id: string;
  title: string;
  api?: ApiEntry[];
  children?: ReactNode;
}

/** Look-it-up material in the style of a product manual; collapsed in lesson mode. */
export function Reference({ ctx, id, title, api = [], children }: ReferenceProps & { ctx: BlockContext }) {
  const body = (
    <div className="reference-body">
      {children}
      {api.length ? (
        <dl className="reference-api">
          {api.map((a) => (
            <div key={a.name}>
              <dt>
                <code>{a.signature ?? a.name}</code>
              </dt>
              <dd>{a.summary}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
  return (
    <details className="block reference" id={`ref-${id}`} open={ctx.mode === "manual"}>
      <summary>
        <span className="reference-key">Reference</span> {title}
      </summary>
      {body}
    </details>
  );
}

export interface AlternativeItem {
  name: string;
  /** What it is, in one line. */
  what: string;
  /** When working developers pick it. */
  when: string;
  tradeoffs: string;
  link?: string;
}

/** Other tools or approaches for the same job, and why pros pick each. */
export function Alternatives({ title, items }: { title?: string; items: AlternativeItem[] }) {
  return (
    <div className="block alternatives">
      <p className="block-title">{title ?? "Other ways pros do this"}</p>
      <div className="alternatives-scroll" tabIndex={0} role="region" aria-label={title ?? "Other ways pros do this"}>
        <table>
          <thead>
            <tr>
              <th scope="col">Option</th>
              <th scope="col">What it is</th>
              <th scope="col">When pros pick it</th>
              <th scope="col">Trade-offs</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.name}>
                <th scope="row">{item.link ? <a href={item.link}>{item.name}</a> : item.name}</th>
                <td data-label="What it is">{item.what}</td>
                <td data-label="When pros pick it">{item.when}</td>
                <td data-label="Trade-offs">{item.tradeoffs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
