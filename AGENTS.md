# Repository & Agent Workflow Rules (`AGENTS.md`)

This document defines the mandatory Git workflow, engineering standards, verification gates, and code-review protocol for **Title of Your Guess Tape** (`https://github.com/sthefanoc/title-of-your-guess-tape.git`). Every contributor and coding agent must follow these rules for every Pull Request.

---

## 1. Branches

1. **Permanent Branches**:
   - Maintain two permanent branches at all times: `staging` and `production`.
   - `staging` is the integration target for feature and maintenance work; `production` tracks vetted production releases promoted from `staging`.
2. **Base & Target Branch**:
   - Always branch off `staging` and target all Pull Requests at `staging` (unless explicitly instructed otherwise).
3. **Branch Naming Convention**:
   - Format: `{type}/{slugified-title}` — strictly lowercase, hyphen-separated, with **no** `codex/` or agent-specific prefixes.
   - Allowed `{type}` prefixes match the allowed commit types below.
   - Examples:
     - `feat/project-foundation-and-b99-dataset`
     - `feat/core-episode-guessing-game`
     - `fix/utc-midnight-rollover`

---

## 2. Commits

1. **Commit Message Format**:
   - Format: `type: description` in **lowercase** (except case-sensitive identifiers, file names, or acronyms such as `NYPD`, `UTC`, `VAPID`, `RFC 8291`, or `PWA` where lowercase loses meaning).
   - Keep descriptions concise, imperative, and free of trailing periods.
2. **Allowed Commit Types**:
   - `feat`, `fix`, `chore`, `refactor`, `docs`, `style`, `test`, `perf`, `ci`, `build`, `revert`.

---

## 3. Pull Request Format

1. **PR Title**:
   - Format: `{Type} {title}` (capitalized type prefix, space-separated from title, no colon — e.g., `Feat add core episode guessing game`).
2. **PR Body Template**:
   Every Pull Request body **must** follow this exact section structure:

   ```markdown
   ## {PR Title}

   ### Description
   <Detailed architectural and functional summary of the PR, followed by a complete list of every changed file with a brief description of its purpose.>

   ### Notes
   <Architectural trade-offs, data invariants, deployment/environment requirements, browser/platform quirks, and edge cases.>

   ### Tests
   - [x] <Executed automated test or verification command>
   - [ ] <Manual or unexecuted check with a clear explanation of why it was not run automatically>

   ### Related Tickets
   <Ticket references or roadmap milestone note (e.g., Roadmap PR 1 of 6).>
   ```

   - **Truthful Test Checkboxes**: Mark `[x]` **ONLY** for tests and commands actually executed and verified in the current environment. Leave manual or unexecuted checks as `[ ]` with a clear explanation.

---

## 4. Per-PR Execution & Code Review Loop

1. **Incremental Delivery**:
   - **Never** build multiple roadmap milestones in one giant PR. Execute strictly **one PR at a time** according to the 6-PR roadmap.
2. **Pre-PR Verification Gates**:
   Before opening or updating any Pull Request, execute all four checks cleanly:
   - `pnpm test`
   - `pnpm typecheck`
   - `pnpm build`
   - `git diff --check`
3. **Technical Engineering Blog Post**:
   - Every PR must include a publication-ready technical engineering blog post in `docs/blog/0X-<slug>.md` with YAML frontmatter (`title`, `series`, `part`, `date`, `pr_branch`, `tags`, `reading_time`, `summary`), concrete code excerpts, Mermaid diagrams, GitHub callout alerts, Markdown comparison tables, and collapsible `<details><summary>` deep-dives.
4. **Self-Code-Review & Review Comment**:
   - Perform a rigorous self-code-review across correctness, edge cases, security, accessibility, TypeScript strictness, and bundle impact.
   - Fix any issues discovered before opening the PR (or push a clean follow-up fix commit).
   - Open the PR against `staging`, then post a **separate comment** on the PR listing review findings (`Type`, `Severity`, `Complexity`, `Description`, plus any follow-up fixes applied).
5. **Review Pause**:
   - **Stop immediately** after opening each PR and posting its review comment. Share the PR URL and blog post path, and wait for explicit review/merge into `staging` before starting the next PR.

---

## 5. Architecture, Accessibility & UI Standards

- **Tech Stack**: React 19 + TypeScript (`strict: true`) + Vite + Tailwind CSS v4 + `lucide-react` + Vitest + React Testing Library (`jsdom`), managed exclusively with `pnpm`.
- **99th Precinct Visual Identity**:
  - NYPD 99th Precinct Detective Case File & Evidence Transcript theme (`#12233d` NYPD navy, `#d49a2a` precinct badge gold, `#fae27a` evidence-tag yellow, `#fcfaf2` manila paper with subtle ruled lines, serif/slab precinct headers, monospace typewriter transcript dialogue).
- **Accessibility**:
  - Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`), skip-to-content link, single `<h1>` and non-skipping heading hierarchy, high-contrast `:focus-visible` outlines, `>= 44px` touch targets (`font-size >= 1rem` on form controls to prevent iOS Safari auto-zoom), and native `<dialog>` modals (`showModal()`, `closedby="any"` with pointer outside-click fallback).
- **Browser Support Policy**:
  - Target modern evergreen desktop and mobile browsers (Chrome, Firefox, Safari/iOS WebKit, Edge); use Baseline Widely Available platform APIs by default, and pair Newly Available HTML/JS features (such as `<dialog closedby="any">`) with lightweight zero-dependency fallbacks.
