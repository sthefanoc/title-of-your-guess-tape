---
title: "Curating, Aligning, and Integer-Packing 70,000 Lines of Brooklyn Nine-Nine Transcripts"
series: "Building Title of Your Guess Tape"
part: 1
date: "2026-12-18"
pr_branch: "feat/project-foundation-and-b99-dataset"
tags:
  - typescript
  - react-19
  - data-engineering
  - prng
  - algorithms
  - vite
reading_time: "14 min read"
summary: "How we built a zero-dependency Node.js ingestion pipeline across all 8 seasons (153 episodes) of Brooklyn Nine-Nine, fused six heterogeneous transcript and metadata corpora for verified speaker attribution, packed daily coordinates into 7.5 KB of integers, and enforced circular anti-clustering with a premiere-seeded Mulberry32 PRNG."
---

# Curating, Aligning, and Integer-Packing 70,000 Lines of *Brooklyn Nine-Nine* Transcripts

A daily dialogue-guessing game lives or dies by the integrity of its underlying corpus. If a starting quote is a two-word subtitle fragment (`"Yeah, totally."`), lacks five clean lines of surrounding dialogue context, crosses an abrupt scene cut into an unrelated subplot, or misattributes a line during the **"Guess Who Said That Line"** character bonus round, the entire detective-case illusion collapses.

In **Part 1** of *Building Title of Your Guess Tape*, we establish the repository foundation—React 19, strict TypeScript, Vite, Tailwind CSS v4, Vitest, and our NYPD 99th Precinct design tokens—and engineer `scripts/build-dataset.mjs`: a reproducible, zero-npm-dependency compiler that ingests, normalizes, aligns, scores, packs, and schedules **all 8 seasons (153 episodes, 70,052 dialogue lines)** of *Brooklyn Nine-Nine*.

---

## 1. Architecture of a Split-Payload Static Dataset

Shipping 70,052 lines of dialogue inside the main JavaScript bundle would force every mobile player to download and parse over **6.3 MB** of raw JSON before guessing a single line. Conversely, introducing a database-backed API server just to fetch daily quotes would add unnecessary latency, operational cost, and offline fragility for what is fundamentally an immutable literary corpus.

Instead, we partition the compiled dataset at build time into two eagerly bundled index catalogs (`src/data/`) and nine static edge-cached assets (`public/data/`):

```mermaid
flowchart LR
  subgraph Build["Build-Time Pipeline (scripts/build-dataset.mjs)"]
    Raw["6 Upstream Transcript & Metadata Sources"] --> Norm["Wikitext / SRT / XLSX Normalizer"]
    Norm --> Align["3-Gram + Jaccard Speaker Graft Engine"]
    Align --> Filter["Candidate Scorer (5-Line Window & Scene Guard)"]
    Filter --> Sched["mulberry32(20130917) + Circular Anti-Clustering"]
  end

  subgraph Eager["Bundled in App Shell (src/data/)"]
    EpMeta["episodes.json (41.2 KB raw / 6.0 KB gz)"]
    Chars["characters.json (9.2 KB raw / 1.6 KB gz)"]
  end

  subgraph Lazy["Lazy-Loaded Static Assets (public/data/)"]
    Puzzles["puzzles.json (7.5 KB raw / 2.4 KB gz)"]
    Seasons["season-1..8.json (107–241 KB gz each)"]
  end

  Sched --> EpMeta
  Sched --> Chars
  Sched --> Puzzles
  Align --> Seasons
```

### Measured Payload Breakdown

