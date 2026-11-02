import type { Metadata } from "next";
import Link from "next/link";
import { FactRows, Glyph } from "@/components/yard-viewer/yard-parts";
import { HOTSPOTS, LAYERS, LAYER_ORDER } from "@/components/yard-viewer/yard-data";
import { YardPoster } from "@/components/yard-viewer/yard-poster";
import { YardViewer, type LessonLink } from "@/components/yard-viewer/yard-viewer";
import { getLessonMetas, lessonHref } from "@/lib/content/lessons";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "The game you build",
  description:
    "Turn Beacon Yard, the Roblox game you build in the course, around in 3D, light it at dusk or by day, and see which parts belong to the server, which to the client and which to stored data, each linked to the lesson that builds it.",
  path: "/yard/",
});

/** Resolves every lesson the pins mention. A ref that no longer exists fails the build instead of linking nowhere. */
function lessonLinks(): Record<string, LessonLink> {
  const metas = new Map(getLessonMetas().map((m) => [m.ref, m]));
  const links: Record<string, LessonLink> = {};
  for (const h of HOTSPOTS) {
    for (const ref of [h.lesson, ...h.also]) {
      const meta = metas.get(ref);
      if (!meta) throw new Error(`/yard: the lesson "${ref}" (pin "${h.id}") does not exist in content/en`);
      links[ref] = { title: meta.frontmatter.title, href: lessonHref(ref) };
    }
  }
  return links;
}

export default function YardPage() {
  const lessons = lessonLinks();
  return (
    <div className="page yard-page">
      <header className="page-head">
        <h1>The game you build: Beacon Yard</h1>
        <p className="intro">
          A 3D model of Beacon Yard, the Roblox game you build in this course, laid out from the game&apos;s own code. Turn it, switch between day and
          dusk, and filter it by who runs each part: the server, the client, or stored data. Every pin links to the lesson that builds it.
        </p>
      </header>

      <YardViewer lessons={lessons} poster={<YardPoster />} />

      <section aria-labelledby="yard-list-title">
        <h2 id="yard-list-title">Every part of the game, as a list</h2>
        <p className="note">
          Each part has up to three sides. The colour and the shape say which: <Glyph layer="server" /> copper square for the server,{" "}
          <Glyph layer="client" /> cyan circle for the client, <Glyph layer="stored" /> gold diamond for stored data.
        </p>
        <ol className="yard-list">
          {HOTSPOTS.map((h) => {
            const main = lessons[h.lesson];
            return (
              <li key={h.id}>
                <h3>{h.label}</h3>
                <p className="note">{h.what}</p>
                <FactRows hotspot={h} active="all" />
                <p className="yard-learn">
                  <Link className="button small" href={main?.href ?? "/map/"}>
                    Learn it: {main?.title}
                  </Link>
                </p>
                {h.also.length > 0 && (
                  <p className="note">
                    Also:{" "}
                    {h.also.map((ref, i) => (
                      <span key={ref}>
                        {i > 0 && ", "}
                        <Link href={lessons[ref]?.href ?? "/map/"}>{lessons[ref]?.title}</Link>
                      </span>
                    ))}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="yard-notes-section" aria-labelledby="yard-notes-title">
        <h2 id="yard-notes-title">What you are looking at</h2>
        <div className="yard-notes">
          <div>
            <h3>The three sides</h3>
            <p className="note">
              {LAYER_ORDER.map((l) => `${LAYERS[l].label}: ${LAYERS[l].role}`).join(" ")}
            </p>
          </div>
          <div>
            <h3>How true to the game it is</h3>
            <p className="note">
              Positions, sizes and numbers come from the game&apos;s MapBuilder and Config at tag m14. The meshes the game uploads to Roblox are not in its
              repository, so the beacon, coin, drone and wrench are low-poly stand-ins built to the same sizes. The slow spin of the coins and the beacon
              crystal is added here; the drone&apos;s chase follows the game&apos;s rule (nearest player, 12 studs a second, stop 3 short) but plays as a loop.
            </p>
          </div>
          <div>
            <h3>No 3D? No problem</h3>
            <p className="note">
              The list above says everything the view does. The view loads only on this page, pauses when you scroll away, and holds still if your device asks
              for reduced motion.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
