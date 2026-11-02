import type { Metadata } from "next";
import Link from "next/link";
import { StudioSchematic, type PanelView } from "@/components/labs/studio-schematic";
import { moduleLabel } from "@/lib/content/data";
import { getEntry, lessonHref } from "@/lib/content/lessons";
import { pageMetadata } from "@/lib/seo";
import { STUDIO_PANELS } from "@/lib/studio-panels";

export const metadata: Metadata = pageMetadata({
  title: "The Roblox Studio map",
  description: "An interactive sketch of the Roblox Studio window: Explorer, Properties, Viewport, Output, Toolbox and the script editor, with what each one is for and which lesson teaches it.",
  path: "/labs/studio/",
});

/** Resolves lesson refs against the course, so a renamed or removed lesson fails the build. */
function resolve(): PanelView[] {
  return STUDIO_PANELS.map((p) => ({
    id: p.id,
    name: p.name,
    tagline: p.tagline,
    what: p.what,
    pros: p.pros,
    lessons: p.lessons.map((l) => {
      const entry = getEntry(l.ref);
      if (!entry) throw new Error(`studio-panels.ts: panel "${p.id}" points at "${l.ref}", which is not in the course.`);
      return {
        href: lessonHref(entry.ref),
        title: entry.title,
        moduleLabel: moduleLabel(entry.moduleId),
        why: l.why,
        written: Boolean(entry.meta),
      };
    }),
  }));
}

export default function StudioLabPage() {
  const panels = resolve();
  return (
    <div className="page practice-page studio-page">
      <header className="page-head">
        <ol className="breadcrumb">
          <li>
            <Link href="/practice/">Practice</Link>
          </li>
          <li>Labs</li>
        </ol>
        <h1>The Roblox Studio map</h1>
        <p className="intro">
          Studio opens as a wall of panels. Six of them do most of the work. Choose one below to see what it is, what experienced developers use it for, and
          which lesson teaches it.
        </p>
      </header>
      <StudioSchematic panels={panels} />
      <noscript>
        <div className="studio-noscript">
          {panels.map((p) => (
            <section key={p.id}>
              <h2>{p.name}</h2>
              <p>{p.what}</p>
            </section>
          ))}
        </div>
      </noscript>
    </div>
  );
}
