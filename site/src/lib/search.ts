/**
 * Client side of the site search. Pagefind writes its index to /pagefind/
 * after `next build` (scripts/build-search.ts), so the API is loaded at
 * runtime from the same origin and never bundled. Nothing leaves the site.
 */

export interface SearchSubResult {
  title: string;
  url: string;
  excerpt: string;
}

export interface SearchResultData {
  url: string;
  excerpt: string;
  meta: Record<string, string | undefined>;
  sub_results?: SearchSubResult[];
}

export interface SearchHit {
  id: string;
  data: () => Promise<SearchResultData>;
}

export interface PagefindApi {
  init: () => Promise<void>;
  search: (term: string, options?: Record<string, unknown>) => Promise<{ results: SearchHit[] }>;
  debouncedSearch: (term: string, options?: Record<string, unknown>, debounceMs?: number) => Promise<{ results: SearchHit[] } | null>;
}

export const PAGEFIND_URL = "/pagefind/pagefind.js";

function isPagefind(value: unknown): value is PagefindApi {
  if (typeof value !== "object" || value === null) return false;
  return "init" in value && typeof value.init === "function" && "search" in value && typeof value.search === "function" && "debouncedSearch" in value && typeof value.debouncedSearch === "function";
}

let loading: Promise<PagefindApi> | undefined;

/** Loads the index once. Rejects when the page is served without a built index (dev server). */
export function loadPagefind(): Promise<PagefindApi> {
  loading ??= (async () => {
    const mod: unknown = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ PAGEFIND_URL);
    if (!isPagefind(mod)) throw new Error("The search index has an unexpected shape.");
    await mod.init();
    return mod;
  })().catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export interface ExcerptPart {
  text: string;
  mark: boolean;
}

/** Splits a Pagefind excerpt into plain text and highlighted runs without injecting HTML. */
export function excerptParts(html: string): ExcerptPart[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const parts: ExcerptPart[] = [];
  const walk = (node: Node, mark: boolean) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.textContent) parts.push({ text: child.textContent, mark });
      } else if (child.nodeName === "MARK") {
        walk(child, true);
      } else {
        walk(child, mark);
      }
    }
  };
  walk(doc.body, false);
  return parts;
}
