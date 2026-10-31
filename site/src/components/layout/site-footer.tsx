import Link from "next/link";
import { YardMark } from "@/components/brand/yard-mark";
import { REPO_URL } from "@/lib/content/paths";

/** The exact disclaimer from the creative direction, section 1. */
export const DISCLAIMER =
  "independent, community-made; not affiliated with, sponsored by or endorsed by Roblox Corporation; Roblox and Roblox Studio are trademarks of Roblox Corporation.";

const FOOTER: { head: string; links: { href: string; label: string }[] }[] = [
  {
    head: "Course",
    links: [
      { href: "/map/", label: "Lessons" },
      { href: "/yard/", label: "The game you build" },
      { href: "/milestones/", label: "Game downloads" },
      { href: "/practice/", label: "Practice" },
      { href: "/setup/", label: "Install guide" },
    ],
  },
  {
    head: "Reference",
    links: [
      { href: "/play/", label: "Try Luau" },
      { href: "/labs/studio/", label: "Roblox Studio window guide" },
      { href: "/glossary/", label: "Glossary" },
      { href: "/tools/", label: "Software used" },
      { href: "/analogies/", label: "Analogies" },
    ],
  },
  {
    head: "Project",
    links: [
      { href: "/about/", label: "About" },
      { href: "/contribute/", label: "Contribute" },
      { href: REPO_URL, label: "Source on GitHub" },
      { href: "/about/trademarks/", label: "Trademarks" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-top">
        <div className="footer-brand">
          <YardMark size={36} />
          <p>Beacon Yard is a free, open-source Roblox development course. You build one complete Roblox game, also called Beacon Yard, from an empty project to a published game.</p>
        </div>
        <nav aria-label="Footer">
          <div className="footer-cols">
            {FOOTER.map((col) => (
              <div key={col.head}>
                <p className="footer-head">{col.head}</p>
                <ul>
                  {col.links.map((l) => (
                    <li key={l.href}>{l.href.startsWith("http") ? <a href={l.href}>{l.label}</a> : <Link href={l.href}>{l.label}</Link>}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </nav>
      </div>
      <dl className="footer-licences">
        <div>
          <dt>Code</dt>
          <dd>
            <a href={`${REPO_URL}/blob/main/LICENSE`}>MIT licence</a>. Use it in your own projects.
          </dd>
        </div>
        <div>
          <dt>Lessons, diagrams and media</dt>
          <dd>
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Share and adapt with credit.
          </dd>
        </div>
        <div>
          <dt>Roblox</dt>
          <dd>
            Not affiliated with Roblox Corporation. <Link href="/about/trademarks/">Read the full notice</Link>.
          </dd>
        </div>
      </dl>
      <p className="footer-disclaimer">Beacon Yard is {DISCLAIMER}</p>
    </footer>
  );
}
