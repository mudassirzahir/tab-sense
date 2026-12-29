---
name: resilient-ui-states
description: Mandatory checklist enforcing complete UI states (loading, empty, error, degraded, overflow, pending, focus, confirmation) beyond the happy path.
---

# Resilient UI States Skill

Never build happy-path-only UI. Every view, list, dialog, or widget must explicitly handle all 8 states:

1. **Loading (`loading`)**: Render `Skeleton` placeholders or a subtle spinner with reserved height so layout never shifts when data arrives.
2. **Empty (`empty`)**: Distinguish between _no data yet_ vs _no search/filter matches_. Always include one concise hint or recovery button (e.g., "Clear filter", "Capture tab").
3. **Error (`error`)**: Catch every async storage/browser call. Show an inline `ErrorBanner` with a plain-English message and a **Retry** button. Never silently swallow errors with only `console.error`.
4. **Partial / Degraded (`degraded`)**:
   - Missing favicon → crisp neutral globe icon
   - Missing title → hostname or `"Untitled tab"`
   - Missing thumbnail → clean wireframe preview card
   - Restricted URL (`chrome://`, Web Store) → clear non-alarming notice + fallback path
5. **Overflow & Scale**: Test with 100+ tabs, 120-character titles, and narrow viewports. Always pair `flex-1 min-w-0` with `truncate` and keep `overflow-x-hidden` on scroll containers.
6. **Keyboard & Focus**: Full keyboard navigation, visible `:focus-visible` outlines, `Escape` closes modals/overlays, `Enter` executes primary action.
7. **Pending / Disabled (`pending`)**: Guard async buttons against double-clicks using disabled or loading states, and give crisp feedback (inline message or toast) on success/failure.
8. **Destructive Safety**: Any bulk or irreversible action (close duplicates, group ungrouped tabs, sleep stale tabs, close domain tabs, delete snapshot) must preview what will change and confirm first (respecting `confirmDestructiveActions`).
