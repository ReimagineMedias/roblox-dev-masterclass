<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Lesson narration

Run the generator from the repository root with Python 3.10 or newer, FFmpeg
and FFprobe on PATH. Start the local ComfyUI install with the Chatterbox node
and the classic `chatterbox` pack. In PowerShell, from the ComfyUI directory:

```powershell
$narrationTemp = Join-Path $env:LOCALAPPDATA 'Temp/beacon-narration'
.\.venv\Scripts\python.exe -X utf8 -s main.py --listen 127.0.0.1 --port 8188 --output-directory "$narrationTemp/output" --temp-directory "$narrationTemp/temp"
```

From the course repository root:

```powershell
$narrationTemp = Join-Path $env:LOCALAPPDATA 'Temp/beacon-narration'
python site/scripts/narrate.py --scratch $narrationTemp --list
python site/scripts/narrate.py --scratch $narrationTemp --module m-1-before-you-start
```

Omit `--module` for the whole course. Use `--lesson <slug>` for a single
lesson and add `--overwrite` to rebuild an existing pair. The generator uses
the pack's built-in voice with seed 12026. It writes mono MP3s at -16 LUFS and
WebVTT captions based on the decoded duration of each sentence. Commit only
`site/public/media/<lesson-slug>/narration.mp3` and `narration.vtt` for each
lesson, using the block's `media` folder when set. Temporary audio stays in the scratch directory.
The generator stops when the media drive has less than 1 GB free.

## Challenge solutions

A Challenge `solution` is spliced into its Run starter only when it is an indented `local x = ...` line the starter also has; any other solution replaces the whole cell, so write a full runnable cell (check with `npm run check:runs`).

## Run cells with a hidden prelude

`<Run id="..." prelude="game/dist/season-wargame.luau" at="m17-live-season">` runs a file in front of the cell without showing it in the editor. The prelude text goes into the same chunk as the cell (the runner freezes `_G` between chunks, so a separate chunk could not hand over its globals), with one newline between them. Error lines are reported from the learner's first line: `evaluate` subtracts `preludeOffset(prelude)`, and an error inside the prelude has no line. `at` reads both `file` and `prelude` at that game tag. The page ships the prelude text with the cell, so keep preludes to generated, self-contained files (the war-game bundle is about 90 KB). `check:runs` and the linter read the prop too. Code: `composeSource(code, tests, prelude)` and `evaluate(..., { prelude })` in `src/lib/luau/check.ts`; test in `scripts/run-check.test.ts`.
