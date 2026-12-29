import type { IntentCategory } from './tabIntent';

export type ExclusionScope = 'session' | 'temp' | 'url' | 'domain';

export type AccentColor = 'slate' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan' | 'purple';

export type ThemeMode = 'system' | 'light' | 'dark';

export type ActivationMode = 'overlay' | 'popup-window' | 'dashboard-tab';

export type SwitcherLayout = 'cards' | 'icons' | 'list';

export type SwitcherCardSize = 'compact' | 'comfortable' | 'large';

export type SwitcherOrder = 'mru' | 'window';

export type ChromeGroupColorName =
  'grey' | 'blue' | 'red' | 'yellow' | 'green' | 'pink' | 'purple' | 'cyan' | 'orange';

export const CHROME_GROUP_COLOR_STYLES: Record<
  ChromeGroupColorName,
  { dot: string; badge: string; border: string; label: string }
> = {
  grey: {
    dot: 'bg-slate-400',
    badge:
      'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600',
    border: 'border-slate-400',
    label: 'Grey',
  },
  blue: {
    dot: 'bg-blue-500',
    badge:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-700/60',
    border: 'border-blue-500',
    label: 'Blue',
  },
  red: {
    dot: 'bg-red-500',
    badge:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-700/60',
    border: 'border-red-500',
    label: 'Red',
  },
  yellow: {
    dot: 'bg-amber-400',
    badge:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-700/60',
    border: 'border-amber-400',
    label: 'Yellow',
  },
  green: {
    dot: 'bg-emerald-500',
    badge:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700/60',
    border: 'border-emerald-500',
    label: 'Green',
  },
  pink: {
    dot: 'bg-pink-500',
    badge:
      'bg-pink-50 text-pink-700 border-pink-200 dark:bg-pink-950/60 dark:text-pink-300 dark:border-pink-700/60',
    border: 'border-pink-500',
    label: 'Pink',
  },
  purple: {
    dot: 'bg-purple-500',
    badge:
      'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-700/60',
    border: 'border-purple-500',
    label: 'Purple',
  },
  cyan: {
    dot: 'bg-cyan-500',
    badge:
      'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-700/60',
    border: 'border-cyan-500',
    label: 'Cyan',
  },
  orange: {
    dot: 'bg-orange-500',
    badge:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-700/60',
    border: 'border-orange-500',
    label: 'Orange',
  },
};

export interface ExclusionRule {
  id: string;
  scope: ExclusionScope;
  /** Chrome tab id (used when scope is 'session' or 'temp') */
  tabId?: number;
  /** Normalized URL (used when scope is 'url' or fallback for 'temp') */
  url?: string;
  /** Hostname/domain (used when scope is 'domain') */
  domain?: string;
  /** Human-readable label shown in UI */
  label: string;
  /** Optional expiration timestamp for 'temp' scope */
  expiresAt?: number;
  /** Optional accent color for visual dot/badge */
  color: AccentColor;
  reason?: string;
  createdAt: number;
}

export interface DomainRule {
  id: string;
  domain: string;
  defaultCategory?: IntentCategory;
  autoExclude?: boolean;
  autoProtect?: boolean;
  autoSleepMinutes?: number;
  color: AccentColor;
  tag?: string;
  createdAt: number;
  updatedAt: number;
}

export interface TabActivityEntry {
  tabId: number;
  url?: string;
  lastAccessedAt: number;
  visitCount: number;
  /** True when user explicitly marks this tab as protected (keep awake / never auto-sleep) */
  protected?: boolean;
  customTag?: string;
  customColor?: AccentColor;
}

export interface TabSnapshotItem {
  url: string;
  title: string;
  favIconUrl?: string;
  pinned?: boolean;
  groupTitle?: string;
  groupColor?: string;
}

export interface TabSnapshot {
  id: string;
  name: string;
  kind?: 'window' | 'group';
  groupColor?: string;
  createdAt: number;
  tabs: TabSnapshotItem[];
}