| Artifact | Location | Role at Runtime | Raw Size | Gzip Size | Load Strategy |
| :--- | :--- | :--- | ---: | ---: | :--- |
| `episodes.json` | `src/data/` | 153 episode titles, air dates, directors, writers, IMDb ratings | 41.2 KB | 6.0 KB | Eager (season/episode dropdowns) |
| `characters.json` | `src/data/` | 50 canonical speakers, ranks, nicknames & line counts | 9.2 KB | 1.6 KB | Eager (bonus round combobox) |
| `puzzles.json` | `public/data/` | 700 packed integer daily puzzle pointers | 7.5 KB | 2.4 KB | Lazy once per session |
| `season-1.json` | `public/data/` | Season 1 transcripts (22 episodes) | 768.6 KB | 197.9 KB | On-demand when active puzzle is S1 |
| `season-2.json` | `public/data/` | Season 2 transcripts (23 episodes) | 947.8 KB | 224.9 KB | On-demand when active puzzle is S2 |
| `season-3.json` | `public/data/` | Season 3 transcripts (23 episodes) | 895.4 KB | 219.3 KB | On-demand when active puzzle is S3 |
| `season-4.json` | `public/data/` | Season 4 transcripts (22 episodes) | 949.9 KB | 234.2 KB | On-demand when active puzzle is S4 |
| `season-5.json` | `public/data/` | Season 5 transcripts (22 episodes) | 986.7 KB | 240.5 KB | On-demand when active puzzle is S5 |
| `season-6.json` | `public/data/` | Season 6 transcripts (18 episodes) | 818.8 KB | 203.6 KB | On-demand when active puzzle is S6 |
| `season-7.json` | `public/data/` | Season 7 transcripts (13 episodes) | 592.6 KB | 142.8 KB | On-demand when active puzzle is S7 |
| `season-8.json` | `public/data/` | Season 8 transcripts (10 episodes) | 402.1 KB | 107.1 KB | On-demand when active puzzle is S8 |

> [!TIP]
> Splitting transcripts by season reduces first-visit transcript transfer over the wire from **1,570.3 KB gzipped** (all 8 seasons combined) down to **109.5–242.9 KB gzipped** (`puzzles.json` + one `season-{n}.json` file)—an **85% to 93% bandwidth reduction** while keeping archive navigation within the same season instantaneous.

---

## 2. Multi-Source Transcript Fusion & Real-World Dirty Data

Unlike shows with a single uniform screenplay repository, open *Brooklyn Nine-Nine* transcripts are fragmented across community wikis, conversational ML corpora, and BluRay SDH (Subtitles for the Deaf and Hard of Hearing) releases. Relying on any single source leaves either missing episodes in later seasons or unattributed subtitle lines that cannot power our character bonus round.

To achieve **100% episode coverage across all 153 episodes** and **100% verified speaker attribution across all 700 scheduled daily cases**, `scripts/build-dataset.mjs` fuses six open sources in priority order:

| Tier | Source Corpus | Coverage | Strengths | Raw Quirks Normalized by Pipeline |
| :--- | :--- | :--- | :--- | :--- |
| **1A** | Brooklyn Nine-Nine Wiki `/Transcript` pages (MediaWiki API) | 33 episodes (S1–S7) | Human-transcribed scene markers & full speaker labels | 5 distinct wikitext dialects (`<poem>`, `{{Dialogue}}`, `<p dir="ltr">`, `'''''Jake:'''''`, inline `<br>` turns) |
| **1B** | Forever Dreaming via Hugging Face (`sedthh/fd_dialogue`) | 8 full scripts (S1, S2, S8) | Full speaker attribution for *Halloween II* and 6 of 10 Season 8 episodes | Multi-line wrapped turns and semicolon typos (`Jake; That I'm leaving...` in S08E10) |
| **2A** | `atharva-naik/brooklyn99-dataset` tarball | 133 valid episodes | Clean dialogue text & `>` speaker-turn markers | S05E12 (*Safe House*) truncated at 30 lines; inline ripper watermarks (`Ripped By mstoll`) |
| **2B** | OpenSubtitles `1080p.BluRay` SDH `.srt` cues | 14 fallback episodes (S3, S4, S5, S6, S8) | Exact millisecond timestamps (`> 4.0s` scene-cut detection) & BluRay SDH speaker prefixes (`PERALTA:`, `HOLT:`) | Multi-cue mid-sentence line wraps (`2–4` words per timing block) |
| **3A** | English Wikiquote (`season 1` .. `season 8`) | All 8 seasons | Curated iconic exchanges with exact `[S.EE]` episode tags | MediaWiki bold markup (`:'''Captain Holt''':`) |
| **3B** | Fandom Episode `{{Dialogue}}` blocks & S1–S4 `.xlsx` scripts | 153 episode pages + 7,558 XLSX rows | High-value attributed quotes for episodes without full scripts | Key-mapped speaker aliases (`\|J=Jake Peralta`) & Excel shared-string XML tables |

