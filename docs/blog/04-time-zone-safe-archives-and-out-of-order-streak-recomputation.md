---
title: "Time-Zone-Safe Archives and Out-of-Order Streak Recomputation"
series: "Building Title of Your Guess Tape"
part: 4
date: "2026-12-18"
pr_branch: "feat/case-archive-and-chronological-streaks"
tags: [React, TypeScript, UTC, persistence, accessibility]
reading_time: "5 min"
summary: "How a January 2 win can extend a streak through January 3, and why opening the same case in December should leave the active counter at zero."
---

# The case that changed yesterday’s score

A detective solves January 1 and January 3. Two wins, best streak one. Then they open the Filing Cabinet and finish January 2. How many days did that single click add to their best streak?

Two. The new result connects two runs. If January 3 is today, the active streak also jumps to three. If the detective plays those same files in December, the best streak still reaches three while the active streak stays at zero.

That example gave us a design test for the archive. We had to distinguish the date printed on a file, the day the player opened it, and the order in which we received the results.

## Two dates in one tab

The app used to pass the loaded puzzle date to the stats calculator. That worked while every visit started with today’s puzzle. In the archive it would let a detective revive an expired streak just by browsing.

We split the state into `activeDateKey`, which selects a transcript, and `todayDateKey`, which bounds navigation and determines streak eligibility. Here is the complete dependency list for the stats calculation in `App.tsx`.

```tsx
const playerStats = useMemo(
  () => recomputeStatsFromHistory(store.history, todayDateKey),
  [store.history, todayDateKey],
);
```

The midnight watcher compares the clock with today. Comparing it with an archived date would turn every focus event into a spurious rollover. When a sleeping tab wakes up, the watcher reads the current UTC key directly. A tab can skip several midnights in one step.

| File open at midnight | What the detective sees |
| --- | --- |
| Today, untouched | The new daily file opens automatically |
| Today, with progress | The file stays open with a dispatch offering today’s case |
| An older case, even untouched | The same transcript with a later upper navigation bound |

> [!NOTE]
> A file can become an archive while its bonus form is open. Keeping the selected date stable lets the detective finish that form without losing the typed guess.

## A day is a calendar position

Consider local midnight on either side of a spring clock change. The elapsed time can be 23 hours. Dividing by 24 and rounding down would give zero days. In autumn, adding exactly 24 hours to local midnight can land at 11 p.m. on the same date.

The game releases one case at midnight UTC. We validate each Gregorian key, construct its UTC midnight with `Date.UTC`, then use the existing day arithmetic. For UTC midnight timestamps in milliseconds, the case number is

$$
C(d) = 1 + \frac{T(d) - T(\text{2026-01-01})}{86{,}400{,}000}.
$$

The cabinet enumerates that inclusive range once per opening or change of day. With newest first, the case number at zero-based row $i$ is $C(\text{today})-i$. This works because the list includes untouched cases too.

> [!TIP]
> Set the formatter’s time zone explicitly. Formatting midnight UTC in São Paulo’s local time can put December 31 on the label of Case #001.

```ts
const shortDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
});
```

One formatter serves all rows. The buttons use the original keys for selection, so no code has to parse the human-readable labels.

## Replaying a result per date

The history map gives us a small event-sourced calculation. Each completed date contributes one result. Saving the same result twice replaces the same key. We retain the final outcome per day, so we can reconstruct calendar streaks but cannot reconstruct the order in which the detective clicked through the archive.

```mermaid
flowchart LR
  A["Jan 3 • won on try 3"] --> H["History by UTC key"]
  B["Jan 1 • won on try 1"] --> H
  C["Jan 2 • won on try 2"] --> H
  H --> S["Sort Jan 1 → Jan 2 → Jan 3"]
  S --> M["Best run • 3"]
  S --> D["Distribution • [1, 1, 1]"]
  S --> R["Last result today or yesterday?"]
  R -->|Yes| L["Active run • 3"]
  R -->|No| Z["Active run • 0"]
```

The existing reducer already handled gaps. We kept the chronological scan and excluded future results before sorting. This matters if someone corrects a fast device clock. A future result would otherwise pass a test that only checks whether its age is at most one day.

| Approach | Cost for a late win | What it requires |
| --- | --- | --- |
| Increment the last counter | Constant | Results must arrive in calendar order |
| Maintain run boundaries | Merge adjacent intervals | Separate indexes and repair rules for both games |
| Sort and replay | $O(n \log n)$ for $n$ completed dates | One authoritative outcome per date |

<details><summary>What if the January 2 character guess was wrong?</summary>

The reducer resets both running counters at a calendar gap. For consecutive days it evaluates the outcomes independently. With three episode wins and character results of win, loss, win, the episode run reaches three. The character run goes from one to zero to one. A skipped bonus on an unattributed line leaves the character counter unchanged and contributes nothing to the bonus win-rate denominator.

The distribution counts only episode wins. A win on attempt three increments bucket two. A three-attempt loss contributes to cases played and leaves all three buckets alone.

</details>

## Reconcile before counting

A schedule change can invalidate a result for a file the player never opens again. Checking only the selected transcript leaves those wins in the service record.

The schedule stores packed integers. For a schedule of length $N$, a released date uses index $(C(d)-1) \bmod N$. Case #701 can share a pointer with Case #001 on a 700-entry schedule. The two dates still have separate attempts.

```ts
const matches = (key: string, packed: number) =>
  isValidDateKey(key) && key >= epoch &&
  schedule[resolveScheduleIndex(key, schedule.length, epoch)] === packed;
```

We check the full case and the compact history entry independently. If a matching completed case survives, it supplies the authoritative summary. If only a valid summary survives, it can still contribute to totals. It cannot recreate a missing transcript reveal order.

> [!IMPORTANT]
> The loader receives the same schedule used for reconciliation. A second fetch during a deployment could otherwise validate against one version and hydrate against another.

> [!WARNING]
> A packed pointer identifies a season, episode and line index. Editing the words in place without changing those coordinates is invisible to this migration. Detecting that kind of revision would require a content version or digest.

## Keeping the drawer responsive

The cabinet builds rows only while open. Each row contains a native button, a date and a text badge. A player can tab through the entire list. The browser can defer layout and painting for distant rows.

```css
.archive-row {
  content-visibility: auto;
  contain-intrinsic-size: auto 4rem;
}
```

The estimate matches the button’s usual height. The leading `auto` lets the browser reuse a measured size after a wrapped row leaves the viewport. Unsupported browsers render the ordinary list.

<details><summary>Where can scrolling still cost time?</summary>

React still allocates elements for every row on opening. CSS containment saves rendering work after those elements exist. A memoized cabinet and stable callbacks keep the dossier’s one-second countdown from rebuilding the list.

To measure the remaining cost, record the initial opening separately from a long scroll. Inspect scripting during the opening, then layout and paint during scrolling. At 60 Hz a frame lasts roughly 16.7 ms. A passing jsdom test tells us nothing about that budget.

</details>

Our integration test opens January 3, reveals a line on January 2, selects January 1, and wakes the tab on January 4. It checks the lower bound, the restored line and the new destination of Jump to Today. The key assertion is the line itself. A correct badge alone could hide a lost transcript.
