import type {
  AccentColor,
  ChromeGroupColorName,
  ExclusionScope,
  SwitcherCardSize,
  SwitcherLayout,
  SwitcherOrder,
  ThemeMode,
} from './policy';
import type { IntentCategory } from './tabIntent';

export type LauncherMode = 'launcher' | 'switcher';

export type LauncherItemKind = 'tab' | 'group' | 'bookmark' | 'history' | 'intent' | 'command';

export interface LauncherItem {
  id: string;
  kind: LauncherItemKind;
  title: string;
  subtitle: string;
  url?: string;
  tabId?: number;
  windowId?: number;
  groupId?: number;
  groupTitle?: string;
  groupColor?: ChromeGroupColorName;
  favIconUrl?: string;
  previewUrl?: string;
  active?: boolean;
  pinned?: boolean;
  discarded?: boolean;
  audible?: boolean;
  muted?: boolean;
  lastAccessedAt?: number;
  idleMs?: number;
  isExcluded?: boolean;
  exclusionScope?: ExclusionScope;
  isProtected?: boolean;
  category?: IntentCategory;
  accentColor?: AccentColor;
  tag?: string;
  commandId?: LauncherCommandId;
  badgeText?: string;
  /** Shortcut hint shown on the right for commands */
  shortcutHint?: string;
}

export type LauncherCommandId =
  | 'exclude-session'
  | 'exclude-temp-1h'
  | 'exclude-url'
  | 'exclude-domain'
  | 'unexclude-current'
  | 'toggle-protect-current'
  | 'close-duplicates'
  | 'sleep-stale-tabs'
  | 'group-by-domain'
  | 'save-snapshot'
  | 'open-dashboard'
  | 'open-sidepanel'
  | 'open-shortcuts-settings';

export interface LauncherQueryResponse {
  items: LauncherItem[];
  totalOpenTabs: number;
  activeTabId?: number;
  hideExcludedInSwitcher: boolean;
  switcherLayout: SwitcherLayout;
  switcherCardSize: SwitcherCardSize;
  switcherOrder: SwitcherOrder;
  switcherMaxTabs: number;
  switcherHoverSelect: boolean;
  switcherReleaseToSwitch: boolean;
  theme: ThemeMode;
  inAppShortcuts: {
    quickExclude: string;
    peekExcluded: string;
    closeTab: string;
    toggleProtect: string;
    switchMode: string;
  };
}

export interface GroupPreviewItem {
  domain: string;
  tabIds: number[];
  titles: string[];
}

export interface ChromeGroupInfo {
  id: number;
  windowId: number;
  title: string;
  color: ChromeGroupColorName;
  collapsed: boolean;
  tabCount: number;
}
