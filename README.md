# Collide OS

A daily operating system for working across several projects. Desktop app for macOS.

## The day

1. **Center.** One project at a time: logo, name, thesis. Read what you wrote last time (you can't skip it). Decide whether you're working on it today. If you are, rate urgency and difficulty. Write at least 100 words.
2. **Plan.** For each project you're working on, hardest first, write today's action items and give each one a difficulty. Carried-over items sit in a pool you can pull from. Nothing gets added automatically.
3. **Brief.** Where your effort is going (by difficulty points), and how heavy today is compared with your recent average.
4. **Today.** Check things off.
5. **Review.** Reread the morning, write the night entry, decide what carries over and what gets dropped, and rate each project on Planning, Alignment and Satisfaction.
6. **Reveal.** Claude scores the day from −0.5% (failure) to +1% (perfect). Your index starts at 1.0000 and compounds.

If you open the app after leaving a day unreviewed, it asks whether to review it or let it go.

## Run

```bash
npm install
npm run dev        # Electron app with hot reload
npm run dist       # build a .dmg into release/ (run on a Mac)
npm run web        # renderer only, in a browser at :5199 (localStorage + local scoring)
```

## Scoring

Add an Anthropic API key in **Settings**. It's encrypted with Electron `safeStorage`, which on macOS uses a key held in the Keychain. You can also set `ANTHROPIC_API_KEY` in the environment instead. The default model is `claude-opus-5-5`, and you can change it in Settings. Server-side refusal fallback is enabled.

Without a key, or if the API call fails, the app scores the day locally from completion weighted by difficulty plus your ratings. The reveal says which scorer was used.

## Data

Everything lives in one JSON file, `~/Library/Application Support/Collide OS/collide-os.json`, with one snapshot a day in `backups/`. **Settings → Show in Finder / Export.**

## Layout

```
src/main       Electron main: window, persistence, key storage, Claude scorer
src/preload    contextBridge → window.collide
src/shared     data model, local scorer, index math
src/renderer   React UI; daylight/ is the sky (WebGL backdrop + theme), bits/ holds vendored React Bits components
```
