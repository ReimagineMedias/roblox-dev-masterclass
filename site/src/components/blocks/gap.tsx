import type { ReactNode } from "react";

/**
 * What a block shows when the thing it points at does not exist yet: an
 * unknown glossary, analogy or citation id, a screenshot not captured, a
 * simulation not built. Rendering a visible box instead of throwing keeps one
 * unfinished lesson from stopping the whole build. `npm run lint:content`
 * reports every one of these with its file and line, and is what gates a
 * release.
 */
export function Gap({ what, children, fallback }: { what: string; children?: ReactNode; fallback?: string }) {
  if (process.env.NODE_ENV === "production") {
    if (!children && !fallback) return null;
    return (
      <figure className="block gap-placeholder">
        <figcaption>{children ?? fallback}</figcaption>
      </figure>
    );
  }

  return (
    <div className="block gap" role="note">
      <p className="label">Not available yet</p>
      <p>{what}</p>
      {children}
    </div>
  );
}

/** The same for an id used inside a sentence. */
export function GapInline({ what, children }: { what: string; children?: ReactNode }) {
  return (
    <span className="gap-inline" title={process.env.NODE_ENV !== "production" ? what : undefined}>
      {children ?? "?"}
    </span>
  );
}
