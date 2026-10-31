import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Ask } from "@/components/blocks/ask";
import { Challenge } from "@/components/blocks/challenge";
import type { BlockContext } from "@/components/blocks/context";
import { Run } from "@/components/blocks/run";
import { GamePins } from "@/components/home/game-pins";
import { HomeNarration } from "@/components/home/home-narration";
import { ModulePicker } from "@/components/home/module-picker";
import { SampleTabs, type SampleTab } from "@/components/home/sample-tabs";
import { VersionTrack } from "@/components/home/version-track";
import { JsonLd } from "@/components/layout/json-ld";
import { CourseAction } from "@/components/progress/course-action";
import { getModules, moduleLabel } from "@/lib/content/data";
import { blockText, getGamePins, getHomeModules, getHomeVersions, hoursShort, narrationFor, sampleBlock, str, strs } from "@/lib/content/home";
import { getLessonMetas } from "@/lib/content/lessons";
import { SITE_DESCRIPTION, SITE_NAME, SITE_ORIGIN, SITE_TITLE } from "@/lib/content/paths";
import { getCourseStats } from "@/lib/content/stats";
import { absolute, pageMetadata } from "@/lib/seo";
import "@/theme/home.css";

export const metadata: Metadata = {
  ...pageMetadata({ title: SITE_TITLE, description: SITE_DESCRIPTION, path: "/" }),
  title: { absolute: SITE_TITLE },
};

const fmt = new Intl.NumberFormat("en-US");

/* The sample lesson: real blocks from real lessons. Answers given here count in those lessons too. */
const SAMPLE = "m-1-before-you-start/pre-programming-1";
const HARDER = "m3-client-server/security";

const TABS: SampleTab[] = [
  { id: "question", label: "Question", heading: "A question from the first programming lesson" },
  { id: "run", label: "Run the code", heading: "Code you can change and run" },
  { id: "listen", label: "Listen", heading: "The lesson, read aloud" },
  { id: "challenge", label: "Challenge", heading: "A challenge with hints" },
];

/** Parts of the game the picture cannot show, with the module that builds each. */
const UNSEEN: { title: string; body: string; modules: string[] }[] = [
  { title: "Two places", body: "A lobby and the yard, with teleports between them.", modules: ["m6-data-multiplayer"] },
  { title: "Saved progress", body: "Coins and purchases survive leaving the game.", modules: ["m6-data-multiplayer"] },
  { title: "A shop and sales", body: "A shop window, a developer product and a game pass.", modules: ["m5-ui-audio", "m7-money-analytics"] },
  { title: "Real art", body: "Models made in Blender and a rigged drone.", modules: ["m8-art"] },
  { title: "Tests and updates", body: "Automated tests, then publishing straight from GitHub.", modules: ["m9-pro-workflow", "m10-testing-performance"] },
];

