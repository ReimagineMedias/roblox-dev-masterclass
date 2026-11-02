import type { Metadata } from "next";
import Link from "next/link";
import { MilestoneCard } from "@/components/milestones/milestone-card";
import { getMilestoneViews } from "@/lib/content/milestones";
import { GAME_REPO_URL } from "@/lib/content/paths";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Game downloads",
  description:
    "Download the Beacon Yard game at any of its build stages, from an empty project to the finished Roblox game. Browse each version's code, or see what one lesson adds.",
  path: "/milestones/",
});

export default function MilestonesPage() {
  const milestones = getMilestoneViews();
  const tagged = milestones.filter((m) => m.status === "tagged");
  return (
    <div className="page milestones-page">
      <header className="page-head">
        <h1>Game downloads</h1>
        <p className="intro">
          The Beacon Yard game grows in {milestones.length} versions, from an empty project to a published release. Each version is a
          git tag in the game&apos;s repository and adds one idea to the one before it, so the difference between them is the code a
          lesson teaches. Download a version to start from it, or compare it with your own copy when something does not work.
        </p>
        <p className="note">
          {tagged.length === milestones.length ? (
            <>
              All {milestones.length} stages are ready to download here or browse in the{" "}
              <a href={GAME_REPO_URL}>GitHub game repository</a>.
            </>
          ) : (
            <>
              {tagged.length} of {milestones.length} stages are tagged in the{" "}
              <a href={GAME_REPO_URL}>GitHub game repository</a>; the rest are planned.
            </>
          )}{" "}
          The <Link href="/map/">lesson list</Link> shows which module reaches each one.
        </p>
      </header>
      <ol className="milestone-track">
        {milestones.map((m) => (
          <li key={m.tag} className={`is-${m.status}`}>
            <MilestoneCard milestone={m} lessons as="h2" />
          </li>
        ))}
      </ol>
    </div>
  );
}
