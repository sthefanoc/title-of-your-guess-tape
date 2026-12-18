---
title: "Ranked Character Comboboxes, Dual Streaks, and Unicode SMP Italic Sharing"
series: "Building Title of Your Guess Tape"
part: 3
date: "2026-12-18"
pr_branch: "feat/character-bonus-round-and-dual-streaks"
tags:
  - accessibility
  - wai-aria
  - typescript
  - unicode
  - web-share-api
  - react-19
reading_time: "14 min read"
summary: "How we built an IME-safe WAI-ARIA 1.2 character autocomplete combobox with 5-tier alias ranking, kept speaker identities masked across a two-phase state machine for independent Episode and Character streaks, mapped quotes into Unicode Plane-1 Sans-Serif Italics without hitting the BMP Planck-constant hole, and detected iPadOS desktop-UA devices for native Web Share."
---

# Ranked Character Comboboxes, Dual Streaks, and Unicode SMP Italic Sharing

In [Part 2](./02-designing-the-99th-precinct-game-engine-and-accessible-dialogs.md), we built the 3-attempt episode-guessing loop and reveal-order speaker anonymization (`SPEAKER A`, `SPEAKER B`, `SPEAKER C`). Solving the episode—or exhausting all three attempts—only closes half of a 99th Precinct investigation.

In **Part 3**, we introduce the **"Guess Who Said That Line"** Character Bonus Round, the unmasked **Complete Case Dossier** (*Halloween Heist Champion* vs. *Internal Affairs Incident File*), independent **Episode Streak** and **Character Streak** tracking, and spoiler-free Wordle-style case reports.

Along the way, we tackle four deceptively nuanced engineering problems:

1. **Why Speakers Must Stay Masked After Episode Resolution**: Unmasking transcript speakers the instant Attempt 3 ends would expose `SPEAKER A`'s real name right above the bonus input.
2. **Multi-Tier Alias & Surname Ranking**: A *Brooklyn Nine-Nine* fan might type `"Holt"`, `"Captain Raymond Holt"`, `"Ray Holt"`, or `"Velvet Thunder"`—and typing `"Santiago"` should rank main cast **Amy** above guest appearances by her parents (**Victor** and **Camila Santiago**).
3. **WAI-ARIA 1.2 Combobox Focus, Blur Races, & CJK IME Safety**: Building a searchable combobox that works seamlessly with screen readers, arrow keys, pointer clicks, and Japanese/Chinese/Korean IME composition (including Safari WebKit bug 165004).
4. **Unicode SMP Code-Point Arithmetic & iPadOS Web Share Routing**: Rendering starting quotes in Unicode Mathematical Italics without hitting the infamous `U+1D455` Planck-constant hole, and invoking native OS share sheets on iPads that impersonate desktop Macs.

---

## 1. Two-Phase Masking & Independent Dual Streaks

In a single-phase trivia game, solving or failing the episode immediately reveals the answer. In **Title of Your Guess Tape**, even when a detective misses an obscure Season 6 episode after three tries, they still earn a **bonus recovery shot** at naming who spoke the initial quote (`SPEAKER A`).

To guarantee zero spoilers during that bonus shot, we insert `'bonus_round'` between `'guessing_episode'` and `'completed'`:

```mermaid
stateDiagram-v2
  [*] --> GuessingEpisode : "1/6 lines (Speakers Masked)"

  GuessingEpisode --> GuessingEpisode : "Expand context or wrong guess (< 3 tries)"
  GuessingEpisode --> BonusRound : "Episode solved OR 3rd wrong guess [hasSpeakerAttribution = true]"
  GuessingEpisode --> CompletedSkipped : "Episode ended [hasSpeakerAttribution = false fallback]"

  BonusRound --> BonusRound : "Unrecognized character input (0 penalty, retry)"
  BonusRound --> CompletedBonusWon : "submitCharacterBonusGuess (canonical match)"
  BonusRound --> CompletedBonusLost : "submitCharacterBonusGuess (canonical mismatch)"

  CompletedBonusWon --> [*] : "Unmask all speakers, reveal Dossier & update Dual Streaks"
  CompletedBonusLost --> [*] : "Unmask all speakers, reveal Dossier & update Dual Streaks"
  CompletedSkipped --> [*] : "Unmask known neighbors & preserve Character Streak"
```

