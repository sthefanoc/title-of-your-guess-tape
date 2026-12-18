---
title: "Designing the 99th Precinct Game Engine, Reveal-Order Speaker Masking, and Native Top-Layer Dialogs"
series: "Building Title of Your Guess Tape"
part: 2
date: "2026-12-18"
pr_branch: "feat/core-episode-guessing-game"
tags:
  - react-19
  - typescript
  - state-machines
  - accessibility
  - html-dialog
  - css
reading_time: "13 min read"
summary: "How we architected an immutable episode-guessing state machine, prevented mid-game speaker-mask label drift when prepending context lines, built zero-dependency light-dismiss modals on native <dialog closedby='any'>, and eliminated layout shifts across desktop and mobile viewports."
---

# Designing the 99th Precinct Game Engine, Reveal-Order Speaker Masking, and Native Top-Layer Dialogs

In [Part 1](./01-curating-and-packing-brooklyn-nine-nine-transcripts.md), we compiled 70,052 dialogue lines across all 153 episodes of *Brooklyn Nine-Nine* into lazy-loaded per-season bundles and a 7.5 KB integer-packed daily schedule. With the data foundation in place, **Part 2** turns raw JSON pointers into an interactive **NYPD 99th Precinct Detective Case File**.

Beneath an apparently simple daily puzzle UI hide four classic frontend traps:

1. **Prepend Label Drift**: Clicking **+ Add Previous Line** inserts dialogue *above* the starting quote. Naive top-to-bottom speaker indexing silently renames `SPEAKER A` into `SPEAKER B` mid-investigation.
2. **Cross-Season Slot Leaks**: Marking Episode `#14` as green when the player guessed *Season 1, Episode 14 ("The Ebony Falcon")* against *Season 5, Episode 14 ("The Box")* states a falsehood and leaks an unintended numeric constraint.
3. **Modal Accessibility & Scrollbar Reflow**: Hand-rolled React portal modals routinely mishandle focus restoration, break screen-reader `inert` trees, dismiss accidentally on drag-out text selections, and shift the entire page horizontally by mutating `body { overflow: hidden }`.
4. **Throttled Midnight Timers**: Relying solely on `setTimeout()` to detect `00:00 UTC` rollover fails whenever a mobile browser or sleeping laptop suspends background JS timers overnight.

Here is how we engineered clean, zero-dependency solutions for all four.

---

## 1. An Immutable Episode-Guessing State Machine

Every user interaction in `src/lib/gameEngine.ts` is modeled as a pure state transition $(S_t, \text{Action}) \rightarrow S_{t+1}$ over `CaseGameState`, completely decoupled from React hooks and `localStorage`:

```mermaid
stateDiagram-v2
  [*] --> GuessingEpisode : "createInitialGameState(puzzle) [1/6 lines]"

  GuessingEpisode --> GuessingEpisode : "expandTranscriptLine('before' | 'after') [total <= 6]"
  GuessingEpisode --> GuessingEpisode : "submitEpisodeGuess (wrong, attempts < 3)"
  GuessingEpisode --> GuessingEpisode : "Duplicate or invalid guess (rejected, 0 tries spent)"

  GuessingEpisode --> CompletedWon : "submitEpisodeGuess (season & episode match)"
  GuessingEpisode --> CompletedLost : "submitEpisodeGuess (3rd wrong attempt)"

  CompletedWon --> [*] : "Unmask speakers & start UTC countdown"
  CompletedLost --> [*] : "Unmask speakers & reveal target dossier"
```

### State Transition & Validation Matrix

| Action | Precondition | Next `phase` | `episodeOutcome` | Side-Effect / Invariant |
| :--- | :--- | :--- | :--- | :--- |
| `expandTranscriptLine(dir)` | `phase === 'guessing_episode'` and `beforeCount + afterCount < 5` and index in bounds | `'guessing_episode'` | `'pending'` | Increments directional counter and appends `dir` to `revealHistory` |
| `expandTranscriptLine(dir)` | Limit `5` reached or case closed | Unchanged | Unchanged | Returns **identical object reference** (`next === state`) so React skips re-render |
| `submitEpisodeGuess(s, e)` | `(s, e)` already in `attempts` | `'guessing_episode'` | `'pending'` | Returns `{ accepted: false, error }`; routes keyboard focus to Episode `<select>` |
| `submitEpisodeGuess(s, e)` | Valid new guess, mismatch, `attempts.length < 2` | `'guessing_episode'` | `'pending'` | Stamps `revealedCount` (`1..6`), `seasonCorrect`, and `episodeCorrect: false` |
| `submitEpisodeGuess(s, e)` | `s === target.season && e === target.episode` | `'completed'` | `'won'` | Unmasks canonical speakers across transcript |
| `submitEpisodeGuess(s, e)` | 3rd mismatch (`nextAttempts.length === 3`) | `'completed'` | `'lost'` | Unmasks canonical speakers & reveals answer |

