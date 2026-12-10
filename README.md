# Incremental

A daily operating system for working across several projects. Desktop app for macOS.

## The day

0. **Morning brief.** If an agent posted a brief for today (the `post_brief` MCP tool, see `server/README.md`), it's shown once before centering starts.
1. **Center.** One project at a time: name, description, thesis. Read what you wrote last time (you can't skip it). Decide whether you're working on it today. If you are, rate urgency and difficulty (1, 2, 5 or 10). Write at least 30 words; 50 is the aim, 100 gets a celebration.
2. **Plan.** For each project you're working on, hardest first, write today's action items and give each one a difficulty (1, 2, 5 or 10). Carried-over items sit in a pool you can pull from. Nothing gets added automatically.
3. **Brief.** Where your effort is going (by difficulty points), and how heavy today is compared with your recent average.
4. **Today.** An overview of the plan. Clicking a task selects it; the action bar then marks the selection complete, edits a single task, deletes, or enters focus mode. Focus mode switches the window to a view of only the selected tasks, and there a click ticks one off. With Settings > Focus mode set to Menubar, it closes the window instead and puts those tasks under a menubar item, which is easier on a single screen; the Dock icon or Back to overview brings the window back. Deleted tasks move to Skipped: they leave the day's totals, never carry over, and the scorer doesn't count them as misses by default.
5. **Review.** Reread the morning, write the night entry, decide what carries over and what gets dropped, and rate each project on Planning, Alignment and Satisfaction.
6. **Reveal.** Claude scores the day from −0.2% to +1%. Showing up and moving the plan forward earns the full +1%. The score drops only for planned work you chose to avoid, or for a day you gave up on. Blockers from other people, deliberate rescoping, future work, rough results and a hard mood don't count against you. Your index starts at 1.0000 and compounds.

If you open the app after leaving a day unreviewed, it asks whether to review it or let it go.

## Notes

**Notes** in the top bar lists every note: general ones first, then one group per project. A note has a title and a body, and can be attached to a project and to a task; picking a task fills in its project. Text is saved a moment after you stop typing. The microphone button starts macOS dictation in the field you're in (turn Dictation on in System Settings > Keyboard), and the system dictation shortcut works too.

In focus mode (window, not menubar), swipe up with two fingers: the tasks follow your fingers a little, then snap away with a haptic tap, and the notes take their place as a row of cards per project with the focused projects first. Swipe down from the top of the notes to snap back to the tasks. A note left open stays open, with its text and undo history, until you close it. `N` opens the notes, `⌘N` starts a new note, and Escape goes back to the tasks.

## Run

```bash
npm install
npm run dev        # Electron app with hot reload
npm run dist       # build a .dmg into release/ (run on a Mac)
npm run web        # renderer only, in a browser at :5199 (localStorage + local scoring)
```

On first launch the app asks where your days should live: **This Mac** (offline, nothing else to set up) or **My server** (the address and an API key of your own Incremental server, see `server/README.md`). You can switch later in Settings.

## Release

`npm run release` publishes the version in `package.json`. It checks that you're on a clean `main` that matches `origin/main` and that the tag doesn't exist yet. Then it builds both DMGs (Apple silicon and Intel), signs them with your Developer ID certificate, notarizes and staples the apps and DMGs, checks them with Gatekeeper, pushes the tag, and uploads both DMGs to a **draft** GitHub release with generated notes. You edit the notes and publish it on GitHub. Pushing the tag also starts the **Server image** workflow, which publishes `ghcr.io/nathansbird/incremental-server` with tags for the version and `latest`. Every push to `main` that touches `server/` or `src/shared/` publishes the `edge` tag.

Notarization uses a notarytool keychain profile. Create it once (it asks for an Apple ID, an app-specific password and the team ID, or an App Store Connect API key):

```bash
xcrun notarytool store-credentials incremental
```

Set `APPLE_KEYCHAIN_PROFILE` to use a different profile name. `npm run release -- --check` runs only the preflight checks.

## Server

`server/` is the optional self-hosted backend: one Docker container with a SQLite file. It syncs your Macs, and gives other tools a REST API and an MCP endpoint. Setup, API keys, the endpoint list and importing from the old Postgres database are in `server/README.md`.

## Scoring

Add an Anthropic API key in **Settings**. It's encrypted with Electron `safeStorage`, which on macOS uses a key held in the Keychain. You can also set `ANTHROPIC_API_KEY` in the environment instead. The default model is `claude-opus-5-5`, and you can change it in Settings. Server-side refusal fallback is enabled.

Without a key, or if the API call fails, the app scores the day locally from how much of the plan got done, weighted by difficulty: all of it is +1% and none of it is −0.2%. The reveal says which scorer was used.

**Settings > Rescore past days** reruns every closed day through the current scorer and replaces its score. Use it after changing the scoring rules.

## Data

Every Mac keeps all of its data in a SQLite file in the app's data folder, so the app never waits on the network and works the same offline. The renderer holds the whole document in memory, and main writes only the fields that changed.

With a server, main pushes local edits and pulls everyone else's every 30 seconds, shortly after you edit, and when the Mac wakes or the window is focused. Each field carries a hybrid logical clock, and when two Macs edit the same field, the later edit wins. Edits to different fields of the same task or journal entry both survive. A deletion wins over an edit made elsewhere at the same time, unless the row is added again. Changes from other Macs or from integrations appear without a reload.

The API key is encrypted with `safeStorage`, like the Anthropic key. `INCREMENTAL_SERVER_URL` and `INCREMENTAL_API_KEY` in the environment override the stored choice. If the server can't be reached, the top bar says **offline** and edits wait until it's back. **Settings** shows the sync state and has Sync now, Export (JSON) and Change.

## Layout

```
src/main       Electron main: window, menubar focus mode (menubar.ts), local store (db.ts), sync with the server (sync.ts), secret storage, Claude scorer
src/preload    contextBridge, exposes window.incremental (and window.incrementalPanel to the menubar panel)
src/shared     data model, row codec and SQLite row store shared with the server, local scorer, index math
server         self-hosted sync server, REST API and MCP endpoint
src/renderer   React UI; daylight/ is the sky (WebGL backdrop + theme), bits/ holds vendored React Bits components
```
