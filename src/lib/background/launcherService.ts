import { browser, type Tabs } from 'wxt/browser';
import type {
  ChromeGroupInfo,
  GroupPreviewItem,
  LauncherCommandId,
  LauncherItem,
  LauncherMode,
  LauncherQueryResponse,
} from '@/src/types/launcher';
import { CATEGORY_DEFINITIONS } from '@/src/types/tabIntent';
import { getIntents } from '@/src/lib/storage';
import {
  addExclusion,
  getDomainRules,
  getExclusions,
  getSettings,
  getSnapshots,
  getTabActivity,
  removeExclusionForTab,
  saveSnapshot,
  toggleTabProtected,
} from '@/src/lib/storage/policies';
import { getAllThumbnails } from '@/src/lib/background/thumbnailCache';
import { fuzzyScore, parseLauncherPrefix } from '@/src/lib/utils/fuzzy';
import {
  findDuplicateTabs,
  findMatchingDomainRule,
  findMatchingExclusion,
} from '@/src/lib/utils/policyMatch';
import { extractDomain, formatShortUrl, isSafeOpenUrl } from '@/src/lib/utils/url';
import type { ChromeGroupColorName } from '@/src/types/policy';

const STATIC_COMMANDS: Array<{
  id: LauncherCommandId;
  title: string;
  subtitle: string;
  badgeText: string;
  shortcutHint?: string;
}> = [
  {
    id: 'exclude-session',
    title: 'Exclude current tab (this session)',
    subtitle: 'Hide from quick switcher until this tab is closed',
    badgeText: 'Policy',
    shortcutHint: 'Alt+Shift+E',
  },
  {
    id: 'exclude-temp-1h',
    title: 'Exclude current tab (1 hour)',
    subtitle: 'Temporarily hide from quick switcher for 60 minutes',
    badgeText: 'Temp',
  },
  {
    id: 'exclude-url',
    title: 'Exclude current URL permanently',
    subtitle: 'Always skip this exact URL in the quick switcher',
    badgeText: 'Rule',
  },
  {
    id: 'exclude-domain',
    title: 'Exclude entire domain',
    subtitle: 'Always skip all tabs from this site in the quick switcher',
    badgeText: 'Domain',
  },
  {
    id: 'unexclude-current',
    title: 'Remove exclusion from current tab',
    subtitle: 'Restore this tab to normal switching',
    badgeText: 'Policy',
  },
  {
    id: 'toggle-protect-current',
    title: 'Toggle Protect / Keep Awake on current tab',
    subtitle: 'Prevent auto-sleep and discard on this tab',
    badgeText: 'Protect',
  },
  {
    id: 'close-duplicates',
    title: 'Close duplicate tabs',
    subtitle: 'Find identical URLs across open tabs and close extras',
    badgeText: 'Cleanup',
  },
  {
    id: 'sleep-stale-tabs',
    title: 'Sleep stale tabs now',
    subtitle: 'Discard idle tabs older than your stale threshold',
    badgeText: 'Memory',
  },
  {
    id: 'group-by-domain',
    title: 'Group open tabs by domain',
    subtitle: 'Organize ungrouped tabs sharing a site into Chrome groups',
    badgeText: 'Organize',
  },
  {
    id: 'save-snapshot',
    title: 'Save current window snapshot',
    subtitle: 'Bookmark this window’s tabs and groups for later restore',
    badgeText: 'Snapshot',
  },
  {
    id: 'open-dashboard',
    title: 'Open Tab Sense Dashboard',
    subtitle: 'Full-page workspace for tabs, rules, snapshots & settings',
    badgeText: 'View',
  },
  {
    id: 'open-sidepanel',
    title: 'Open Triage Sidepanel',
    subtitle: 'View active reminders and captured tab intents',
    badgeText: 'View',
  },
  {
    id: 'open-shortcuts-settings',
    title: 'Configure Chrome Global Shortcuts',
    subtitle: 'Open chrome://extensions/shortcuts in a new tab',
    badgeText: 'Settings',
  },
];

