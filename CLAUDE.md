# Beacon Yard contributor guide

Beacon Yard teaches Roblox development by building one game. See [README.md](README.md) for setup and [CONTRIBUTING.md](CONTRIBUTING.md) for lesson and review conventions.

- Clone with submodules so lesson examples can read the tagged game files in `game/`.
- Edit lessons in `content/en/` and curriculum data in `content/data/`.
- Run `npm run check` and `npm run build` in `site/`. Use `npm run lint:lesson -- ../content/en/<module>/<lesson>.mdx` while editing one lesson.
- Put lesson captures and captions in `site/public/media/<lesson-id>/`. Crop to the controls the lesson discusses, and keep account details, notifications and private paths out of captures.
- Use Conventional Commits. Install the repository hooks with `git config core.hooksPath .githooks`.