export interface ExtensionSettings {
  theme: ThemeMode;
  activationMode: ActivationMode;
  fallbackActivationMode: 'popup-window' | 'dashboard-tab';
  switcherLayout: SwitcherLayout;
  switcherCardSize: SwitcherCardSize;
  switcherOrder: SwitcherOrder;
  /** Max tabs shown in the switcher when search is empty (0 = show all tabs) */
  switcherMaxTabs: number;
  /** If true, moving the mouse over a card selects it (off by default so resting cursor won't hijack Alt+J) */
  switcherHoverSelect: boolean;
  /** If true, releasing Alt after pressing Alt+J switches immediately (press Space, /, or click search to pin open) */
  switcherReleaseToSwitch: boolean;
  captureThumbnails: boolean;
  confirmDestructiveActions: boolean;
  sidebarCollapsed: boolean;
  defaultExclusionScope: ExclusionScope;
  defaultTempExclusionMinutes: number;
  staleThresholdMinutes: number;
  autoSleepEnabled: boolean;
  autoSleepMinutes: number;
  showActionBadge: boolean;
  hideExcludedInSwitcher: boolean;
  inAppShortcuts: {
    quickExclude: string;
    peekExcluded: string;
    closeTab: string;
    toggleProtect: string;
    switchMode: string;
  };
}

export const DEFAULT_SETTINGS: ExtensionSettings = {
  theme: 'dark',
  activationMode: 'overlay',
  fallbackActivationMode: 'popup-window',
  switcherLayout: 'cards',
  switcherCardSize: 'comfortable',
  switcherOrder: 'mru',
  switcherMaxTabs: 20,
  switcherHoverSelect: false,
  switcherReleaseToSwitch: true,
  captureThumbnails: true,
  confirmDestructiveActions: true,
  sidebarCollapsed: false,
  defaultExclusionScope: 'session',
  defaultTempExclusionMinutes: 60,
  staleThresholdMinutes: 120,
  autoSleepEnabled: false,
  autoSleepMinutes: 180,
  showActionBadge: true,
  hideExcludedInSwitcher: true,
  inAppShortcuts: {
    quickExclude: 'e',
    peekExcluded: 'x',
    closeTab: 'd',
    toggleProtect: 'p',
    switchMode: 'Tab',
  },
};

export const ACCENT_COLOR_CLASSES: Record<
  AccentColor,
  { dot: string; badge: string; text: string; hex: string }
> = {
  slate: {
    dot: 'bg-slate-400',
    badge: 'bg-slate-800/80 text-slate-300 border-slate-600/60',
    text: 'text-slate-300',
    hex: '#64748b',
  },
  indigo: {
    dot: 'bg-indigo-400',
    badge: 'bg-indigo-950/80 text-indigo-300 border-indigo-700/60',
    text: 'text-indigo-300',
    hex: '#6366f1',
  },
  emerald: {
    dot: 'bg-emerald-400',
    badge: 'bg-emerald-950/80 text-emerald-300 border-emerald-700/60',
    text: 'text-emerald-300',
    hex: '#10b981',
  },
  amber: {
    dot: 'bg-amber-400',
    badge: 'bg-amber-950/80 text-amber-300 border-amber-700/60',
    text: 'text-amber-300',
    hex: '#f59e0b',
  },
  rose: {
    dot: 'bg-rose-400',
    badge: 'bg-rose-950/80 text-rose-300 border-rose-700/60',
    text: 'text-rose-300',
    hex: '#f43f5e',
  },
  cyan: {
    dot: 'bg-cyan-400',
    badge: 'bg-cyan-950/80 text-cyan-300 border-cyan-700/60',
    text: 'text-cyan-300',
    hex: '#06b6d4',
  },
  purple: {
    dot: 'bg-purple-400',
    badge: 'bg-purple-950/80 text-purple-300 border-purple-700/60',
    text: 'text-purple-300',
    hex: '#a855f7',
  },
};

export const EXCLUSION_SCOPE_LABELS: Record<ExclusionScope, string> = {
  session: 'This Tab (Session)',
  temp: 'Temporary',
  url: 'Permanent URL',
  domain: 'Domain Rule',
};
