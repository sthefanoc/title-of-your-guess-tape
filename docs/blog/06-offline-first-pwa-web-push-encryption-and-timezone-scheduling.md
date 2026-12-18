---
title: "Offline-First PWAs, Web Push Encryption, and Timezone-Aware Scheduling"
series: "Building Title of Your Guess Tape"
part: 6
date: "2026-12-18"
pr_branch: "feat/pwa-install-and-9am-web-push"
tags: [PWA, Service Workers, Web Push, Web Crypto, Cloudflare Workers, TypeScript]
reading_time: "13 minutes"
summary: "How to reopen a case offline, encrypt a briefing for one browser and find nine in the morning without changing the puzzle calendar."
---

# Offline-First PWAs, Web Push Encryption, and Timezone-Aware Scheduling

At nine on New Year's morning in Kiritimati, our game is still serving the December 31 case. A detective who finished it over breakfast yesterday might have a new puzzle. A detective who finished it an hour ago certainly doesn't.

That little ambiguity changed the notification. We can say that the case is ready. We can't say it's unsolved. Determining that on the server would mean exporting a piece of game history for the sake of one adjective.

There's another catch. A phone might receive the briefing, lose connectivity in a lift and open the game on a train. What exactly did we promise to have on that phone?

## The cassette on the Home Screen

[Part 5](05-privacy-first-monetization-url-hardening-and-open-graph.md) gave the game a social card. A 1200 × 630 illustration has room for a folder, paper and lettering. A launcher has room for two reels.

```json
{
  "id": "/", "scope": "/", "start_url": "/",
  "name": "Title of Your Guess Tape", "short_name": "Guess Tape",
  "display": "standalone",
  "icons": [
    {"src":"/icon512.png","sizes":"512x512","type":"image/png","purpose":"any"},
    {"src":"/mask512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}
  ]
}
```