Because `shouldMaskSpeakers(state)` evaluates `state.phase !== 'completed'`, every line in `TranscriptMemo.tsx` remains labeled `SPEAKER A`, `SPEAKER B`, `SPEAKER C` throughout `'bonus_round'`. Only when `submitCharacterBonusGuess()` transitions `phase` to `'completed'` do canonical speaker names unmask across the transcript alongside `EpisodeDossier.tsx`.

> [!NOTE]
> Although 100% of our 700 compiled daily puzzles in `public/data/puzzles.json` have verified canonical speakers, `submitEpisodeGuess()` checks `puzzle.hasSpeakerAttribution && puzzle.targetLine.speaker`. If an unattributed fallback line ever appeared, the engine transitions directly to `'completed'` with `bonusOutcome: 'skipped'`, and `recomputeStatsFromHistory()` treats `'skipped'` as neutral—neither incrementing nor breaking the player's active **Character Streak**.

### Decoupled Chronological Streak Trajectories

Persisting a completed `CaseHistoryEntry` per `YYYY-MM-DD` UTC key allows **Episode Streak** and **Character Streak** to evolve independently across consecutive days:

| UTC Date | Episode Outcome | Bonus Outcome | Running Episode Streak | Running Character Streak |
| :--- | :--- | :--- | ---: | ---: |
| `2026-01-01` | Won (`2/3`) | Won (`Holt`) | `1` | `1` |
| `2026-01-02` | **Lost (`X/3`)** | **Won (`Gina`)** | **`0`** (reset) | **`2`** (continues!) |
| `2026-01-03` | Won (`1/3`) | Won (`Terry`) | `1` | `3` |
| `2026-01-05` *(skipped Jan 4)* | Won (`3/3`) | Won (`Jake`) | `1` (gap reset) | `1` (gap reset) |

---

## 2. Five-Tier Character Alias Resolution & Autocomplete Scoring

In *Brooklyn Nine-Nine*, characters are routinely known by first names (`Jake`, `Holt`, `Terry`), surnames (`Peralta`, `Santiago`, `Jeffords`), ranks (`Sergeant Amy Santiago`, `Captain Raymond Holt`), undercover personas (`Larry Sherbert`, `Emily Goldfinch`), and iconic monikers (`Velvet Thunder`, `The Pontiac Bandit`, `The Ebony Falcon`, `Fake Charles`).

In `src/lib/characters.ts`, `searchCharacters(query, limit)` normalizes inputs via NFKD diacritic stripping and evaluates every character entry across five priority tiers, using **corpus `lineCount` across Seasons 1–8** as the secondary tie-breaker:

| Tier | Match Condition | Score | Example Query → Top Result |
| :--- | :--- | ---: | :--- |
| **1** | Exact `canonical` match | `1000` | `"holt"` → **Holt** |
| **2** | Exact `fullName` (`920`) or `alias` (`900`) match | `900–920` | `"velvet thunder"` → **Holt** (`matchedAlias: "Velvet Thunder"`) |
| **3** | Prefix of `canonical` (`820`), `fullName` (`780`), or `alias` (`760`) | `760–820` | `"pont"` → **Doug Judy** (`matchedAlias: "Pontiac Bandit"`) |
| **4** | All query tokens prefix-match word boundaries | `680–720` | `"santiago"` → **Amy** (`1,042` lines) ahead of **Victor** / **Camila** |
| **5** | Substring match inside `canonical`, `fullName`, or `alias` | `500–540` | `"bandit"` → **Doug Judy** |

> [!TIP]
> Using each character's empirical dialogue `lineCount` as the intra-tier tie-breaker solves surname collisions without hardcoding fragile priority weights: typing `"santiago"` matches `Amy Santiago`, `Victor Santiago`, and `Camila Santiago` equally at Tier 4 (`score: 700`), and `Amy` (`1,042` attributed lines) naturally ranks first!