function isExcludedByAnyRule(
  tab: Tabs.Tab,
  exclusions: Awaited<ReturnType<typeof getExclusions>>,
  domainRules: Awaited<ReturnType<typeof getDomainRules>>,
): {
  excluded: boolean;
  scope?: 'session' | 'temp' | 'url' | 'domain';
  color?: 'slate' | 'indigo' | 'emerald' | 'amber' | 'rose' | 'cyan' | 'purple';
} {
  const direct = findMatchingExclusion({ id: tab.id, url: tab.url }, exclusions);
  if (direct) {
    return { excluded: true, scope: direct.scope, color: direct.color };
  }
  const domRule = findMatchingDomainRule(tab.url, domainRules);
  if (domRule?.autoExclude) {
    return { excluded: true, scope: 'domain', color: domRule.color };
  }
  return { excluded: false };
}

export async function buildLauncherItems(
  mode: LauncherMode,
  rawQuery: string,
  includeExcluded?: boolean,
): Promise<LauncherQueryResponse> {
  const [
    tabs,
    activeTabs,
    exclusions,
    domainRules,
    activity,
    intents,
    settings,
    thumbnails,
    groups,
  ] = await Promise.all([
    browser.tabs.query({}),
    browser.tabs.query({ active: true, lastFocusedWindow: true }),
    getExclusions(true),
    getDomainRules(),
    getTabActivity(),
    getIntents(),
    getSettings(),
    mode === 'switcher' ? getAllThumbnails() : Promise.resolve({} as Record<string, string>),
    typeof browser.tabGroups?.query === 'function'
      ? browser.tabGroups.query({}).catch(() => [])
      : Promise.resolve([]),
  ]);

  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const totalOpenTabs = tabs.length;

  const activeTab = activeTabs[0] ?? tabs.find((t) => t.active);
  const { filterKind, cleanQuery } = parseLauncherPrefix(rawQuery);
  const shouldHideExcluded =
    mode === 'switcher' && settings.hideExcludedInSwitcher && !includeExcluded && !cleanQuery;

  const activeIntentByUrl = new Map(
    intents.filter((i) => i.status === 'active' || i.status === 'snoozed').map((i) => [i.url, i]),
  );

  // Build tab items ordered by MRU (lastAccessedAt descending, falling back to browser lastAccessed)
  const tabItems: LauncherItem[] = [];
  for (const tab of tabs) {
    if (tab.id === undefined) continue;
    const act = activity[String(tab.id)];
    const domRule = findMatchingDomainRule(tab.url, domainRules);
    const excState = isExcludedByAnyRule(tab, exclusions, domainRules);
    const intent = tab.url ? activeIntentByUrl.get(tab.url) : undefined;
    const isProtected = Boolean(act?.protected || domRule?.autoProtect);

    if (shouldHideExcluded && excState.excluded && !tab.active) {
      continue;
    }

    const lastAccessedAt = act?.lastAccessedAt ?? tab.lastAccessed ?? 0;
    const idleMs = Math.max(0, Date.now() - lastAccessedAt);
    const grp =
      tab.groupId !== undefined && tab.groupId >= 0 ? groupMap.get(tab.groupId) : undefined;

    tabItems.push({
      id: `tab:${tab.id}`,
      kind: 'tab',
      title: tab.title || 'Untitled Tab',
      subtitle: formatShortUrl(tab.url) || tab.url || '',
      url: tab.url,
      tabId: tab.id,
      windowId: tab.windowId,
      groupId: tab.groupId,
      groupTitle: grp?.title,
      groupColor: grp?.color as ChromeGroupColorName | undefined,
      favIconUrl: tab.favIconUrl,
      previewUrl: settings.captureThumbnails ? thumbnails[String(tab.id)] : undefined,
      active: tab.active,
      pinned: tab.pinned,
      discarded: tab.discarded,
      audible: tab.audible,
      muted: tab.mutedInfo?.muted ?? false,
      lastAccessedAt,
      idleMs,
      isExcluded: excState.excluded,
      exclusionScope: excState.scope,
      isProtected,
      category: intent?.category ?? domRule?.defaultCategory,
      accentColor: excState.color ?? act?.customColor ?? domRule?.color,
      tag: act?.customTag ?? domRule?.tag,
      badgeText: excState.excluded
        ? `Excluded (${excState.scope})`
        : isProtected
          ? 'Protected'
          : tab.discarded
            ? 'Sleeping'
            : intent
              ? CATEGORY_DEFINITIONS[intent.category].label
              : undefined,
    });
  }

  // Sort tabs respecting user's switcherOrder setting ('mru' or 'window')
  const tabIndexById = new Map(tabs.map((t) => [t.id, t.index]));
  tabItems.sort((a, b) => {
    if (mode === 'switcher' && !cleanQuery && settings.switcherOrder === 'mru') {
      if (a.active && !b.active) return 1;
      if (!a.active && b.active) return -1;
    }
    if (settings.switcherOrder === 'window') {
      if (a.windowId !== b.windowId) return (a.windowId ?? 0) - (b.windowId ?? 0);
      return (tabIndexById.get(a.tabId) ?? 0) - (tabIndexById.get(b.tabId) ?? 0);
    }
    return (b.lastAccessedAt ?? 0) - (a.lastAccessedAt ?? 0);
  });

  if (mode === 'switcher' && filterKind === 'all') {
    const cap = settings.switcherMaxTabs > 0 ? settings.switcherMaxTabs : 200;
    const scored = tabItems
      .map((item) => ({
        item,
        score: cleanQuery
          ? Math.max(fuzzyScore(cleanQuery, item.title), fuzzyScore(cleanQuery, item.subtitle))
          : 1,
      }))
      .filter((x) => x.score >= 0)
      .sort((a, b) => (cleanQuery ? b.score - a.score : 0))
      .slice(0, cleanQuery ? 30 : cap)
      .map((x) => x.item);

    return {
      items: scored,
      totalOpenTabs,
      activeTabId: activeTab?.id,
      hideExcludedInSwitcher: settings.hideExcludedInSwitcher,
      switcherLayout: settings.switcherLayout,
      switcherCardSize: settings.switcherCardSize,
      switcherOrder: settings.switcherOrder,
      switcherMaxTabs: settings.switcherMaxTabs,
      switcherHoverSelect: settings.switcherHoverSelect,
      switcherReleaseToSwitch: settings.switcherReleaseToSwitch,
      theme: settings.theme,
      inAppShortcuts: settings.inAppShortcuts,
    };
  }

  const candidates: LauncherItem[] = [];

  if (filterKind === 'all' || filterKind === 'tab') {
    candidates.push(...tabItems);
  }

  if (filterKind === 'all' || filterKind === 'command') {
    for (const cmd of STATIC_COMMANDS) {
      candidates.push({
        id: `cmd:${cmd.id}`,
        kind: 'command',
        commandId: cmd.id,
        title: cmd.title,
        subtitle: cmd.subtitle,
        badgeText: cmd.badgeText,
        shortcutHint: cmd.shortcutHint,
        accentColor: cmd.id.startsWith('exclude') ? 'amber' : 'indigo',
      });
    }
  }

  if (
    (filterKind === 'all' || filterKind === 'group') &&
    typeof browser.tabGroups?.query === 'function'
  ) {
    try {
      const groups = await browser.tabGroups.query({});
      for (const group of groups) {
        const count = tabs.filter((t) => t.groupId === group.id).length;
        candidates.push({
          id: `group:${group.id}`,
          kind: 'group',
          groupId: group.id,
          windowId: group.windowId,
          title: group.title || 'Untitled Group',
          subtitle: `${count} tab${count === 1 ? '' : 's'} • ${group.collapsed ? 'Collapsed' : 'Expanded'}`,
          badgeText: 'Group',
          accentColor: 'cyan',
        });
      }
    } catch {
      // ignore if tabGroups unavailable
    }
  }

  if (filterKind === 'all' || filterKind === 'intent') {
    for (const intent of intents.filter((i) => i.status === 'active' || i.status === 'snoozed')) {
      candidates.push({
        id: `intent:${intent.id}`,
        kind: 'intent',
        title: intent.title,
        subtitle: intent.reason
          ? `"${intent.reason}" • ${formatShortUrl(intent.url)}`
          : formatShortUrl(intent.url),
        url: intent.url,
        favIconUrl: intent.favIconUrl,
        category: intent.category,
        badgeText: CATEGORY_DEFINITIONS[intent.category].label,
        accentColor: 'emerald',
      });
    }
  }

  if (
    (filterKind === 'bookmark' || (filterKind === 'all' && cleanQuery.length >= 2)) &&
    browser.bookmarks?.search
  ) {
    try {
      const bookmarks = cleanQuery
        ? await browser.bookmarks.search(cleanQuery)
        : await browser.bookmarks.getRecent(15);
      for (const bm of bookmarks.slice(0, 15)) {
        if (!bm.url) continue;
        candidates.push({
          id: `bm:${bm.id}`,
          kind: 'bookmark',
          title: bm.title || bm.url,
          subtitle: formatShortUrl(bm.url),
          url: bm.url,
          badgeText: 'Bookmark',
          accentColor: 'purple',
        });
      }
    } catch {
      // ignore
    }
  }

  if (
    (filterKind === 'history' || (filterKind === 'all' && cleanQuery.length >= 2)) &&
    browser.history?.search
  ) {
    try {
      const historyItems = await browser.history.search({
        text: cleanQuery,
        maxResults: 15,
        startTime: Date.now() - 1000 * 60 * 60 * 24 * 14,
      });
      for (const h of historyItems) {
        if (!h.url) continue;
        candidates.push({
          id: `hist:${h.id}`,
          kind: 'history',
          title: h.title || h.url,
          subtitle: formatShortUrl(h.url),
          url: h.url,
          lastAccessedAt: h.lastVisitTime,
          badgeText: 'History',
          accentColor: 'slate',
        });
      }
    } catch {
      // ignore
    }
  }

  const kindBoost: Record<LauncherItem['kind'], number> = {
    tab: 25,
    command: 18,
    group: 16,
    intent: 14,
    bookmark: 8,
    history: 4,
  };

  const results = candidates
    .map((item) => {
      if (!cleanQuery) {
        return { item, score: kindBoost[item.kind] };
      }
      const titleScore = fuzzyScore(cleanQuery, item.title);
      const subScore = fuzzyScore(cleanQuery, item.subtitle);
      const tagScore = item.tag ? fuzzyScore(cleanQuery, item.tag) : -1;
      const best = Math.max(titleScore, subScore * 0.8, tagScore * 0.9);
      return { item, score: best >= 0 ? best + kindBoost[item.kind] : -1 };
    })
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 30)
    .map((entry) => entry.item);

  return {
    items: results,
    totalOpenTabs,
    activeTabId: activeTab?.id,
    hideExcludedInSwitcher: settings.hideExcludedInSwitcher,
    switcherLayout: settings.switcherLayout,
    switcherCardSize: settings.switcherCardSize,
    switcherOrder: settings.switcherOrder,
    switcherMaxTabs: settings.switcherMaxTabs,
    switcherHoverSelect: settings.switcherHoverSelect,
    switcherReleaseToSwitch: settings.switcherReleaseToSwitch,
    theme: settings.theme,
    inAppShortcuts: settings.inAppShortcuts,
  };
}

