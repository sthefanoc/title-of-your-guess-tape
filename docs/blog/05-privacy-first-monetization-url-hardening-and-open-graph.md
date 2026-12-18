---
title: "Privacy-First Monetization, URL Hardening, and Open Graph"
series: "Building Title of Your Guess Tape"
part: 5
date: "2026-12-18"
pr_branch: "feat/voluntary-tip-jar-and-social-metadata"
tags: [React, TypeScript, privacy, accessibility, Vite, Open Graph]
reading_time: "7 min"
summary: "Why a coffee link needs two views of a URL, how a cassette fits into a 1200 × 630 card, and what a crawler sees before React starts."
---

# A coffee after the case

A detective misses all three guesses, recognizes the speaker immediately, and opens the Filing Cabinet to try yesterday’s case. At what point should we ask them for money?

We decided to let them make the first move. There’s a coffee link in the footer. Once the case closes, a small Precinct Breakroom slip explains that every case is free. A player can walk straight past both on the way to the archive.

[Part 4](./04-time-zone-safe-archives-and-out-of-order-streak-recomputation.md) gave us a useful constraint. Any completed case can come back onto the screen, in any order, any number of times. A prompt on completion would need rules about when to appear again. A link needs none.

## One result is still pending

An episode loss is a particularly good test. After the third miss, the episode outcome is settled, yet the player still has a shot at the speaker. A condition like `if (episodeOutcome)` can put a support request right in the middle of that decision.

```mermaid
flowchart LR
  A["Episode guesses"] -->|"Solved or out of tries"| B["Character bonus"]
  B -->|"Speaker submitted"| C["Completed dossier"]
  D["Reopen a completed date"] --> C
  C --> E["Results, streaks and sharing"]
  E --> F["Precinct Breakroom (optional)"]
```

We put the slip at the end of `EpisodeDossier`. The parent already decides when a puzzle is loaded and which phase to render. That gives the card the same lifetime as the unmasked transcript. Loading, retrying a failed fetch and remounting halfway through the bonus round all follow the existing rules.

Both placements use the same `SupportLink`. The visible text names Ko-fi and says “optional.” The icons are decorative. A screen reader gets one more detail.

```tsx
<span>Buy the squad a coffee on Ko-fi (optional)</span>
<ExternalLink size={14} aria-hidden="true" />
<span className="sr-only">Opens in a new tab</span>
```

The anchor keeps native link actions, including copying the destination and opening a background tab. The focus outline is navy against the light paper. A minimum height of 2.75rem gives a 44px target at the default root size, rising to 48px for coarse pointers.

## Who hears about an unopened link?

An embedded checkout can be convenient for someone ready to pay. Most visitors are here to read a few lines. Loading a widget for everyone can disclose a visit to a payment provider even when nobody buys coffee.

| Decision | Ordinary external anchor | Embedded checkout |
| --- | --- | --- |
| Before activation | Local HTML and icons | May request scripts, frames and fonts |
| Execution | Browser handles navigation | Script can run in the page or a separate frame |
| Layout | Space reserved by the link | Late sizing can move nearby controls |
| Payment | Separate provider page | May keep the player in context |

A cross-origin iframe isolates its document from ours under normal browser rules. A third-party script included directly in our page gets page privileges, including access to the same origin’s storage. Our saved cases and streaks have no role in a donation.

We use `target="_blank"` with `rel="noopener noreferrer"`. The destination gets no opener reference or HTTP referrer from this navigation. The app sends no click event, adds no tracking parameters and makes no request to Ko-fi during play.

> [!NOTE]
> Following the link still contacts Ko-fi. The provider can see the incoming connection and apply its own policies. Referrer suppression doesn’t make a payment anonymous.

<details><summary>How much work does an eager widget add?</summary>

Suppose a widget transfers $B$ compressed bytes on a cold visit. Across $N$ cold visits its transfer is $NB$. Loading the same payload only for a fraction $p$ of visitors would save $(1-p)NB$ bytes under those assumptions. A separate checkout page has its own costs, so this formula describes the hypothetical widget alone.

Timing matters too. An early download can compete with the resources needed for Largest Contentful Paint. A script executing during a guess can delay Interaction to Next Paint. A frame expanding above the form can contribute to Cumulative Layout Shift. To investigate, compare cold network traces, record a guess while loading, and inspect layout shift sources. Bundle size alone cannot establish any of those effects.

</details>

## Two views of one URL

We wanted to change creators without editing two components. Vite makes `VITE_TIP_JAR_URL` available through `import.meta.env`. A production build can inline that value into JavaScript. Changing a server variable after the build won’t rewrite an already delivered bundle.

> [!WARNING]
> Treat every client-side Vite value as public. Never put a payment credential or private API token in this setting.

The default is `https://ko-fi.com/sthefanoc`. A deployment can supply one creator path. The interesting part of `src/lib/tipJar.ts` is the last comparison.

```ts
const url = new URL(value);
// Compare the original spelling too. URL silently removes dot segments,
// empty credentials, default ports and some control characters.
if (
  url.origin === 'https://ko-fi.com' &&
  /^\/[a-zA-Z0-9][a-zA-Z0-9_-]*\/?$/.test(url.pathname) &&
  value === url.origin + url.pathname
) {
  return value.replace(/\/$/, '');
}
```

Try parsing `https://ko-fi.com/alice/../bob`. The browser returns `/bob` as the pathname. It also understands percent-encoded dot segments. A validator looking only at the parsed path could accept a configuration that visibly names two people.