/** "Module 6", or "Modules 9 and 10". */
function modulesText(ids: string[]): string {
  const labels = ids.map((id) => moduleLabel(id));
  if (labels.length < 2) return labels[0] ?? "";
  const numbers = labels.map((l) => l.replace(/^Module /, ""));
  return `Modules ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
}

function FromLesson({ href, title }: { href: string; title: string }) {
  return (
    <p className="sample-from note">
      From the lesson <Link href={href}>{title}</Link>
    </p>
  );
}

export default function HomePage() {
  const stats = getCourseStats();
  const lessons = getLessonMetas();
  const first = lessons[0];
  const startHref = first ? `/learn/${first.ref}/` : "/map/";
  const modules = getHomeModules();
  const startModule = modules[0];
  const versions = getHomeVersions();
  const hours = hoursShort(stats.minutes);
  const weeks = Math.ceil(stats.minutes / 60 / 5);

  const question = sampleBlock(SAMPLE, "Ask", "prog-predict-reassign");
  const harder = sampleBlock(HARDER, "Ask", "forged-balance");
  const runCell = sampleBlock(SAMPLE, "Run", "prog-reassign");
  const challenge = sampleBlock(SAMPLE, "Challenge", "prog-ch-tally");
  const challengeRun = sampleBlock(SAMPLE, "Run", "prog-ch-tally-run");
  const narration = narrationFor(SAMPLE.split("/")[1]!);
  const ctx: BlockContext = { mode: "learn", lesson: question.lesson };
  const harderCtx: BlockContext = { mode: "learn", lesson: harder.lesson };
  const level = challenge.block.props.level;

  const panels = [
    <Suspense key="question" fallback={null}>
      <div>
        <FromLesson href={question.from.href} title={question.from.title} />
        <Ask
          ctx={ctx}
          id="prog-predict-reassign"
          kind={str(question.block.props.kind) ?? "predict"}
          data={question.block.props.data}
          skills={strs(question.block.props.skills)}
        />
        <details className="sample-harder">
          <summary>Already write code? Try a question about cheating players</summary>
          <FromLesson href={harder.from.href} title={harder.from.title} />
          <Ask
            ctx={harderCtx}
            id="forged-balance"
            kind={str(harder.block.props.kind) ?? "mcq"}
            data={harder.block.props.data}
            skills={strs(harder.block.props.skills)}
          />
        </details>
      </div>
    </Suspense>,
    <Suspense key="run" fallback={null}>
      <div>
        <FromLesson href={runCell.from.href} title={runCell.from.title} />
        <p className="sample-lead">
          Each line changes <code>coins</code>, then <code>print</code> shows it. Change a number and press Run: the code runs in your browser.
        </p>
        <Run ctx={ctx} id="prog-reassign" expect={str(runCell.block.props.expect)} />
      </div>
    </Suspense>,
    <Suspense key="listen" fallback={null}>
      <div>
        <FromLesson href={question.from.href} title={question.from.title} />
        <p className="sample-lead">Every lesson can be read or listened to. Choose a sentence to play from there.</p>
        <HomeNarration src={narration.src} cues={narration.cues} />
      </div>
    </Suspense>,
    <Suspense key="challenge" fallback={null}>
      <div>
        <FromLesson href={challenge.from.href} title={challenge.from.title} />
        <Challenge
          ctx={ctx}
          id="prog-ch-tally"
          level={level === 2 || level === 3 ? level : 1}
          start={str(challenge.block.props.start) ?? ""}
          runId={str(challenge.block.props.runId)}
          criteria={strs(challenge.block.props.criteria)}
          hints={strs(challenge.block.props.hints)}
          solution={str(challenge.block.props.solution)}
        >
          <p>{blockText(challenge.lesson, challenge.block)}</p>
        </Challenge>
        <Run ctx={ctx} id="prog-ch-tally-run" expect={str(challengeRun.block.props.expect)} />
        <p className="note sample-after">
          This one is checked here in the browser. {stats.studioChallenges} of the {stats.challenges} challenges are built in Roblox Studio instead: a test in
          the game checks your work and prints a pass code starting with BY-, which you paste into the lesson.
        </p>
      </div>
    </Suspense>,
  ];

  const pickerModules = modules.map((m) => ({ ...m, hours: hoursShort(m.minutes), startHours: hoursShort(m.before) }));
  const versionItems = versions.map((v) => ({ ...v, hours: hoursShort(v.minutesIn) }));

  const compare: [string, string, string, string][] = [
    ["Cost", "Free. No ads, no account.", "Free, with ads.", "A one-time price or a subscription."],
    [
      "Starting point",
      `No experience. ${startModule?.lessons.length ?? 0} lessons on files, the terminal, Git and programming come before Roblox Studio.`,
      "Depends on the channel.",
      "Often from zero for Studio and Luau.",
    ],
    [
      "What you build",
      `One game, from an empty project to a published game with two places, in ${versions.length} versions.`,
      "One feature per video, in separate projects.",
      "One or a few small games.",
    ],
    [
      "How your work is checked",
      `${fmt.format(stats.asks)} questions that explain each answer, ${stats.runs} code cells and ${stats.challenges} challenges.`,
      "Not checked.",
      "Quizzes on some platforms.",
    ],
    [
      "Tools teams use",
      "Git, a code editor with Rojo, automated tests and publishing from GitHub, from the first modules on.",
      "Separate advanced videos.",
      "Sometimes, near the end.",
    ],
    ["Saving, selling, live updates", "A lesson for each, built into the same game.", "One topic at a time.", "Sometimes."],
    [
      "Someone to ask",
      "No live instructor. Questions and bug reports go to GitHub.",
      "Comments and Discord servers.",
      "Instructor questions on many platforms.",
    ],
    ["Certificate", "No.", "No.", "Often."],
  ];

  const faq: [string, string][] = [
    [
      "Is it really free?",
      "Yes. There is no account, no trial and no ads. The lessons are licensed CC BY 4.0 and the game's code is MIT, so you can reuse both.",
    ],
    [
      "I have never written code. Can I do this?",
      `Yes. Start with the first module: ${startModule?.lessons.length ?? 0} lessons, about ${hoursShort(startModule?.minutes ?? 0)} hours, covering files and folders, the terminal, a code editor, Git, and programming from zero. Roblox Studio comes after that, and every term is explained the first time it appears.`,
    ],
    [
      "I already make Roblox games. Do I have to start at the beginning?",
      "No. Each version of the game is a download, so you can take the code at the start of any module and begin there.",
    ],
    [
      "How long does it take?",
      `About ${hours} hours for all ${stats.lessonsPlanned} lessons. At 5 hours a week that is about ${weeks} weeks. Each lesson remembers the step you were on, so you can stop anywhere.`,
    ],
    [
      "Can I do this on a Chromebook, tablet or phone?",
      "Partly. Reading, listening, the questions and the code cells work in any browser. Roblox Studio needs Windows 10 or macOS 10.14 at least, so the building lessons need a Windows PC or a Mac.",
    ],
    ["Where is my progress saved?", "In your browser. Nothing is sent to a server. You can export your progress to a file and import it on another computer."],
    ["Do I get a certificate?", "No. You finish with a working Roblox game and a Git history of your own work, which you can show anyone."],
    [
      "What happens when Roblox changes something?",
      `Lessons link to Roblox's documentation at the step that depends on it, ${stats.robloxDocs} pages in all. The course is open source, so anyone can report or fix a step that went out of date.`,
    ],
  ];

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: SITE_ORIGIN,
    inLanguage: "en",
    isAccessibleForFree: true,
    license: "https://creativecommons.org/licenses/by/4.0/",
    provider: { "@type": "Organization", name: SITE_NAME, url: SITE_ORIGIN },
    hasCourseInstance: { "@type": "CourseInstance", courseMode: "Online", courseWorkload: `PT${stats.minutes}M` },
    offers: { "@type": "Offer", price: 0, priceCurrency: "USD", category: "Free" },
    syllabusSections: getModules().map((m) => ({ "@type": "Syllabus", name: m.title, description: m.summary, url: absolute(`/learn/${m.id}/`) })),
  };

  return (
    <div className="home">
      <JsonLd data={jsonLd} />

      <section className="home-hero" aria-labelledby="hero-title">
        <div className="home-hero-copy">
          <h1 id="hero-title" className="home-title">
            Learn Roblox development from scratch to a published game
          </h1>
          <p className="home-lead">
            Beacon Yard is a free course. Over {stats.lessonsPlanned} lessons you build one Roblox game, also called Beacon Yard, from an empty project to a
            published game with saved coins, a shop and a lobby. No coding experience needed.
          </p>
          <div className="hero-actions">
            <CourseAction startHref={startHref} />
            <a className="button quiet" href="#game">
              See the game
            </a>
          </div>
        </div>
        <div className="home-hero-facts">
          <dl className="home-facts">
            <div>
              <dt>{stats.lessonsPlanned} lessons</dt>
              <dd>about {hours} hours, at your pace</dd>
            </div>
            <div>
              <dt>$0</dt>
              <dd>no account, no ads</dd>
            </div>
            <div>
              <dt>{fmt.format(stats.asks)} questions</dt>
              <dd>each answer explained</dd>
            </div>
            <div>
              <dt>{stats.runs} code cells</dt>
              <dd>run Luau in your browser</dd>
            </div>
          </dl>
          <p className="note home-terms">Your progress stays in this browser. The first lessons work in any browser; Roblox Studio needs Windows or a Mac.</p>
        </div>
        <div className="home-window" aria-labelledby="sample-title">
          <div className="home-window-bar">
            <h2 id="sample-title" className="home-window-title">
              Try a lesson first
            </h2>
            <span className="note">Your answers here count in the lesson too.</span>
          </div>
          <SampleTabs label="Parts of a lesson" tabs={TABS} panels={panels} />
        </div>
      </section>

      <Suspense fallback={null}>
        <section className="home-section" id="game" aria-labelledby="game-title">
          <div className="home-head">
            <h2 id="game-title">Beacon Yard is the course, and the game you build in it</h2>
          </div>
          <div className="home-names">
            <div>
              <h3>
                <span className="home-glyph" data-shape="server" aria-hidden="true" />
                Beacon Yard, the course
              </h3>
              <p>
                {stats.lessonsPlanned} lessons in {modules.length} modules, each with narration, questions and code you run in the browser.
              </p>
            </div>
            <div>
              <h3>
                <span className="home-glyph" data-shape="client" aria-hidden="true" />
                Beacon Yard, the game
              </h3>
              <p>A walled yard at dusk. Collect coins from pads, start a drill at the beacon, fight a drone with a wrench, and spend coins in the shop.</p>
            </div>
          </div>
          <p className="note home-pick">This is the game running in Roblox. Pick a number to see who runs that part and which lessons build it.</p>
          <GamePins
            pins={getGamePins()}
            initial={2}
            src="/media/marketing/hero.webp"
            srcSet="/media/marketing/hero-880.webp 880w, /media/marketing/hero.webp 1760w"
            sizes="(max-width: 1100px) calc(100vw - 2.5rem), 52vw"
            width={1760}
            height={910}
            alt="Beacon Yard running in Roblox: a glowing cyan beacon in the middle of a walled yard, yellow coin pads, a coins panel and a leaderboard."
          />
          <ul className="home-unseen" aria-label="Also in the finished game">
            {UNSEEN.map((u) => (
              <li key={u.title}>
                <b>{u.title}</b>
                <span>
                  {u.body} {modulesText(u.modules)}.
                </span>
              </li>
            ))}
          </ul>
          <p className="home-more">
            <Link href="/yard/">Turn the finished game around in 3D</Link>
          </p>
        </section>
      </Suspense>

      <Suspense fallback={null}>
        <section className="home-section" aria-labelledby="versions-title">
          <div className="home-head">
            <h2 id="versions-title">The game grows in {versions.length} versions</h2>
            <p>
              Each version is a download of the game at that point, so you can check your work against it or start from any module. They are in the order you
              reach them, with the course hours by then.
            </p>
          </div>
          <VersionTrack versions={versionItems} />
          <p className="home-more">
            <Link href="/milestones/">Game downloads</Link>
          </p>
        </section>
      </Suspense>

      <Suspense fallback={null}>
        <section className="home-section" aria-labelledby="start-title">
          <div className="home-head">
            <h2 id="start-title">Where to start</h2>
          </div>
          <div className="home-tracks">
            <article>
              <h3>You have never written code</h3>
              <p>The first module covers files, the terminal, a code editor, Git and programming in Luau before you open Roblox Studio.</p>
              <p className="note">
                {startModule?.lessons.length ?? 0} lessons, about {hoursShort(startModule?.minutes ?? 0)} hours.
              </p>
              <Link className="button small" href={startHref}>
                Start the first lesson
              </Link>
            </article>
            <article>
              <h3>You code, but not in Roblox yet</h3>
              <p>Set up your computer in Module 0, then start with Studio in Module 1. Skim the Luau module if you know another language.</p>
              <p className="note">You skip about {hoursShort(startModule?.minutes ?? 0)} hours.</p>
              <Link className="button small quiet" href="/learn/m0-orientation/">
                Open Module 0
              </Link>
            </article>
            <article>
              <h3>You already make Roblox games</h3>
              <p>Pick the module you need and download the version of the game it starts from. Every lesson works from that point.</p>
              <p className="note">{versions.filter((v) => v.status === "tagged").length} versions to download.</p>
              <Link className="button small quiet" href="/milestones/">
                Game downloads
              </Link>
            </article>
          </div>
        </section>
      </Suspense>

      <Suspense fallback={null}>
        <section className="home-section" aria-labelledby="compare-title">
          <div className="home-head">
            <h2 id="compare-title">How it compares</h2>
            <p>Tutorials and paid courses are good for many things. This is what each usually gives you.</p>
          </div>
          <div className="home-compare-wrap">
            <table className="home-compare">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="visually-hidden">Topic</span>
                  </th>
                  <th scope="col">Beacon Yard</th>
                  <th scope="col">YouTube tutorials</th>
                  <th scope="col">Paid video courses</th>
                </tr>
              </thead>
              <tbody>
                {compare.map(([topic, a, b, c]) => (
                  <tr key={topic}>
                    <th scope="row">{topic}</th>
                    <td data-col="Beacon Yard">{a}</td>
                    <td data-col="YouTube tutorials">{b}</td>
                    <td data-col="Paid video courses">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="note">
            The two right columns describe what free tutorials and paid courses usually include. Some cover more, so compare any course&apos;s lesson list with
            this one.
          </p>
        </section>
      </Suspense>

      <Suspense fallback={null}>
        <section className="home-section" aria-labelledby="need-title">
          <div className="home-head">
            <h2 id="need-title">What you need</h2>
          </div>
          <ul className="home-need">
            <li>
              <b>Windows or a Mac</b>
              <span>
                Studio needs Windows 10 or macOS 10.14 at least, and 8 GB of memory is better. Chromebooks, tablets and Linux can do the browser lessons only.
              </span>
            </li>
            <li>
              <b>No experience</b>
              <span>Programming starts from zero.</span>
            </li>
            <li>
              <b>Two free accounts</b>
              <span>Roblox and GitHub. A lesson sets both up safely.</span>
            </li>
            <li>
              <b>Free tools</b>
              <span>Studio, VS Code, Git, Rojo and Blender all cost nothing.</span>
            </li>
            <li>
              <b>Time</b>
              <span>
                About {hours} hours in all. At 5 hours a week, about {weeks} weeks.
              </span>
            </li>
          </ul>
        </section>
      </Suspense>

      <Suspense fallback={null}>
        <section className="home-section" aria-labelledby="modules-title">
          <div className="home-head">
            <h2 id="modules-title">{modules.length} modules, in order</h2>
            <p>Pick a module to see its lessons.</p>
          </div>
          <ModulePicker modules={pickerModules} />
        </section>
      </Suspense>

      <Suspense fallback={null}>
        <section className="home-section home-bottom" aria-label="Trust and questions">
          <div>
            <h2>Why trust it</h2>
            <ul className="home-trust">
              <li>
                <b>Open source</b>
                <span>The lessons and the game are on GitHub. CC BY 4.0 for lessons, MIT for code.</span>
              </li>
              <li>
                <b>A tested game</b>
                <span>The game has unit tests and playtests that run on every change. Studio challenges are graded by those tests.</span>
              </li>
              <li>
                <b>Roblox&apos;s own docs, cited</b>
                <span>
                  {stats.robloxDocs} links to Roblox&apos;s documentation, out of {stats.citations} sources, each at the step that uses it.
                </span>
              </li>
              <li>
                <b>Checked code</b>
                <span>All {stats.runs} code cells are run and their output checked before each release.</span>
              </li>
            </ul>
          </div>
          <div>
            <h2>Questions</h2>
            <div className="home-faq">
              {faq.map(([q, a]) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </Suspense>

      <Suspense fallback={null}>
        <section className="home-end" aria-labelledby="end-title">
          <h2 id="end-title">The first lesson takes {first?.frontmatter.minutes ?? 30} minutes and needs nothing installed</h2>
          <p className="note">{first?.frontmatter.summary ?? "You check your computer and learn files, folders and paths."}</p>
          <Link className="button" href={startHref}>
            Start the course
          </Link>
        </section>
      </Suspense>
    </div>
  );
}
