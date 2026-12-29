import type { ChromeGroupColorName, SwitcherCardSize } from '@/src/types/policy';

/**
 * Single source of truth for Tab Sense Zinc + Cobalt tokens & card metrics.
 * Consumed by both React surfaces and the pure-DOM Tab Switcher so colors
 * and sizing never drift out of sync.
 */
export const TS_TOKENS = {
  light: {
    bg: '#fafafa',
    surface: '#ffffff',
    surface2: '#f4f4f5',
    border: '#e4e4e7',
    text: '#09090b',
    muted: '#71717a',
    accent: '#2563eb',
    accentSoft: '#eff6ff',
    warn: '#d97706',
    ok: '#059669',
    danger: '#dc2626',
    scroll: '#d4d4d8',
  },
  dark: {
    bg: '#09090b',
    surface: '#111113',
    surface2: '#18181b',
    border: '#27272a',
    text: '#fafafa',
    muted: '#a1a1aa',
    accent: '#3b82f6',
    accentSoft: 'rgba(59, 130, 246, 0.14)',
    warn: '#f59e0b',
    ok: '#10b981',
    danger: '#ef4444',
    scroll: '#3f3f46',
  },
} as const;

export const SWITCHER_CARD_METRICS: Record<
  SwitcherCardSize,
  { width: number; thumbHeight: number; shellMaxWidth: number; minTrackHeight: number }
> = {
  compact: { width: 168, thumbHeight: 90, shellMaxWidth: 880, minTrackHeight: 166 },
  comfortable: { width: 212, thumbHeight: 118, shellMaxWidth: 1020, minTrackHeight: 204 },
  large: { width: 260, thumbHeight: 146, shellMaxWidth: 1140, minTrackHeight: 240 },
};

export const CHROME_GROUP_HEX: Record<ChromeGroupColorName, string> = {
  grey: '#71717a',
  blue: '#3b82f6',
  red: '#ef4444',
  yellow: '#f59e0b',
  green: '#10b981',
  pink: '#ec4899',
  purple: '#a855f7',
  cyan: '#06b6d4',
  orange: '#f97316',
};
