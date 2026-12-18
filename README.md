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
6. [Part 6: Offline-First PWAs, Web Push Encryption, and Timezone-Aware Scheduling](docs/blog/06-offline-first-pwa-web-push-encryption-and-timezone-scheduling.md)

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

## Cloudflare Workers deployment

Use the repository root and a branch containing the application. An empty initialization
commit has no package manifest or assets to deploy. For preview builds use the reviewed
integration branch. Promote vetted changes to `production` before releasing from that branch.

Use Node 24 for Wrangler and enable pnpm dependency installation (`pnpm install --frozen-lockfile`).
Leave a separate build command blank when dependencies are installed automatically.
The existing `pnpm dlx wrangler@4.176.0 deploy` command reads `wrangler.jsonc`, runs `pnpm build` and serves
only `dist/`. If automatic installation is disabled, set the build command to
`pnpm install --frozen-lockfile`. Verify without publishing with
`pnpm dlx wrangler@4.176.0 deploy --dry-run`. The Worker name must match `title-of-your-guess-tape`.

## Install and play offline

Open **Detective Preferences** in the footer. On Android or desktop Chromium, choose Install game when offered or use the browser menu. Desktop Safari offers File → Add to Dock on supported systems. Firefox and other browsers may only offer bookmarks. On iPhone or iPad use Safari → Share → Add to Home Screen → Open as Web App (if shown) → Add. Launch from the icon for Web Push on iOS/iPadOS 16.4 or newer.

Load a case online and let service worker installation finish before disconnecting. Reopen the root URL. The game uses the cached schedule and downloaded seasons, including for archive cases. Midnight UTC can select a season you have never opened. Reconnect and choose Retry Case Retrieval. Cache eviction and app upgrades can require another download. Close all game windows to activate a waiting update. Avoid HTML rewriting, injected scripts or edge transformations that would invalidate build hashes.

Morning Briefing is optional. Choose background delivery for approximately 9 AM in your last synchronized device zone, or local only for an open, awake game. Neither mode guarantees arrival. Focus modes, connectivity, system policy, suspension and browser support matter. Reopen after travel. Disable in preferences before switching modes or clearing site data. For denied permission, change the browser's site settings and OS notification settings, then reopen. Clicking a briefing focuses an existing root window without disturbing an archive or draft. Use Jump to Today there. A fresh launch opens today's UTC case.

## Local verification

Use Node 20.19.5 for Vitest/jsdom and Node 24 for Wrangler. Install pnpm through Corepack where available, then run `pnpm install --frozen-lockfile`. Use separate ports for HMR and preview. `pnpm dev` skips registration. `pnpm icons` rebuilds the PNGs. `pnpm build && pnpm preview` tests offline support on localhost without the API. Inspect Application → Service Workers and Cache Storage. Unregister and remove only `guess-tape-shell-*` caches to reset offline state. Clearing all site storage also destroys case history.

For an isolated Worker test, add `"kv_namespaces": [{"binding":"PUSH_SUBSCRIPTIONS"}]` temporarily at the top level of wrangler.jsonc. Use an empty local store and disposable keys.

```sh
pnpm vapid
pnpm dlx wrangler@4.176.0 dev --local --test-scheduled
# In another terminal, with no subscriptions
curl http://localhost:8787/cdn-cgi/handler/scheduled
curl http://localhost:8787/api/push/config
```

The generator exclusively creates ignored .dev.vars with mode 0600. Move any existing file to safe storage first. Replace the example subject. Restore the config after testing. **Local KV does not isolate outbound fetches.** Never run the simulation with real subscriptions. Use the mocked Vitest provider suite for delivery. Run `CHECK_DIST=1 pnpm test src/metadata.test.ts` after building.

## Runtime configuration and release checklist

| Setting | Location and format |
| --- | --- |
| VITE_TIP_JAR_URL | Optional public build input described above |
| VAPID_PUBLIC_KEY | Worker runtime, unpadded base64url of the raw 65-byte P-256 point |
| VAPID_PRIVATE_KEY | Worker secret, unpadded base64url of PKCS#8 DER |
| VAPID_SUBJECT | Worker runtime contact such as mailto:ops@example.org or an HTTPS contact page |
| PUSH_SUBSCRIPTIONS | Dedicated Workers KV binding |
| ASSETS | Wrangler-managed dist/ binding |

