import type { Metadata } from "next";
import Link from "next/link";
import { getGlossary } from "@/lib/content/data";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Glossary",
  description:
    "Roblox development terms in plain words, each with a picture to think of it as and where that picture stops being true.",
  path: "/glossary/",
});

export default function GlossaryPage() {
  const terms = getGlossary();
  const letters = [...new Set(terms.map((t) => t.term.charAt(0).toUpperCase()))];
  return (
    <div className="page glossary-page">
      <header className="page-head">
        <h1>Glossary</h1>
        <p className="intro">Every term the course uses, in plain words. Inside a lesson, hover or focus a term to see its card.</p>
      </header>
      <nav className="letter-nav" aria-label="Jump to a letter">
        {letters.map((l) => (
          <a key={l} href={`#letter-${l}`}>
            {l}
          </a>
        ))}
      </nav>
      {letters.map((letter) => (
        <section key={letter} id={`letter-${letter}`} className="glossary-group" aria-labelledby={`letter-${letter}-h`}>
          <h2 id={`letter-${letter}-h`} className="glossary-letter">
            {letter}
          </h2>
          <dl className="glossary-list">
            {terms
              .filter((t) => t.term.charAt(0).toUpperCase() === letter)
              .map((t) => (
                <div key={t.id} className="glossary-entry">
                  <dt>
                    <Link href={`/glossary/${t.id}/`}>{t.term}</Link>
                  </dt>
                  <dd>
                    <p>{t.short}</p>
                    <p className="glossary-think">
                      <span className="think-key">Think of it as</span> {t.thinkOfItAs}
                    </p>
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
