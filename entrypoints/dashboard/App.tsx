import { useCallback, useEffect, useMemo, useState } from 'react';
import { browser, type Tabs } from 'wxt/browser';
import { ConfirmModal } from '@/src/components/ConfirmModal';
import { LauncherPalette } from '@/src/components/LauncherPalette';
import { Tooltip } from '@/src/components/Tooltip';
import { useTheme } from '@/src/lib/hooks/useTheme';
import type { ChromeGroupInfo, GroupPreviewItem, LauncherMode } from '@/src/types/launcher';
import type { ExtensionMessage, ExtensionMessageResponse } from '@/src/types/messages';
import {
  ACCENT_COLOR_CLASSES,
  CHROME_GROUP_COLOR_STYLES,
  DEFAULT_SETTINGS,
  EXCLUSION_SCOPE_LABELS,
  type AccentColor,
  type ActivationMode,
  type ChromeGroupColorName,
  type DomainRule,
  type ExclusionRule,
  type ExclusionScope,
  type ExtensionSettings,
  type SwitcherLayout,
  type SwitcherOrder,
  type TabActivityEntry,
  type TabSnapshot,
  type ThemeMode,
} from '@/src/types/policy';
import { CATEGORY_DEFINITIONS, type IntentCategory, type TabIntent } from '@/src/types/tabIntent';
import { deleteIntent, getIntents, intentsStorage, updateIntentStatus } from '@/src/lib/storage';
import {
  deleteDomainRule,
  deleteSnapshot,
  domainRulesStorage,
  exclusionsStorage,
  getDomainRules,
  getExclusions,
  getSettings,
  getSnapshots,
  getTabActivity,
  removeExclusionById,
  settingsStorage,
  snapshotsStorage,
  tabActivityStorage,
  updateSettings,
  upsertDomainRule,
} from '@/src/lib/storage/policies';
import {
  findDuplicateTabs,
  findMatchingDomainRule,
  findMatchingExclusion,
  formatDurationShort,
  formatIdleDuration,
  formatMinutesLabel,
} from '@/src/lib/utils/policyMatch';
import { formatTimeRemaining } from '@/src/lib/utils/time';
import { extractDomain, formatShortUrl } from '@/src/lib/utils/url';
import {
  Bookmark,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  EyeOff,
  FolderKanban,
  Globe,
  Grid2x2,
  Keyboard,
  Layers,
  LayoutGrid,
  List,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
  Settings,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';

type NavSection = 'tabs' | 'intents' | 'rules' | 'snapshots' | 'settings';

interface ChromeCommandInfo {
  name?: string;
  description?: string;
  shortcut?: string;
}

const ACCENT_KEYS: AccentColor[] = [
  'slate',
  'indigo',
  'emerald',
  'amber',
  'rose',
  'cyan',
  'purple',
];

const DURATION_PRESETS = [30, 60, 120, 240, 480, 1440, 4320];
const MAX_TABS_PRESETS = [
  { value: 10, label: '10 tabs' },
  { value: 15, label: '15 tabs' },
  { value: 20, label: '20 tabs (Recommended)' },
  { value: 30, label: '30 tabs' },
  { value: 50, label: '50 tabs' },
  { value: 0, label: 'All open tabs' },
];

async function sendMsg(message: ExtensionMessage): Promise<ExtensionMessageResponse> {
  return (await browser.runtime.sendMessage(message)) as ExtensionMessageResponse;
}

export default function App() {
  const [section, setSection] = useState<NavSection>('tabs');
  const [overlayMode, setOverlayMode] = useState<LauncherMode | null>(() => {
    const mode = new URLSearchParams(window.location.search).get('mode');
    return mode === 'launcher' || mode === 'switcher' ? mode : null;
  });

  const [tabs, setTabs] = useState<Tabs.Tab[]>([]);
  const [chromeGroups, setChromeGroups] = useState<ChromeGroupInfo[]>([]);
  const [intents, setIntents] = useState<TabIntent[]>([]);
  const [exclusions, setExclusions] = useState<ExclusionRule[]>([]);
  const [domainRules, setDomainRules] = useState<DomainRule[]>([]);
  const [activity, setActivity] = useState<Record<string, TabActivityEntry>>({});
  const [snapshots, setSnapshots] = useState<TabSnapshot[]>([]);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [commands, setCommands] = useState<ChromeCommandInfo[]>([]);

  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  // Domain rule form
  const [newDomain, setNewDomain] = useState('');
  const [newDomainTag, setNewDomainTag] = useState('');
  const [newDomainColor, setNewDomainColor] = useState<AccentColor>('indigo');
  const [newDomainAutoExclude, setNewDomainAutoExclude] = useState(false);
  const [newDomainAutoProtect, setNewDomainAutoProtect] = useState(false);
  const [newDomainCategory, setNewDomainCategory] = useState<IntentCategory | ''>('');

  // Preview & confirm modal states
  const [groupPreviewOpen, setGroupPreviewOpen] = useState(false);
  const [groupPreviewItems, setGroupPreviewItems] = useState<GroupPreviewItem[]>([]);
  const [selectedGroupDomains, setSelectedGroupDomains] = useState<Set<string>>(new Set());

  const [dupesConfirmOpen, setDupesConfirmOpen] = useState(false);
  const [sleepConfirmOpen, setSleepConfirmOpen] = useState(false);
  const [pendingCloseDomain, setPendingCloseDomain] = useState<{
    domain: string;
    exceptTabId: number;
    count: number;
  } | null>(null);
  const [pendingDeleteSnapshot, setPendingDeleteSnapshot] = useState<TabSnapshot | null>(null);

  const effectiveTheme = useTheme(settings.theme);
  const collapsed = settings.sidebarCollapsed;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  }, []);

  /**
   * Optimistically updates local settings state immediately AND persists to storage
   * so every toggle/dropdown/button feels instant and never reverts.
   */
  const patchSettings = useCallback(
    async (patch: Partial<ExtensionSettings>, feedback?: string) => {
      setSettings((prev) => ({
        ...prev,
        ...patch,
        inAppShortcuts: {
          ...prev.inAppShortcuts,
          ...(patch.inAppShortcuts ?? {}),
        },
      }));
      const saved = await updateSettings(patch);
      setSettings(saved);
      if (feedback) showToast(feedback);
    },
    [showToast],
  );

  const refreshAll = useCallback(async () => {
    const [allTabs, allIntents, allExc, allDom, allAct, allSnap, currentSettings, groupRes] =
      await Promise.all([
        browser.tabs.query({}),
        getIntents(),
        getExclusions(true),
        getDomainRules(),
        getTabActivity(),
        getSnapshots(),
        getSettings(),
        sendMsg({ type: 'GET_CHROME_GROUPS', payload: {} }).catch(() => ({
          success: false,
          data: [],
        })),
      ]);
    setTabs(allTabs);
    setIntents(allIntents);
    setExclusions(allExc);
    setDomainRules(allDom);
    setActivity(allAct);
    setSnapshots(allSnap);
    setSettings(currentSettings);
    if (groupRes.success && Array.isArray(groupRes.data)) {
      setChromeGroups(groupRes.data as ChromeGroupInfo[]);
    }

    if (browser.commands?.getAll) {
      const cmds = await browser.commands.getAll().catch(() => []);
      setCommands(cmds);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    const unwatchers = [
      intentsStorage.watch(() => void refreshAll()),
      exclusionsStorage.watch(() => void refreshAll()),
      domainRulesStorage.watch(() => void refreshAll()),
      tabActivityStorage.watch(() => void refreshAll()),
      snapshotsStorage.watch(() => void refreshAll()),
      settingsStorage.watch((next) => {
        if (next) {
          setSettings((prev) => ({
            ...DEFAULT_SETTINGS,
            ...prev,
            ...next,
            inAppShortcuts: {
              ...DEFAULT_SETTINGS.inAppShortcuts,
              ...(next.inAppShortcuts ?? {}),
            },
          }));
        }
      }),
    ];
    return () => {
      for (const unwatch of unwatchers) unwatch();
    };
  }, [refreshAll]);

  const groupMap = useMemo(() => new Map(chromeGroups.map((g) => [g.id, g])), [chromeGroups]);

  const duplicateGroups = useMemo(() => findDuplicateTabs(tabs), [tabs]);
  const duplicateCount = useMemo(
    () => duplicateGroups.reduce((acc, grp) => acc + grp.length - 1, 0),
    [duplicateGroups],
  );

  const staleCandidates = useMemo(() => {
    const now = Date.now();
    return tabs.filter((tab) => {
      if (tab.id === undefined || tab.active || tab.pinned || tab.audible || tab.discarded) {
        return false;
      }
      const act = activity[String(tab.id)];
      const domRule = findMatchingDomainRule(tab.url, domainRules);
      if (act?.protected || domRule?.autoProtect) return false;
      if (findMatchingExclusion({ id: tab.id, url: tab.url }, exclusions)) return false;
      const lastActive = act?.lastAccessedAt ?? tab.lastAccessed ?? now;
      return now - lastActive >= settings.staleThresholdMinutes * 60_000;
    });
  }, [tabs, activity, domainRules, exclusions, settings.staleThresholdMinutes]);

  const stats = useMemo(() => {
    let sleeping = 0;
    let protectedCount = 0;
    let excludedCount = 0;
    for (const tab of tabs) {
      if (tab.discarded) sleeping++;
      const act = tab.id !== undefined ? activity[String(tab.id)] : undefined;
      const domRule = findMatchingDomainRule(tab.url, domainRules);
      const exc = findMatchingExclusion({ id: tab.id, url: tab.url }, exclusions);
      if (act?.protected || domRule?.autoProtect) protectedCount++;
      if (exc || domRule?.autoExclude) excludedCount++;
    }
    return {
      total: tabs.length,
      sleeping,
      protectedCount,
      excludedCount,
      duplicates: duplicateCount,
    };
  }, [tabs, activity, domainRules, exclusions, duplicateCount]);

  const filteredTabs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...tabs]
      .filter((t) => {
        if (!q) return true;
        return (
          (t.title?.toLowerCase().includes(q) ?? false) ||
          (t.url?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => {
        const aTime =
          (a.id !== undefined ? activity[String(a.id)]?.lastAccessedAt : 0) ?? a.lastAccessed ?? 0;
        const bTime =
          (b.id !== undefined ? activity[String(b.id)]?.lastAccessedAt : 0) ?? b.lastAccessed ?? 0;
        return bTime - aTime;
      });
  }, [tabs, search, activity]);

  const filteredIntents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return intents.filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        (item.reason?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [intents, search]);

  async function handleRunCommand(
    commandId:
      | 'close-duplicates'
      | 'sleep-stale-tabs'
      | 'group-by-domain'
      | 'save-snapshot'
      | 'open-shortcuts-settings',
  ) {
    const res = await sendMsg({ type: 'RUN_COMMAND', payload: { commandId } });
    if (res?.message) showToast(res.message);
    await refreshAll();
  }

  async function handleOpenGroupPreview() {
    const res = await sendMsg({ type: 'GET_GROUP_PREVIEW', payload: {} });
    const preview = (res.data as GroupPreviewItem[] | undefined) ?? [];
    if (preview.length === 0) {
      showToast('No ungrouped tabs share a domain (existing groups untouched)');
      return;
    }
    setGroupPreviewItems(preview);
    setSelectedGroupDomains(new Set(preview.map((p) => p.domain)));
    setGroupPreviewOpen(true);
  }

  async function handleConfirmGroupDomains() {
    const domains = Array.from(selectedGroupDomains);
    setGroupPreviewOpen(false);
    if (domains.length === 0) return;
    const res = await sendMsg({ type: 'APPLY_GROUP_DOMAINS', payload: { domains } });
    if (res.message) showToast(res.message);
    await refreshAll();
  }

  async function handleExclude(tabId: number, scope: ExclusionScope, durationMinutes?: number) {
    await sendMsg({
      type: 'EXCLUDE_TAB',
      payload: { tabId, scope, durationMinutes },
    });
    showToast(`Added ${EXCLUSION_SCOPE_LABELS[scope]} exclusion`);
    await refreshAll();
  }

  async function handleRemoveExclusion(ruleId: string, tabId?: number) {
    await removeExclusionById(ruleId);
    await sendMsg({ type: 'REFRESH_BADGE', payload: { tabId } });
    showToast('Exclusion removed');
    await refreshAll();
  }

  async function handleAddDomainRule(e: React.FormEvent) {
    e.preventDefault();
    if (!newDomain.trim()) return;
    await upsertDomainRule({
      domain: newDomain,
      tag: newDomainTag || undefined,
      color: newDomainColor,
      autoExclude: newDomainAutoExclude,
      autoProtect: newDomainAutoProtect,
      defaultCategory: newDomainCategory || undefined,
    });
    setNewDomain('');
    setNewDomainTag('');
    setNewDomainAutoExclude(false);
    setNewDomainAutoProtect(false);
    setNewDomainCategory('');
    await sendMsg({ type: 'REFRESH_BADGE', payload: {} });
    showToast('Domain rule saved');
    await refreshAll();
  }

  async function handleRestoreSnapshot(snapshot: TabSnapshot) {
    const res = await sendMsg({
      type: 'RESTORE_SNAPSHOT',
      payload: { snapshotId: snapshot.id },
    });
    if (res.message) showToast(res.message);
    await refreshAll();
  }

  function cycleTheme() {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const next = order[(order.indexOf(settings.theme) + 1) % order.length] ?? 'dark';
    void patchSettings({ theme: next }, `Theme: ${next}`);
  }

  const navItems: Array<{ id: NavSection; label: string; count?: number; icon: typeof Layers }> = [
    { id: 'tabs', label: 'Live Tabs', count: tabs.length, icon: Layers },
    {
      id: 'intents',
      label: 'Intents',
      count: intents.filter((i) => i.status === 'active' || i.status === 'snoozed').length,
      icon: Sparkles,
    },
    {
      id: 'rules',
      label: 'Rules & Exclusions',
      count: exclusions.length + domainRules.length,
      icon: EyeOff,
    },
    {
      id: 'snapshots',
      label: 'Groups & Snapshots',
      count: chromeGroups.length + snapshots.length,
      icon: Camera,
    },
    { id: 'settings', label: 'Settings & Keys', icon: Settings },
  ];

  const ThemeIcon = settings.theme === 'system' ? Monitor : effectiveTheme === 'dark' ? Moon : Sun;

  return (
    <div className="h-screen w-full overflow-hidden flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans">
      {/* FIXED-HEIGHT COLLAPSIBLE SIDEBAR */}
      <aside
        className={`${
          collapsed ? 'w-[68px]' : 'w-60'
        } h-screen shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 flex flex-col transition-[width] duration-200 ease-out z-20 overflow-hidden`}
      >
        <div
          className={`h-16 px-3 border-b border-slate-200 dark:border-slate-800 flex items-center shrink-0 ${
            collapsed ? 'justify-center' : 'justify-between px-4'
          }`}
        >
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
                <Sparkles className="w-4 h-4 text-white" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-bold tracking-tight truncate">Tab Sense</h1>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  Active Workspace
                </p>
              </div>
            </div>
          )}

          <Tooltip label="Expand sidebar" enabled={collapsed} side="right">
            <button
              type="button"
              onClick={() => void patchSettings({ sidebarCollapsed: !collapsed })}
              title={collapsed ? undefined : 'Collapse sidebar'}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </Tooltip>
        </div>

        <nav className="p-2.5 flex-1 flex flex-col gap-1 overflow-y-auto overflow-x-hidden min-h-0">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <Tooltip
                key={item.id}
                label={item.label}
                badge={item.count}
                enabled={collapsed}
                side="right"
                className="w-full"
              >
                <button
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full px-3 py-2.5 rounded-xl flex items-center ${
                    collapsed ? 'justify-center' : 'justify-between'
                  } text-xs font-medium transition-all ${
                    active
                      ? 'bg-indigo-50 dark:bg-indigo-600/20 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-500/40 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </span>
                  {!collapsed && item.count !== undefined && (
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0 ${
                        active
                          ? 'bg-indigo-100 dark:bg-indigo-500/30 text-indigo-700 dark:text-indigo-200'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              </Tooltip>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-slate-200 dark:border-slate-800 flex flex-col gap-1.5 shrink-0">
          <Tooltip
            label="Command Palette (Alt+K)"
            enabled={collapsed}
            side="right"
            className="w-full"
          >
            <button
              type="button"
              onClick={() => setOverlayMode('launcher')}
              className={`w-full px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center ${
                collapsed ? 'justify-center' : 'justify-between'
              } transition-colors shadow-sm`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Search className="w-3.5 h-3.5 shrink-0" />
                {!collapsed && <span className="truncate">Command Palette</span>}
              </span>
              {!collapsed && (
                <kbd className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-700/80 font-mono shrink-0">
                  Alt+K
                </kbd>
              )}
            </button>
          </Tooltip>

          <Tooltip label="Tab Switcher (Alt+J)" enabled={collapsed} side="right" className="w-full">
            <button
              type="button"
              onClick={() => setOverlayMode('switcher')}
              className={`w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium flex items-center ${
                collapsed ? 'justify-center' : 'justify-between'
              } border border-slate-200 dark:border-slate-700 transition-colors`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                {!collapsed && <span className="truncate">Tab Switcher</span>}
              </span>
              {!collapsed && (
                <kbd className="text-[9px] px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 font-mono border border-slate-200 dark:border-slate-700 shrink-0">
                  Alt+J
                </kbd>
              )}
            </button>
          </Tooltip>

          <Tooltip
            label={`Theme: ${settings.theme}`}
            enabled={collapsed}
            side="right"
            className="w-full"
          >
            <button
              type="button"
              onClick={cycleTheme}
              className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center ${
                collapsed ? 'justify-center' : 'justify-between'
              } text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <ThemeIcon className="w-3.5 h-3.5 shrink-0" />
                {!collapsed && <span className="capitalize truncate">Theme: {settings.theme}</span>}
              </span>
            </button>
          </Tooltip>
        </div>
      </aside>

      {/* INDEPENDENTLY SCROLLING MAIN PANE — ZERO HORIZONTAL SCROLL */}
      <main className="flex-1 h-screen overflow-y-auto overflow-x-hidden flex flex-col min-w-0">
        <header className="min-h-16 px-4 sm:px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-10 backdrop-blur-md shrink-0">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter tabs, URLs, intents..."
              className="w-full bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-900 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {duplicateCount > 0 && (
              <button
                type="button"
                title="Preview and close duplicate tabs"
                onClick={() =>
                  settings.confirmDestructiveActions
                    ? setDupesConfirmOpen(true)
                    : void handleRunCommand('close-duplicates')
                }
                className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700/70 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Close {duplicateCount} Dupes</span>
              </button>
            )}
            <button
              type="button"
              title="Preview ungrouped tabs to group by domain (never touches existing groups)"
              onClick={() => void handleOpenGroupPreview()}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <FolderKanban className="w-3.5 h-3.5 text-cyan-500" />
              <span>Group Ungrouped</span>
            </button>
            <button
              type="button"
              title="Preview and sleep (discard) stale unprotected tabs"
              onClick={() => {
                if (staleCandidates.length === 0) {
                  showToast('No stale unprotected tabs to sleep');
                  return;
                }
                if (settings.confirmDestructiveActions) {
                  setSleepConfirmOpen(true);
                } else {
                  void handleRunCommand('sleep-stale-tabs');
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Moon className="w-3.5 h-3.5 text-indigo-500" />
              <span>Sleep Stale</span>
            </button>
            <button
              type="button"
              title="Save current window tabs & groups as a snapshot"
              onClick={() => void handleRunCommand('save-snapshot')}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-medium flex items-center gap-1.5 transition-colors shadow-xs"
            >
              <Camera className="w-3.5 h-3.5 text-emerald-500" />
              <span>Snapshot</span>
            </button>
          </div>
        </header>

        <div className="p-4 sm:p-6 max-w-6xl w-full mx-auto flex flex-col gap-5 pb-14 min-w-0">
          {toast && (
            <div className="fixed bottom-5 right-5 z-40 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 border border-indigo-500/50 text-xs font-medium text-white shadow-2xl ts-animate-pop">
              {toast}
            </div>
          )}

          {/* LIVE TABS */}
          {section === 'tabs' && (
            <section className="flex flex-col gap-4 min-w-0">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {[
                  {
                    label: 'Open Tabs',
                    value: stats.total,
                    color: 'text-slate-900 dark:text-slate-100',
                  },
                  {
                    label: 'Sleeping',
                    value: stats.sleeping,
                    color: 'text-indigo-600 dark:text-indigo-400',
                  },
                  {
                    label: 'Protected',
                    value: stats.protectedCount,
                    color: 'text-emerald-600 dark:text-emerald-400',
                  },
                  {
                    label: 'Excluded',
                    value: stats.excludedCount,
                    color: 'text-amber-600 dark:text-amber-400',
                  },
                  {
                    label: 'Duplicates',
                    value: stats.duplicates,
                    color: 'text-rose-600 dark:text-rose-400',
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 px-4 py-3 shadow-xs min-w-0"
                  >
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {stat.label}
                    </p>
                    <p className={`text-xl font-bold tracking-tight mt-0.5 ${stat.color}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Open Tabs ({filteredTabs.length})</h2>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Sorted by recent use • Stale after{' '}
                  {formatMinutesLabel(settings.staleThresholdMinutes)}
                </span>
              </div>

              <div className="flex flex-col gap-2 min-w-0">
                {filteredTabs.map((tab) => {
                  const act = tab.id !== undefined ? activity[String(tab.id)] : undefined;
                  const exc = findMatchingExclusion({ id: tab.id, url: tab.url }, exclusions);
                  const domRule = findMatchingDomainRule(tab.url, domainRules);
                  const isExcluded = Boolean(exc || domRule?.autoExclude);
                  const isProtected = Boolean(act?.protected || domRule?.autoProtect);
                  const lastActive = act?.lastAccessedAt ?? tab.lastAccessed ?? Date.now();
                  const idleMs = Math.max(0, Date.now() - lastActive);
                  const isStale = !tab.active && idleMs >= settings.staleThresholdMinutes * 60_000;
                  const color = exc?.color ?? domRule?.color ?? (isProtected ? 'emerald' : 'slate');
                  const accent = ACCENT_COLOR_CLASSES[color];
                  const domain = extractDomain(tab.url);
                  const grp =
                    tab.groupId !== undefined && tab.groupId >= 0
                      ? groupMap.get(tab.groupId)
                      : undefined;
                  const grpStyle = grp
                    ? CHROME_GROUP_COLOR_STYLES[grp.color as ChromeGroupColorName]
                    : null;

                  return (
                    <div
                      key={tab.id ?? tab.url}
                      className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 rounded-xl px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-all shadow-xs min-w-0"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="relative shrink-0">
                          {tab.favIconUrl ? (
                            <img src={tab.favIconUrl} alt="" className="w-4 h-4 rounded" />
                          ) : (
                            <Globe className="w-4 h-4 text-slate-400" />
                          )}
                          {(isExcluded || isProtected || domRule) && (
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                                isExcluded ? 'bg-amber-400' : accent.dot
                              }`}
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <button
                              type="button"
                              title="Switch to this tab"
                              onClick={async () => {
                                if (tab.id === undefined) return;
                                if (tab.windowId !== undefined) {
                                  await browser.windows.update(tab.windowId, { focused: true });
                                }
                                await browser.tabs.update(tab.id, { active: true });
                              }}
                              className="text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 truncate max-w-full sm:max-w-md text-left"
                            >
                              {tab.title || 'Untitled Tab'}
                            </button>
                            {tab.active && (
                              <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700/60">
                                Active
                              </span>
                            )}
                            {grp && grpStyle && (
                              <span
                                className={`text-[9px] font-medium px-1.5 py-0.5 rounded border inline-flex items-center gap-1 ${grpStyle.badge}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${grpStyle.dot}`} />
                                {grp.title}
                              </span>
                            )}
                            {tab.pinned && (
                              <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                Pinned
                              </span>
                            )}
                            {tab.discarded && (
                              <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                                Sleeping
                              </span>
                            )}
                            {isStale && (
                              <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60">
                                Idle {formatDurationShort(idleMs)}
                              </span>
                            )}
                            {isExcluded && (
                              <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700/60">
                                Excluded ({exc?.scope ?? 'domain'})
                              </span>
                            )}
                            {isProtected && (
                              <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/60">
                                Protected
                              </span>
                            )}
                            {domRule?.tag && (
                              <span
                                className={`text-[9px] font-medium px-1.5 py-0.5 rounded border ${accent.badge}`}
                              >
                                {domRule.tag}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 min-w-0">
                            <span className="truncate">{formatShortUrl(tab.url)}</span>
                            {!tab.active && (
                              <span className="shrink-0 text-[10px] opacity-80">
                                • {formatIdleDuration(idleMs)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {tab.id !== undefined && (
                        <div className="flex items-center gap-1 shrink-0">
                          <select
                            aria-label="Exclude tab scope"
                            title="Exclude this tab from Quick Tab Switcher"
                            defaultValue=""
                            onChange={(e) => {
                              const val = e.target.value;
                              e.target.value = '';
                              if (!val || tab.id === undefined) return;
                              if (val === 'temp-60') void handleExclude(tab.id, 'temp', 60);
                              else void handleExclude(tab.id, val as ExclusionScope);
                            }}
                            className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2 py-1 text-[10px] text-slate-700 dark:text-slate-300 focus:outline-none focus:border-amber-500"
                          >
                            <option value="">Exclude…</option>
                            <option value="session">This session</option>
                            <option value="temp-60">Temp (1 hour)</option>
                            <option value="url">Permanent URL</option>
                            <option value="domain">Entire domain</option>
                          </select>

                          <button
                            type="button"
                            title={tab.pinned ? 'Unpin tab' : 'Pin tab'}
                            onClick={async () => {
                              if (tab.id === undefined) return;
                              await sendMsg({ type: 'PIN_TAB', payload: { tabId: tab.id } });
                              await refreshAll();
                            }}
                            className={`p-1.5 rounded-lg border transition-colors ${
                              tab.pinned
                                ? 'bg-indigo-50 dark:bg-indigo-950/70 border-indigo-200 dark:border-indigo-700 text-indigo-600 dark:text-indigo-300'
                                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400 hover:text-indigo-500'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            title={tab.mutedInfo?.muted ? 'Unmute tab' : 'Mute tab'}
                            onClick={async () => {
                              if (tab.id === undefined) return;
                              await sendMsg({ type: 'MUTE_TAB', payload: { tabId: tab.id } });
                              await refreshAll();
                            }}
                            className={`p-1.5 rounded-lg border transition-colors ${
                              tab.mutedInfo?.muted
                                ? 'bg-amber-50 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-300'
                                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400 hover:text-amber-500'
                            }`}
                          >
                            {tab.mutedInfo?.muted ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>

                          <button
                            type="button"
                            title={isProtected ? 'Remove protection' : 'Protect (keep awake)'}
                            onClick={async () => {
                              if (tab.id === undefined) return;
                              await sendMsg({
                                type: 'TOGGLE_PROTECT_TAB',
                                payload: { tabId: tab.id },
                              });
                              await refreshAll();
                            }}
                            className={`p-1.5 rounded-lg border transition-colors ${
                              isProtected
                                ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-700 text-emerald-600 dark:text-emerald-300'
                                : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400 hover:text-emerald-500'
                            }`}
                          >
                            <Shield className="w-3.5 h-3.5" />
                          </button>

                          {domain && (
                            <button
                              type="button"
                              title={`Close other ${domain} tabs`}
                              onClick={() => {
                                if (tab.id === undefined) return;
                                const count = tabs.filter(
                                  (t) =>
                                    t.id !== undefined &&
                                    !t.pinned &&
                                    t.id !== tab.id &&
                                    extractDomain(t.url) === domain,
                                ).length;
                                if (count === 0) {
                                  showToast(`No other unpinned tabs from ${domain}`);
                                  return;
                                }
                                if (settings.confirmDestructiveActions) {
                                  setPendingCloseDomain({ domain, exceptTabId: tab.id, count });
                                } else {
                                  void sendMsg({
                                    type: 'CLOSE_DOMAIN_TABS',
                                    payload: { domain, exceptTabId: tab.id },
                                  }).then(() => refreshAll());
                                }
                              }}
                              className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500 transition-colors"
                            >
                              <Layers className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            title="Close tab"
                            onClick={async () => {
                              if (tab.id === undefined) return;
                              await sendMsg({ type: 'CLOSE_TAB', payload: { tabId: tab.id } });
                              await refreshAll();
                            }}
                            className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* INTENTS */}
          {section === 'intents' && (
            <section className="flex flex-col gap-3 min-w-0">
              <h2 className="text-sm font-semibold">
                Captured Tab Intents ({filteredIntents.length})
              </h2>
              {filteredIntents.length === 0 ? (
                <div className="bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-xs text-slate-500">
                  No captured intents match your filter. Use the popup to capture a tab intent.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {filteredIntents.map((intent) => {
                    const def = CATEGORY_DEFINITIONS[intent.category];
                    return (
                      <div
                        key={intent.id}
                        className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-2 shadow-xs min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            {intent.favIconUrl ? (
                              <img src={intent.favIconUrl} alt="" className="w-4 h-4 rounded" />
                            ) : (
                              <Bookmark className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <a
                              href={intent.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 truncate flex items-center gap-1"
                            >
                              <span className="truncate">{intent.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                            </a>
                          </div>
                          <span
                            className={`text-[9px] px-2 py-0.5 rounded border shrink-0 ${def.badgeColor}`}
                          >
                            {def.label}
                          </span>
                        </div>
                        {intent.reason && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 italic bg-slate-50 dark:bg-slate-950/70 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800/80">
                            &ldquo;{intent.reason}&rdquo;
                          </p>
                        )}
                        <div className="flex items-center justify-between text-[11px] pt-1">
                          <span className="text-indigo-600 dark:text-indigo-400 flex items-center gap-1 font-medium">
                            <Clock className="w-3 h-3" />
                            {intent.remindAt ? formatTimeRemaining(intent.remindAt) : intent.status}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await updateIntentStatus(intent.id, 'completed');
                                await sendMsg({
                                  type: 'CANCEL_ALARM',
                                  payload: { intentId: intent.id },
                                });
                              }}
                              className="p-1 rounded text-slate-400 hover:text-emerald-500"
                              title="Mark Completed"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteIntent(intent.id);
                                await sendMsg({
                                  type: 'CANCEL_ALARM',
                                  payload: { intentId: intent.id },
                                });
                              }}
                              className="p-1 rounded text-slate-400 hover:text-rose-500"
                              title="Delete intent"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* RULES & EXCLUSIONS */}
          {section === 'rules' && (
            <section className="flex flex-col gap-6 min-w-0">
              <div className="flex flex-col gap-3">
                <h2 className="text-sm font-semibold">
                  Active Switcher Exclusions ({exclusions.length})
                </h2>
                {exclusions.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500">
                    No active exclusions. Press{' '}
                    <kbd className="font-mono text-slate-700 dark:text-slate-300">Alt+Shift+E</kbd>{' '}
                    on any tab to exclude it.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {exclusions.map((rule) => {
                      const accent = ACCENT_COLOR_CLASSES[rule.color];
                      return (
                        <div
                          key={rule.id}
                          className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 shadow-xs min-w-0"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${accent.dot}`} />
                            <div className="min-w-0">
                              <p className="text-xs font-medium truncate">{rule.label}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {EXCLUSION_SCOPE_LABELS[rule.scope]}
                                {rule.expiresAt
                                  ? ` • Expires in ${formatDurationShort(rule.expiresAt - Date.now())}`
                                  : ''}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleRemoveExclusion(rule.id, rule.tabId)}
                            className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 hover:text-rose-500 hover:border-rose-400 transition-colors shrink-0"
                          >
                            Remove
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-3">
                <h2 className="text-sm font-semibold">
                  Per-Domain Policies ({domainRules.length})
                </h2>
                <form
                  onSubmit={handleAddDomainRule}
                  className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-3 shadow-xs"
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      value={newDomain}
                      onChange={(e) => setNewDomain(e.target.value)}
                      placeholder="Domain (e.g. github.com)"
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                    />
                    <input
                      type="text"
                      value={newDomainTag}
                      onChange={(e) => setNewDomainTag(e.target.value)}
                      placeholder="Visual tag (e.g. Work, Docs)"
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                    />
                    <select
                      value={newDomainCategory}
                      onChange={(e) => setNewDomainCategory(e.target.value as IntentCategory | '')}
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                    >
                      <option value="">Default category (optional)</option>
                      {(Object.keys(CATEGORY_DEFINITIONS) as IntentCategory[]).map((cat) => (
                        <option key={cat} value={cat}>
                          {CATEGORY_DEFINITIONS[cat].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newDomainAutoExclude}
                          onChange={(e) => setNewDomainAutoExclude(e.target.checked)}
                        />
                        <span>Auto-exclude from switcher</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newDomainAutoProtect}
                          onChange={(e) => setNewDomainAutoProtect(e.target.checked)}
                        />
                        <span>Auto-protect (keep awake)</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        {ACCENT_KEYS.map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setNewDomainColor(key)}
                            className={`w-4 h-4 rounded-full ${ACCENT_COLOR_CLASSES[key].dot} ${
                              newDomainColor === key
                                ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
                                : 'opacity-60 hover:opacity-100'
                            }`}
                            title={`Accent color: ${key}`}
                          />
                        ))}
                      </div>
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1 shadow-sm"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Rule</span>
                      </button>
                    </div>
                  </div>
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {domainRules.map((rule) => {
                    const accent = ACCENT_COLOR_CLASSES[rule.color];
                    return (
                      <div
                        key={rule.id}
                        className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 flex items-center justify-between gap-2 shadow-xs min-w-0"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${accent.dot}`} />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{rule.domain}</p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400">
                              {[
                                rule.tag,
                                rule.autoExclude ? 'Auto-Exclude' : null,
                                rule.autoProtect ? 'Keep Awake' : null,
                                rule.defaultCategory
                                  ? CATEGORY_DEFINITIONS[rule.defaultCategory].label
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' • ') || 'Color highlight'}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteDomainRule(rule.id);
                            await refreshAll();
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-500 shrink-0"
                          title="Delete domain rule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* CHROME GROUPS & SAVED SNAPSHOTS */}
          {section === 'snapshots' && (
            <section className="flex flex-col gap-6 min-w-0">
              {/* Live Chrome Tab Groups */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">
                    Open Chrome Tab Groups ({chromeGroups.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => void handleOpenGroupPreview()}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1.5"
                  >
                    <FolderKanban className="w-3.5 h-3.5 text-cyan-500" />
                    <span>Preview Auto-Group (Ungrouped Only)</span>
                  </button>
                </div>

                {chromeGroups.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500">
                    No open Chrome tab groups right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {chromeGroups.map((group) => {
                      const style =
                        CHROME_GROUP_COLOR_STYLES[group.color] ?? CHROME_GROUP_COLOR_STYLES.grey;
                      return (
                        <div
                          key={group.id}
                          className={`bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 border-l-4 ${style.border} rounded-xl p-4 flex items-center justify-between gap-3 shadow-xs min-w-0`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${style.dot}`} />
                              <p className="text-xs font-semibold truncate">{group.title}</p>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              {group.tabCount} tab{group.tabCount === 1 ? '' : 's'} • {style.label}{' '}
                              • {group.collapsed ? 'Collapsed' : 'Expanded'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              title="Jump to this group in Chrome"
                              onClick={() =>
                                void sendMsg({
                                  type: 'FOCUS_TAB_GROUP',
                                  payload: { groupId: group.id },
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium transition-colors"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              title="Save this group (with its color & title) as a snapshot"
                              onClick={async () => {
                                const res = await sendMsg({
                                  type: 'SAVE_GROUP_SNAPSHOT',
                                  payload: { groupId: group.id },
                                });
                                if (res.message) showToast(res.message);
                                await refreshAll();
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-600/20 border border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-600 hover:text-white text-xs font-medium transition-colors"
                            >
                              Save Group
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Saved Snapshots */}
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">Saved Snapshots ({snapshots.length})</h2>
                  <button
                    type="button"
                    onClick={() => void handleRunCommand('save-snapshot')}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium flex items-center gap-1.5"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Save Current Window</span>
                  </button>
                </div>
                {snapshots.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-xs text-slate-500">
                    No snapshots saved yet. Save a window or any Chrome group above to restore it
                    later with its original group colors.
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {snapshots.map((snap) => {
                      const gStyle = snap.groupColor
                        ? CHROME_GROUP_COLOR_STYLES[snap.groupColor as ChromeGroupColorName]
                        : null;
                      return (
                        <div
                          key={snap.id}
                          className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-xs min-w-0"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              {gStyle && (
                                <span
                                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${gStyle.dot}`}
                                />
                              )}
                              <p className="text-xs font-semibold truncate">{snap.name}</p>
                              <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 shrink-0">
                                {snap.kind === 'group' ? 'Group' : 'Window'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {snap.tabs.length} tab{snap.tabs.length === 1 ? '' : 's'} •{' '}
                              {new Date(snap.createdAt).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              title="Restore tabs (and recreate saved Chrome groups with colors)"
                              onClick={() => void handleRestoreSnapshot(snap)}
                              className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-600/20 border border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-600 hover:text-white text-xs font-medium transition-colors"
                            >
                              Restore
                            </button>
                            <button
                              type="button"
                              title="Delete snapshot"
                              onClick={() => {
                                if (settings.confirmDestructiveActions) {
                                  setPendingDeleteSnapshot(snap);
                                } else {
                                  void deleteSnapshot(snap.id).then(() => refreshAll());
                                }
                              }}
                              className="p-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-500"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SETTINGS & SHORTCUTS */}
          {section === 'settings' && (
            <section className="flex flex-col gap-6 max-w-3xl min-w-0">
              {/* Activation mode */}
              <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-4 shadow-xs">
                <h2 className="text-sm font-semibold">Activation & Window Style</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Choose how the Command Palette and Quick Tab Switcher open when you press their
                  shortcut. In-Page Overlay injects only on-demand for minimal background usage.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'overlay',
                        title: 'In-Page Overlay',
                        desc: 'Floats over the active tab with backdrop (no new tab or window)',
                      },
                      {
                        id: 'popup-window',
                        title: 'Centered Popup Window',
                        desc: 'Single reusable floating window (works even on chrome:// pages)',
                      },
                      {
                        id: 'dashboard-tab',
                        title: 'Single Workspace Tab',
                        desc: 'Focuses one reusable dashboard tab instead of spawning duplicates',
                      },
                    ] as Array<{ id: ActivationMode; title: string; desc: string }>
                  ).map((opt) => {
                    const active = settings.activationMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          void patchSettings(
                            { activationMode: opt.id },
                            `Activation mode: ${opt.title}`,
                          )
                        }
                        className={`p-3 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-indigo-50 dark:bg-indigo-600/20 border-indigo-400 dark:border-indigo-500 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <p className="text-xs font-semibold">{opt.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                {settings.activationMode === 'overlay' && (
                  <label className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                    <span className="text-slate-600 dark:text-slate-300">
                      Fallback on restricted pages (e.g. chrome://)
                    </span>
                    <select
                      value={settings.fallbackActivationMode}
                      onChange={(e) =>
                        void patchSettings(
                          {
                            fallbackActivationMode: e.target.value as
                              'popup-window' | 'dashboard-tab',
                          },
                          'Fallback mode updated',
                        )
                      }
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <option value="popup-window">Centered Popup Window</option>
                      <option value="dashboard-tab">Single Workspace Tab</option>
                    </select>
                  </label>
                )}
              </div>

              {/* Switcher layout, order & 100+ tab cap */}
              <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-4 shadow-xs">
                <h2 className="text-sm font-semibold">Quick Tab Switcher Behavior</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'cards',
                        title: 'Preview Cards',
                        desc: 'Focused card enlarges while siblings stay aligned',
                        icon: LayoutGrid,
                      },
                      {
                        id: 'icons',
                        title: 'Icon Strip',
                        desc: 'Clean grid of site icons & titles',
                        icon: Grid2x2,
                      },
                      {
                        id: 'list',
                        title: 'Compact List',
                        desc: 'Dense vertical list for fast scanning',
                        icon: List,
                      },
                    ] as Array<{
                      id: SwitcherLayout;
                      title: string;
                      desc: string;
                      icon: typeof List;
                    }>
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = settings.switcherLayout === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          void patchSettings({ switcherLayout: opt.id }, `Layout: ${opt.title}`)
                        }
                        className={`p-3 rounded-xl border text-left transition-all ${
                          active
                            ? 'bg-indigo-50 dark:bg-indigo-600/20 border-indigo-400 dark:border-indigo-500 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <Icon className="w-4 h-4 text-indigo-500 mb-1.5" />
                        <p className="text-xs font-semibold">{opt.title}</p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-slate-500 dark:text-slate-400">Tab cycling order</span>
                    <select
                      value={settings.switcherOrder}
                      onChange={(e) =>
                        void patchSettings(
                          { switcherOrder: e.target.value as SwitcherOrder },
                          'Switcher order updated',
                        )
                      }
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2"
                    >
                      <option value="mru">Most Recently Used (recommended)</option>
                      <option value="window">Window Tab Bar Order (top to bottom)</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-slate-500 dark:text-slate-400">
                      Max tabs shown initially (for 100+ tab speed)
                    </span>
                    <select
                      value={settings.switcherMaxTabs}
                      onChange={(e) =>
                        void patchSettings(
                          { switcherMaxTabs: Number(e.target.value) },
                          'Max switcher tabs updated',
                        )
                      }
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2"
                    >
                      {MAX_TABS_PRESETS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.captureThumbnails}
                    onChange={(e) =>
                      void patchSettings(
                        { captureThumbnails: e.target.checked },
                        e.target.checked ? 'Tab previews enabled' : 'Tab previews disabled',
                      )
                    }
                  />
                  <span>
                    Capture lightweight tab preview thumbnails (RAM-only session cache, max 24 tabs)
                  </span>
                </label>
              </div>

              {/* Appearance */}
              <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-3 shadow-xs">
                <h2 className="text-sm font-semibold">Appearance</h2>
                <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 self-start">
                  {(
                    [
                      { id: 'light', label: 'Light', icon: Sun },
                      { id: 'dark', label: 'Dark', icon: Moon },
                      { id: 'system', label: 'System', icon: Monitor },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = settings.theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => void patchSettings({ theme: opt.id }, `Theme: ${opt.label}`)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                          active
                            ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Global Shortcuts */}
              <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Keyboard className="w-4 h-4 text-indigo-500" />
                    <h2 className="text-sm font-semibold">Chrome Global Shortcuts</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRunCommand('open-shortcuts-settings')}
                    className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-600/20 border border-indigo-200 dark:border-indigo-500/40 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-600 hover:text-white text-xs font-medium transition-colors"
                  >
                    Remap in Chrome ↗
                  </button>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chrome prevents extensions from changing global shortcuts directly. Remap them in{' '}
                  <code className="text-indigo-600 dark:text-indigo-300">
                    chrome://extensions/shortcuts
                  </code>
                  . Press <kbd className="font-mono">Alt+J</kbd> repeatedly while the Tab Switcher
                  is open to cycle through tabs.
                </p>
                <div className="flex flex-col gap-2">
                  {commands
                    .filter((c) => c.name && c.name !== '_execute_action')
                    .map((cmd) => (
                      <div
                        key={cmd.name}
                        className="flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5"
                      >
                        <span className="text-xs">{cmd.description || cmd.name}</span>
                        <kbd className="text-[11px] font-mono px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-300 shrink-0">
                          {cmd.shortcut || 'Not set'}
                        </kbd>
                      </div>
                    ))}
                </div>
              </div>

              {/* In-extension shortcuts */}
              <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-4 shadow-xs">
                <h2 className="text-sm font-semibold">In-Extension Shortcuts (Inside Overlay)</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {(
                    [
                      ['quickExclude', 'Quick exclude tab (Alt + key)'],
                      ['peekExcluded', 'Peek excluded tabs (Alt + key)'],
                      ['toggleProtect', 'Toggle protect tab (Alt + key)'],
                      ['closeTab', 'Close selected tab (Alt + key)'],
                    ] as const
                  ).map(([field, label]) => (
                    <label
                      key={field}
                      className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2"
                    >
                      <span className="text-slate-700 dark:text-slate-300">{label}</span>
                      <input
                        type="text"
                        maxLength={1}
                        value={settings.inAppShortcuts[field]}
                        onChange={(e) => {
                          const val = e.target.value.slice(-1).toLowerCase();
                          if (!val) return;
                          void patchSettings(
                            { inAppShortcuts: { ...settings.inAppShortcuts, [field]: val } },
                            `Shortcut set to Alt+${val.toUpperCase()}`,
                          );
                        }}
                        className="w-10 text-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md py-1 font-mono text-indigo-600 dark:text-indigo-300 uppercase focus:outline-none focus:border-indigo-500"
                      />
                    </label>
                  ))}
                </div>
              </div>

              {/* Safety & Policies */}
              <div className="bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col gap-4 shadow-xs">
                <h2 className="text-sm font-semibold">Active Tab Policies & Safety</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-slate-500 dark:text-slate-400">Stale tab threshold</span>
                    <select
                      value={settings.staleThresholdMinutes}
                      onChange={(e) =>
                        void patchSettings(
                          { staleThresholdMinutes: Number(e.target.value) },
                          'Stale threshold updated',
                        )
                      }
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2"
                    >
                      {DURATION_PRESETS.map((m) => (
                        <option key={m} value={m}>
                          {formatMinutesLabel(m)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-slate-500 dark:text-slate-400">
                      Auto-sleep idle threshold
                    </span>
                    <select
                      value={settings.autoSleepMinutes}
                      onChange={(e) =>
                        void patchSettings(
                          { autoSleepMinutes: Number(e.target.value) },
                          'Auto-sleep threshold updated',
                        )
                      }
                      className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2"
                    >
                      {DURATION_PRESETS.map((m) => (
                        <option key={m} value={m}>
                          {formatMinutesLabel(m)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-col gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.confirmDestructiveActions}
                      onChange={(e) =>
                        void patchSettings(
                          { confirmDestructiveActions: e.target.checked },
                          e.target.checked ? 'Confirmations enabled' : 'Confirmations disabled',
                        )
                      }
                    />
                    <span>
                      Show preview &amp; confirmation before destructive or bulk actions (grouping,
                      closing duplicates, sleeping tabs)
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.autoSleepEnabled}
                      onChange={(e) =>
                        void patchSettings(
                          { autoSleepEnabled: e.target.checked },
                          e.target.checked ? 'Auto-sleep enabled' : 'Auto-sleep disabled',
                        )
                      }
                    />
                    <span>
                      Automatically sleep (discard) unprotected stale tabs every 5 minutes
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.hideExcludedInSwitcher}
                      onChange={(e) =>
                        void patchSettings(
                          { hideExcludedInSwitcher: e.target.checked },
                          'Switcher filter updated',
                        )
                      }
                    />
                    <span>Hide excluded tabs by default in the Quick Tab Switcher</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.showActionBadge}
                      onChange={(e) => {
                        void patchSettings({ showActionBadge: e.target.checked }, 'Badge updated');
                        void sendMsg({ type: 'REFRESH_BADGE', payload: {} });
                      }}
                    />
                    <span>Show policy badge (EXC / PRO / INT) on extension toolbar icon</span>
                  </label>
                </div>
              </div>
            </section>
          )}
        </div>
      </main>

      {/* PREVIEW & CONFIRM MODALS */}
      <ConfirmModal
        open={groupPreviewOpen}
        title="Group Ungrouped Tabs by Domain"
        description="Existing Chrome tab groups and pinned tabs will NOT be touched. Choose which new groups to create:"
        confirmLabel={`Create ${selectedGroupDomains.size} Group${selectedGroupDomains.size === 1 ? '' : 's'}`}
        confirmDisabled={selectedGroupDomains.size === 0}
        onConfirm={() => void handleConfirmGroupDomains()}
        onCancel={() => setGroupPreviewOpen(false)}
      >
        <div className="flex flex-col gap-2">
          {groupPreviewItems.map((grp) => {
            const checked = selectedGroupDomains.has(grp.domain);
            return (
              <label
                key={grp.domain}
                className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => {
                    setSelectedGroupDomains((prev) => {
                      const next = new Set(prev);
                      if (next.has(grp.domain)) next.delete(grp.domain);
                      else next.add(grp.domain);
                      return next;
                    });
                  }}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{grp.domain}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 shrink-0">
                      {grp.tabIds.length} tabs
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-1">
                    {grp.titles.slice(0, 3).join(' • ')}
                    {grp.titles.length > 3 ? ` +${grp.titles.length - 3} more` : ''}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </ConfirmModal>

      <ConfirmModal
        open={dupesConfirmOpen}
        title="Close Duplicate Tabs?"
        description={`This will keep 1 copy of each URL and close ${duplicateCount} duplicate tab${duplicateCount === 1 ? '' : 's'}.`}
        confirmLabel={`Close ${duplicateCount} Duplicate${duplicateCount === 1 ? '' : 's'}`}
        tone="danger"
        onConfirm={() => {
          setDupesConfirmOpen(false);
          void handleRunCommand('close-duplicates');
        }}
        onCancel={() => setDupesConfirmOpen(false)}
      >
        <div className="flex flex-col gap-2">
          {duplicateGroups.map((grp, idx) => (
            <div
              key={grp[0]?.url ?? idx}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-2"
            >
              <span className="text-xs truncate">{formatShortUrl(grp[0]?.url)}</span>
              <span className="text-[10px] px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 shrink-0">
                Close {grp.length - 1}
              </span>
            </div>
          ))}
        </div>
      </ConfirmModal>

      <ConfirmModal
        open={sleepConfirmOpen}
        title="Sleep Stale Tabs?"
        description={`${staleCandidates.length} unprotected tab${staleCandidates.length === 1 ? '' : 's'} idle longer than ${formatMinutesLabel(settings.staleThresholdMinutes)} will be discarded to free memory (they stay in your tab bar and reload when clicked).`}
        confirmLabel={`Sleep ${staleCandidates.length} Tab${staleCandidates.length === 1 ? '' : 's'}`}
        onConfirm={() => {
          setSleepConfirmOpen(false);
          void handleRunCommand('sleep-stale-tabs');
        }}
        onCancel={() => setSleepConfirmOpen(false)}
      >
        <div className="flex flex-col gap-1.5">
          {staleCandidates.slice(0, 12).map((t) => (
            <div
              key={t.id}
              className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-xs truncate"
            >
              {t.title || t.url}
            </div>
          ))}
          {staleCandidates.length > 12 && (
            <p className="text-[11px] text-slate-500 pt-1">
              +{staleCandidates.length - 12} more stale tabs
            </p>
          )}
        </div>
      </ConfirmModal>

      <ConfirmModal
        open={Boolean(pendingCloseDomain)}
        title={`Close ${pendingCloseDomain?.count ?? 0} Tabs from ${pendingCloseDomain?.domain ?? ''}?`}
        description="The tab you clicked and any pinned tabs will stay open."
        confirmLabel={`Close ${pendingCloseDomain?.count ?? 0} Tabs`}
        tone="danger"
        onConfirm={() => {
          const target = pendingCloseDomain;
          setPendingCloseDomain(null);
          if (!target) return;
          void sendMsg({
            type: 'CLOSE_DOMAIN_TABS',
            payload: { domain: target.domain, exceptTabId: target.exceptTabId },
          }).then((res) => {
            if (res.message) showToast(res.message);
            void refreshAll();
          });
        }}
        onCancel={() => setPendingCloseDomain(null)}
      />

      <ConfirmModal
        open={Boolean(pendingDeleteSnapshot)}
        title="Delete Snapshot?"
        description={`"${pendingDeleteSnapshot?.name ?? ''}" (${pendingDeleteSnapshot?.tabs.length ?? 0} tabs) will be permanently removed.`}
        confirmLabel="Delete Snapshot"
        tone="danger"
        onConfirm={() => {
          const target = pendingDeleteSnapshot;
          setPendingDeleteSnapshot(null);
          if (!target) return;
          void deleteSnapshot(target.id).then(() => {
            showToast('Snapshot deleted');
            void refreshAll();
          });
        }}
        onCancel={() => setPendingDeleteSnapshot(null)}
      />

      {overlayMode && (
        <LauncherPalette
          initialMode={overlayMode}
          onClose={() => {
            setOverlayMode(null);
            if (window.location.search.includes('mode=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
          onNotify={(msg) => showToast(msg)}
        />
      )}
    </div>
  );
}
