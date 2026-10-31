import Link from "next/link";
import type { ReactNode } from "react";
import { getCitation, getModule, getTerm } from "@/lib/content/data";
import { entriesForToc, getEntry, getLesson, getLessonMetas, lessonHref } from "@/lib/content/lessons";
import { numberedFigureId } from "@/lib/content/step-fragments";
import type { BlockContext } from "./context";
import { GapInline } from "./gap";

export interface TermProps {
  /** An id from content/data/glossary.json. */
  id: string;
  children?: ReactNode;
}

/** A glossary term with a hover and focus card; the link works without JavaScript. */
export function Term({ id, children }: TermProps) {
  const term = getTerm(id);
  if (!term) return <GapInline what={`The glossary term "${id}" is not defined yet.`}>{children ?? id}</GapInline>;
  const cardId = `term-card-${id}-${Math.abs(hash(String(children ?? "")))}`;
  return (
    <span className="term">
      <Link href={`/glossary/${id}/`} className="term-link" aria-describedby={cardId}>
        {children ?? term.term}
      </Link>
      <span className="term-card" role="tooltip" id={cardId}>
        <span className="term-card-name">{term.term}</span>
        <span className="term-card-short">{term.short}</span>
        <span className="term-card-think">Think of it as {term.thinkOfItAs.charAt(0).toLowerCase() + term.thinkOfItAs.slice(1)}</span>
      </span>
    </span>
  );
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

export interface CiteProps {
  /** An id from content/data/citations.json. */
  id: string;
}

/** A numbered citation; the list is printed under the lesson as Sources. */
export function Cite({ ctx, id }: CiteProps & { ctx: BlockContext }) {
  const c = getCitation(id);
  if (!c) return <GapInline what={`The citation "${id}" is not defined yet.`}>[?]</GapInline>;
  const n = ctx.lesson.analysis.cites.indexOf(id) + 1;
  return (
    <sup className="cite">
      <a href={`#cite-${id}`} aria-label={`Source ${n}: ${c.title}`}>
        {n}
      </a>
    </sup>
  );
}

export interface XRefProps {
  /** "step-id", "fig:id", "module/lesson" or "module/lesson#step-id". */
  to: string;
  children?: ReactNode;
}

export function resolveXRef(ctx: BlockContext, to: string): { href: string; text: string } | null {
  const steps = ctx.lesson.analysis.steps;
  const base = ctx.mode === "manual" ? "manual" : "learn";
  if (to.startsWith("fig:")) {
    const fig = ctx.lesson.analysis.figures.find((f) => f.id === to.slice(4));
    return fig ? { href: `#${numberedFigureId(fig.label)}`, text: `figure ${fig.label}` } : null;
  }
  if (!to.includes("/")) {
    const step = steps.find((s) => s.id === to);
    if (!step) return null;
    return { href: `#${encodeURIComponent(step.id)}`, text: ctx.mode === "manual" ? `section ${step.number}, ${step.title}` : step.title };
  }
  const [ref, stepId] = to.split("#") as [string, string | undefined];
  const meta = getLessonMetas().find((l) => l.ref === ref);
  if (meta) {
    if (!stepId) return { href: lessonHref(ref, base), text: meta.frontmatter.title };
    const step = getLesson(meta.moduleId, meta.slug)?.analysis.steps.find((s) => s.id === stepId);
    return step ? { href: `${lessonHref(ref, base)}#${encodeURIComponent(step.id)}`, text: `${meta.frontmatter.title}: ${step.title}` } : null;
  }
  // A curriculum lesson that is not written yet (or a split lesson's first part): link to its page.
  const entry = getEntry(ref) ?? entriesForToc(ref)[0];
  if (entry && !stepId) return { href: lessonHref(entry.ref, entry.meta ? base : "learn"), text: entry.title };
  const mod = getModule(ref.split("/")[0] ?? "");
  if (mod && ref === mod.id) return { href: `/learn/${mod.id}/`, text: mod.title };
  return null;
}

/** A cross-reference that names its target, numbered in manual mode. */
export function XRef({ ctx, to, children }: XRefProps & { ctx: BlockContext }) {
  const target = resolveXRef(ctx, to);
  if (!target) return <GapInline what={`The cross-reference "${to}" points at nothing.`}>{children ?? to}</GapInline>;
  return (
    <a className="xref" href={target.href}>
      {children ?? target.text}
    </a>
  );
}

/** How working studios do this, beyond the beginner path. */
export function Pro({ title, children }: { title?: string; children?: ReactNode }) {
  return (
    <aside className="block pro">
      <p className="block-title">{title ?? "How pros do it"}</p>
      <div className="block-body">{children}</div>
    </aside>
  );
}

/** Optional depth: collapsed in lesson mode, open in the manual. */
export function Deeper({ ctx, title, children }: { ctx: BlockContext; title: string; children?: ReactNode }) {
  return (
    <details className="block deeper" open={ctx.mode === "manual"}>
      <summary>
        <span className="deeper-key">Go deeper</span> {title}
      </summary>
      <div className="block-body">{children}</div>
    </details>
  );
}
