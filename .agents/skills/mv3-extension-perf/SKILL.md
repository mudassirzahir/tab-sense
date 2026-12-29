---
name: mv3-extension-perf
description: Chrome Manifest V3 architecture, performance budget, security hygiene, and lightweight runtime injection rules for Tab Sense.
---

# MV3 Extension Performance & Security Skill

## Runtime Injection Budget

- **Never** inject React, Tailwind stylesheets, or icon libraries into arbitrary web pages.
- The **Tab Switcher** (`entrypoints/switcher.content.ts`) MUST use:
  - `registration: 'runtime'` (zero bytes executed on tabs where the user never invokes it)
  - Pure DOM + inline Shadow DOM `<style>` (instant first paint, zero CSS fetch race)
  - Under ~20 KB total bundle size
- Register `browser.runtime.onMessage.addListener` **synchronously** at startup so the first message after `executeScript` is never dropped.
- Guard against duplicate injection with a single `window` flag.
- Call `e.stopPropagation()` on `keydown`/`keyup`/`keypress` inside the Shadow DOM overlay so host sites cannot hijack shortcuts.

## Service Worker Discipline

- Treat `entrypoints/background.ts` as ephemeral: no `setInterval`, no critical state held only in memory.
- Persist durable data in `chrome.storage.local` via `@wxt-dev/storage`.
- Store transient RAM-only caches (like JPEG tab thumbnails) in `chrome.storage.session`, throttled and capped (`MAX_CACHED_THUMBNAILS`).

## Security Hygiene

- Validate all runtime messages with `isExtensionMessage` / `isContentScriptMessage`.
- Validate stored URLs with `isSafeOpenUrl()` before opening tabs (`http:`/`https:` only — block `javascript:` and `data:`).
- Escape any dynamic text rendered into DOM (`textContent`, never unsanitized `innerHTML`).
- Never modify existing Chrome tab groups (`tab.groupId >= 0`) unless the user explicitly chooses to.