export async function runLauncherCommand(
  commandId: LauncherCommandId,
  explicitTabId?: number,
): Promise<{ success: boolean; message: string }> {
  const [activeTab] =
    explicitTabId !== undefined
      ? [await browser.tabs.get(explicitTabId).catch(() => undefined)]
      : await browser.tabs.query({ active: true, lastFocusedWindow: true });

  switch (commandId) {
    case 'exclude-session': {
      if (!activeTab?.id) return { success: false, message: 'No active tab found' };
      await addExclusion({
        scope: 'session',
        tabId: activeTab.id,
        url: activeTab.url,
        title: activeTab.title,
      });
      return { success: true, message: 'Excluded tab for this session' };
    }
    case 'exclude-temp-1h': {
      if (!activeTab?.id) return { success: false, message: 'No active tab found' };
      await addExclusion({
        scope: 'temp',
        tabId: activeTab.id,
        url: activeTab.url,
        title: activeTab.title,
        durationMinutes: 60,
      });
      return { success: true, message: 'Excluded tab for 1 hour' };
    }
    case 'exclude-url': {
      if (!activeTab?.url) return { success: false, message: 'No active URL found' };
      await addExclusion({
        scope: 'url',
        url: activeTab.url,
        title: activeTab.title,
      });
      return { success: true, message: 'URL permanently excluded from switcher' };
    }
    case 'exclude-domain': {
      if (!activeTab?.url) return { success: false, message: 'No active URL found' };
      const domain = extractDomain(activeTab.url);
      if (!domain) return { success: false, message: 'Cannot exclude this page type' };
      await addExclusion({
        scope: 'domain',
        url: activeTab.url,
        title: domain,
      });
      return { success: true, message: `Excluded domain: ${domain}` };
    }
    case 'unexclude-current': {
      if (!activeTab?.id) return { success: false, message: 'No active tab found' };
      const removed = await removeExclusionForTab({ id: activeTab.id, url: activeTab.url });
      return {
        success: true,
        message: removed ? 'Exclusion removed' : 'Tab was not excluded',
      };
    }
    case 'toggle-protect-current': {
      if (!activeTab?.id) return { success: false, message: 'No active tab found' };
      const isNowProtected = await toggleTabProtected(activeTab.id, activeTab.url);
      return {
        success: true,
        message: isNowProtected ? 'Tab protected (keep awake)' : 'Tab protection removed',
      };
    }
    case 'close-duplicates': {
      const tabs = await browser.tabs.query({});
      const dupGroups = findDuplicateTabs(tabs);
      let closed = 0;
      for (const group of dupGroups) {
        // Keep the active or first tab
        const sorted = [...group].sort(
          (a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)),
        );
        const toClose = sorted
          .slice(1)
          .map((t) => t.id)
          .filter((id): id is number => id !== undefined);
        if (toClose.length > 0) {
          await browser.tabs.remove(toClose);
          closed += toClose.length;
        }
      }
      return {
        success: true,
        message:
          closed > 0
            ? `Closed ${closed} duplicate tab${closed === 1 ? '' : 's'}`
            : 'No duplicate tabs found',
      };
    }
    case 'sleep-stale-tabs': {
      const count = await sleepStaleTabs(true);
      return {
        success: true,
        message:
          count > 0
            ? `Slept ${count} stale tab${count === 1 ? '' : 's'}`
            : 'No eligible stale tabs to sleep',
      };
    }
    case 'group-by-domain': {
      const preview = await getGroupByDomainPreview();
      if (preview.length === 0) {
        return {
          success: true,
          message: 'No ungrouped tabs with 2+ from the same domain (existing groups untouched)',
        };
      }
      const created = await applyGroupByDomain(preview.map((p) => p.domain));
      return {
        success: true,
        message: `Grouped ungrouped tabs into ${created} new domain group${created === 1 ? '' : 's'} (existing groups untouched)`,
      };
    }
    case 'save-snapshot': {
      const tabs = await browser.tabs.query({ currentWindow: true });
      const groups = await browser.tabGroups
        .query({ windowId: activeTab?.windowId })
        .catch(() => []);
      const groupMap = new Map(groups.map((g) => [g.id, g]));
      const items = tabs
        .filter((t) => Boolean(t.url) && !t.url?.startsWith('chrome-extension://'))
        .map((t) => {
          const grp =
            t.groupId !== undefined && t.groupId >= 0 ? groupMap.get(t.groupId) : undefined;
          return {
            url: t.url ?? '',
            title: t.title || 'Untitled',
            favIconUrl: t.favIconUrl,
            pinned: t.pinned,
            groupTitle: grp?.title,
            groupColor: grp?.color,
          };
        });
      await saveSnapshot({
        name: `Session (${items.length} tabs) • ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        tabs: items,
      });
      return { success: true, message: `Saved snapshot of ${items.length} tabs` };
    }
    case 'open-dashboard': {
      await browser.tabs.create({ url: browser.runtime.getURL('/dashboard.html'), active: true });
      return { success: true, message: 'Opened Dashboard' };
    }
    case 'open-sidepanel': {
      if (typeof chrome !== 'undefined' && chrome.sidePanel && activeTab?.windowId) {
        await chrome.sidePanel.open({ windowId: activeTab.windowId });
        return { success: true, message: 'Opened Sidepanel' };
      }
      return { success: false, message: 'Sidepanel unavailable' };
    }
    case 'open-shortcuts-settings': {
      await browser.tabs.create({ url: 'chrome://extensions/shortcuts', active: true });
      return { success: true, message: 'Opened Chrome shortcuts settings' };
    }
    default:
      return { success: false, message: 'Unknown command' };
  }
}

export async function sleepStaleTabs(forceUsingStaleThreshold = false): Promise<number> {
  const [tabs, activity, exclusions, domainRules, settings] = await Promise.all([
    browser.tabs.query({}),
    getTabActivity(),
    getExclusions(true),
    getDomainRules(),
    getSettings(),
  ]);

  if (!forceUsingStaleThreshold && !settings.autoSleepEnabled) {
    return 0;
  }

  const now = Date.now();
  const defaultMinutes = forceUsingStaleThreshold
    ? settings.staleThresholdMinutes
    : settings.autoSleepMinutes;

  let slept = 0;
  for (const tab of tabs) {
    if (tab.id === undefined || tab.active || tab.pinned || tab.audible || tab.discarded) {
      continue;
    }
    const act = activity[String(tab.id)];
    const domRule = findMatchingDomainRule(tab.url, domainRules);
    if (act?.protected || domRule?.autoProtect) continue;

    // Never silently discard excluded tabs if they are intentionally kept separate
    if (findMatchingExclusion({ id: tab.id, url: tab.url }, exclusions)) continue;

    const thresholdMinutes = domRule?.autoSleepMinutes ?? defaultMinutes;
    const lastActive = act?.lastAccessedAt ?? tab.lastAccessed ?? now;
    if (now - lastActive >= thresholdMinutes * 60_000) {
      try {
        await browser.tabs.discard(tab.id);
        slept++;
      } catch {
        // tab cannot be discarded (e.g. chrome://)
      }
    }
  }
  return slept;
}

export async function updateBadgeForTab(tabId?: number): Promise<void> {
  try {
    const settings = await getSettings();
    if (!settings.showActionBadge) {
      await browser.action.setBadgeText({ text: '' });
      return;
    }

    const tab =
      tabId !== undefined
        ? await browser.tabs.get(tabId).catch(() => undefined)
        : (await browser.tabs.query({ active: true, lastFocusedWindow: true }))[0];

    if (!tab?.id) return;

    const [exclusions, domainRules, activity, intents] = await Promise.all([
      getExclusions(true),
      getDomainRules(),
      getTabActivity(),
      getIntents(),
    ]);

    const exc = findMatchingExclusion({ id: tab.id, url: tab.url }, exclusions);
    const domRule = findMatchingDomainRule(tab.url, domainRules);
    const act = activity[String(tab.id)];
    const hasIntent = intents.some(
      (i) => i.url === tab.url && (i.status === 'active' || i.status === 'snoozed'),
    );

    if (exc || domRule?.autoExclude) {
      await browser.action.setBadgeText({ tabId: tab.id, text: 'EXC' });
      await browser.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#f59e0b' });
    } else if (act?.protected || domRule?.autoProtect) {
      await browser.action.setBadgeText({ tabId: tab.id, text: 'PRO' });
      await browser.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#10b981' });
    } else if (hasIntent) {
      await browser.action.setBadgeText({ tabId: tab.id, text: 'INT' });
      await browser.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#6366f1' });
    } else {
      await browser.action.setBadgeText({ tabId: tab.id, text: '' });
    }
  } catch {
    // ignore badge errors on closed tabs
  }
}

/**
 * Computes a NON-DESTRUCTIVE preview of ungrouped tabs sharing a domain.
 * Existing Chrome tab groups (groupId >= 0) and pinned tabs are NEVER touched.
 */
export async function getGroupByDomainPreview(): Promise<GroupPreviewItem[]> {
  const tabs = await browser.tabs.query({ currentWindow: true });
  const byDomain = new Map<string, { tabIds: number[]; titles: string[] }>();

  for (const tab of tabs) {
    if (tab.id === undefined || tab.pinned) continue;
    // CRITICAL: Skip tabs already inside an existing Chrome tab group!
    if (tab.groupId !== undefined && tab.groupId >= 0) continue;

    const domain = extractDomain(tab.url);
    if (!domain) continue;
    const entry = byDomain.get(domain) ?? { tabIds: [], titles: [] };
    entry.tabIds.push(tab.id);
    entry.titles.push(tab.title || 'Untitled Tab');
    byDomain.set(domain, entry);
  }

  return Array.from(byDomain.entries())
    .filter(([, entry]) => entry.tabIds.length >= 2)
    .map(([domain, entry]) => ({ domain, tabIds: entry.tabIds, titles: entry.titles }))
    .sort((a, b) => b.tabIds.length - a.tabIds.length);
}

/**
 * Groups ONLY ungrouped tabs belonging to the explicitly selected domains.
 */
export async function applyGroupByDomain(domains: string[]): Promise<number> {
  const allowed = new Set(domains.map((d) => d.toLowerCase()));
  const preview = await getGroupByDomainPreview();
  let created = 0;

  for (const item of preview) {
    if (!allowed.has(item.domain.toLowerCase())) continue;
    if (item.tabIds.length < 2) continue;
    const groupId = await browser.tabs.group({ tabIds: item.tabIds });
    await browser.tabGroups.update(groupId, { title: item.domain.split('.')[0] ?? item.domain });
    created++;
  }
  return created;
}

export async function getChromeGroups(): Promise<ChromeGroupInfo[]> {
  if (typeof browser.tabGroups?.query !== 'function') return [];
  const [groups, tabs] = await Promise.all([
    browser.tabGroups.query({}).catch(() => []),
    browser.tabs.query({}).catch(() => []),
  ]);
  return groups.map((g) => ({
    id: g.id,
    windowId: g.windowId,
    title: g.title || 'Untitled Group',
    color: (g.color || 'grey') as ChromeGroupColorName,
    collapsed: Boolean(g.collapsed),
    tabCount: tabs.filter((t) => t.groupId === g.id).length,
  }));
}

export async function saveGroupSnapshotById(
  groupId: number,
): Promise<{ success: boolean; message: string }> {
  const group = await browser.tabGroups.get(groupId).catch(() => undefined);
  if (!group) return { success: false, message: 'Group not found' };
  const tabs = await browser.tabs.query({ groupId });
  const validTabs = tabs
    .filter((t) => isSafeOpenUrl(t.url))
    .map((t) => ({
      url: t.url ?? '',
      title: t.title || 'Untitled Tab',
      favIconUrl: t.favIconUrl,
      pinned: false,
      groupTitle: group.title || 'Saved Group',
      groupColor: group.color || 'blue',
    }));

  if (validTabs.length === 0) {
    return { success: false, message: 'No web tabs in this group to save' };
  }

  await saveSnapshot({
    name: group.title || `Group (${validTabs.length} tabs)`,
    kind: 'group',
    groupColor: group.color || 'blue',
    tabs: validTabs,
  });

  return {
    success: true,
    message: `Saved group "${group.title || 'Untitled'}" (${validTabs.length} tabs)`,
  };
}

export async function restoreSnapshotById(
  snapshotId: string,
): Promise<{ success: boolean; message: string }> {
  const all = await getSnapshots();
  const snap = all.find((s) => s.id === snapshotId);
  if (!snap) return { success: false, message: 'Snapshot not found' };

  const createdByGroup = new Map<
    string,
    { title: string; color: ChromeGroupColorName; tabIds: number[] }
  >();
  let restored = 0;

  for (const item of snap.tabs) {
    if (!isSafeOpenUrl(item.url)) continue;
    const created = await browser.tabs.create({
      url: item.url,
      pinned: Boolean(item.pinned),
      active: false,
    });
    restored++;

    if (item.groupTitle && created.id !== undefined && !item.pinned) {
      const key = `${item.groupTitle}::${item.groupColor ?? 'grey'}`;
      const existing = createdByGroup.get(key) ?? {
        title: item.groupTitle,
        color: (item.groupColor ?? 'grey') as ChromeGroupColorName,
        tabIds: [],
      };
      existing.tabIds.push(created.id);
      createdByGroup.set(key, existing);
    }
  }

  // Recreate saved tab groups with their original titles and colors
  for (const grp of createdByGroup.values()) {
    if (grp.tabIds.length === 0) continue;
    try {
      const groupId = await browser.tabs.group({ tabIds: grp.tabIds });
      await browser.tabGroups.update(groupId, {
        title: grp.title,
        color: grp.color,
      });
    } catch {
      // ignore if tabGroups update fails
    }
  }

  return {
    success: true,
    message: `Restored ${restored} tab${restored === 1 ? '' : 's'} from "${snap.name}"`,
  };
}
