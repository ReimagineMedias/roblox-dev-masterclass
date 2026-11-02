import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alternatives } from "@/components/blocks/reference";
import { getTool, getTools } from "@/lib/content/data";
import { pageMetadata } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getTools().map((t) => ({ tool: t.id }));
}

type Params = Promise<{ tool: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { tool } = await params;
  const t = getTool(tool);
  if (!t) return {};
  return pageMetadata({ title: `${t.name} for Roblox development`, description: `${t.what} ${t.why}`, path: `/tools/${t.id}/` });
}

export default async function ToolPage({ params }: { params: Params }) {
  const { tool } = await params;
  const t = getTool(tool);
  if (!t) notFound();
  return (
    <div className="page tool-page">
      <header className="page-head">
        <ol className="breadcrumb">
          <li>
            <Link href="/tools/">Tools atlas</Link>
          </li>
        </ol>
        <p className="label">{t.category}</p>
        <h1>{t.name}</h1>
        <p className="intro">{t.what}</p>
      </header>
      <div className="prose">
        <h2>Why studios use it</h2>
        <p>{t.why}</p>
        <dl className="fact-list">
          <div>
            <dt>Cost</dt>
            <dd>{t.cost}</dd>
          </div>
          <div>
            <dt>Licence</dt>
            <dd>{t.licence}</dd>
          </div>
          <div>
            <dt>Runs on</dt>
            <dd>{t.platforms.join(", ")}</dd>
          </div>
          {t.verify ? (
            <div>
              <dt>Check the install</dt>
              <dd>
                <code>{t.verify}</code>
              </dd>
            </div>
          ) : null}
          <div>
            <dt>Official site</dt>
            <dd>
              <a href={t.url}>{new URL(t.url).hostname}</a>
            </dd>
          </div>
        </dl>
        {t.alternatives.length ? <Alternatives title={`Alternatives to ${t.name}`} items={t.alternatives} /> : null}
      </div>
    </div>
  );
}
