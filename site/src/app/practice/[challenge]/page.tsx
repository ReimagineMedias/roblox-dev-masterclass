import { compileMDX } from "next-mdx-remote/rsc";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import remarkGfm from "remark-gfm";
import { lessonComponents } from "@/components/blocks";
import { LEVELS } from "@/components/blocks/challenge";
import { ChallengeStatus } from "@/components/progress/lesson-status";
import "@/components/practice/practice.css";
import { preserveTemplateIndentation } from "@/lib/content/analyze";
import { getChallenge, getChallenges, KIND_HELP, KIND_LABEL } from "@/lib/content/challenges";
import { getLesson, lessonHref } from "@/lib/content/lessons";
import { pageMetadata } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams() {
  return getChallenges().map((c) => ({ challenge: c.id }));
}

type Params = Promise<{ challenge: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { challenge } = await params;
  const c = getChallenge(challenge);
  if (!c) return {};
  return pageMetadata({
    title: c.title,
    description: `${c.criteria[0] ?? "A Beacon Yard challenge."} Level ${c.level}, ${LEVELS[c.level]}. ${KIND_HELP[c.kind]}`,
    path: `/practice/${c.id}/`,
  });
}

export default async function ChallengePage({ params }: { params: Params }) {
  const { challenge } = await params;
  const c = getChallenge(challenge);
  if (!c) notFound();
  const lesson = getLesson(c.lesson.moduleId, c.lesson.slug);
  if (!lesson) notFound();

  // The lesson's own blocks, so ids, progress keys and links match the lesson.
  const components = lessonComponents({ lesson, mode: "learn" });
  const rendered = await Promise.all(
    c.blocks.map(async (b) => {
      try {
        const { content } = await compileMDX({
          source: preserveTemplateIndentation(b.source),
          components,
          options: { blockJS: false, blockDangerousJS: true, mdxOptions: { remarkPlugins: [remarkGfm] } },
        });
        return { name: b.name, content };
      } catch (error) {
        throw new Error(`practice/${c.id} (${b.name} from content/en/${lesson.ref}.mdx): ${(error as Error).message}`);
      }
    }),
  );

  const all = getChallenges();
  const index = all.findIndex((x) => x.id === c.id);
  const prev = index > 0 ? all[index - 1] : undefined;
  const next = all[index + 1];
  const lessonTitle = c.lesson.frontmatter.title;

  return (
    <div className="page practice-page challenge-page">
      <header className="page-head">
        <ol className="breadcrumb">
          <li>
            <Link href="/practice/">Practice</Link>
          </li>
          <li>Level {c.level}</li>
        </ol>
        <p className="label">
          {c.moduleLabel} · {KIND_LABEL[c.kind]}
          {c.siblings > 1 ? ` · challenge ${c.ordinal} of ${c.siblings} in this lesson` : ""}
        </p>
        <h1 data-pagefind-meta="title">{c.title}</h1>
        <p className="intro">{KIND_HELP[c.kind]}</p>
        <p className="challenge-page-status">
          <ChallengeStatus id={c.id} />
        </p>
      </header>

      <div className="challenge-page-body">
        {rendered.map((r) => (
          <div key={r.name} className="challenge-page-block">
            {r.content}
          </div>
        ))}
      </div>

      <aside className="challenge-page-aside" aria-label="About this challenge">
        <p>
          This is the same challenge as in the lesson, and a pass here counts there. The lesson explains the ideas behind it.
        </p>
        <p>
          <Link className="button quiet" href={lessonHref(lesson.ref)}>
            Open the lesson: {lessonTitle}
          </Link>
        </p>
        {c.kind === "studio" ? (
          <p className="note">
            Studio challenges need the game open and Rojo connected. <Link href="/setup/">Set up your machine</Link> if you have not yet.
          </p>
        ) : null}
      </aside>

      <nav className="challenge-page-nav" aria-label="Other challenges">
        {prev ? (
          <Link href={`/practice/${prev.id}/`} rel="prev">
            <span className="label">Previous</span>
            <span>{prev.criteria[0] ?? prev.id}</span>
          </Link>
        ) : (
          <span />
        )}
        {next ? (
          <Link href={`/practice/${next.id}/`} rel="next">
            <span className="label">Next</span>
            <span>{next.criteria[0] ?? next.id}</span>
          </Link>
        ) : null}
      </nav>
    </div>
  );
}
