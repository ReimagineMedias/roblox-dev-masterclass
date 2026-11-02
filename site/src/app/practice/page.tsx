import type { Metadata } from "next";
import Link from "next/link";
import { LEVELS } from "@/components/blocks/challenge";
import { ChallengeBrowser, type ChallengeRow } from "@/components/practice/challenge-browser";
import { ReviewTeaser } from "@/components/practice/review-teaser";
import { getChallenges, KIND_LABEL } from "@/lib/content/challenges";
import { getQuizReview } from "@/lib/content/data";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Practice",
  description: "Every practice challenge from the course in one place, at three levels, plus a spaced review of past questions. Many run in your browser with the real Luau runner.",
  path: "/practice/",
});

export default function PracticePage() {
  const challenges = getChallenges();
  const rows: ChallengeRow[] = challenges.map((c) => ({
    id: c.id,
    level: c.level,
    levelName: LEVELS[c.level],
    title: c.title,
    lessonTitle: c.lesson.frontmatter.title,
    moduleId: c.lesson.moduleId,
    moduleLabel: c.moduleLabel,
    moduleTitle: c.moduleTitle,
    start: c.start,
    kind: c.kind,
    kindLabel: KIND_LABEL[c.kind],
  }));
  const inBrowser = challenges.filter((c) => c.kind === "browser").length;
  return (
    <div className="page practice-page">
      <header className="page-head">
        <h1>Practice</h1>
        <p className="intro">
          Challenges are goals with a clear finish line. {inBrowser} of the {challenges.length} here are graded by a code cell in your browser, so you can try them
          without Studio; the rest are graded by a test in Studio or by comparing your work with the list. Open one to attempt it on its own page.
        </p>
      </header>
      <ReviewTeaser questions={getQuizReview().map(({ id, lesson }) => ({ id, lesson }))} />
      <ChallengeBrowser rows={rows} levelNames={LEVELS} />
      <p className="note practice-more">
        Also here: the <Link href="/labs/studio/">Roblox Studio map</Link>, a diagram of the window you will work in, and the <Link href="/play/">Luau playground</Link>{" "}
        for trying code with no goal.
      </p>
    </div>
  );
}