The parser answers where the browser would go. Reconstructing the permitted spelling and comparing it with the input answers whether the operator supplied exactly that address. The two checks catch different mistakes.

| Input | What can slip through a weaker check | Decision |
| --- | --- | --- |
| `https://ko-fi.com/squad/` | Duplicate trailing-slash spellings | Return `https://ko-fi.com/squad` |
| `javascript:alert(1)`, `data:text/plain,x` | Both parse as URLs | Default |
| `//ko-fi.com/a` | A base URL could supply the scheme | Default |
| `https://ko-fi.com.evil.test/a` | Trusted-looking prefix | Default |
| `https://ko-fi.com@evil.test/a` | Trusted name is the username | Default |
| `https://user:pass@ko-fi.com/a` | Origin omits credentials | Default |
| `https://ko-fi.com:443/a` | Default port disappears | Default |
| `https://ko-fi.com/a?next=https://evil.test` | Path alone looks fine | Default |
| `https://ko-fi.com/a#pay` | Fragment can influence destination scripts | Default |
| `https://ko-fi.com/a%2Fb` | Another decoder could introduce a separator | Default |
| `https://ko-fi.com/%2e%2e/b` | Path normalizes to `/b` | Default |

<details><summary>Why reject a harmless uppercase hostname?</summary>

Exact reconstruction also rejects uppercase hostnames, pasted whitespace and an empty query delimiter. We accept that inconvenience for a rarely edited deployment setting. A public form for arbitrary links would need a different policy and visible validation feedback.

The handle grammar is a local allowlist. It cannot tell whether a name exists, belongs to the intended creator, is reserved by the platform or will later redirect. Confirm the recipient when configuring a release. A preflight lookup from every player’s device would undermine the privacy goal.

</details>

## The second visitor never plays

A player shares a result. A messaging service fetches the URL to build a preview. It may read only the initial HTML and cache the result across several days. A React effect that updates the title after fetching a season bundle might never run for that visitor.

```mermaid
sequenceDiagram
  participant C as Preview crawler
  participant S as Static host
  participant P as Player
  C->>S: "GET /"
  S-->>C: "HTML with canonical, Open Graph and Twitter tags"
  C->>S: "GET /case-file.png"
  S-->>C: "1200 × 630 PNG"
  P->>S: "GET /"
  S-->>P: "Same HTML, then the browser loads the game"
```

The player’s share text can tell a story about a particular attempt. The preview describes the game once, without a quote, a date or a score. We put the tags directly in `index.html`.

```html
<meta property="og:image" content="https://title-of-your-guess-tape.sthefano-ecd.workers.dev/case-file.png" />
<meta property="og:image:type" content="image/png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
```

Absolute HTTPS addresses let a crawler fetch the image independently. The canonical link and `og:url` identify the same root. The Twitter image repeats the Open Graph address. That repetition is a maintenance cost we can test. A domain move must also update the fallback in `share.ts`, while a browser continues to share its current origin.

## Fitting a cassette into a thumbnail

The original drawing lives in `public/case-file.svg`. A repeating paper rule keeps the texture independent of the foreground. We define one reel and place it twice.

```svg
<use href="#reel" x="92" y="112"/>
<use href="#reel" x="268" y="112"/>
```

![Ruled precinct folder with a yellow evidence cassette beside the game title](../../public/case-file.png)

A 1200 × 630 canvas has an aspect ratio of about 1.905. At 300 pixels wide the 90-unit title becomes roughly 22.5 pixels, and the 32-unit subtitle falls to eight. The title needs to carry the design on its own. We split it across two lines and reduced the initial 100-unit type after seeing how close the last letter came to the tape.

The main lettering starts more than 100 pixels from the left edge. The folder tab can tolerate trimming. A square crop can still cut through the composition, so the text metadata and image description matter.

> [!TIP]
> Inspect the raster at full size and at feed width. A browser rendering an SVG can substitute a font. Exporting once to PNG fixes those glyphs in place and avoids requiring SVG support from preview services.

## Testing what actually ships

Vitest exercises the parser without rewriting Vite’s environment. React Testing Library checks link names, destinations and navigation attributes while playing through both outcomes. The archive test starts on January 2, steps back to January 1 and exhausts the episode guesses before submitting the bonus.

The final check reads files from disk. We parse HTML with `DOMParser`, inspect the tags without running the app, check the PNG signature and read the big-endian width and height from the IHDR data at offsets 16 and 20.

```sh
pnpm build
CHECK_DIST=1 pnpm test src/metadata.test.ts
pnpm dlx wrangler@4.176.0 deploy --dry-run
```

A deployment attempt exposed one more assumption. The build log went straight from cloning to Wrangler, which couldn’t locate static files. A local `dist/` survives between runs and is ignored by Git. A fresh checkout has no such directory.

We gave Wrangler a [custom build command](https://developers.cloudflare.com/workers/wrangler/custom-builds/) and configured [static assets](https://developers.cloudflare.com/workers/static-assets/get-started/) to use `./dist`. Starting with a clean directory and installing from the frozen lockfile, the dry run built the game and found 17 files.

> [!IMPORTANT]
> Check the selected branch and project root first. A build command only helps if the checkout contains the application and Wrangler configuration. A dry run verifies local packaging. After release, fetch the public image and check that the response is PNG data instead of an HTML fallback.

The two links in this release have different audiences. We want a preview service to find the cassette immediately. We want a payment provider to hear from a player only when that player chooses to visit. The placement of a URL in HTML determines much of that behavior before React ever runs.
