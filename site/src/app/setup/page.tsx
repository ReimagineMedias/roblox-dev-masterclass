import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Set up your computer",
  description: "Follow the three setup lessons to install the Roblox development tools and connect the game project.",
  path: "/setup/",
});

export default function SetupPage() {
  return (
    <div className="page setup-page">
      <header className="page-head">
        <h1>Set up your computer</h1>
        <p className="intro">
          You can start Module 1 in your browser with nothing installed. When you are ready to build in Roblox Studio on
          Windows or macOS, follow the three setup lessons in Module 0.
        </p>
      </header>
      <div className="prose">
        <h2>Setup lessons</h2>
        <ol>
          <li>
            <Link href="/learn/m0-orientation/setup-1/">Part 1: Roblox Studio, VS Code and Git</Link>
          </li>
          <li>
            <Link href="/learn/m0-orientation/setup-2/">Part 2: install and verify the game tools</Link>
          </li>
          <li>
            <Link href="/learn/m0-orientation/setup-3/">Part 3: connect Rojo and play the game</Link>
          </li>
        </ol>
        <h2>What you will install</h2>
        <ul>
          <li>
            <Link href="/tools/roblox-studio/">Roblox Studio</Link>, to build and play-test the game
          </li>
          <li>
            <Link href="/tools/vscode/">Visual Studio Code</Link>, to write Luau in files
          </li>
          <li>
            <Link href="/tools/git/">Git</Link>, to save and share your work
          </li>
          <li>
            <Link href="/tools/rojo/">Rojo</Link>, to sync those files into Studio
          </li>
        </ul>
        <p>
          <Link className="button" href="/learn/m0-orientation/setup-1/">
            Open the step-by-step install guide
          </Link>{" "}
          <Link className="button quiet" href="/learn/m-1-before-you-start/pre-computer/">
            Start Module 1 in your browser
          </Link>
        </p>
      </div>
    </div>
  );
}
