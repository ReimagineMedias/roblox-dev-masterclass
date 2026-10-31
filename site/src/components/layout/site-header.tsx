import Link from "next/link";
import { Wordmark } from "@/components/brand/yard-mark";
import { getModules, moduleLabel, moduleNumber } from "@/lib/content/data";
import { getLessonMetas, getModuleEntries, groupEntries, lessonHref } from "@/lib/content/lessons";
import type { SpineModule } from "@/lib/position";
import { CourseAction } from "@/components/progress/course-action";
import { SiteSearch } from "@/components/search/site-search";
import type { PlanModule } from "@/components/yard/yard-plan";
import { MobileMenu } from "./mobile-menu";
import { ReadingSpine } from "./reading-spine";
import { ThemeToggle } from "./theme-toggle";

/** Plain labels for first-time visitors. Game downloads, software, setup, analogies and About live in the footer. */
const NAV = [
  { href: "/map/", label: "Lessons" },
  { href: "/yard/", label: "The game you build" },
  { href: "/practice/", label: "Practice" },
  { href: "/glossary/", label: "Glossary" },
  { href: "/play/", label: "Try Luau" },
];

/** The course as the ticks and the course plan in the header need it: lessons by module, as refs. */
function courseShape(): { spine: SpineModule[]; plan: PlanModule[] } {
  const spine: SpineModule[] = [];
  const plan: PlanModule[] = [];
  for (const m of getModules()) {
    const groups = groupEntries(getModuleEntries(m.id).filter((e) => !e.extra));
    const label = moduleLabel(m.id);
    spine.push({ id: m.id, title: m.title, label, groups: groups.map((g) => g.entries.map((e) => e.ref)) });
    plan.push({
      id: m.id,
      title: m.title,
      cover: m.cover,
      n: moduleNumber(m.id),
      lessons: groups.flatMap((g) => g.entries.filter((e) => e.meta).map((e) => e.ref)),
      label,
      total: groups.length,
    });
  }
  return { spine, plan };
}

export function SiteHeader() {
  const first = getLessonMetas()[0];
  const { spine, plan } = courseShape();
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Link href="/" className="site-brand" aria-label="Beacon Yard home">
        <Wordmark compact />
      </Link>
      <nav className="site-nav" aria-label="Main">
        <ul>
          {NAV.map((item) => (
            <li key={item.href}>
              <Link href={item.href}>{item.label}</Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="site-tools">
        <SiteSearch />
        <ThemeToggle />
        <MobileMenu>
          <nav aria-label="Main (menu)">
            <ul>
              <li>
                <CourseAction startHref={first ? lessonHref(first.ref) : "/map/"} menu />
              </li>
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link href={item.href}>{item.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        </MobileMenu>
      </div>
      <ReadingSpine spine={spine} plan={plan} />
    </header>
  );
}