### Five Real Data Bugs Caught During Ingestion

Building automated invariant assertions into `scripts/build-dataset.mjs` immediately surfaced five subtle data-corruption hazards in raw community transcripts:

1. **Five Incompatible Wikitext Dialects on Fandom**: Volunteer editors formatted `/Transcript` pages in five different styles over eight years—standard `'''Jake''':`, five-apostrophe bold-italics `'''''Jake:'''''`, `<br>`-concatenated single-line paragraphs (`48 Hours/Transcript`), `<p dir="ltr">'''[[Jake Peralta|JAKE]]:\u00A0...'''</p>` with non-breaking spaces (`\u00A0`), and full `{{Dialogue |A=Amy Santiago ...}}` templates (`The Negotiation`, `The Therapist`, `Halloween IV`). Pre-normalizing `\u00A0`, splitting `<br\s*\/?>`, unwrapping `[[Target|Label]]` links before stripping apostrophe runs, and adding a dedicated `parseDialogueTemplateBlocks()` parser unlocked over 2,600 additional attributed lines (8,377 → 11,040).
2. **Unbracketed Italic Stage Directions Polluting Dialogue**: In `Coral Palms Pt. 1/Transcript`, stage directions were written as standalone italicized lines (`''Larry revs the engine of his ATV.''`) rather than `[bracketed]` actions. Treating non-colon lines as multi-line continuations on Fandom scripts initially appended `"Larry revs the engine of his ATV."` onto Jake's previous spoken sentence. Scoping multi-line continuation strictly to Forever Dreaming transcripts and discarding standalone `''...''` non-colon lines eliminated stage-direction bleed completely.
3. **Truncated Upstream Dump (`S05E12 Safe House`)**: Our minimum episode length assertion (`lines.length >= 40`) caught that `atharva-naik/brooklyn99-dataset` contained only 30 raw lines for Season 5, Episode 12 (*Safe House*). Adding a `parsedAtharva.length >= 100` threshold made the builder self-heal by falling back automatically to the complete BluRay SDH `.srt` transcript.
4. **Mid-Sentence Subtitle Fragmentation**: Raw `.srt` cues break a single spoken sentence across 2-second display intervals. Our parser coalesces consecutive cues within the same scene (`gap <= 4000ms`) whenever the preceding cue lacks terminal punctuation (`/[.?!…"']$/`) and the following cue does not introduce a new speaker tag, turning choppy 3-word captions into natural sentences.
5. **Group & Unnamed Speaker Tags**: Raw scripts include cues for `Both`, `All`, `Everyone`, `Squad`, and `Man #1`. Promoting those strings into `characters.json` would produce unplayable bonus rounds. `normalizeSpeakerName()` maps hundreds of rank/surname/undercover alias keys (`PERALTA`, `Detective Peralta`, `LARRY (Jake)` → `Jake`; `Captain Raymond Holt`, `GREG (Holt)`, `Velvet Thunder` → `Holt`; `Keith Pembroke` → `The Vulture`) onto **50 canonical named characters** and normalizes group or unnamed extras to `null`.

<details>
<summary><strong>Deep Dive: Zero-Dependency POSIX USTAR (.tar.gz) and Excel (.xlsx) Binary Readers in Pure Node.js</strong></summary>

To keep `pnpm data:build` completely free of third-party archive or spreadsheet dependencies, `scripts/build-dataset.mjs` implements two compact binary decoders using only Node's built-in `node:zlib`:

1. **POSIX USTAR `.tar.gz` Decoder**: After `zlib.gunzipSync(gzBuffer)`, a TAR archive is a flat sequence of 512-byte blocks. Each file begins with a 512-byte header containing:
   - `name` at byte offset `0..100` (null-terminated UTF-8)
   - `size` in ASCII **octal** at byte offset `124..136`
   - `typeflag` at byte `156` (`0` or ASCII `'0'` / `48` for regular files)
   - `prefix` at byte offset `345..500` for paths exceeding 100 bytes
   The file payload immediately follows at `offset + 512`, padded up to the next 512-byte boundary: `offset += 512 + Math.ceil(size / 512) * 512`.