> [!IMPORTANT]
> In `submitEpisodeGuess()`, we define `episodeCorrect = seasonCorrect && guess.episode === puzzle.metadata.episode`. In a television series, episode number `14` is a relative offset within a season, not an independent entity: *Season 1, Episode 14 ("The Ebony Falcon")* is not the "Correct Episode" when the target is *Season 5, Episode 14 ("The Box")*. Requiring `seasonCorrect` prevents false affirmative badges while still awarding `🟩 Correct Season` / `🟥 Wrong Episode` whenever the detective narrows down the right season.

Notice also how `shouldMaskSpeakers()` is keyed off `state.phase !== 'completed'` rather than `state.episodeOutcome === 'pending'`. When **Part 3** inserts the `'bonus_round'` phase (`'guessing_episode' → 'bonus_round' → 'completed'`), speakers will automatically remain anonymized throughout the character bonus round without modifying a single line of `TranscriptMemo.tsx`.

---

## 2. Reveal-Order Speaker Anonymization (`SPEAKER A`, `SPEAKER B`, `SPEAKER C`)

During active play, character names must be masked so a line tagged `Holt:` or `Doug Judy:` never gives away the episode—or the upcoming character bonus round. Still, preserving **speaker equivalence** across lines (knowing that lines 1 and 3 were spoken by the *same* person while line 2 was a reply from someone else) is essential detective context.

### Why Visual Top-to-Bottom Numbering Breaks

Suppose the starting quote sits at `lineIndex = 5` (spoken by **Jake**). On initial render:

- Line 5 (`Jake`) → `SPEAKER A`

Now the player clicks **+ Add Previous Line**, revealing `lineIndex = 4` (spoken by **Holt**), which renders *above* line 5 in the transcript list. If we assigned speaker letters by iterating top-to-bottom over the visible slice `[4, 5]`:

- Line 4 (`Holt`) would seize `SPEAKER A`!
- Line 5 (`Jake`) would suddenly mutate from `SPEAKER A` into `SPEAKER B` right in front of the player's eyes!

### Monotonic Assignment via `revealHistory`

To make speaker labels **monotonically invariant** under arbitrary combinations of **+ Add Previous Line** and **+ Add Next Line**, `CaseGameState` persists `revealHistory: ('before' | 'after')[]` alongside `beforeCount` and `afterCount`.

`computeRevealSequenceIndices()` reconstructs the exact chronological order in which transcript indices entered the player's view, always anchored at `targetIndex`:

```ts
export function computeRevealSequenceIndices(
  targetIndex: number,
  beforeCount: number,
  afterCount: number,
  revealHistory: readonly RevealDirection[],
): number[] {
  const sequence: number[] = [targetIndex];
  const seen = new Set<number>([targetIndex]);

  let usedBefore = 0;
  let usedAfter = 0;

  for (const step of revealHistory) {
    if (step === 'before' && usedBefore < beforeCount) {
      usedBefore += 1;
      const idx = targetIndex - usedBefore;
      if (!seen.has(idx)) {
        seen.add(idx);
        sequence.push(idx);
      }
    } else if (step === 'after' && usedAfter < afterCount) {
      usedAfter += 1;
      const idx = targetIndex + usedAfter;
      if (!seen.has(idx)) {
        seen.add(idx);
        sequence.push(idx);
      }
    }
  }
  // ... deterministic backfill if hydrated from legacy/truncated history
  return sequence;
}
```

`getVisibleTranscriptLines()` performs a two-pass projection:

1. **Slot Allocation Pass (Chronological Reveal Order)**: Walk `revealSequence`, assigning slot `0` (`SPEAKER A`), `1` (`SPEAKER B`), `2` (`SPEAKER C`), ... the first time each non-null canonical speaker appears.
2. **Render Pass (Chronological Script Order)**: Walk `[targetIndex - beforeCount .. targetIndex + afterCount]` top-to-bottom, looking up each line's pre-assigned slot.

<details>
<summary><strong>Deep Dive: Handling Unattributed Context Lines Without False Speaker Equivalence</strong></summary>

Although 100% of our 700 daily starting lines carry verified canonical speakers, an expanded neighbor line (`i - 3` or `i + 4`) in a subtitle-sourced episode may occasionally have `speaker: null`.

If `null` were inserted into `speakerToSlot` like a named character, *two different unattributed speakers* in a crowded bullpen scene would both be labeled `SPEAKER C`, falsely implying one person spoke both lines—and consuming a letter slot! Instead, `speaker === null` maps to `speakerSlot: null` and renders as `UNIDENTIFIED`, reserving `SPEAKER A..F` strictly for verified individual identities.

</details>

---

## 3. Native `<dialog>` Top-Layer Modals & `closedby="any"` Fallbacks

Custom `<div>` modal overlays require hundreds of lines of fragile userland plumbing: `createPortal`, tabbable DOM queries for focus trapping, `aria-hidden` / `inert` toggling on sibling roots, `keydown` `Escape` listeners that collide with inner widgets, and manual return-focus bookkeeping.

In `src/components/ModalDialog.tsx`, we delegate all of that to the browser's native `<dialog>` element promoted to the **top layer** via `dialog.showModal()`:

| Capability | Custom `<div role="dialog">` Portal | Native `<dialog>` + `showModal()` + `closedby="any"` |
| :--- | :--- | :--- |
| Stacking Context | Fights `z-index` wars across positioned ancestors | Promoted to browser **Top Layer** above all `z-index` |
| Background Inertness | Manual `inert` / `aria-hidden` tree mutation | Automatic UA document inertness outside modal |
| Focus Trap & Return | ~150+ lines of focusable-selector JS | Native tab containment & automatic return to invoker |
| `Esc` & Mobile Back Gesture | Custom `keydown` listener (breaks Android predictive back) | Native closeWatcher integration (`Esc` + mobile back) |
| Backdrop Light-Dismiss | Manual overlay click wrapper | Declarative `closedby="any"` + 18-line pointer fallback |

> [!WARNING]
> Do **not** add `role="dialog"`, `aria-modal="true"`, or an `Escape` key handler to a `<dialog>` opened with `showModal()`, and never apply `display: flex` directly to `dialog` without scoping to `dialog[open]`—unscoped `display` overrides the user-agent `dialog:not([open]) { display: none }` rule and leaves closed dialogs visible on screen!

### Why Backdrop Light-Dismiss Needs Press-and-Release Geometry

The declarative `closedby="any"` attribute natively closes a modal `<dialog>` on backdrop clicks in Chrome 134+, Edge 134+, and Firefox 141+, but is not yet supported in Safari/WebKit.

A common fallback bug is listening to `click` and checking `if (event.target === dialog) dialog.close()`. That fails in two ways:
1. Any click on the `<dialog>`'s own **padding** has `event.target === dialog` and unexpectedly closes the modal.
2. If a user **presses inside** the modal to highlight text and drags the pointer outside onto the `::backdrop` before releasing `pointerup`, the synthesized `click` fires on `dialog` with outside coordinates and closes the modal mid-selection!

Our feature-detected fallback checks `!('closedBy' in HTMLDialogElement.prototype)` and requires **both `pointerdown` and `pointerup`** to occur outside `dialog.getBoundingClientRect()`:

```ts
let pressedOutside = false;

const handlePointerDown = (event: PointerEvent) => {
  pressedOutside = isPointerOutsideDialog(event, dialog);
};

const handlePointerUp = (event: PointerEvent) => {
  if (pressedOutside && isPointerOutsideDialog(event, dialog)) {
    dialog.close();
  }
  pressedOutside = false;
};
```

<details>
<summary><strong>Deep Dive: Testing PointerEvent Coordinates in Vitest + jsdom</strong></summary>