When a query matches via an alias rather than `canonical` or `fullName`, `scoreSingleCandidate()` returns `matchedAlias` (e.g., `"Velvet Thunder"`), allowing `BonusRoundForm.tsx` to display *`Matched alias: “Velvet Thunder”`* directly beneath `Holt — Captain Raymond Holt` so the player knows why that suggestion appeared.

---

## 3. WAI-ARIA 1.2 Editable Combobox & Safari IME Composition Safety

Building an accessible autocomplete widget requires coordinating **DOM focus** and **assistive-technology virtual focus** simultaneously.

In `src/components/BonusRoundForm.tsx`, we implement the WAI-ARIA 1.2 **Editable Combobox with List Autocomplete** pattern:

- **DOM Focus Never Leaves the `<input>`**: Moving real DOM focus onto `<li role="option">` items on `ArrowDown` would prevent the user from continuing to type or backspace. Instead, `<input role="combobox">` retains DOM focus at all times and updates `aria-activedescendant={activeOptionId}`, instructing screen readers to announce the highlighted `<li role="option" aria-selected="true">` while the caret stays live in the text box.
- **Zero-Timer Pointer Selection (`onPointerDown` `preventDefault`)**: A notorious bug in React autocomplete components is closing the listbox in `input.onBlur`, which fires *before* `li.onClick` and unmounts the clicked option before its click handler runs! Developers often paper over this with `setTimeout(() => setIsOpen(false), 150)`. Calling `e.preventDefault()` on the option's `onPointerDown` prevents the browser from blurring `<input>` in the first place, so `onClick` fires deterministically with zero timers.
- **Scoped `Escape` Dismissal**: Pressing `Escape` while the suggestion popup is open calls both `event.preventDefault()` and `event.stopPropagation()`, collapsing only the listbox rather than propagating up to any parent modal or browser close watcher.

### Guarding `Enter` Against CJK IME Composition (Safari WebKit Bug 165004)

When a user types with an Input Method Editor (IME) and presses `Enter` to confirm a candidate composition, a naive `if (event.key === 'Enter')` handler intercepts that keystroke and prematurely selects the first combobox item.

> [!WARNING]
> Checking `event.nativeEvent.isComposing` alone works in Chrome and Firefox, but in Safari/WebKit (bug 165004), `compositionend` can fire *before* the confirming `Enter` `keydown`, resetting `isComposing` to `false` too early! Pairing `isComposing` with `keyCode === 229` (`VK_PROCESSKEY`) catches IME confirmation keystrokes reliably across all engines:

```tsx
const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) {
    return;
  }
  // ... ArrowDown, ArrowUp, Escape, Enter handling
};
```

---

## 4. Unicode `0x1D608` Code-Point Math & iPadOS Web Share Routing

### Avoiding the BMP Planck-Constant Hole in Unicode Mathematical Italics

Plain-text share snippets pasted into iMessage, WhatsApp, Discord, Bluesky, or X cannot use HTML `<em>` or Markdown `*italics*`. To give the starting quote distinct typographic emphasis inside a plain UTF-8 string, `toUnicodeSansSerifItalic()` maps ASCII letters into the Supplementary Multilingual Plane (SMP, Plane 1) **Mathematical Alphanumeric Symbols** block:

$$
\text{italic}(c) =
\begin{cases}
\text{U+1D608} + (c - 65) & \text{if } 65 \le c \le 90 \quad (\text{'A'}..\text{'Z'}) \\
\text{U+1D622} + (c - 97) & \text{if } 97 \le c \le 122 \quad (\text{'a'}..\text{'z'}) \\
c & \text{otherwise}
\end{cases}
$$

```ts
const SANS_ITALIC_UPPER_A = 0x1d608; // '𝘈'
const SANS_ITALIC_LOWER_A = 0x1d622; // '𝘢'

export function toUnicodeSansSerifItalic(text: string): string {
  let result = '';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (code >= 65 && code <= 90) {
      result += String.fromCodePoint(SANS_ITALIC_UPPER_A + (code - 65));
    } else if (code >= 97 && code <= 122) {
      result += String.fromCodePoint(SANS_ITALIC_LOWER_A + (code - 97));
    } else {
      result += ch;
    }
  }
  return result;
}
```

