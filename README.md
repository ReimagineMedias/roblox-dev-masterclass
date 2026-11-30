# Beacon Yard

A free, open-source course for Roblox development. You build one game, Beacon Yard, from an empty baseplate to a shipped release. Along the way you learn Luau, Roblox Studio, Rojo, Git, testing and live operations.

Live site: <https://beaconyard.rmgn.net>

Beacon Yard is an independent community project. It is not affiliated with Roblox Corporation, and Roblox Corporation does not sponsor or endorse it. See [TRADEMARKS.md](TRADEMARKS.md).

## Who it is for

- **Complete beginners.** Module -1 covers the computer skills the rest assumes: a terminal, Git, a code editor, accounts, reading error messages. You can start with no programming experience.
- **Hobbyists who already use Studio** and want to learn Luau properly, or move from one big script to modules, tests and version control.
- **People aiming at studio work.** The later modules cover data stores, security, performance, testing, monetization, live operations and team workflow, and say why professionals pick one tool over another.

Every lesson reads one step at a time or as a numbered manual, and every page works with JavaScript off (the text, at least; the runnable cells and simulations need it).

## What is in this repository

| Path | What it holds |
|---|---|
| `site/` | The Next.js 16 app (App Router, static export) |
| `content/en/<module>/<lesson>.mdx` | Lessons, one file each |
| `content/data/` | `course.json` (the 14-module curriculum), `milestones.json` (the game tags), `glossary.json`, `analogies.json`, `tools.json`, `citations.json`, and `fragments/<lesson>.json` (per-lesson additions, merged at build) |
| `content/media/<module>/` and `site/public/media/` | Lesson screenshots, hotspot files, video, posters, transcripts and narration |
| `content/evidence/` | Logs and output that lessons quote as evidence |
| `game/` | The game repository, as a Git submodule (see below) |
| `.github/` | CI, scheduled link checks and Dependabot |
| `vercel.json` | Build command, output folder and security headers for the Vercel deploy |

## Run it

You need Node 22.14 or later and Git.

```bash
git clone --recurse-submodules https://github.com/ReimagineMedias/roblox-dev-masterclass.git
cd roblox-dev-masterclass
git config core.hooksPath .githooks
cd site
npm ci
npm run dev      # http://localhost:3200
```

If you cloned without `--recurse-submodules`, run `git submodule update --init` from the repository root.

| Command (run in `site/`) | What it does |
|---|---|
| `npm run dev` | Dev server on port 3200. Site search is not available here, because the index is built after the export. |
| `npm run build` | Checks course data, prepares assets, exports the site to `site/out/`, and builds the search index |
| `npm run check` | Runs type checking, ESLint, script tests, data and ID checks, content lint, colour contrast checks and runnable lesson checks |
| `npm run lint:content -- --strict-media` | Runs content lint and fails on declared media that has yet to be captured |
| `npm run test:lib` | Unit tests for features such as the spaced-review scheduler |
| `npm run check:links` | After a build: every internal link, image and `#anchor` in `site/out/` must resolve |
| `npm run check:budget` | Checks first-load JavaScript, CSS and HTML after a build and warns about large media |
| `npm run lint:lesson -- <file>` | The content linter on one lesson, in a few seconds |
| `npm run lint:data` | Checks the data fragments and reports duplicate ids |

The build can succeed while declared captures are pending. Run the strict media check to verify capture completeness. From `site/`, build and preview the static export with search.

```bash
npm run build
npx --yes serve out --listen 3200
```

## How the game submodule works

The course teaches by building a real game, and the game lives in its own repository, mounted here as the `game/` submodule. The two are separate on purpose: a learner can clone only the game and follow along in Studio, and the course can quote exact files from exact moments.

- The game has one Git tag per milestone, `m00` through `m17` (for example `m00-baseplate`). A published tag never moves; a fix ships as a new tag.
- Lesson blocks such as `Source`, `Evidence` and `Run` read files under `game/`. With `at="<tag>"` they read the file as it was at that milestone, through `git show <tag>:<path>`. The content linter fails when a quoted excerpt no longer matches the file.
- `content/data/milestones.json` lists the tags. After the game gets a new tag, `node site/scripts/sync-milestones.mjs <path-to-game-repo>` marks it as tagged and fills in the file and line counts.
- [`.gitmodules`](.gitmodules) records the game submodule URL. Make game changes in its own repository, then update the submodule pointer here.

## Writing a lesson

Start from `content/en/m0-orientation/roadmap.mdx`, which uses every block. Put each block's opening and closing tags on their own lines. The content linter reports errors in these cases.

- more than 250 words of prose run between two blocks;
- fewer than three in four steps end in an action (`Ask`, `Run`, `Sim` or a `Do` step);
- the same block type appears three times in a row;
- a lesson lacks an analogy breakdown, a real artefact (`Shot`, `Clip`, `Source` or `Evidence`), a hands-on block or a `Recap`;
- a `Term`, `Cite`, `XRef`, analogy or review id points at nothing;
- a media file is missing without a matching media request, or a `Source` or `Evidence` anchor no longer matches its file.

Every step has a "This confused me" link that opens an issue naming the step. [CONTRIBUTING.md](CONTRIBUTING.md) explains what to include.

## Privacy

The site has no analytics, no cookies and loads no remote fonts or scripts. Search runs in your browser against an index served from the same site. Progress is stored in your browser's local storage and never leaves it. The one third-party request is an embedded video, which loads from `youtube-nocookie.com` only after you press play.

## Licences

- Site code and scripts written for this project are under the [MIT licence](LICENSE).
- Course content under `content/` and lesson media under `site/public/media/` are outside the site code's MIT licence. They are covered by [Creative Commons Attribution 4.0 International](LICENSE-CONTENT), except where a separate credit or notice specifies other terms.
- Third-party runtimes and fonts retain their own licences. See the [Luau runtime notices](site/public/luau/THIRD_PARTY_NOTICES.txt) and the SIL Open Font License notices for [Inter](site/public/licenses/inter.txt), [Manrope](site/public/licenses/manrope.txt) and [IBM Plex Mono](site/public/licenses/ibm-plex-mono.txt).
- The game in `game/` carries the licence in its own repository.
- The Beacon Yard name and the Yard mark are not covered by any of these licences. Forks are welcome under their own name and mark. See [TRADEMARKS.md](TRADEMARKS.md).
- Lesson narration was generated locally with [ComfyUI-Chatterbox](https://github.com/wildminder/ComfyUI-Chatterbox) (Apache-2.0) and the [Resemble AI Chatterbox](https://github.com/resemble-ai/chatterbox) model (MIT), using its built-in voice and seed 12026. The recordings are under [CC BY 4.0](LICENSE-CONTENT).

## Community

- [CONTRIBUTING.md](CONTRIBUTING.md) explains how to report a problem, fix a lesson or write one.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) sets the ground rules for everyone taking part.
- [SECURITY.md](SECURITY.md) says how to report a vulnerability privately.
