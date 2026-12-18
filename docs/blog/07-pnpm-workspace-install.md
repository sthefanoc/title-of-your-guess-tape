---
title: "Why pnpm rejected a single-package workspace in CI"
series: "Building Title of Your Guess Tape"
part: 7
date: "2026-12-18"
pr_branch: "fix/pnpm-workspace-install"
tags: [pnpm, CI, Cloudflare, Vite]
reading_time: "2 minutes"
summary: "Reproducing a deployment failure with pnpm 9.10.0 showed how to keep the frozen lockfile and declare exactly one workspace package."
---

# Why pnpm rejected a single-package workspace in CI

Cloudflare stopped less than a second into dependency installation. The most useful clue in the log was the version printed just before the failure.

```text
pnpm@9.10.0
pnpm install --frozen-lockfile
ERROR packages field missing or empty
```

Our local pnpm 12.26.0 could run the build. We had a workspace file because we kept settings there, even though the repository contained a single application. The file specified how to handle esbuild and dependency checks but left workspace membership implicit.

## Reproduce the first failing step

We exported the staging tree into a temporary directory to leave the developer's installed dependencies untouched. From that directory, we used Corepack to select the version in the log.

```sh
corepack pnpm@9.10.0 install --frozen-lockfile
```

The same error appeared locally. Changing just the workspace declaration let us isolate the cause.

```mermaid
flowchart TD
  A[Read pnpm-workspace.yaml] --> B{Nonempty packages list?}
  B -->|No| C[Stop with workspace error]
  B -->|Yes| D[Check frozen lockfile]
  D --> E[Install dependencies]
  E --> F[Run application build]
```

## Describe the package we already have

The root directory contains the application manifest. Its relative path is also the importer key in our lockfile. We used that path directly.

```yaml
allowBuilds:
  esbuild: true
verifyDepsBeforeRun: false
packages:
  - '.'
```

| Workspace declaration | pnpm 9.10.0 in a clean checkout |
| --- | --- |
| No packages field | Stopped while reading the workspace |
| Root directory listed | Accepted the existing lockfile, installed 179 packages and built the app |

> [!TIP]
> Keep the frozen install flag while debugging. It gives you a second check that the workspace change still agrees with the committed dependency graph.

<details><summary>Why use a literal path instead of a glob?</summary>

A recursive glob could pick up a future example or test fixture with its own package.json. Listing the root keeps those directories outside the workspace. If we split the application into multiple packages, we can add their paths deliberately and review the resulting lockfile changes together.

</details>

The local reproduction covered installation and the production build. A hosted deployment still needs to verify Cloudflare's environment and publishing step.
