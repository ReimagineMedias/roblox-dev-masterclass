import type { Metadata } from "next";
import Link from "next/link";
import { SearchCourseButton } from "@/components/search/site-search";
import { getLessonMetas } from "@/lib/content/lessons";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  const first = getLessonMetas()[0];
  return (
    <div className="page not-found" data-pagefind-ignore>
      <svg viewBox="0 0 240 150" className="not-found-art" aria-hidden="true" focusable="false">
        <rect width="240" height="150" rx="12" className="art-ground" />
        <path d="M0 118 H34 L64 88 H104" className="art-trace" fill="none" />
        <rect x="76" y="40" width="88" height="66" rx="10" className="not-found-plot" />
        <path d="M120 58 V76 M120 88 V90" className="not-found-mark" />
      </svg>
      <header className="page-head">
        <h1>This plot is empty</h1>
        <p className="intro">
          There is no page at this address. A lesson may have been renamed or moved since the link was made. These
          places do exist:
        </p>
      </header>
      <ul className="not-found-links">
        <li>
          <Link className="button" href="/map/">
            Open the lesson list
          </Link>
        </li>
        {first ? (
          <li>
            <Link className="button quiet" href={`/learn/${first.ref}/`}>
              Start the course
            </Link>
          </li>
        ) : null}
        <li><SearchCourseButton /></li>
        <li>
          <Link className="button quiet" href="/glossary/">
            Look up a term
          </Link>
        </li>
      </ul>
    </div>
  );
}
