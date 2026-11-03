"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent, type MouseEvent } from "react";
import "@/lib/zod-config";
import { excerptParts, loadPagefind, type ExcerptPart } from "@/lib/search";

const MAX_RESULTS = 8;
const OPEN_SEARCH = "beacon-yard:open-search";

export function SearchCourseButton() {
  return (
    <button
      type="button"
      className="button quiet"
      aria-haspopup="dialog"
      aria-controls="course-search"
      onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}
    >
      Search the course
    </button>
  );
}

interface Hit {
  url: string;
  title: string;
  kind: string;
  module?: string;
  parts: ExcerptPart[];
}

type SearchState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "done"; term: string; total: number; hits: Hit[] };

const noopSubscribe = () => () => {};

/** Lessons, the glossary and tools read differently in a list of results, so name the kind. */
function kindOf(url: string): string {
  if (url.startsWith("/learn/")) return "Lesson";
  if (url.startsWith("/glossary/")) return "Glossary";
  if (url.startsWith("/practice/")) return "Practice";
  if (url.startsWith("/tools/")) return "Tool";
  return "Page";
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Header search. Ctrl or Cmd + K (or "/") opens a modal dialog; the browser
 * traps focus and Escape closes it. Results are a plain list of links: Down
 * from the box moves into them, Up from the first returns, Enter in the box
 * opens the first. Hidden until hydrated because it needs JavaScript.
 */
export function SiteSearch() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ kind: "idle" });
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const apple = useSyncExternalStore(noopSubscribe, () => /Mac|iPhone|iPad/.test(navigator.userAgent), () => false);

  const close = () => dialogRef.current?.close();

  useEffect(() => {
    const show = () => {
      const dialog = dialogRef.current;
      if (!dialog || dialog.open) return;
      dialog.showModal();
      inputRef.current?.select();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (dialog.open) dialog.close();
        else show();
      } else if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !dialog.open && !isEditable(e.target)) {
        e.preventDefault();
        show();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_SEARCH, show);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_SEARCH, show);
    };
  }, []);

  const run = async (term: string) => {
    const id = ++sequence.current;
    if (!term.trim()) {
      setState({ kind: "idle" });
      return;
    }
    setState({ kind: "loading" });
    try {
      const pagefind = await loadPagefind();
      const found = await pagefind.debouncedSearch(term, {}, 120);
      if (found === null || id !== sequence.current) return;
      const exact = await pagefind.search(term, { filters: { term: term.trim().toLowerCase() } });
      if (id !== sequence.current) return;
      const preferred = exact.results[0];
      const ranked = preferred
        ? [preferred, ...found.results.filter((result) => result.id !== preferred.id)]
        : found.results;
      const data = await Promise.all(ranked.slice(0, MAX_RESULTS).map((r) => r.data()));
      if (id !== sequence.current) return;
      const hits = data.map((d): Hit => {
        const section = d.sub_results?.[0];
        const url = section?.url ?? d.url;
        return {
          url,
          title: d.meta.title ?? d.url,
          kind: kindOf(d.url),
          module: d.meta.module,
          parts: excerptParts(section?.excerpt ?? d.excerpt),
        };
      });
      setState({ kind: "done", term, total: ranked.length, hits });
    } catch {
      if (id === sequence.current) setState({ kind: "error" });
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (state.kind === "done" && state.hits[0]) {
      close();
      router.push(state.hits[0].url);
    }
  };

  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      const first = listRef.current?.querySelector("a");
      if (first) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const links = Array.from(listRef.current?.querySelectorAll("a") ?? []);
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (at < 0) return;
    e.preventDefault();
    if (e.key === "ArrowDown") links[Math.min(at + 1, links.length - 1)]?.focus();
    else if (at === 0) inputRef.current?.focus();
    else links[at - 1]?.focus();
  };

  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) close();
  };

  const groups = new Map<string, Hit[]>();
  if (state.kind === "done") {
    for (const hit of state.hits) {
      const group = hit.kind === "Lesson" ? "Lessons" : hit.kind === "Page" ? "Other pages" : hit.kind === "Tool" ? "Tools" : hit.kind;
      const hits = groups.get(group) ?? [];
      hits.push(hit);
      groups.set(group, hits);
    }
  }

  const status = (() => {
    switch (state.kind) {
      case "idle":
        return "Type to search lessons, the glossary and the tools.";
      case "loading":
        return "Searching.";
      case "error":
        return "Search is not available on this copy of the site. It is built into the production export.";
      case "done": {
        if (state.total === 0) return `No results for "${state.term}".`;
        const shown = Math.min(state.total, MAX_RESULTS);
        return `${state.total} ${state.total === 1 ? "result" : "results"} for "${state.term}"${shown < state.total ? `, showing the first ${shown}` : ""}.`;
      }
    }
  })();

  return (
    <>
      <button
        type="button"
        className="search-open"
        onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}
        hidden={!ready}
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M15 15l5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <span className="search-open-label">Search</span>
        <kbd>{apple ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <dialog ref={dialogRef} id="course-search" className="search-dialog" aria-labelledby="search-title" onClick={onBackdrop}>
        <div className="search-panel">
          <div className="search-head">
            <h2 id="search-title" className="visually-hidden">
              Search the course
            </h2>
            <form role="search" onSubmit={onSubmit}>
              <label htmlFor="search-input" className="visually-hidden">
                Search lessons, glossary and tools
              </label>
              <input
                ref={inputRef}
                id="search-input"
                type="search"
                name="q"
                value={query}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="Search lessons, terms, tools"
                aria-describedby="search-status"
                onChange={(e) => {
                  setQuery(e.target.value);
                  void run(e.target.value);
                }}
                onKeyDown={onInputKey}
              />
            </form>
            <button type="button" className="search-close" onClick={close} aria-label="Close search">
              Esc
            </button>
          </div>
          <p id="search-status" className="search-status" role="status" aria-live="polite">
            {status}
          </p>
          {state.kind === "done" && state.hits.length > 0 ? (
            <div ref={listRef} className="search-results" onKeyDown={onListKey}>
              {[...groups].map(([name, hits]) => (
                <section key={name} aria-label={name}>
                  <h3 className="search-group-title">{name}</h3>
                  <ul>
                    {hits.map((hit) => (
                        <li key={hit.url}>
                          <Link href={hit.url} className="search-hit" onClick={close}>
                            <span className="search-hit-kind">
                              {hit.kind}
                              {hit.module ? `, ${hit.module}` : ""}
                            </span>
                            <span className="search-hit-title">{hit.title}</span>
                            <span className="search-hit-excerpt">
                              {hit.parts.map((p, i) => (p.mark ? <mark key={i}>{p.text}</mark> : p.text))}
                            </span>
                          </Link>
                        </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : null}
        </div>
      </dialog>
    </>
  );
}
