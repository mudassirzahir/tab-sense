# AGENTS.md

## Overview

Tab Sense is a Chrome Extension (Manifest V3) built with WXT, React, TypeScript, and Tailwind CSS. It captures tab intent (category, note, revisit schedule) and triggers Chrome notifications via alarms.

## Commands

- **Dev:** `pnpm dev` (outputs unpacked extension to `.output/chrome-mv3-dev/` or `.output/chrome-mv3/`)
- **Build:** `pnpm build` (production bundle in `.output/chrome-mv3/`)
- **Zip:** `pnpm zip` (Chrome Web Store package in `.output/`)
- **Prepare types:** `pnpm wxt prepare` (required before `tsc --noEmit` or `vitest` on a fresh checkout)
- **Check all:** `pnpm check` (`typecheck` -> `lint` -> `format:check` -> `test`)
- **Single test:** `pnpm vitest run src/lib/utils/time.test.ts`
- **Format:** `pnpm format`

## Architecture & MV3 Rules

- **WXT Entrypoints (`entrypoints/`):** All extension HTML/script entrypoints MUST live under `entrypoints/` (`background.ts`, `popup/`, `sidepanel/`). Do not place extension entrypoints under `src/`.
- **Service worker (`entrypoints/background.ts`):** Ephemeral MV3 worker. Do not use `setInterval` or in-memory timers; use `browser.alarms` and `chrome.storage.local` via `@wxt-dev/storage`.
- **Storage (`src/lib/storage/index.ts`):** All persistent intent data goes through `intentsStorage` (`local:tab_intents`). Updating an active/snoozed intent for the same URL preserves its `id` so existing alarms stay linked.
- **Typed messaging (`src/types/messages.ts`):** Popup/Sidepanel communicate with the background worker via `ExtensionMessage` and validate incoming payloads with `isExtensionMessage`.
- **Browser API imports:** Import `browser` explicitly from `wxt/browser` instead of relying on implicit globals.
- **Path aliases:** WXT maps `@/*` to repo root (e.g., `@/src/lib/storage`).

## Conventions

- TypeScript `strict: true`, zero ESLint errors/warnings.
- Prettier formatting enforced (`.prettierrc`, `.prettierignore`).
- CI runs in `.github/workflows/ci.yml` on `main` pushes and PRs.