The [manifest](https://www.w3.org/TR/appmanifest/) gives the installation a stable identity even as asset URLs change. Root launch also avoids baking a case date into the shortcut. The browser still makes the installation decision.

The drawing function works in a coordinate system centered on the cassette. Its bounding rectangle extends 42 units horizontally and 30 vertically. Even a sharp corner would be only √(42² + 30²) ≈ 51.61 units from the center. On the 132-unit maskable canvas the safe radius is 0.4 × 132 = 52.8 units. Navy fills the rest. The standard canvas is 100 units wide, so the same cassette occupies 84% of its width.

<details><summary>Why test the PNG after doing the geometry?</summary>

The proof describes continuous coordinates. A pixel can straddle an edge. The generator samples a four-by-four grid in each pixel, averages channels and writes an unfiltered RGBA scanline. Node's zlib compresses the rows. The generator wraps them in PNG chunks with big-endian lengths and CRC-32 checksums.

The tests decompress our single IDAT chunk and measure the outermost non-navy pixel center at both sizes. They also check opacity. A launcher background should survive a circular crop. A monochrome Android status badge needs transparent holes between the reels. The badge and the 180-pixel Apple touch icon therefore have different alpha requirements.

</details>

| Surface | Installation | Morning briefing |
| --- | --- | --- |
| Chromium with a deferred event | Invoke once on a button press | Check PushManager separately |
| iPhone and iPad | Share → Add to Home Screen | Open the installed web app on 16.4+ |
| Desktop Safari | Add to Dock where available | Check capabilities in the active context |
| Firefox or another browser without an event | Use available browser actions or a bookmark | A working Push API can still exist |

[WebKit's Home Screen explanation](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) makes the launch context matter. Desktop-style iPad identifiers can include Macintosh. Multiple touch points help us choose instructions. Standalone display mode and the Apple standalone flag tell us when to retire them.

```mermaid
flowchart LR
  A["Visit /"] --> B["Play immediately"]
  A --> C["Open preferences"]
  C --> D{"Deferred event?"}
  D -->|Yes| E["Install game button"]
  E --> F["Consume prompt once"]
  D -->|No| G["Platform instructions"]
  F --> H["Installed or dismissed"]
  G --> I["Standalone launch"]
```

The [deferred event](https://developer.mozilla.org/en-US/docs/Web/API/BeforeInstallPromptEvent) may never arrive. We clear it before awaiting the prompt. Dismissal leaves a useful menu hint. Neither branch asks for notification permission.

## What survives the train journey?

[Part 1](01-curating-and-packing-brooklyn-nine-nine-transcripts.md) packed three coordinates into an integer. The real cost of that compression shows up when we cache the data. Insert a line near the start of an episode and every later coordinate can remain in bounds while pointing at the wrong speaker.

We make the build identify compatible bytes. Vite finishes writing dist/ before a small Node script enumerates dist/assets, hashes the root HTML, schedule, artwork and eight transcript files, then emits /sw.js. The worker version covers the script and its inventory. A data correction alone changes the worker.

| Request | Strategy | Failure behavior |
| --- | --- | --- |
| Root navigation | Cache the exact build during install | A failed upgrade leaves the active version in charge |
| Hashed JS and CSS | Discover after Vite writes them | A missing dependency fails installation |
| Manifest and icons | Same version as the shell | Refresh on activation of a new build |
| Puzzle schedule | Pin its digest alongside the shell | Never blend a newer schedule into the running app |
| Season JSON | Fetch on demand and verify SHA-256 | Retry if unavailable or incompatible |
| API, Ko-fi, other origins and writes | Bypass the handler | Ordinary network behavior |

```js
const response = await fetch(path, { credentials: 'omit', cache: 'no-store', redirect: 'error' });
```

Only known paths qualify. Query variants, authorization headers and range requests bypass caching. A successful HTML fallback at a JSON path still fails the digest check. This guards against accidental version mixing. A compromised publisher could replace the digest and script together.

```mermaid
flowchart TD
  A["Install new version"] --> B["Verify shell and schedule"]
  B --> C["Wait for old windows to close"]
  C --> D["Remove obsolete game caches and claim clients"]
  D --> E["Request season N"]
  E --> F{"Already cached?"}
  F -->|Yes| G["Resolve packed coordinates"]
  F -->|No| H["Fetch and verify bytes"]
  H -->|Match| G
  H -->|Offline or changed| I["Keep progress and offer retry"]
```

The first visit is a race. React can fetch today's transcript before the service worker controls the window. The loader registers a one-shot controllerchange listener for that season. This can cost a second fetch, but keeps all 70,052 dialogue lines out of the installation dependency list. Episode and character metadata still travel in the app bundle.

> [!TIP]
> Test with a fresh profile. Reloading twice before going offline can hide a broken first visit.

If Cache Storage fills up during a season download, we can still hand the verified response to the caller. An incomplete shell fails installation. A new deployment can invalidate even previously downloaded seasons. That's a conservative cost of versioning the whole set. The browser checks the worker independently of the cached root. We leave out skipWaiting so a draft bonus answer survives an update in another tab.

At UTC midnight the existing date logic runs. Tomorrow's case can work offline if it uses yesterday's season. An uncached season leads to Retry Case Retrieval. Failed promises leave the in-memory map, so the button can actually make a new request. [Part 4's archive](04-time-zone-safe-archives-and-out-of-order-streak-recomputation.md) and its chronological streak calculations still operate on local records.

## Three different meanings of enabled

Permission belongs to the browser. A subscription belongs to a service worker registration. A deliverable address needs a matching server record. Clearing any one of these can leave the other two intact.

```tsx
<button className={button} disabled={busy} onClick={() => enable(true)}>
  Enable background briefing
</button>
```

The button lives in [Part 2's native dialog](02-designing-the-99th-precinct-game-engine-and-accessible-dialogs.md). A heading under the dialog title introduces the briefing. The description explains timing, data and removal before the click. A status region reports the asynchronous result. Keeping the permission call in the interaction path matters on platforms that require user activation.

```mermaid
sequenceDiagram
  participant D as Detective
  participant B as Browser
  participant W as Worker
  participant K as KV
  B->>W: GET /api/push/config
  W-->>B: Verified public signing key
  D->>B: Enable background briefing
  B->>B: Request permission and subscribe
  B->>W: POST endpoint, recipient keys and zone
  W->>K: Read by endpoint digest
  W->>K: Write only on change
  W-->>B: Confirm active state
  D->>B: Disable
  B->>W: DELETE with subscription credentials
  B->>B: Unsubscribe locally
```

We reconcile on return and reconnect because subscription-change events vary across browsers. A different application server key requires an explicit disable and reenable. A denied permission requires browser settings. When removal fails remotely, local unsubscribe can still invalidate the provider address.

Local mode keeps a separate opt-in and last attempted date. One timer aims for the next nine. Focus and visibility changes recompute the window after sleep. Closing the browser removes the timer. A suspended tab can miss the entire window.

> [!IMPORTANT]
> A browser can grant permission without giving the application any way to wake itself tomorrow.

## An address that makes the server send a request

The notification endpoint comes from a client. That makes it a server-side request forgery boundary. The Worker checks it on intake and again before sending. We deliberately support a narrow subset of the [Push API](https://w3c.github.io/push-api/) ecosystem.

| Input | Decision |
| --- | --- |
| Endpoint | Canonical HTTPS URL, exact FCM, Mozilla AutoPush or Apple Web Push host |
| User information, port overrides, misleading suffixes, fragments | Reject |
| Opaque path and query | Preserve without decoding and rebuilding |
| Redirect | Use manual handling and never forward authorization |
| Recipient point | Canonical base64url, 65 bytes, uncompressed prefix and P-256 import |
| Authentication secret | Canonical base64url and exactly 16 bytes |
| Mutation | Same origin, JSON, bounded stream and matching stored recipient credentials |

A test with an allowed hostname on port 444 exposed a subtle bug. URL.hostname drops the port. Checking URL.port independently closed the gap. A new legitimate provider also fails closed until we review it.

A SHA-256 digest keeps the raw address out of KV key listings. Possession of the subscription's auth secret and matching public key authorizes subsequent changes. The digest alone grants nothing. Origin validation helps with cross-site browser requests. Scripts outside a browser can set their own Origin header. New subscriptions still need operational rate limits.

## Two P-256 key pairs on the sender

The application server identifies itself to the provider with a long-lived ECDSA key. It establishes a different ECDH secret for every message. A browser holds the receiving private key. The provider can route a request without needing the plaintext.

```mermaid
sequenceDiagram
  participant W as Scheduled Worker
  participant P as Browser push service
  participant S as Service worker
  W->>W: Generate ephemeral P-256 pair and salt
  W->>W: Derive key and nonce, seal one record
  W->>P: POST ciphertext and VAPID proof
  P-->>W: HTTP acceptance or error
  P->>S: Browser decrypts and dispatches push
  S->>S: Show fixed briefing
```

[RFC 8291](https://datatracker.ietf.org/doc/html/rfc8291) mixes the shared secret with the subscription authentication secret before deriving content keys. HKDF below means extract followed by expand using SHA-256. The arguments are input keying material, salt, context and output bytes.

```text
Z    = ECDH(sender_private, receiver_public)
info = "WebPush: info" || 00 || receiver_public || sender_public
IKM  = HKDF(Z, auth, info, 32)
CEK  = HKDF(IKM, salt, "Content-Encoding: aes128gcm" || 00, 16)
IV   = HKDF(IKM, salt, "Content-Encoding: nonce" || 00, 12)
```

The zeroes are individual bytes. Reversing the public keys would still give us plausible random-looking output. The receiving browser would derive a different key.

```ts
const pair = await subtle.generateKey(exchange, true, ['deriveBits']);
const local = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: remote }, pair.privateKey, 256));
const info = new Uint8Array([...utf('WebPush: info\0'), ...decode(keys.p256dh), ...local]);
const ikm = await derive(shared, decode(keys.auth, 16), info, 32);
```

<details><summary>Counting bytes in an RFC 8188 record</summary>

[Encrypted Content-Encoding](https://datatracker.ietf.org/doc/html/rfc8188) starts with 16 random salt bytes, a four-byte unsigned big-endian record size, a one-byte key identifier length and the identifier itself. Here the size is 4096 (00 00 10 00 in hexadecimal), the length is 65 and the identifier is the ephemeral uncompressed public point.

The header consumes 86 bytes. The single record starts at sequence zero, so XOR with the sequence number leaves the derived nonce unchanged. We append 0x02 to the UTF-8 plaintext before encryption to mark the final record. AES-GCM adds a 16-byte authentication tag. With no extra padding, a conservative 4096-byte body leaves 4096 − 86 − 1 − 16 = 3993 bytes. JavaScript string length would miscount emoji.

</details>

For [VAPID](https://datatracker.ietf.org/doc/html/rfc8292), we import an unpadded base64url PKCS#8 signing key and verify a probe signature against the configured public point. The browser gets only the point. The JWT audience is the validated provider origin, excluding the subscription path. A contact URI identifies the operator. Expiration is an hour from signing. Web Crypto returns the ES256 signature as fixed-width r followed by s.

```ts
const sig = await subtle.sign(algorithm, key, utf(token));
return 'vapid t=' + token + '.' + encode(new Uint8Array(sig)) + ', k=' + k;
```

One scheduled run can reuse that proof for recipients at the same origin. It must generate fresh encryption material for each recipient.

> [!WARNING]
> Protect .dev.vars and never prefix a signing secret with VITE_. A public bundle can outlive a key rotation in someone's offline cache.

## Finding nine without storing an offset

[Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) run on UTC. A quarter-hour tick gives Kathmandu the same two chances as London. We format the actual execution instant with Intl.DateTimeFormat and the saved IANA zone. A delayed run at 10 AM must see 10 AM.

```ts
return { date: [year, month, day].join('-'), due: hour === '09' && Number(minute) < 30 };
```

| UTC instant | Zone | Local 09:00 date |
| --- | --- | --- |
| 2025-12-31 19:00 | Pacific/Kiritimati | Jan 1 |
| 2026-01-01 03:15 | Asia/Kathmandu | Jan 1 |
| 2026-01-01 12:00 | America/Sao_Paulo | Jan 1 |
| 2026-03-08 13:00 | America/New_York | Mar 8 |
| 2026-04-04 22:30 | Australia/Lord_Howe | Apr 5 |
| 2026-10-03 22:00 | Australia/Lord_Howe | Oct 4 |

Lord Howe changes by half an hour. Storing January's offset until the next visit could move the delivery completely outside the window. Saving a zone lets the runtime apply its time-zone database. Travel still requires the browser to report a new zone. Crossing the date line can skip a day or revisit one.

```json
{
  "main": "worker/index.ts",
  "assets": {"directory":"./dist","binding":"ASSETS","run_worker_first":["/api/*"]},
  "triggers": {"crons":["*/15 * * * *"]}
}
```

[Asset routing](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/) lets ordinary asset hits bypass application code. The API always reaches the Worker. There is no catch-all HTML route hiding failed configuration.

```mermaid
flowchart TD
  A["Quarter-hour tick"] --> B["Page through subscription metadata"]
  B --> C{"Local time in window?"}
  C -->|Yes| D["Read and validate current record"]
  D --> E{"Receipt or active backoff?"}
  E -->|No| F["Encrypt and send in groups of three"]
  F --> G["Record result or remove expired endpoint"]
  C -->|No| H["Skip"]
  E -->|Yes| H
```

List metadata duplicates only the zone. We evaluate each distinct zone once during filtering, then recheck due records before delivery. An empty page can still carry a cursor. The scheduler awaits the whole bounded job. Six pages per tick give a maximum of 6 × 96 = 576 daily list calls. One daily receipt for each of 500 active subscriptions would use half the [free daily write allowance](https://developers.cloudflare.com/kv/platform/pricing/) before registration and retry costs.

These calculations give a request budget. Throughput still needs measurement. Forty candidates per execution, three concurrent requests and eight-second timeouts bound fan-out. Dense zones can starve later keys. The [CPU budget](https://developers.cloudflare.com/workers/platform/limits/) can run out much earlier. A larger deployment needs a measured workload and partitioned scheduling.

| Provider result | Action |
| --- | --- |
| 2xx | Mark the local date attempted |
| 404 or 410 | Recheck the stored record and remove the expired address |
| 400 or 413 | Retain the subscription and investigate framing or size |
| 401 or 403 | Check signing configuration and audience |
| 3xx | Stop at the original provider |
| 429 or 5xx | Honor Retry-After and allow a later eligible tick |
| Network error or timeout | Isolate the failure and allow the next eligible tick |

A 900-second TTL limits queued messages. Topic and notification tag help collapse repeats. A separate receipt lets a send finish without writing a deleted subscription back into existence. [KV propagation](https://developers.cloudflare.com/kv/reference/how-kv-works/) can still hide a recent write. Two simultaneous jobs can both pass the receipt check. A provider might accept a request just before our timeout. We cannot infer exactly-once delivery from these observations.

> [!NOTE]
> The aggregate HTTP counts measure provider responses. They cannot tell us whether a phone displayed an alert or a player opened it.

## The last click

```mermaid
flowchart LR
  A["Notification click"] --> B["Close alert"]
  B --> C{"Root window open?"}
  C -->|Yes| D["Focus and preserve the draft"]
  C -->|No| E["Open / and resolve today in UTC"]
```

The service worker keeps both events alive with waitUntil. The encrypted message acts as a signal. Copy, artwork and destination are fixed locally, even with a malformed payload. Focusing an archive window leaves Jump to Today available. Navigating it automatically could erase the unfinished character guess that [Part 3](03-ranked-character-combobox-dual-streaks-and-unicode-sharing.md) took such care to preserve.

Our strongest protocol tests use two independent checks. Appendix A supplies known input and expected content key bytes. Node's ECDH, hkdfSync and GCM decipher then open a randomly generated message from the Web Crypto sender.

```ts
expect(open(keys.auth)).toBe('Olá 📼\x02');
expect(() => open(encode(new Uint8Array(16)))).toThrow();
b[86] = b[86]! ^ 1;
expect(() => open(keys.auth)).toThrow();
```

Mocked provider responses test retries without sending a message. A local Wrangler run exercises binding lookup and synthetic subscription deletion. A fresh Chrome profile verifies the case survives losing the network. None substitutes for a consented device test on a deployed origin.

Six articles ago the problem was finding six transcript lines worth showing. The same decision shapes the last feature. Fetch the season containing those lines. Keep guesses with the person who made them. Let the server know enough to send a reminder and leave the answer out of it. If the player never installs anything or enables a briefing, the entire game is still there.
