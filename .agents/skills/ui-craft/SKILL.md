---
name: ui-craft
description: Precision UI, visual hierarchy, and restrained motion rules for Tab Sense (zero generic AI slop).
---

# UI Craft & Motion Skill

Follow these principles whenever creating or editing UI components in Tab Sense.

## Visual Restraint

- Use **neutral Zinc surfaces** with **hairline 1px borders** and **one accent color** (Cobalt `#2563EB` / `#3B82F6`).
- Avoid purple/indigo gradients, glowing neon shadows, excessive pill badges, or decorative sparkles.
- Use `BrandMark` (`src/components/BrandMark.tsx`) for the Tab Sense identity. Never substitute generic icon-pack logos.
- Use `tabular-nums` for all numeric counts, timestamps, and badge numbers.
- Ensure every interactive element shows `cursor: pointer` and a crisp `:focus-visible` ring.

## Motion Discipline

- Animate **only `transform` and `opacity`** — never animate `width`/`height`/`top`/`left` on heavy lists.
- Keep durations short and snappy:
  - Micro hover/color: `100–140ms ease-out`
  - Overlay/dialog enter: `140–180ms cubic-bezier(0.16, 1, 0.3, 1)`
  - Press feedback: `active:scale-[0.98]`
- No bouncy springs or distracting loops in productivity interfaces.
- Always honor `@media (prefers-reduced-motion: reduce)`.
- Keyboard selection changes inside the **Tab Switcher** must feel **instant** (no laggy fade delays).

## Composition

- Reuse primitives from `src/components/ui/` (`Button`, `Badge`, `Card`, `Input`, `Switch`, `Dialog`, `Tooltip`, `Skeleton`, `StateBlock`).
- Favor generous breathing room inside cards, clear 1-line primary labels, and concise muted secondary metadata.
- Keep popups and quick windows tightly sized to their content with zero horizontal scroll (`overflow-x-hidden`, `min-w-0` + `truncate`).
