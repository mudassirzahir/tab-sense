# AGENTS.md

## Overview

Tab Sense is a Chrome Extension (Manifest V3) built with WXT, React, TypeScript, Tailwind CSS v4, and shadcn-style Radix primitives. It provides active per-tab policies (intents, exclusions, protections, domain rules), an ultra-lightweight in-page **Tab Switcher**, a reusable **Command Palette**, and a full-page **Workspace**.

## Mandatory Reading (Before Making UI or Architecture Changes)

- **[DESIGN.md](./DESIGN.md)** — Brand mark, Zinc + Cobalt tokens, motion rules, shadcn primitives, and the **8 mandatory resilient UI states**.
- **[GLOSSARY.md](./GLOSSARY.md)** — Shared terminology for surfaces, concepts, and UI states.
- **Skills (`.agents/skills/`):**
  - `ui-craft/SKILL.md` — Visual restraint, typography, and motion discipline.
  - `resilient-ui-states/SKILL.md` — Loading, Empty, Error, Degraded, Overflow, Keyboard, Pending, and Confirmation rules.
  - `mv3-extension-perf/SKILL.md` — Lightweight pure-DOM runtime switcher budget, ephemeral worker, and security hygiene.

## Commands

- **Dev:** `pnpm dev` (outputs unpacked extension to `.output/chrome-mv3-dev/` or `.output/chrome-mv3/`)
- **Build:** `pnpm build` (production bundle in `.output/chrome-mv3/`)
- **Zip:** `pnpm zip` (Chrome Web Store package in `.output/`)
- **Prepare types:** `pnpm wxt prepare` (required before `tsc --noEmit` or `vitest` on a fresh checkout or after adding entrypoints)
- **Check all:** `pnpm check` (`typecheck` -> `lint` -> `format:check` -> `test`)
- **Single test:** `pnpm vitest run src/lib/utils/time.test.ts`
- **Format:** `pnpm format`

## Architecture & MV3 Rules

- **WXT Entrypoints (`entrypoints/`):** All extension HTML/script entrypoints live under `entrypoints/` (`background.ts`, `switcher.content.ts`, `popup/`, `sidepanel/`, `quick/`, `dashboard/`).
- **Lightweight Tab Switcher (`entrypoints/switcher.content.ts`):** Pure DOM + inline Shadow DOM CSS only (`registration: 'runtime'`). Do NOT import React, Tailwind, or `lucide-react` here.
- **Service worker (`entrypoints/background.ts`):** Ephemeral MV3 worker. Never use `setInterval`; use `browser.alarms` and `chrome.storage.local` via `@wxt-dev/storage` (`chrome.storage.session` for transient thumbnails).
- **Storage (`src/lib/storage/`):** `intentsStorage` (`local:tab_intents`) preserves `id` on active/snoozed URL updates so alarms stay linked. Policies/rules/settings live in `policies.ts`.
- **Typed messaging (`src/types/messages.ts`):** Validate all incoming runtime messages with `isExtensionMessage` / `isContentScriptMessage`.
- **UI Primitives (`src/components/ui/`):** Compose extension pages from shared shadcn-style primitives (`Button`, `Badge`, `Card`, `Input`, `Switch`, `Dialog`, `Tooltip`, `Skeleton`, `StateBlock`).
- **Browser API imports:** Import `browser` explicitly from `wxt/browser`.
- **Path aliases:** WXT maps `@/*` to repo root.

## Conventions

- TypeScript `strict: true`, zero ESLint errors.
- Prettier formatting enforced (`.prettierrc`, `.prettierignore`).
- Validate every UI URL open with `isSafeOpenUrl()`.
- Never modify existing Chrome tab groups (`tab.groupId >= 0`) during bulk domain grouping.
