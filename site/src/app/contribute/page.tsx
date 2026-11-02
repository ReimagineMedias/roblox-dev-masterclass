import type { Metadata } from "next";
import Link from "next/link";
import { REPO_URL } from "@/lib/content/paths";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Contribute",
  description: "Fix a step, write a lesson or translate Beacon Yard. How lessons are built, checked and reviewed.",
  path: "/contribute/",
});

export default function ContributePage() {
  return (
    <div className="page contribute-page">
      <header className="page-head">
        <h1>Contribute</h1>
        <p className="intro">
          The fastest help is the &ldquo;This confused me&rdquo; link under every step. It opens an issue with the step already
          named.
        </p>
      </header>
      <div className="prose">
        <h2>Fix or write a lesson</h2>
        <p>
          Lessons are MDX files in <code>content/en/&lt;module&gt;/&lt;lesson&gt;.mdx</code>, built from blocks such as Step, Concept,
          Ask, Run and Recap. The lesson <Link href="/learn/m0-orientation/roadmap/">How to use this course</Link>{" "}
          uses every block and is the working example.
        </p>
        <h2>The checks your change must pass</h2>
        <p>
          Run <code>npm run check</code> in <code>site/</code>. The content linter enforces the rhythm rules:
        </p>
        <ul>
          <li>No more than 250 words of prose between two blocks.</li>
          <li>At least three in four steps end in an action: Ask, Run, Sim or a Do step.</li>
          <li>The same block type never appears three times in a row.</li>
          <li>Each lesson has an analogy with its breakdown, a real artefact, a hands-on block and a recap.</li>
        </ul>
        <p>
          It also fails on unknown glossary, citation or cross-reference ids, missing media files and source excerpts whose anchors
          no longer exist.
        </p>
        <h2>Sign-off and licences</h2>
        <p>
          Commits are signed off under the Developer Certificate of Origin (<code>git commit -s</code>). Code you contribute is MIT;
          prose and media are CC BY 4.0.
        </p>
        <p>
          <a href={REPO_URL}>Open the repository</a>
        </p>
      </div>
    </div>
  );
}
