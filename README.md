# Tab Sense

An active, intent-driven Chrome Extension (Manifest V3) built with **WXT**, **React**, **TypeScript**, and **Tailwind CSS**.

Instead of dumping tabs into a passive bookmark graveyard, Tab Sense lets you capture _why_ a tab is open (Quick Lookup, Today Only, Course & Study, Reference Tool), add a short note, and schedule reliable Chrome alarm notifications to revisit it.

## Project Structure

```text
tab-sense/
├── entrypoints/
│   ├── background.ts          # MV3 service worker (alarms, notifications, message handler)
│   ├── popup/                 # Toolbar popup (fast intent tagging for active tab)
│   └── sidepanel/             # Sidepanel workspace (search, filter, snooze, triage)
├── src/
│   ├── lib/
│   │   ├── storage/           # Type-safe @wxt-dev/storage wrapper
│   │   └── utils/             # Time calculation helpers + unit tests
│   ├── types/                 # Shared TypeScript interfaces & runtime messages
│   └── style.css              # Tailwind CSS entry
├── public/icons/              # Extension icons (16, 48, 128)
├── .github/                   # CI workflow & PR template
└── wxt.config.ts              # WXT & Manifest V3 configuration
```

## Prerequisites

- **Node.js** 22+
- **pnpm** (`corepack enable` or install globally)
- **Google Chrome**

## Getting Started

1. Install dependencies:

   ```bash
   pnpm install
   ```

2. Start development mode:

   ```bash
   pnpm dev
   ```

   WXT builds the extension into `.output/chrome-mv3/` and watches for changes.

3. Load the extension in Chrome:
   - Open `chrome://extensions`
   - Turn on **Developer mode** (top right)
   - Click **Load unpacked**
   - Select `.output/chrome-mv3/`

4. Debug each part:
   - **Popup / Sidepanel:** Right-click inside the UI → **Inspect**
   - **Background service worker:** On `chrome://extensions`, click **Inspect views: service worker** under Tab Sense

## Available Scripts

| Command             | Purpose                                                      |
| :------------------ | :----------------------------------------------------------- |
| `pnpm dev`          | Start WXT dev build with live reload                         |
| `pnpm build`        | Build production bundle into `.output/chrome-mv3/`           |
| `pnpm zip`          | Create zip archive in `.output/` for Chrome Web Store        |
| `pnpm typecheck`    | Run TypeScript checks (`tsc --noEmit`)                       |
| `pnpm lint`         | Run ESLint                                                   |
| `pnpm format`       | Format files with Prettier                                   |
| `pnpm format:check` | Verify formatting without modifying files                    |
| `pnpm test`         | Run Vitest unit tests                                        |
| `pnpm check`        | Run `typecheck`, `lint`, `format:check`, and `test` together |

## Git & GitHub Workflow

1. Create a feature branch from `main`:
   ```bash
   git checkout -b feat/your-feature
   ```
2. Make focused commits using Conventional Commits (e.g. `feat: add snooze preset`, `fix: cancel stale alarm on delete`).
3. Run `pnpm check && pnpm build` before pushing.
4. Open a Pull Request on GitHub — `.github/workflows/ci.yml` automatically verifies types, lint, formatting, tests, and the production build.
