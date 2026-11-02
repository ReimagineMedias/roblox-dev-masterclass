import type { Metadata } from "next";
import Link from "next/link";
import { REPO_URL } from "@/lib/content/paths";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "About",
  description: "Why Beacon Yard exists, how it teaches Roblox development, and how it is licensed.",
  path: "/about/",
});

export default function AboutPage() {
  return (
    <div className="page about-page">
      <header className="page-head">
        <h1>About Beacon Yard</h1>
        <p className="intro">
          Beacon Yard is a free, open-source Roblox development course, named after the Roblox game you build in it from start to
          finish. It is built in the open so anyone can learn from it, fix it or translate it.
        </p>
      </header>
      <div className="prose">
        <h2>How it teaches</h2>
        <p>
          Every lesson is short steps you act on: a question, a runnable cell, a simulation, or a change you make in Studio and
          check. Ideas arrive with a picture to think with, and each picture is broken on purpose once it has done its job.
          Screenshots and footage are real captures of the game you are building.
        </p>
        <p>
          The game you build is also called Beacon Yard. It grows through tagged versions, so you can download the exact state any
          lesson starts from.
        </p>
        <h2>Licences</h2>
        <ul>
          <li>Code (the site and the game) is under the MIT licence.</li>
          <li>Lessons, diagrams, screenshots, video and narration are under Creative Commons Attribution 4.0 (CC BY 4.0).</li>
          <li>The Beacon Yard name and the Yard mark are not licensed for other projects.</li>
        </ul>
        <p>
          The source is on <a href={REPO_URL}>GitHub</a>. Read <Link href="/about/trademarks/">the trademark notice</Link> and{" "}
          <Link href="/contribute/">how to contribute</Link>.
        </p>
      </div>
    </div>
  );
}