No Vite push variables. Missing KV or invalid signing configuration returns 503 for push setup. Static gameplay, installation and supported local reminders still work.

1. Obtain release approval and promote reviewed staging to production. The initialization-only tree cannot build. Use the repository root, pinned Wrangler and dependency setup above.
2. Run `pnpm dlx wrangler@4.176.0 kv namespace create PUSH_SUBSCRIPTIONS`. Add `"kv_namespaces": [{"binding":"PUSH_SUBSCRIPTIONS","id":"<returned namespace ID>"}]` to wrangler.jsonc, using the actual returned ID. Keep preview storage separate.
3. Generate fresh production keys with `pnpm vapid` in a protected checkout. Back them up securely. Set the real contact. Use Wrangler's interactive secret prompts for all three runtime values, including the two public values for operational convenience. Secret writes can publish Worker versions. Perform these steps only during an approved release.

```sh
pnpm dlx wrangler@4.176.0 deploy --dry-run
pnpm dlx wrangler@4.176.0 secret put VAPID_PUBLIC_KEY
pnpm dlx wrangler@4.176.0 secret put VAPID_SUBJECT
pnpm dlx wrangler@4.176.0 secret put VAPID_PRIVATE_KEY
pnpm dlx wrangler@4.176.0 deploy
```

4. Verify worker/index.ts, the ASSETS binding, /api/* Worker-first routing and the UTC `*/15 * * * *` trigger. Check /, /manifest.webmanifest, /sw.js and /api/push/config over HTTPS. A 200 config response requires a successful signing and verification probe. Compare its public key with the saved one. Test a consenting device separately. Check aggregate cron status counts. Avoid logging bodies, endpoints or headers. Configure edge throttling for /api/push/* against automated abuse. Origin checks alone cannot stop scripted clients.
5. To roll back, pause the trigger and restore the previous compatible Worker, assets, bindings and signing configuration together. Keep old keys protected. Rotation requires disabling and reenabling existing subscriptions. The scheduler skips old key records. Review abandoned records manually before retiring storage.

### API, privacy and capacity

GET /api/push/config returns `{key}`. Same-origin POST and DELETE /api/push/subscribe take JSON `{endpoint, keys:{p256dh,auth}, zone}` up to 4096 bytes. POST reconciles and returns `{active:true}`. DELETE returns `{active:false}`. Errors return `{error:status}`. The full key pair of subscription fields acts as a management credential. Keep the auth secret private. Only canonical HTTPS endpoints at fcm.googleapis.com, updates.push.services.mozilla.com and web.push.apple.com are accepted. Recheck vendor documentation before extending the list. Unsupported providers may use local mode.

KV stores a versioned record under a SHA-256 endpoint digest. It contains the address for routing, public recipient key and auth secret for encryption, public signing key for rotation and IANA zone for scheduling. The zone also appears in list metadata. Separate delivery markers normally expire after two days, longer for provider backoff. DELETE removes the subscription. A missing browser credential after clearing data can prevent manual deletion. A changed endpoint may leave the old record until a 404 or 410. Invalid, rotated or unreachable records may persist. Guesses, progress, dossiers, stats and streaks remain on the device.

The 09:00–09:29 local window allows two quarter-hour ticks. A 900-second TTL bounds provider queuing. KV propagation, concurrent runs and timeouts can cause missed or duplicate reminders. Six pages of 500 keys and 40 due candidates per tick are safety caps. Later entries may starve. Three sends run concurrently with eight-second network timeouts. Design for a small cohort. At 96 runs/day, one page costs 96 lists and six cost 576. Free KV currently allows 1,000 lists, 1,000 writes and 100,000 reads per day. Allow for subscription writes and retries alongside daily receipts. Free Worker CPU (10 ms per cron) may bind much earlier than the 50 external subrequest limit. Measure before rollout and move to partitioned queues or coordinated storage before increasing traffic. Check [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/) and [consistency](https://developers.cloudflare.com/kv/reference/how-kv-works/).
