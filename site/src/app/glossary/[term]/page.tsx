import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/layout/json-ld";
import { getAnalogy, getGlossary, getTerm } from "@/lib/content/data";
import { absolute, pageMetadata } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getGlossary().map((t) => ({ term: t.id }));
}

type Params = Promise<{ term: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { term } = await params;
  const t = getTerm(term);
  if (!t) return {};
  return pageMetadata({ title: `${t.term} in Roblox development`, description: t.short, path: `/glossary/${t.id}/` });
}

export default async function TermPage({ params }: { params: Params }) {
  const { term } = await params;
  const t = getTerm(term);
  if (!t) notFound();
  const analogy = t.analogy ? getAnalogy(t.analogy) : undefined;
  const related = t.related.map((id) => getTerm(id)).filter((r) => r !== undefined);
  return (
    <div className="page term-page">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "DefinedTerm",
          name: t.term,
          description: t.short,
          url: absolute(`/glossary/${t.id}/`),
          inDefinedTermSet: absolute("/glossary/"),
        }}
      />
      <header className="page-head">
        <ol className="breadcrumb">
          <li>
            <Link href="/glossary/">Glossary</Link>
          </li>
        </ol>
        <h1 data-pagefind-filter={`term:${t.term.toLowerCase()}`}>{t.term}</h1>
        <p className="intro">{t.short}</p>
      </header>
      <div className="prose">
        <p className="think-card">
          <span className="think-key">Think of it as</span> {t.thinkOfItAs}
        </p>
        <p>{t.body}</p>
        {analogy ? (
          <>
            <h2>Where the picture breaks</h2>
            <p>{analogy.breaksWhen}.</p>
            <p>{analogy.trueModel}</p>
            <p>
              <Link href={`/analogies/#${analogy.id}`}>See it with the rest of the analogy cast</Link>
            </p>
          </>
        ) : null}
        {t.docs ? (
          <p>
            Official reference: <a href={t.docs}>{new URL(t.docs).hostname}</a>
          </p>
        ) : null}
        {related.length ? (
          <>
            <h2>Related terms</h2>
            <ul className="chip-list">
              {related.map((r) => (
                <li key={r.id}>
                  <Link href={`/glossary/${r.id}/`}>{r.term}</Link>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  );
}
