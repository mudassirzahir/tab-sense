# DESIGN.md — Tab Sense Design System & UI Rules

This document is the single source of truth for Tab Sense's visual language, motion, component architecture, and **mandatory resilient UI states**. All contributors and AI agents must follow it.

---

## 1. Brand Identity (Anti-Slop Principles)

- **Logo (`BrandMark`)**: Two crisp overlapping geometric tab planes (`src/components/BrandMark.tsx`). Monochrome ink on light/dark surfaces or pure white inside a solid neutral/cobalt square. **Never** use generic sparkle, magic-wand, brain, or neon-gradient icons as the brand logo.
- **Voice**: Calm, fast, utility-first. Short labels, plain English, zero hype.
- **No third-party product names**: Never reference external launcher or browser brands in code, manifest, or UI copy.

---

## 2. Color Palette & Surface Hierarchy

We use **Zinc neutrals** with **one disciplined signature accent (Cobalt `#2563EB` / `#3B82F6`)**. No purple-indigo gradients, no glowing drop shadows.

| Role              | Light Mode              | Dark Mode               | Token             |
| ----------------- | ----------------------- | ----------------------- | ----------------- |
| App Canvas        | `#FAFAFA` (zinc-50)     | `#09090B` (zinc-950)    | `--ts-bg`         |
| Surface / Card    | `#FFFFFF`               | `#111113`               | `--ts-surface`    |
| Elevated / Hover  | `#F4F4F5` (zinc-100)    | `#18181B` (zinc-900)    | `--ts-surface-2`  |
| Border (Hairline) | `#E4E4E7` (zinc-200)    | `#27272A` (zinc-800)    | `--ts-border`     |
| Text Primary      | `#09090B` (zinc-950)    | `#FAFAFA` (zinc-50)     | `--ts-text`       |
| Text Muted        | `#71717A` (zinc-500)    | `#A1A1AA` (zinc-400)    | `--ts-text-muted` |
| Primary Accent    | `#2563EB` (blue-600)    | `#3B82F6` (blue-500)    | `--ts-accent`     |
| Excluded / Warn   | `#D97706` (amber-600)   | `#F59E0B` (amber-500)   | semantic          |
| Protected / OK    | `#059669` (emerald-600) | `#10B981` (emerald-500) | semantic          |
| Destructive       | `#DC2626` (red-600)     | `#EF4444` (red-500)     | semantic          |

---

## 3. Typography, Spacing & Radii

- **Font stack**: System UI sans (`ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif`) for instant load and native OS feel. Monospace (`ui-monospace, SFMono-Regular, Menlo, monospace`) only for keyboard caps (`<kbd>`) and URLs/codes.
- **Scale**:
  - Page / Dialog title: `15px–16px`, `font-semibold`, `tracking-tight`
  - Section heading: `13px`, `font-semibold`
  - Body / Primary row: `12.5px–13px`, `font-medium`
  - Secondary metadata: `11px–11.5px`, muted ink
  - Badge / Kbd: `10px`, `font-medium`
- **Tabular numerals**: Use `tabular-nums` for counts, stats, timestamps, and badges so numbers never jitter when updating.
- **Radii**: Controls `rounded-md` (6px), Cards/Rows `rounded-lg` (8px), Dialogs/Switcher shell `rounded-xl` (12px). Hairline `1px` borders instead of heavy shadows.
- **Cursors**: Every enabled interactive element uses `cursor: pointer`. Disabled uses `cursor: not-allowed`.

---

## 4. Motion & Interaction Rules

- **Animate only `transform` and `opacity`** (GPU-composited, zero layout thrash).
- **Fast, crisp easing**:
  - Enter: `cubic-bezier(0.16, 1, 0.3, 1)` (`140ms–180ms`)
  - Exit / hover color: `100ms–140ms ease-out`
  - Tactile button press: `active:scale-[0.98]`
- **No bouncy or slow transitions** (>250ms feels sluggish in a productivity tool).
- **Zero delay on keyboard navigation** in the Tab Switcher — instant highlight updates while cycling.
- **Respect `prefers-reduced-motion: reduce`**: disable non-essential motion cleanly.

---

## 5. Component Architecture (shadcn/ui Primitives)

All extension React pages (`popup`, `sidepanel`, `quick`, `dashboard`) MUST compose from **`src/components/ui/`** rather than repeating ad-hoc Tailwind classes:

- `Button` (`cva` variants: `default`, `secondary`, `outline`, `ghost`, `destructive`, sizes: `sm`, `default`, `icon`)
- `Badge` (`default`, `secondary`, `outline`, `accent`, `warning`, `success`, `destructive`)
- `Card` (`Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`)
- `Input`
- `Switch` (Radix UI accessible toggle)
- `Dialog` (Radix UI accessible modal with focus trap, Escape handling, and portal)
- `Tooltip` (Radix UI accessible hover-only tooltip with collision detection — never stuck after click)
- `Skeleton` (loading shimmer placeholder)
- `StateBlock` (`EmptyState`, `ErrorBanner`, `LoadingRows`)

**Exception — Injected Tab Switcher (`entrypoints/switcher.content.ts`)**:
Must remain **zero-React, zero-Radix, pure DOM + inline Shadow DOM CSS** (~10–15 KB total) so injecting on active web pages is instant and featherweight.

---

## 6. Mandatory Resilient UI States (Never Ship Happy-Path Only!)

Before marking any view, surface, or widget complete, verify **all 8 states**:

1. **Loading**: Initial render shows a subtle `Skeleton` or loading state with stable height (no layout jump / flash of "No data").
2. **Empty**: Distinct, calm empty state explaining _why_ it's empty and offering **one clear next action** (e.g. "Clear filter" or "Capture current tab").
3. **Error + Retry**: Caught async failures render an inline `ErrorBanner` with the human-readable error and a **Retry** button — never silent `console.error` or stuck spinner.
4. **Partial / Degraded**: Handle missing favicons (fallback monochrome globe), missing tab titles (fallback hostname or `"Untitled tab"`), missing thumbnails (clean wireframe placeholder), and `chrome://` restricted pages gracefully.
5. **Overflow & Long Content**: Apply `min-w-0` + `truncate` on all flex text children, test 100+ character titles/URLs, enforce `overflow-x-hidden` on root layouts, and handle 100+ open tabs cleanly.
6. **Keyboard & Focus**: Visible `:focus-visible` ring, logical tab order, `Escape` closes dialogs/overlays, `Enter` confirms primary action, and `stopPropagation()` inside in-page overlays so host sites don't steal keys.
7. **Pending / Disabled**: Async actions disable their trigger or show subtle pending feedback so double-clicks never fire duplicate mutations.
8. **Destructive Safety**: Bulk or irreversible actions (close duplicates, sleep stale tabs, group ungrouped tabs, delete snapshot) show a **preview & confirmation** dialog before mutating state.
