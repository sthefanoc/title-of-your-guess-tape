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
5. [Part 5: Privacy-First Monetization, URL Hardening, and Open Graph](docs/blog/05-privacy-first-monetization-url-hardening-and-open-graph.md)

## Voluntary support and social previews

The footer and completed dossier link to https://ko-fi.com/sthefanoc. To change the creator,
set `VITE_TIP_JAR_URL` in `.env.local` (see `.env.example`) or the deployment build environment.
Restart Vite or rebuild after changes. This value is public. Use the exact lowercase prefix
`https://ko-fi.com/`, an ASCII handle starting with a letter or digit and containing only
letters, digits, underscores or hyphens, and optionally a final slash. Other inputs use the
default. Verify the creator account before deploying. The app loads no donation widget.

Serve `dist/` at the canonical root in `index.html`. Keep the canonical, Open Graph and Twitter
URLs in sync with the fallback in `src/lib/share.ts` when moving domains. Run `CHECK_DIST=1 pnpm test src/metadata.test.ts` after
`pnpm build` to verify the deployed file layout locally.

To refresh the PNG from `public/case-file.svg`, use Chrome with Georgia and Courier New
available. Set `CHROME` to the browser executable and inspect the result for font substitutions.

```sh
"$CHROME" --headless --user-data-dir="$(mktemp -d)" --window-size=1200,630 \
  --force-device-scale-factor=1 --screenshot="$PWD/public/case-file.png" \
  "file://$PWD/public/case-file.svg"
```

## Cloudflare Workers static deployment

Use the repository root and a branch containing the application. An empty initialization
commit has no package manifest or assets to deploy. For preview builds use the reviewed
integration branch. Promote vetted changes to `production` before releasing from that branch.

Use Node 24 for Wrangler and enable pnpm dependency installation (`pnpm install --frozen-lockfile`).
Leave a separate build command blank when dependencies are installed automatically.
The existing `npx wrangler deploy` command reads `wrangler.jsonc`, runs `pnpm build` and serves
only `dist/`. If automatic installation is disabled, set the build command to
`pnpm install --frozen-lockfile`. Verify without publishing with
`pnpm dlx wrangler@4.176.0 deploy --dry-run`. The Worker name must match `title-of-your-guess-tape`.
