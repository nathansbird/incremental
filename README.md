# Incremental

A daily operating system for working across several projects. Desktop app for macOS.

## The day

1. **Center.** One project at a time: name, description, thesis. Read what you wrote last time (you can't skip it). Decide whether you're working on it today. If you are, rate urgency and difficulty (1, 2, 5 or 10). Write at least 30 words; 50 is the aim, 100 gets a celebration.
2. **Plan.** For each project you're working on, hardest first, write today's action items and give each one a difficulty (1, 2, 5 or 10). Carried-over items sit in a pool you can pull from. Nothing gets added automatically.
3. **Brief.** Where your effort is going (by difficulty points), and how heavy today is compared with your recent average.
4. **Today.** An overview of the plan. Clicking a task selects it; the action bar then marks the selection complete, edits a single task, deletes, or enters focus mode. Focus mode switches the window to a view of only the selected tasks, and there a click ticks one off. With Settings > Focus mode set to Menubar, it closes the window instead and puts those tasks under a menubar item, which is easier on a single screen; the Dock icon or Back to overview brings the window back. Deleted tasks move to Skipped: they leave the day's totals, never carry over, and the scorer doesn't count them as misses by default.
5. **Review.** Reread the morning, write the night entry, decide what carries over and what gets dropped, and rate each project on Planning, Alignment and Satisfaction.
6. **Reveal.** Claude scores the day from −0.2% (failure) to +1% (perfect). Your index starts at 1.0000 and compounds.

If you open the app after leaving a day unreviewed, it asks whether to review it or let it go.

## Run

```bash
npm install
npm run dev        # Electron app with hot reload
npm run dist       # build a .dmg into release/ (run on a Mac)
npm run web        # renderer only, in a browser at :5199 (localStorage + local scoring)
```

On first launch the app asks for a Postgres connection string. Migrate the database first.

## Release

`npm run release` publishes the version in `package.json`. It checks that you're on a clean `main` that matches `origin/main` and that the tag doesn't exist yet. Then it builds both DMGs (Apple silicon and Intel), signs them with your Developer ID certificate, notarizes and staples the apps and DMGs, checks them with Gatekeeper, pushes the tag, and uploads both DMGs to a **draft** GitHub release with generated notes. You edit the notes and publish it on GitHub.

Notarization uses a notarytool keychain profile. Create it once (it asks for an Apple ID, an app-specific password and the team ID, or an App Store Connect API key):

```bash
xcrun notarytool store-credentials incremental
```

Set `APPLE_KEYCHAIN_PROFILE` to use a different profile name. `npm run release -- --check` runs only the preflight checks.

## Migrations

SQL files in `db/migrations/`, applied in order. Each runs in its own transaction and is recorded in `schema_migrations` with a checksum, so editing an applied file is an error: add a new one instead. Put `INCREMENTAL_DATABASE_URL` in `.env` (gitignored) or the environment.

```bash
npm run migrate              # apply pending migrations
npm run migrate status       # list applied and pending
npm run migrate new add_tags # create db/migrations/000N_add_tags.sql
```

## Scoring

Add an Anthropic API key in **Settings**. It's encrypted with Electron `safeStorage`, which on macOS uses a key held in the Keychain. You can also set `ANTHROPIC_API_KEY` in the environment instead. The default model is `claude-opus-5-5`, and you can change it in Settings. Server-side refusal fallback is enabled.

Without a key, or if the API call fails, the app scores the day locally from completion weighted by difficulty plus your ratings. The reveal says which scorer was used.

## Data

Everything lives in Postgres (schema in `db/migrations/`). The connection string is pasted once on launch and stored encrypted with `safeStorage`, like the API key; `INCREMENTAL_DATABASE_URL` in the environment overrides it. The renderer keeps the whole document in memory, and the main process writes only the rows that changed, in one transaction. Failed saves show **unsaved** in the top bar and retry every few seconds. **Settings** has Export (JSON) and Disconnect.

## Layout

```
src/main       Electron main: window, menubar focus mode (menubar.ts), Postgres persistence (db.ts), secret storage, Claude scorer
src/preload    contextBridge, exposes window.incremental (and window.incrementalPanel to the menubar panel)
src/shared     data model, local scorer, index math
src/renderer   React UI; daylight/ is the sky (WebGL backdrop + theme), bits/ holds vendored React Bits components
```