2. **ZIP Central Directory `.xlsx` Decoder**: An `.xlsx` workbook is a ZIP container storing deduplicated cell text in `xl/sharedStrings.xml` and row/cell references in `xl/worksheets/sheet1.xml`. Scanning backward from the end of the buffer for the 32-bit little-endian End of Central Directory signature (`0x06054b50`) gives the Central Directory offset (`eocd + 16`), where each `0x02014b50` entry points to a Local File Header (`0x04034b50`) compressed via raw DEFLATE (`method === 8`, inflated with `zlib.inflateRawSync`).

</details>

### 3-Gram + Jaccard Token Alignment for Episode Quote Grafting

For episodes whose base transcript comes from unattributed subtitles, we graft verified speaker labels from Wikiquote (`[S.EE]` sections), Fandom `{{Dialogue}}` quote blocks, and 7,558 Season 1–4 `.xlsx` script rows. Rather than running quadratic string comparisons across 70,052 lines, we index script rows by leading 3-word alphanumeric n-grams and evaluate token-set Jaccard similarity:

$$
J(A, B) = \frac{|A \cap B|}{|A \cup B|} = \frac{|A \cap B|}{|A| + |B| - |A \cap B|}
$$

A speaker label is grafted onto an unattributed line only when $|A \cap B| \ge 4$ tokens and either $J(A, B) \ge 0.68$ or one normalized string is a verified substring covering at least $55\%$ of the other's length—preventing false-positive speaker assignments on short common phrases.

---

## 3. Candidate Quality Heuristics & Decimal Coordinate Packing

Not every attributed line makes a fair or enjoyable starting quote. In **Title of Your Guess Tape**, players start with 1 line and can reveal up to **5 extra lines** in either direction (**+ Add Previous Line** or **+ Add Next Line**, up to 6 lines total).

> [!IMPORTANT]
> Every daily candidate at index $i$ must satisfy $5 \le i < N - 5$ (where $N$ is the episode's line count). Without this hard boundary invariant, a player who clicks **+ Add Previous Line** five times consecutively near a cold open—or **+ Add Next Line** five times near the credits—would hit an out-of-bounds array index or lose one of their five context expansions.

Our `scoreCandidateLine(lines, i, episodeTitle)` filter enforces six strict criteria:

1. **5-Line Context Margin**: $5 \le i < \text{lines.length} - 5$.
2. **Verified Canonical Speaker**: `line.speaker !== null` and present in `src/data/characters.json` (guaranteeing 100% playable character bonus rounds).
3. **Substantive Length & Lexical Density**: $35 \le \text{length} \le 220$ characters, $\ge 7$ words, and $\ge 5$ distinct normalized tokens.
4. **Same-Scene Immediate Neighbors**: `lines[i - 1].scene === line.scene` and `lines[i + 1].scene === line.scene`, ensuring the very first context reveal never jumps across a scene cut.
5. **Filler & Recap Rejection**: Excludes `"Previously on..."` recaps, musical cues (`♪`), and generic exclamations.
6. **Intra-Episode De-Overlap**: Within each episode, candidates are ranked by dialogue expressiveness and selected greedily with $|i_a - i_b| \ge 6$ lines of separation (capped at 10 candidates per episode) so two different daily cases never share overlapping dialogue windows.

### Decimal Integer Coordinate Packing

Each scheduled daily puzzle is uniquely identified by a triple $(s, e, \ell)$:
- Season $s \in [1, 8]$
- Episode $e \in [1, 23]$
- Line index $\ell \in [5, 9994]$

Instead of serializing verbose JSON objects (`{"season":6,"episode":1,"lineIndex":189}` — 41 bytes each), we pack $(s, e, \ell)$ into a single human-readable decimal integer inside `public/data/puzzles.json`:

$$
P(s, e, \ell) = 1{,}000{,}000 \cdot s + 10{,}000 \cdot e + \ell
$$

Unpacking recovers all three coordinates in $O(1)$ integer arithmetic without string parsing or 32-bit bitwise sign hazards:

$$
s = \left\lfloor \frac{P}{1{,}000{,}000} \right\rfloor, \qquad
e = \left\lfloor \frac{P \bmod 1{,}000{,}000}{10{,}000} \right\rfloor, \qquad
\ell = P \bmod 10{,}000
$$

For example, Case `#001` (`2026-01-01`) points to Season 6, Episode 1 (*Honeymoon*), line `189` (Captain Holt lamenting his cold sea bass), which encodes directly to **`6010189`**.

| Schedule Representation | Example Entry | 700-Puzzle Raw Size | Human Inspectable in DevTools? | Bitwise Sign/Overflow Risk? |
| :--- | :--- | ---: | :--- | :--- |
| Verbose JSON Objects | `{"season":6,"episode":1,"lineIndex":189}` | ~30.1 KB | Yes | None |
| Compact Tuples | `[6,1,189]` | ~8.4 KB | Moderate | None |
| Binary Bit-Packed (`s<<19 \| e<<13 \| l`) | `3158205` | ~7.2 KB | No (opaque decimal) | Requires unsigned `>>> 0` shifts |
| **Decimal Integer Packing (`1e6*s + 1e4*e + l`)** | **`6010189`** (`6` \| `01` \| `0189`) | **7.5 KB (2.4 KB gz)** | **Yes (instant visual decode)** | **None (safe up to `99_999_999`)** |

---

## 4. Deterministic `mulberry32(20130917)` Seeding & Circular Anti-Clustering

Every player worldwide must receive the exact same sequence of daily cases, and re-running `pnpm data:build` must reproduce `public/data/puzzles.json` byte-for-byte. JavaScript's built-in `Math.random()` provides no seed parameter, so we implement `mulberry32` seeded with `20130917` (*Brooklyn Nine-Nine*'s original US broadcast premiere: September 17, 2013):