When writing `ModalDialog.test.tsx`, we encountered a subtle `jsdom` platform gap: `jsdom` does not define `window.PointerEvent` on `globalThis`. Consequently, `@testing-library/dom`'s `fireEvent.pointerDown(dialog, { clientX: 20, clientY: 20 })` falls back to constructing a base `new Event('pointerdown')` rather than a `MouseEvent`, silently discarding `clientX` and `clientY` (`undefined < rect.left === false`)!

Sub-classing `MouseEvent` for `window.PointerEvent` in `src/test/setup.ts` when missing preserves `clientX`, `clientY`, `pointerId`, and `pointerType` faithfully in unit tests without affecting browser runtime code.

</details>

---

## 4. Zero-CLS Tactile CSS & Sleep-Resilient Midnight Rollover

### Preventing Scrollbar & Dynamic Slot Layout Shifts

Three CSS/layout choices keep Cumulative Layout Shift (CLS) at **0.000** throughout gameplay:

1. **Top-Layer Scroll Containment (`overscroll-behavior: contain`)**: Instead of toggling `overflow: hidden` on `<body>` when `HowToPlayDialog` opens—which removes the 15px desktop scrollbar and shifts centered content horizontally—we pair `html { scrollbar-gutter: stable }` with CSS Overscroll Behavior on both `dialog:modal` and `dialog::backdrop`:
   ```css
   dialog:modal {
     overscroll-behavior: contain;
   }

   dialog::backdrop {
     /* ::backdrop defaults to overflow: visible (not a scroll container).
        Setting overflow: hidden turns it into a non-scrollable scroll container
        that traps wheel/touch scroll gestures over the dimmed backdrop. */
     overflow: hidden;
     overscroll-behavior: contain;
   }
   ```
2. **Pre-Allocated 3-Slot Attempt Log**: `AttemptLog.tsx` renders all three investigation slots (`min-h-14`) from the very first render, replacing dashed `"Awaiting detective filing"` placeholders in place as guesses are submitted so surrounding page height stays stable.
3. **iOS Auto-Zoom Prevention & Coarse Touch Targets**: Every `<select>` and `<button>` enforces `font-size: max(1rem, 1em)` (preventing iOS Safari's automatic viewport zoom on `< 16px` form controls) and `min-h-11` (`44px`, expanding to `48px` under `@media (pointer: coarse)`).

### Dual-Trigger UTC Midnight Rollover

When a player leaves the tab open overnight—or wakes a sleeping phone the next morning—how should the app transition from yesterday's case to today's?

```mermaid
sequenceDiagram
  participant Clock as "Timer (+50ms past 00:00Z) & focus/visibilitychange"
  participant Watcher as "subscribeToUtcMidnightRollover()"
  participant App as "App.tsx"

  Clock->>Watcher: Wake or Timer Tick
  Watcher->>Watcher: Compare getUtcDateKey(now()) !== activeDateKey
  Watcher->>App: onRollover("2026-01-02")
  alt Player has NOT interacted with old case (0 reveals, 0 guesses)
    App->>App: Auto-advance activeDateKey = "2026-01-02" immediately
  else Player is mid-investigation or viewing completed verdict
    App->>App: Render non-destructive "Midnight Precinct Dispatch" banner
  end
```

> [!TIP]
> Adding a `+50ms` jitter margin (`msUntilNextUtcMidnight(now()) + 50`) prevents early `setTimeout` wakeups at `23:59:59.998Z` from spinning in sub-millisecond reschedule loops, while `window` `focus` and `document` `visibilitychange` listeners catch overnight OS sleep immediately upon tab activation.

---

## What's Next in Part 3

With the core 3-attempt episode-guessing loop, reveal-order speaker anonymization, `localStorage` persistence, and accessible `<dialog>` modals live, **Part 3 (`feat/character-bonus-round-and-dual-streaks`)** will introduce:
- Multi-tier alias & nickname search (`characters.ts`) and a keyboard-accessible WAI-ARIA 1.2 character combobox (`BonusRoundForm.tsx`) for **"Guess Who Said That Line"**
- The full unmasked **99th Precinct Case Dossier** (`EpisodeDossier.tsx`) and dual **Episode Streak** + **Character Streak** counters (`StatsPanel.tsx`)
- Spoiler-free Wordle-style case reports rendered with Unicode Mathematical Sans-Serif Italic quotes (`share.ts`)