<details>
<summary><strong>Deep Dive: Why Mathematical Serif Italic (0x1D434) Corrupts Every Lowercase "h"</strong></summary>

A classic Unicode bug occurs when developers implement linear offset math against **Mathematical Italic** (`U+1D434..U+1D467`, Serif) instead of **Mathematical Sans-Serif Italic** (`U+1D608..U+1D63B`).

When the Unicode Consortium encoded Plane 1 Mathematical Alphanumeric Symbols in Unicode 3.1, they left code point **`U+1D455` (`0x1D44E + 7`, where lowercase `'h'` belongs!) unassigned `<reserved>`**, because *Planck's constant* (`ℎ`) had already been encoded years earlier in the Basic Multilingual Plane at `U+210E`! Any naive loop computing `0x1D44E + (code - 97)` emits an unassigned code point for every `'h'`, rendering `` or an empty tofu box in `"𝘵𝘩𝘪𝘴"`.

By contrast, **Mathematical Sans-Serif Italic** (`U+1D608..U+1D63B`) had no pre-existing BMP glyph collisions, so all 52 uppercase and lowercase slots—including `'𝘩'` at `U+1D629`—are 100% contiguous! Notice also that because Plane 1 code points exceed `0xFFFF`, we iterate by code point (`for (const ch of text)`) and construct UTF-16 surrogate pairs via `String.fromCodePoint()`, never `String.fromCharCode()`.

</details>

### Routing Between Mobile/iPadOS Web Share and Desktop Clipboard

Even when desktop Safari or Windows Edge exposes `navigator.share()`, desktop players overwhelmingly prefer one-click `"Case report copied to clipboard!"` over a slow OS share sheet. On phones and tablets, however, the native OS share sheet (`navigator.share({ text })`) lets players send their case report straight to Messages, WhatsApp, or Signal.

```mermaid
flowchart TD
  Click["Click 'Share Case Report'"] --> CheckTouch{"Mobile UA OR (MacIntel + maxTouchPoints > 1)?"}
  CheckTouch -- "Yes & navigator.share supported" --> WebShare["await navigator.share({ text })"]
  CheckTouch -- "No (Desktop)" --> AsyncClip["await navigator.clipboard.writeText(text)"]

  WebShare -- "Resolved" --> AnnounceShared["Announce 'Case report shared!'"]
  WebShare -- "AbortError (User dismissed sheet)" --> NoOp["Respect dismissal (do NOT clobber clipboard)"]
  WebShare -- "Other Error" --> AsyncClip

  AsyncClip -- "Resolved" --> AnnounceCopied["Announce 'Case report copied to clipboard!'"]
  AsyncClip -- "Rejected / Missing" --> LegacyExec["legacyExecCommandCopy() + restore focus"]
  LegacyExec --> AnnounceResult["Announce success or failure in external role='status'"]
```

Two subtle platform details make this routing seamless:

1. **iPadOS Desktop-Class UA Detection**: Starting in iPadOS 13, Safari on iPad sends the exact same `User-Agent` string as macOS (`Macintosh; Intel Mac OS X 10_15_7`) so websites serve desktop layouts. Checking `(/Macintosh/i.test(ua) || nav.platform === 'MacIntel') && (nav.maxTouchPoints ?? 0) > 1` reliably distinguishes a multi-touch iPad from a non-touch MacBook (`maxTouchPoints === 0`).
2. **Screen-Reader Copy Announcements**: Per WAI-ARIA button semantics, children inside a `<button>` are treated as presentational, and Safari VoiceOver suppresses repeated identical strings sent to the same live region. Placing `<p role="status">` *outside* the button and toggling a trailing no-break space (`\u00A0`) on consecutive identical announcements ensures every click is spoken aloud without ever disabling the button or dropping keyboard focus.

---

## What's Next in Part 4

With the full two-phase daily investigation, ranked character combobox, Complete Case Dossier, dual streaks, and Unicode share reports complete, **Part 4 (`feat/case-archive-and-chronological-streaks`)** will open the **99th Precinct Filing Cabinet**—letting detectives browse and solve every archived case back to `2026-01-01` (`Case #001`) with CSS `content-visibility: auto` virtualization and deterministic out-of-order streak recomputation.