```js
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

<details>
<summary><strong>Deep Dive: Why Math.imul and Unsigned Right-Shifts Matter in 32-Bit JavaScript PRNGs</strong></summary>

JavaScript represents all `Number` values as IEEE-754 double-precision floats (53 bits of integer mantissa precision). Multiplying two arbitrary 32-bit integers with the standard `*` operator can exceed $2^{53} - 1$ (`Number.MAX_SAFE_INTEGER`), rounding low-order bits and destroying cross-platform PRNG determinism!

`Math.imul(a, b)` performs true C-style 32-bit two's-complement integer multiplication modulo $2^{32}$, preserving exact low-order bits. Finally, `>>> 0` coerces the signed 32-bit result into `[0, 2^32 - 1]` before dividing by $2^{32}$ (`4294967296`) to yield a uniform float in $[0, 1)$.

</details>

### Sliding-Window + Circular Wrap-Around Anti-Clustering

A raw uniform Fisher-Yates shuffle still exhibits birthday-paradox clustering: with 8 seasons, the probability of three consecutive days landing in the same season by pure chance is roughly $\sum_{s} p_s^3 \approx 3.8\%$, or ~26 annoying three-day streaks in a 700-day schedule—plus occasional back-to-back appearances of the same episode.

After shuffling with `mulberry32(20130917)`, `buildAntiClusteredSchedule()` runs a greedy sliding-window pass over the remaining candidate queue, picking the first candidate `cand` at day $d$ satisfying two invariants:

1. **10-Day Episode Cooldown**: $\forall k \in \{1, \dots, 9\}, \quad (s_d, e_d) \neq (s_{d-k}, e_{d-k})$.
2. **Maximum 2 Consecutive Days per Season**: $\neg(s_d = s_{d-1} \land s_{d-1} = s_{d-2})$.

Because `resolveScheduleIndex()` wraps modulo $L$ (`700` days) for multi-year longevity, we also validate both invariants **circularly across the tail-to-head seam** (`days 691..699` wrapping into `days 0..8`). All **700** candidates in our balanced pool pass both linear and circular constraints with **zero violations** across **123 unique episodes** and all **8 seasons**.

---

## 5. DST-Immune UTC Calendar Keys & Promise-Cache Rejection Eviction

### Why Local `Date` Arithmetic Breaks Daily Games Twice a Year

A classic bug in Wordle clones is computing puzzle numbers via local midnight `new Date(year, month, day)` subtraction:

```ts
// ❌ BUGGY: Fails across Spring-Forward (23h day) & drifts across time zones
const days = Math.floor((todayLocal.getTime() - epochLocal.getTime()) / 86_400_000);
```

When clocks spring forward for Daylight Saving Time, a local calendar day lasts **23 hours** (`82,800,000 ms`). Dividing by `86,400,000` yields `0.9583`, and `Math.floor()` repeats yesterday's puzzle for an entire day!

In `src/lib/dateUtils.ts`, every calendar key is a validated `YYYY-MM-DD` string mapped strictly onto **UTC midnight** via `Date.UTC(year, month - 1, day)`, where every UTC day is invariant at `86,400,000 ms` (leap seconds are smeared/absorbed outside POSIX epoch millisecond deltas):

```ts
export const EPOCH_DATE_KEY = '2026-01-01'; // Case #001
export const MS_PER_UTC_DAY = 86_400_000;

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  if (!Number.isInteger(deltaDays)) {
    throw new RangeError(`Expected integer deltaDays, received: ${String(deltaDays)}`);
  }
  const baseMs = parseDateKeyToUtcMs(dateKey);
  return formatUtcMsToDateKey(baseMs + deltaDays * MS_PER_UTC_DAY);
}
```

### A Subtle Promise-Identity Bug Caught by Unit Tests

In `src/lib/puzzleLoader.ts`, we cache in-flight `Promise` instances for `puzzles.json` and `season-{n}.json` so concurrent callers share one network request, while evicting rejected promises so transient offline failures can retry cleanly:

```mermaid
sequenceDiagram
  participant UI as "UI / Game Engine"
  participant Loader as "puzzleLoader.ts"
  participant Cache as "In-Memory Promise Cache"
  participant Edge as "Static Assets (/data/*)"

  UI->>Loader: loadDailyPuzzle("2026-01-01")
  Loader->>Cache: Check schedulePromise
  Cache-->>Loader: Miss
  Loader->>Edge: GET /data/puzzles.json
  Edge-->>Loader: HTTP 504 (Transient Offline Error)
  Loader->>Cache: Evict rejected tracked Promise
  Loader-->>UI: Reject (Retryable)

  UI->>Loader: Retry loadDailyPuzzle("2026-01-01")
  Loader->>Edge: GET /data/puzzles.json (2.4 KB gz)
  Edge-->>Loader: [6010189, ...]
  Loader->>Edge: GET /data/season-6.json (203.6 KB gz)
  Edge-->>Loader: Season 6 Transcripts
  Loader-->>UI: DailyPuzzle (Case #001, S06E01 "Honeymoon")
```

> [!WARNING]
> When attaching a self-evicting `.catch()` handler to a cached promise, **`pending.catch(...)` returns a brand-new `Promise` reference**! Comparing `if (schedulePromise === pending)` inside the `.catch()` callback always evaluates to `false` if `schedulePromise` stores the `.catch()` return value. Assigning `const tracked = pending.catch(...)` first and checking `if (schedulePromise === tracked)` ensures transient 504/offline failures actually evict themselves on rejection:

```ts
const tracked = pending.catch((err: unknown) => {
  if (schedulePromise === tracked) {
    schedulePromise = null;
    scheduleCacheKey = null;
  }
  throw err;
});
scheduleCacheKey = url;
schedulePromise = tracked;
return tracked;
```

---

## What's Next in Part 2

With 153 episodes, 50 canonical 99th Precinct speakers, 700 anti-clustered daily cases, DST-safe UTC calendar keys, and lazy season-bundle loading verified under Vitest, **Part 2 (`feat/core-episode-guessing-game`)** will build the interactive **NYPD 99th Precinct Case File UI**, immutable `gameEngine.ts` state transitions, speaker anonymization (`SPEAKER A`, `SPEAKER B`, `SPEAKER C`), accessible `<dialog>` modals with `closedby="any"` light-dismiss fallbacks, and midnight rollover persistence.
