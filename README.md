# Title of Your Guess Tape

An NYPD 99th Precinct Detective Case File & Evidence Transcript daily guessing game for *Brooklyn Nine-Nine*, inspired by Wordle and modeled after *That's When She Said*.

## Tech Stack

- **Frontend**: React 19, TypeScript (strict), Vite, Tailwind CSS v4, Lucide Icons
- **Testing**: Vitest, React Testing Library, `jsdom`
- **Dataset Pipeline**: Reproducible Node.js transcript & metadata compiler (`scripts/build-dataset.mjs`) covering all 8 seasons (153 episodes) of *Brooklyn Nine-Nine*

## Development Commands

```bash
pnpm install
pnpm data:build   # Compile B99 season bundles, metadata, character catalog, and daily puzzle schedule
pnpm dev          # Start local Vite dev server
pnpm test         # Run Vitest suite
pnpm typecheck    # Run strict TypeScript checks across app and node configs
pnpm build        # Build production static bundle into dist/
```

## Engineering Blog Series

1. [Part 1: Curating and Packing Brooklyn Nine-Nine Transcripts](docs/blog/01-curating-and-packing-brooklyn-nine-nine-transcripts.md)
2. [Part 2: Designing the 99th Precinct Game Engine and Accessible Dialogs](docs/blog/02-designing-the-99th-precinct-game-engine-and-accessible-dialogs.md)
3. [Part 3: Ranked Character Combobox, Dual Streaks, and Unicode Sharing](docs/blog/03-ranked-character-combobox-dual-streaks-and-unicode-sharing.md)
4. [Part 4: Time-Zone-Safe Archives and Out-of-Order Streak Recomputation](docs/blog/04-time-zone-safe-archives-and-out-of-order-streak-recomputation.md)
