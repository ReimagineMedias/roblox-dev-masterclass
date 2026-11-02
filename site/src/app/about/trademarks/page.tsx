import type { Metadata } from "next";
import { DISCLAIMER } from "@/components/layout/site-footer";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Trademarks",
  description: "Beacon Yard is an independent, community-made course and is not affiliated with Roblox Corporation.",
  path: "/about/trademarks/",
});

export default function TrademarksPage() {
  return (
    <div className="page trademarks-page">
      <header className="page-head">
        <h1>Trademarks</h1>
      </header>
      <div className="prose">
        <p className="disclaimer-block">Beacon Yard is {DISCLAIMER}</p>
        <p>
          The course is written for Roblox development and describes Roblox products by name only to say what it teaches. It
          uses no Roblox logos. Screenshots of Roblox Studio show the editor as a learner sees it, to teach its use.
        </p>
        <p>
          The Beacon Yard name and the Yard mark belong to the project and are not covered by the MIT or CC BY 4.0 licences. Forks
          are welcome under a different name and mark.
        </p>
      </div>
    </div>
  );
}
