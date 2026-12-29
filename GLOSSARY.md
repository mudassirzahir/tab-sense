# GLOSSARY.md — Tab Sense Shared Vocabulary & Protocol

Use these exact terms across code, UI labels, commit messages, PRs, and prompts so everyone (humans and AI agents) stays on the same page.

---

## Product Surfaces (Where Things Live)

| Term                | File / Entrypoint                           | What It Is                                                                                                       |
| ------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Tab Switcher**    | `entrypoints/switcher.content.ts`           | Ultra-lightweight, zero-React Shadow DOM overlay injected _on demand_ strictly for fast tab switching (`Alt+J`). |
| **Command Palette** | `entrypoints/quick/` (`quick.html`)         | Reusable centered popup window for searching tabs, groups, bookmarks, history, intents, and actions (`Alt+K`).   |
| **Workspace**       | `entrypoints/dashboard/` (`dashboard.html`) | Full-page tab manager with collapsible rail: Live Tabs, Intents, Rules, Groups & Snapshots, Settings.            |
| **Popup**           | `entrypoints/popup/`                        | Toolbar action card for quick Intent capture & active-tab Policy controls.                                       |
| **Sidepanel**       | `entrypoints/sidepanel/`                    | Persistent Chrome side panel for Intent triage and reminder review.                                              |
| **Service Worker**  | `entrypoints/background.ts`                 | Ephemeral MV3 background script handling alarms, commands, badges, messaging, and tab events.                    |

> **Avoid:** "Flow Launcher", "Arc switcher", "box", "the page", "popup tab". Use the exact surface name above.

---

## Core Domain Concepts

| Term                | Definition                                                                                                |
| ------------------- | --------------------------------------------------------------------------------------------------------- |
| **Tab Intent**      | A user-captured reason _why_ a tab is open: Category, optional note, status, and optional revisit alarm.  |
| **Intent Status**   | `active` (open/tracked), `snoozed` (rescheduled), `completed` (done), `archived` (stored away).           |
| **Exclusion Rule**  | Marks a tab/URL/domain to be skipped by the **Tab Switcher**.                                             |
| **Exclusion Scope** | One of 4 scopes: `session` (until tab closes), `temp` (auto-expires), `url` (exact URL), `domain` (site). |
| **Protection**      | Flags a tab (`Keep Awake`) so manual or automatic **Sleep** sweeps never discard it.                      |
| **Domain Rule**     | Persistent per-domain default policy (color dot, tag, category, auto-exclude, auto-protect).              |
| **Sleep (Discard)** | Calls `chrome.tabs.discard()` to free RAM while keeping the tab in Chrome's tab bar.                      |
| **Stale Tab**       | An inactive, unprotected tab idle longer than the user's `staleThresholdMinutes` setting.                 |
| **Snapshot**        | Saved capture of either a **Window** or a single **Chrome Tab Group** (preserving title & color).         |
| **MRU Order**       | Most Recently Used ordering — pressing `Alt+J` puts the previous tab first for instant toggling.          |
| **Window Order**    | Left-to-right tab-bar index ordering inside each Chrome window.                                           |

---

## UI State Protocol

When reviewing or building any component, refer to states by these names:

- **`loading`** — fetching initial data (`Skeleton` / spinner with reserved layout space)
- **`empty`** — zero items exist, or zero items match active filters
- **`error`** — an API or storage call failed (always paired with a **Retry** action)
- **`degraded`** — missing optional data (favicon, thumbnail, title, restricted `chrome://` URL)
- **`pending`** — mutation in flight (button disabled / saving indicator)
- **`ready`** — normal populated view

---

## Chrome MV3 Constraints (Team Reference)

1. **Restricted pages** (`chrome://`, `chromewebstore.google.com`, `edge://`, `devtools://`): Chrome blocks script injection and thumbnail capture. Always fall back cleanly to **Command Palette** (`quick.html`) or **Workspace** (`dashboard.html`).
2. **Global shortcuts**: Chrome enforces a limit of 4 manifest `commands` with default keys and forbids extensions from programmatically editing them. Always link users to `chrome://extensions/shortcuts`.
3. **Ephemeral worker**: Chrome suspends the MV3 service worker after ~30s idle. All durable state belongs in `chrome.storage.local` (`@wxt-dev/storage`); RAM-only caches (like tiny tab thumbnails) belong in `chrome.storage.session`.
4. **In-page injection budget**: Keep `switcher.content.ts` **under 20 KB** gzipped/raw with zero framework runtime so injecting on active tabs never slows down websites.
