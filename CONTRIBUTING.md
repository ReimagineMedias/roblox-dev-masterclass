# Contributing to Beacon Yard

Thanks for helping. The most useful contributions are small: a step that confused you, a fact that is wrong, a typo, a screenshot that no longer matches Studio.

By taking part you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Tell us what is wrong

Open an issue and include enough detail for someone else to see the problem.

| You found | Open |
|---|---|
| A step you could not follow | Use "This confused me" at the end of the step to start an issue with the lesson and step filled in. |
| A statement that is wrong or out of date | Quote the statement and link to the official page that gives the correct information. |
| A broken layout, button or search result | Include the page URL, your browser and the steps that show the problem. |

Security problems do not go in a public issue. See [SECURITY.md](SECURITY.md).

## Fix or write a lesson

Lessons are MDX files in `content/en/<module>/<lesson>.mdx`, built from blocks such as `Step`, `Concept`, `Ask`, `Run` and `Recap`. The lesson `content/en/m0-orientation/roadmap.mdx` uses every block and is the working example. The README lists the rules the content linter enforces.

1. Fork the repository and make a branch named `type/short-topic`, for example `fix/remotes-rate-limit`.
2. Clone with submodules: `git clone --recurse-submodules <your-fork-url>`.
3. In `site/`, run `npm ci`, then `npm run dev` and open <http://localhost:3200>.
4. Edit the lesson. While you work, `npm run lint:lesson -- ../content/en/<module>/<lesson>.mdx` checks just that file in a few seconds.
5. Before you push, run `npm run check` and `npm run build`. If you changed how a page looks, also run `npm run check:links` and `npm run check:budget` after the build.
6. Open a pull request. Say what changed and which checks you ran.

### Facts need sources

Roblox changes often. A claim about an API, a limit, a price or a policy needs a citation in the lesson's data fragment (`content/data/fragments/<lesson>.json`) that points at the official documentation page, and a `Cite` in the text. If you cannot find an official page, say so in the pull request and we will decide together whether the claim stays.

### Code that runs

Luau in a `Run` block is executed by the real Luau runtime in the learner's browser, so it must pass. Give graded cells `expect` or a tests fence. Do not paste asset ids, place ids or anything that identifies a real game; the `check:ids` step fails on them.

### Pictures and video

Screenshots and recordings must show real Studio and the real game, captured at the size the lesson declares. Keep images under 1.5 MB and videos under 15 MB; `npm run check:budget` warns above that. If a lesson needs a capture you cannot make, list it in `content/media-requests/<lesson>.json` and the linter treats it as pending instead of failing.

### Changing the site

Follow the patterns already in `site/src`: strict TypeScript with no `any`, design tokens from `site/src/theme/tokens.css` instead of raw colours, no remote fonts or scripts, and every interactive part keyboard-operable with visible focus and a reduced-motion path. Text must stay readable with JavaScript off.

## Commits and pull requests

- Commit subjects are [Conventional Commits](https://www.conventionalcommits.org/) in lowercase plain words that name the outcome: `fix(remotes): the rate limit example no longer double counts`.
- Sign off every commit with `git commit -s`. That adds a `Signed-off-by` line and means you agree to the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change, or have the right to submit it under the licences below.
- Keep one topic per pull request. Small ones get reviewed faster.
- Do not commit `node_modules`, build output, `.env` files, secrets or files over 10 MB.

## Licences

By contributing you agree that:

- code (everything under `site/` and any scripts) is released under the [MIT licence](LICENSE);
- lessons, diagrams, screenshots, video, transcripts and data under `content/` are released under [CC BY 4.0](LICENSE-CONTENT).

Do not contribute material you do not have the right to share. That includes text copied from the Roblox documentation, Roblox logos, and assets from a Roblox game or the Creator Store. Link to the official page instead.

The Beacon Yard name and the Yard mark are not licensed for reuse. See [TRADEMARKS.md](TRADEMARKS.md).
