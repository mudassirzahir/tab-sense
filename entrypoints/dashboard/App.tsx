import { useCallback, useEffect, useMemo, useState } from 'react';
import { browser, type Tabs } from 'wxt/browser';
import { BrandMark } from '@/src/components/BrandMark';
import { ConfirmModal } from '@/src/components/ConfirmModal';
import { LauncherPalette } from '@/src/components/LauncherPalette';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/src/components/ui/card';
import { Input } from '@/src/components/ui/input';
import { Switch } from '@/src/components/ui/switch';
import { TooltipProvider, UITooltip } from '@/src/components/ui/tooltip';
import { EmptyState, ErrorBanner, LoadingRows } from '@/src/components/ui/state-block';
import { useTheme } from '@/src/lib/hooks/useTheme';
import type { ChromeGroupInfo, GroupPreviewItem, LauncherMode } from '@/src/types/launcher';
import {
  isContentScriptMessage,
  type ExtensionMessage,
  type ExtensionMessageResponse,
} from '@/src/types/messages';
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
  type SwitcherCardSize,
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
import { extractDomain, formatShortUrl, isSafeOpenUrl } from '@/src/lib/utils/url';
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
  SlidersHorizontal,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';

type NavSection = 'tabs' | 'intents' | 'rules' | 'snapshots' | 'settings';
type SettingsTab = 'general' | 'switcher' | 'shortcuts' | 'safety';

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
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [overlayMode, setOverlayMode] = useState<LauncherMode | null>(() => {
    const mode = new URLSearchParams(window.location.search).get('mode');
    return mode === 'launcher' || mode === 'switcher' ? mode : null;
  });
  const [cycleSignal, setCycleSignal] = useState<{
    seq: number;
    direction: 'next' | 'prev';
  } | null>(null);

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
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newDomain, setNewDomain] = useState('');
  const [newDomainTag, setNewDomainTag] = useState('');
  const [newDomainColor, setNewDomainColor] = useState<AccentColor>('indigo');
  const [newDomainAutoExclude, setNewDomainAutoExclude] = useState(false);
  const [newDomainAutoProtect, setNewDomainAutoProtect] = useState(false);
  const [newDomainCategory, setNewDomainCategory] = useState<IntentCategory | ''>('');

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
    window.setTimeout(() => setToast(null), 2400);
  }, []);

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
    setLoadError(null);
    try {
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
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    } finally {
      setLoading(false);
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

    function onRuntimeMessage(message: unknown) {
      if (!isContentScriptMessage(message)) return undefined;
      if (message.type === 'TOGGLE_LAUNCHER_OVERLAY') {
        setOverlayMode((cur) => {
          if (cur === message.payload.mode && message.payload.cycleIfOpen) {
            setCycleSignal((prev) => ({
              seq: (prev?.seq ?? 0) + 1,
              direction: message.payload.reverse ? 'prev' : 'next',
            }));
            return cur;
          }
          return cur === message.payload.mode ? null : message.payload.mode;
        });
      } else if (message.type === 'CYCLE_SWITCHER') {
        setCycleSignal((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          direction: message.payload.direction,
        }));
      }
      return undefined;
    }
    browser.runtime.onMessage.addListener(onRuntimeMessage);

    return () => {
      for (const unwatch of unwatchers) unwatch();
      browser.runtime.onMessage.removeListener(onRuntimeMessage);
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
    await sendMsg({ type: 'EXCLUDE_TAB', payload: { tabId, scope, durationMinutes } });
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
    const res = await sendMsg({ type: 'RESTORE_SNAPSHOT', payload: { snapshotId: snapshot.id } });
    if (res.message) showToast(res.message);
    await refreshAll();
  }

  function cycleTheme() {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const next = order[(order.indexOf(settings.theme) + 1) % order.length] ?? 'dark';
    void patchSettings({ theme: next }, `Theme: ${next}`);
  }

  const primaryNav: Array<{ id: NavSection; label: string; count?: number; icon: typeof Layers }> =
    [
      { id: 'tabs', label: 'Live Tabs', count: tabs.length, icon: Layers },
      {
        id: 'intents',
        label: 'Intents',
        count: intents.filter((i) => i.status === 'active' || i.status === 'snoozed').length,
        icon: Bookmark,
      },
      {
        id: 'rules',
        label: 'Rules',
        count: exclusions.length + domainRules.length,
        icon: EyeOff,
      },
      {
        id: 'snapshots',
        label: 'Groups & Snapshots',
        count: chromeGroups.length + snapshots.length,
        icon: Camera,
      },
    ];

  const settingsTabs: Array<{ id: SettingsTab; label: string; icon: typeof Settings }> = [
    { id: 'general', label: 'General', icon: SlidersHorizontal },
    { id: 'switcher', label: 'Tab Switcher', icon: Zap },
    { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
    { id: 'safety', label: 'Policies & Safety', icon: Shield },
  ];

  const ThemeIcon = settings.theme === 'system' ? Monitor : effectiveTheme === 'dark' ? Moon : Sun;

  return (
    <TooltipProvider delayDuration={180}>
      <div className="h-screen w-full overflow-hidden flex bg-zinc-50 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 font-sans">
        {/* FIXED-HEIGHT COLLAPSIBLE SIDEBAR (Settings anchored at bottom) */}
        <aside
          className={`${
            collapsed ? 'w-[60px]' : 'w-60'
          } h-screen shrink-0 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] flex flex-col transition-[width] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] z-20 overflow-hidden select-none`}
        >
          {/* Brand + Toggle */}
          <div className="h-14 px-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between shrink-0">
            <div
              className={`flex items-center gap-2.5 min-w-0 overflow-hidden transition-opacity duration-150 ${
                collapsed ? 'w-0 opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              <BrandMark size={22} />
              <div className="min-w-0 leading-tight whitespace-nowrap">
                <h1 className="text-[13px] font-semibold tracking-tight">Tab Sense</h1>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400">Workspace</p>
              </div>
            </div>

            <UITooltip label="Expand sidebar" enabled={collapsed} side="right">
              <button
                type="button"
                onClick={() => void patchSettings({ sidebarCollapsed: !collapsed })}
                title={collapsed ? undefined : 'Collapse sidebar'}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className={`h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors ${
                  collapsed ? 'mx-auto' : ''
                }`}
              >
                {collapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            </UITooltip>
          </div>

          {/* Primary Nav */}
          <nav className="p-2 flex-1 flex flex-col gap-0.5 overflow-y-auto overflow-x-hidden min-h-0">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <UITooltip
                  key={item.id}
                  label={item.label}
                  badge={item.count}
                  enabled={collapsed}
                  side="right"
                >
                  <button
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`h-9 w-full rounded-md flex items-center transition-colors ${
                      collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                    } text-xs font-medium ${
                      active
                        ? 'bg-zinc-100 dark:bg-zinc-800/90 text-zinc-950 dark:text-zinc-50'
                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 hover:text-zinc-950 dark:hover:text-zinc-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600 dark:text-blue-400' : ''}`}
                      />
                      {!collapsed && (
                        <span className="truncate whitespace-nowrap">{item.label}</span>
                      )}
                    </span>
                    {!collapsed && item.count !== undefined && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 font-medium tabular-nums shrink-0">
                        {item.count}
                      </span>
                    )}
                  </button>
                </UITooltip>
              );
            })}

            <div className="my-2 border-t border-zinc-200 dark:border-zinc-800" />

            <UITooltip label="Command Palette (Alt+K)" enabled={collapsed} side="right">
              <button
                type="button"
                onClick={() => setOverlayMode('launcher')}
                className={`h-8 w-full rounded-md flex items-center transition-colors text-xs font-medium bg-blue-600 hover:bg-blue-700 text-white ${
                  collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  {!collapsed && (
                    <span className="truncate whitespace-nowrap">Command Palette</span>
                  )}
                </span>
                {!collapsed && (
                  <kbd className="text-[9px] px-1 py-0.5 rounded bg-blue-700/80 font-mono shrink-0">
                    Alt+K
                  </kbd>
                )}
              </button>
            </UITooltip>

            <UITooltip label="Tab Switcher (Alt+J)" enabled={collapsed} side="right">
              <button
                type="button"
                onClick={() => setOverlayMode('switcher')}
                className={`mt-1 h-8 w-full rounded-md flex items-center transition-colors text-xs font-medium border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 ${
                  collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Zap className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  {!collapsed && <span className="truncate whitespace-nowrap">Tab Switcher</span>}
                </span>
                {!collapsed && (
                  <kbd className="text-[9px] px-1 py-0.5 rounded bg-white dark:bg-zinc-950 text-zinc-500 font-mono border border-zinc-200 dark:border-zinc-700 shrink-0">
                    Alt+J
                  </kbd>
                )}
              </button>
            </UITooltip>
          </nav>

          {/* Bottom-Anchored Footer: Theme + Settings */}
          <div className="p-2 border-t border-zinc-200 dark:border-zinc-800 flex flex-col gap-0.5 shrink-0">
            <UITooltip label={`Theme: ${settings.theme}`} enabled={collapsed} side="right">
              <button
                type="button"
                onClick={cycleTheme}
                className={`h-8 w-full rounded-md flex items-center gap-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors ${
                  collapsed ? 'justify-center px-0' : 'px-2.5'
                }`}
              >
                <ThemeIcon className="w-4 h-4 shrink-0" />
                {!collapsed && (
                  <span className="capitalize truncate whitespace-nowrap">
                    Theme: {settings.theme}
                  </span>
                )}
              </button>
            </UITooltip>

            <UITooltip label="Settings" enabled={collapsed} side="right">
              <button
                type="button"
                onClick={() => setSection('settings')}
                className={`h-9 w-full rounded-md flex items-center gap-2.5 text-xs font-medium transition-colors ${
                  collapsed ? 'justify-center px-0' : 'px-2.5'
                } ${
                  section === 'settings'
                    ? 'bg-zinc-100 dark:bg-zinc-800/90 text-zinc-950 dark:text-zinc-50'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50 hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                <Settings
                  className={`w-4 h-4 shrink-0 ${
                    section === 'settings' ? 'text-blue-600 dark:text-blue-400' : ''
                  }`}
                />
                {!collapsed && <span className="truncate whitespace-nowrap">Settings</span>}
              </button>
            </UITooltip>
          </div>
        </aside>

        {/* INDEPENDENTLY SCROLLING MAIN PANE */}
        <main className="flex-1 h-screen overflow-y-auto overflow-x-hidden flex flex-col min-w-0">
          <header className="min-h-14 px-4 sm:px-6 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-white/85 dark:bg-[#111113]/85 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-10 backdrop-blur-md shrink-0">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter tabs, URLs, intents…"
                className="pl-8"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {duplicateCount > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                  title="Preview and close duplicate tabs"
                  onClick={() =>
                    settings.confirmDestructiveActions
                      ? setDupesConfirmOpen(true)
                      : void handleRunCommand('close-duplicates')
                  }
                >
                  <Copy className="w-3 h-3" />
                  <span>Close {duplicateCount} Dupes</span>
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                title="Preview ungrouped tabs to group by domain (never touches existing groups)"
                onClick={() => void handleOpenGroupPreview()}
              >
                <FolderKanban className="w-3 h-3" />
                <span>Group Ungrouped</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                title="Preview and sleep (discard) stale unprotected tabs"
                onClick={() => {
                  if (staleCandidates.length === 0) {
                    showToast('No stale unprotected tabs to sleep');
                    return;
                  }
                  if (settings.confirmDestructiveActions) setSleepConfirmOpen(true);
                  else void handleRunCommand('sleep-stale-tabs');
                }}
              >
                <Moon className="w-3 h-3" />
                <span>Sleep Stale</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                title="Save current window tabs & groups as a snapshot"
                onClick={() => void handleRunCommand('save-snapshot')}
              >
                <Camera className="w-3 h-3" />
                <span>Snapshot</span>
              </Button>
            </div>
          </header>

          <div className="p-4 sm:p-6 max-w-6xl w-full mx-auto flex flex-col gap-5 pb-14 min-w-0">
            {loadError && <ErrorBanner message={loadError} onRetry={() => void refreshAll()} />}
            {toast && (
              <div className="fixed bottom-5 right-5 z-40 px-3.5 py-2 rounded-lg bg-zinc-900 dark:bg-zinc-800 border border-zinc-700 text-xs font-medium text-white shadow-lg ts-animate-pop">
                {toast}
              </div>
            )}

            {/* LIVE TABS */}
            {section === 'tabs' && loading && <LoadingRows count={6} />}
            {section === 'tabs' && !loading && (
              <section className="flex flex-col gap-4 min-w-0">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {[
                    {
                      label: 'Open Tabs',
                      value: stats.total,
                      cls: 'text-zinc-950 dark:text-zinc-50',
                    },
                    {
                      label: 'Sleeping',
                      value: stats.sleeping,
                      cls: 'text-zinc-700 dark:text-zinc-300',
                    },
                    {
                      label: 'Protected',
                      value: stats.protectedCount,
                      cls: 'text-emerald-600 dark:text-emerald-400',
                    },
                    {
                      label: 'Excluded',
                      value: stats.excludedCount,
                      cls: 'text-amber-600 dark:text-amber-400',
                    },
                    {
                      label: 'Duplicates',
                      value: stats.duplicates,
                      cls: 'text-red-600 dark:text-red-400',
                    },
                  ].map((stat) => (
                    <Card key={stat.label} className="px-3.5 py-2.5 min-w-0">
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {stat.label}
                      </p>
                      <p
                        className={`text-lg font-semibold tabular-nums tracking-tight mt-0.5 ${stat.cls}`}
                      >
                        {stat.value}
                      </p>
                    </Card>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[13px] font-semibold">Open Tabs ({filteredTabs.length})</h2>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    Sorted by recent use • Stale after{' '}
                    {formatMinutesLabel(settings.staleThresholdMinutes)}
                  </span>
                </div>

                {filteredTabs.length === 0 ? (
                  <EmptyState
                    title={search ? 'No matching tabs' : 'No open tabs'}
                    description={
                      search ? 'Try clearing your filter.' : 'Open a tab to manage it here.'
                    }
                    actionLabel={search ? 'Clear filter' : undefined}
                    onAction={search ? () => setSearch('') : undefined}
                  />
                ) : (
                  <div className="flex flex-col gap-1.5 min-w-0">
                    {filteredTabs.map((tab) => {
                      const act = tab.id !== undefined ? activity[String(tab.id)] : undefined;
                      const exc = findMatchingExclusion({ id: tab.id, url: tab.url }, exclusions);
                      const domRule = findMatchingDomainRule(tab.url, domainRules);
                      const isExcluded = Boolean(exc || domRule?.autoExclude);
                      const isProtected = Boolean(act?.protected || domRule?.autoProtect);
                      const lastActive = act?.lastAccessedAt ?? tab.lastAccessed ?? Date.now();
                      const idleMs = Math.max(0, Date.now() - lastActive);
                      const isStale =
                        !tab.active && idleMs >= settings.staleThresholdMinutes * 60_000;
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
                          className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] hover:border-zinc-300 dark:hover:border-zinc-700 px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition-colors min-w-0"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            {tab.favIconUrl ? (
                              <img
                                src={tab.favIconUrl}
                                alt=""
                                className="w-4 h-4 rounded shrink-0"
                              />
                            ) : (
                              <Globe className="w-4 h-4 text-zinc-400 shrink-0" />
                            )}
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
                                  className="text-xs font-medium text-zinc-950 dark:text-zinc-50 hover:text-blue-600 dark:hover:text-blue-400 truncate max-w-full sm:max-w-md text-left"
                                >
                                  {tab.title || 'Untitled tab'}
                                </button>
                                {tab.active && <Badge variant="accent">Active</Badge>}
                                {grp && grpStyle && (
                                  <span
                                    className={`text-[10px] font-medium px-1.5 py-0.5 rounded border inline-flex items-center gap-1 ${grpStyle.badge}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${grpStyle.dot}`} />
                                    {grp.title}
                                  </span>
                                )}
                                {tab.pinned && <Badge>Pinned</Badge>}
                                {tab.discarded && <Badge>Sleeping</Badge>}
                                {isStale && (
                                  <Badge variant="destructive">
                                    Idle {formatDurationShort(idleMs)}
                                  </Badge>
                                )}
                                {isExcluded && (
                                  <Badge variant="warning">
                                    Excluded ({exc?.scope ?? 'domain'})
                                  </Badge>
                                )}
                                {isProtected && <Badge variant="success">Protected</Badge>}
                                {domRule?.tag && <Badge>{domRule.tag}</Badge>}
                              </div>
                              <div className="flex items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 min-w-0">
                                <span className="truncate">{formatShortUrl(tab.url)}</span>
                                {!tab.active && (
                                  <span className="shrink-0 text-[10px] tabular-nums opacity-80">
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
                                title="Exclude this tab from the Tab Switcher"
                                defaultValue=""
                                onChange={(e) => {
                                  const val = e.target.value;
                                  e.target.value = '';
                                  if (!val || tab.id === undefined) return;
                                  if (val === 'temp-60') void handleExclude(tab.id, 'temp', 60);
                                  else void handleExclude(tab.id, val as ExclusionScope);
                                }}
                                className="h-7 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 text-[10.5px] text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-blue-500"
                              >
                                <option value="">Exclude…</option>
                                <option value="session">This session</option>
                                <option value="temp-60">Temp (1 hour)</option>
                                <option value="url">Permanent URL</option>
                                <option value="domain">Entire domain</option>
                              </select>

                              <Button
                                variant={tab.pinned ? 'secondary' : 'ghost'}
                                size="icon-sm"
                                title={tab.pinned ? 'Unpin tab' : 'Pin tab'}
                                onClick={async () => {
                                  if (tab.id === undefined) return;
                                  await sendMsg({ type: 'PIN_TAB', payload: { tabId: tab.id } });
                                  await refreshAll();
                                }}
                              >
                                <Pin
                                  className={`w-3.5 h-3.5 ${tab.pinned ? 'text-blue-500' : ''}`}
                                />
                              </Button>

                              <Button
                                variant={tab.mutedInfo?.muted ? 'secondary' : 'ghost'}
                                size="icon-sm"
                                title={tab.mutedInfo?.muted ? 'Unmute tab' : 'Mute tab'}
                                onClick={async () => {
                                  if (tab.id === undefined) return;
                                  await sendMsg({ type: 'MUTE_TAB', payload: { tabId: tab.id } });
                                  await refreshAll();
                                }}
                              >
                                {tab.mutedInfo?.muted ? (
                                  <VolumeX className="w-3.5 h-3.5 text-amber-500" />
                                ) : (
                                  <Volume2 className="w-3.5 h-3.5" />
                                )}
                              </Button>

                              <Button
                                variant={isProtected ? 'secondary' : 'ghost'}
                                size="icon-sm"
                                title={isProtected ? 'Remove protection' : 'Protect (keep awake)'}
                                onClick={async () => {
                                  if (tab.id === undefined) return;
                                  await sendMsg({
                                    type: 'TOGGLE_PROTECT_TAB',
                                    payload: { tabId: tab.id },
                                  });
                                  await refreshAll();
                                }}
                              >
                                <Shield
                                  className={`w-3.5 h-3.5 ${
                                    isProtected ? 'text-emerald-600 dark:text-emerald-400' : ''
                                  }`}
                                />
                              </Button>

                              {domain && (
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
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
                                >
                                  <Layers className="w-3.5 h-3.5" />
                                </Button>
                              )}

                              <Button
                                variant="ghost"
                                size="icon-sm"
                                title="Close tab"
                                onClick={async () => {
                                  if (tab.id === undefined) return;
                                  await sendMsg({ type: 'CLOSE_TAB', payload: { tabId: tab.id } });
                                  await refreshAll();
                                }}
                              >
                                <Trash2 className="w-3.5 h-3.5 text-zinc-400 hover:text-red-500" />
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* INTENTS */}
            {section === 'intents' && (
              <section className="flex flex-col gap-3 min-w-0">
                <h2 className="text-[13px] font-semibold">
                  Captured Tab Intents ({filteredIntents.length})
                </h2>
                {loading ? (
                  <LoadingRows count={4} />
                ) : filteredIntents.length === 0 ? (
                  <EmptyState
                    title="No captured intents"
                    description="Use the toolbar popup on any tab to capture why you're keeping it open."
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {filteredIntents.map((intent) => (
                      <Card key={intent.id} className="p-3.5 flex flex-col gap-2 min-w-0">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            {intent.favIconUrl ? (
                              <img
                                src={intent.favIconUrl}
                                alt=""
                                className="w-4 h-4 rounded shrink-0"
                              />
                            ) : (
                              <Globe className="w-4 h-4 text-zinc-400 shrink-0" />
                            )}
                            <a
                              href={isSafeOpenUrl(intent.url) ? intent.url : undefined}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-medium hover:text-blue-600 dark:hover:text-blue-400 truncate flex items-center gap-1"
                            >
                              <span className="truncate">{intent.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0 opacity-50" />
                            </a>
                          </div>
                          <Badge>{CATEGORY_DEFINITIONS[intent.category].label}</Badge>
                        </div>
                        {intent.reason && (
                          <p className="text-[11.5px] text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 rounded-md border border-zinc-200 dark:border-zinc-800">
                            {intent.reason}
                          </p>
                        )}
                        <div className="flex items-center justify-between text-[11px] pt-1">
                          <span className="text-zinc-500 flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            {intent.remindAt ? formatTimeRemaining(intent.remindAt) : intent.status}
                          </span>
                          <div className="flex items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Mark Completed"
                              onClick={async () => {
                                await updateIntentStatus(intent.id, 'completed');
                                await sendMsg({
                                  type: 'CANCEL_ALARM',
                                  payload: { intentId: intent.id },
                                });
                              }}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Delete intent"
                              onClick={async () => {
                                await deleteIntent(intent.id);
                                await sendMsg({
                                  type: 'CANCEL_ALARM',
                                  payload: { intentId: intent.id },
                                });
                              }}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-zinc-400 hover:text-red-500" />
                            </Button>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* RULES & EXCLUSIONS */}
            {section === 'rules' && (
              <section className="flex flex-col gap-6 min-w-0">
                <div className="flex flex-col gap-2.5">
                  <h2 className="text-[13px] font-semibold">
                    Active Exclusions ({exclusions.length})
                  </h2>
                  {exclusions.length === 0 ? (
                    <EmptyState
                      title="No active exclusions"
                      description="Press Alt+Shift+E on any tab to skip it in the Tab Switcher."
                    />
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {exclusions.map((rule) => {
                        const accent = ACCENT_COLOR_CLASSES[rule.color];
                        return (
                          <Card
                            key={rule.id}
                            className="px-3.5 py-2.5 flex items-center justify-between gap-3 min-w-0"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${accent.dot}`} />
                              <div className="min-w-0">
                                <p className="text-xs font-medium truncate">{rule.label}</p>
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                                  {EXCLUSION_SCOPE_LABELS[rule.scope]}
                                  {rule.expiresAt
                                    ? ` • Expires in ${formatDurationShort(rule.expiresAt - Date.now())}`
                                    : ''}
                                </p>
                              </div>
                            </div>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => void handleRemoveExclusion(rule.id, rule.tabId)}
                            >
                              Remove
                            </Button>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3">
                  <h2 className="text-[13px] font-semibold">
                    Per-Domain Rules ({domainRules.length})
                  </h2>
                  <Card>
                    <CardContent>
                      <form onSubmit={handleAddDomainRule} className="flex flex-col gap-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          <Input
                            required
                            value={newDomain}
                            onChange={(e) => setNewDomain(e.target.value)}
                            placeholder="Domain (e.g. github.com)"
                          />
                          <Input
                            value={newDomainTag}
                            onChange={(e) => setNewDomainTag(e.target.value)}
                            placeholder="Tag (e.g. Work, Docs)"
                          />
                          <select
                            value={newDomainCategory}
                            onChange={(e) =>
                              setNewDomainCategory(e.target.value as IntentCategory | '')
                            }
                            className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5 text-xs focus:outline-none focus:border-blue-500"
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
                          <div className="flex flex-wrap items-center gap-4 text-xs">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <Switch
                                checked={newDomainAutoExclude}
                                onCheckedChange={setNewDomainAutoExclude}
                              />
                              <span>Auto-exclude</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <Switch
                                checked={newDomainAutoProtect}
                                onCheckedChange={setNewDomainAutoProtect}
                              />
                              <span>Auto-protect</span>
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
                                      ? 'ring-2 ring-blue-500 ring-offset-2 ring-offset-white dark:ring-offset-zinc-950'
                                      : 'opacity-55 hover:opacity-100'
                                  }`}
                                  title={`Accent: ${key}`}
                                />
                              ))}
                            </div>
                            <Button type="submit" variant="accent" size="sm">
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Rule</span>
                            </Button>
                          </div>
                        </div>
                      </form>
                    </CardContent>
                  </Card>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {domainRules.map((rule) => {
                      const accent = ACCENT_COLOR_CLASSES[rule.color];
                      return (
                        <Card
                          key={rule.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${accent.dot}`} />
                            <div className="min-w-0">
                              <p className="text-xs font-medium truncate">{rule.domain}</p>
                              <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                                {[
                                  rule.tag,
                                  rule.autoExclude ? 'Auto-Exclude' : null,
                                  rule.autoProtect ? 'Keep Awake' : null,
                                  rule.defaultCategory
                                    ? CATEGORY_DEFINITIONS[rule.defaultCategory].label
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(' • ') || 'Highlight only'}
                              </p>
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            title="Delete rule"
                            onClick={async () => {
                              await deleteDomainRule(rule.id);
                              await refreshAll();
                            }}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-zinc-400 hover:text-red-500" />
                          </Button>
                        </Card>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* GROUPS & SNAPSHOTS */}
            {section === 'snapshots' && (
              <section className="flex flex-col gap-6 min-w-0">
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[13px] font-semibold">
                      Open Chrome Tab Groups ({chromeGroups.length})
                    </h2>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleOpenGroupPreview()}
                    >
                      <FolderKanban className="w-3.5 h-3.5" />
                      <span>Preview Auto-Group (Ungrouped Only)</span>
                    </Button>
                  </div>

                  {chromeGroups.length === 0 ? (
                    <EmptyState
                      title="No open tab groups"
                      description="Create a group in Chrome or auto-group ungrouped tabs above."
                    />
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {chromeGroups.map((group) => {
                        const style =
                          CHROME_GROUP_COLOR_STYLES[group.color] ?? CHROME_GROUP_COLOR_STYLES.grey;
                        return (
                          <Card
                            key={group.id}
                            className={`border-l-[3px] ${style.border} p-3.5 flex items-center justify-between gap-3 min-w-0`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
                                <p className="text-xs font-semibold truncate">{group.title}</p>
                              </div>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
                                {group.tabCount} tab{group.tabCount === 1 ? '' : 's'} •{' '}
                                {style.label} • {group.collapsed ? 'Collapsed' : 'Expanded'}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  void sendMsg({
                                    type: 'FOCUS_TAB_GROUP',
                                    payload: { groupId: group.id },
                                  })
                                }
                              >
                                Open
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                  const res = await sendMsg({
                                    type: 'SAVE_GROUP_SNAPSHOT',
                                    payload: { groupId: group.id },
                                  });
                                  if (res.message) showToast(res.message);
                                  await refreshAll();
                                }}
                              >
                                Save
                              </Button>
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-[13px] font-semibold">
                      Saved Snapshots ({snapshots.length})
                    </h2>
                    <Button
                      variant="accent"
                      size="sm"
                      onClick={() => void handleRunCommand('save-snapshot')}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Save Current Window</span>
                    </Button>
                  </div>
                  {snapshots.length === 0 ? (
                    <EmptyState
                      title="No saved snapshots"
                      description="Save a window or any Chrome group above to restore it later with its original color."
                    />
                  ) : (
                    <div className="flex flex-col gap-2">
                      {snapshots.map((snap) => {
                        const gStyle = snap.groupColor
                          ? CHROME_GROUP_COLOR_STYLES[snap.groupColor as ChromeGroupColorName]
                          : null;
                        return (
                          <Card
                            key={snap.id}
                            className="p-3.5 flex flex-wrap items-center justify-between gap-3 min-w-0"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                {gStyle && (
                                  <span className={`w-2 h-2 rounded-full shrink-0 ${gStyle.dot}`} />
                                )}
                                <p className="text-xs font-semibold truncate">{snap.name}</p>
                                <Badge>{snap.kind === 'group' ? 'Group' : 'Window'}</Badge>
                              </div>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                                {snap.tabs.length} tab{snap.tabs.length === 1 ? '' : 's'} •{' '}
                                {new Date(snap.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void handleRestoreSnapshot(snap)}
                              >
                                Restore
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                title="Delete snapshot"
                                onClick={() => {
                                  if (settings.confirmDestructiveActions) {
                                    setPendingDeleteSnapshot(snap);
                                  } else {
                                    void deleteSnapshot(snap.id).then(() => refreshAll());
                                  }
                                }}
                              >
                                <Trash2 className="w-3.5 h-3.5 text-zinc-400 hover:text-red-500" />
                              </Button>
                            </div>
                          </Card>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* CATEGORIZED PRO SETTINGS */}
            {section === 'settings' && (
              <section className="flex flex-col gap-5 max-w-4xl min-w-0">
                <div>
                  <h2 className="text-base font-semibold tracking-tight">Settings</h2>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Changes sync automatically across Workspace, Tab Switcher, Command Palette,
                    Popup, and Sidepanel.
                  </p>
                </div>

                {/* Sub-navigation tabs */}
                <div className="flex items-center gap-1 border-b border-zinc-200 dark:border-zinc-800 overflow-x-auto">
                  {settingsTabs.map((t) => {
                    const Icon = t.icon;
                    const active = settingsTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setSettingsTab(t.id)}
                        className={`px-3 py-2 text-xs font-medium inline-flex items-center gap-1.5 border-b-2 -mb-px shrink-0 transition-colors ${
                          active
                            ? 'border-blue-600 text-zinc-950 dark:text-zinc-50'
                            : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {settingsTab === 'general' && (
                  <div className="flex flex-col gap-4">
                    <Card>
                      <CardHeader>
                        <CardTitle>Appearance</CardTitle>
                        <CardDescription>
                          Choose a theme for all Tab Sense surfaces.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <div className="inline-flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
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
                                onClick={() =>
                                  void patchSettings({ theme: opt.id }, `Theme: ${opt.label}`)
                                }
                                className={`px-3 py-1.5 rounded-[5px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                                  active
                                    ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                                }`}
                              >
                                <Icon className="w-3.5 h-3.5" />
                                <span>{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader>
                        <CardTitle>Activation &amp; Window Behavior</CardTitle>
                        <CardDescription>
                          Control where the Tab Switcher opens. Command Palette always opens outside
                          web pages to keep them lightweight.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-4">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {(
                            [
                              {
                                id: 'overlay',
                                title: 'In-Page Overlay',
                                desc: 'Lightweight pure-DOM overlay injected on demand',
                              },
                              {
                                id: 'popup-window',
                                title: 'Reusable Popup Window',
                                desc: 'Single floating window (works on chrome:// pages)',
                              },
                              {
                                id: 'dashboard-tab',
                                title: 'Single Workspace Tab',
                                desc: 'Reuses your open Workspace tab without reloading',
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
                                    `Activation: ${opt.title}`,
                                  )
                                }
                                className={`p-3 rounded-lg border text-left transition-colors ${
                                  active
                                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 hover:border-zinc-300 dark:hover:border-zinc-700'
                                }`}
                              >
                                <p className="text-xs font-semibold">{opt.title}</p>
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                                  {opt.desc}
                                </p>
                              </button>
                            );
                          })}
                        </div>

                        {settings.activationMode === 'overlay' && (
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                            <div>
                              <p className="text-xs font-medium">Restricted-page fallback</p>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                Used on chrome://, Web Store, and internal browser tabs.
                              </p>
                            </div>
                            <select
                              value={settings.fallbackActivationMode}
                              onChange={(e) =>
                                void patchSettings(
                                  {
                                    fallbackActivationMode: e.target.value as
                                      'popup-window' | 'dashboard-tab',
                                  },
                                  'Fallback updated',
                                )
                              }
                              className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5 text-xs"
                            >
                              <option value="popup-window">Reusable Popup Window</option>
                              <option value="dashboard-tab">Single Workspace Tab</option>
                            </select>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-4 border-t border-zinc-200 dark:border-zinc-800 pt-3">
                          <div>
                            <p className="text-xs font-medium">Toolbar icon policy badge</p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Shows EXC, PRO, or INT on the active tab icon.
                            </p>
                          </div>
                          <Switch
                            checked={settings.showActionBadge}
                            onCheckedChange={(checked) => {
                              void patchSettings({ showActionBadge: checked }, 'Badge updated');
                              void sendMsg({ type: 'REFRESH_BADGE', payload: {} });
                            }}
                          />
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {settingsTab === 'switcher' && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Tab Switcher Customization</CardTitle>
                      <CardDescription>
                        Tune layout, card size, keyboard release behavior, and pointer focus.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-5">
                      <div>
                        <p className="text-xs font-medium mb-2">Layout</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {(
                            [
                              {
                                id: 'cards',
                                title: 'Cards',
                                desc: 'Uniform preview cards (no wobble)',
                                icon: LayoutGrid,
                              },
                              {
                                id: 'icons',
                                title: 'Icons',
                                desc: 'Compact icon grid',
                                icon: Grid2x2,
                              },
                              {
                                id: 'list',
                                title: 'List',
                                desc: 'Dense vertical rows',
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
                                  void patchSettings(
                                    { switcherLayout: opt.id },
                                    `Layout: ${opt.title}`,
                                  )
                                }
                                className={`p-3 rounded-lg border text-left transition-colors ${
                                  active
                                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 hover:border-zinc-300 dark:hover:border-zinc-700'
                                }`}
                              >
                                <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400 mb-1.5" />
                                <p className="text-xs font-semibold">{opt.title}</p>
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                  {opt.desc}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <label className="flex flex-col gap-1.5">
                          <span className="text-zinc-500 dark:text-zinc-400">Card size</span>
                          <select
                            value={settings.switcherCardSize}
                            onChange={(e) =>
                              void patchSettings(
                                { switcherCardSize: e.target.value as SwitcherCardSize },
                                'Card size updated',
                              )
                            }
                            className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5"
                          >
                            <option value="compact">Compact (168px)</option>
                            <option value="comfortable">Comfortable (212px)</option>
                            <option value="large">Large (260px)</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1.5">
                          <span className="text-zinc-500 dark:text-zinc-400">Cycling order</span>
                          <select
                            value={settings.switcherOrder}
                            onChange={(e) =>
                              void patchSettings(
                                { switcherOrder: e.target.value as SwitcherOrder },
                                'Order updated',
                              )
                            }
                            className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5"
                          >
                            <option value="mru">Most Recently Used</option>
                            <option value="window">Window Tab Bar Order</option>
                          </select>
                        </label>
                        <label className="flex flex-col gap-1.5">
                          <span className="text-zinc-500 dark:text-zinc-400">Initial tab cap</span>
                          <select
                            value={settings.switcherMaxTabs}
                            onChange={(e) =>
                              void patchSettings(
                                { switcherMaxTabs: Number(e.target.value) },
                                'Tab cap updated',
                              )
                            }
                            className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5"
                          >
                            {MAX_TABS_PRESETS.map((p) => (
                              <option key={p.value} value={p.value}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="flex flex-col gap-3.5 border-t border-zinc-200 dark:border-zinc-800 pt-4 text-xs">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="font-medium">Release Alt to switch immediately</p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Behaves like OS Alt+Tab. Press <kbd className="font-mono">Space</kbd>{' '}
                              or type in search to keep it open.
                            </p>
                          </div>
                          <Switch
                            checked={settings.switcherReleaseToSwitch}
                            onCheckedChange={(checked) =>
                              void patchSettings(
                                { switcherReleaseToSwitch: checked },
                                checked
                                  ? 'Release Alt to switch enabled'
                                  : 'Switcher will stay open until Enter',
                              )
                            }
                          />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="font-medium">Mouse hover selects card</p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Off by default so a resting cursor never hijacks keyboard cycling.
                            </p>
                          </div>
                          <Switch
                            checked={settings.switcherHoverSelect}
                            onCheckedChange={(checked) =>
                              void patchSettings(
                                { switcherHoverSelect: checked },
                                checked ? 'Hover selection enabled' : 'Hover selection disabled',
                              )
                            }
                          />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="font-medium">Hide excluded tabs by default</p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Toggle temporarily inside the switcher with the eye icon.
                            </p>
                          </div>
                          <Switch
                            checked={settings.hideExcludedInSwitcher}
                            onCheckedChange={(checked) =>
                              void patchSettings(
                                { hideExcludedInSwitcher: checked },
                                'Switcher filter updated',
                              )
                            }
                          />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="font-medium">Capture tab preview thumbnails</p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Throttled RAM-only session cache (max 24 tabs, cleared when Chrome
                              closes).
                            </p>
                          </div>
                          <Switch
                            checked={settings.captureThumbnails}
                            onCheckedChange={(checked) =>
                              void patchSettings(
                                { captureThumbnails: checked },
                                checked ? 'Thumbnails enabled' : 'Thumbnails disabled',
                              )
                            }
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {settingsTab === 'shortcuts' && (
                  <div className="flex flex-col gap-4">
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between gap-3">
                        <div>
                          <CardTitle>Chrome Global Shortcuts</CardTitle>
                          <CardDescription>
                            Chrome forbids extensions from changing global keys programmatically.
                          </CardDescription>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleRunCommand('open-shortcuts-settings')}
                        >
                          Remap in Chrome ↗
                        </Button>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-2">
                        {commands
                          .filter((c) => c.name && c.name !== '_execute_action')
                          .map((cmd) => (
                            <div
                              key={cmd.name}
                              className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 px-3 py-2"
                            >
                              <span className="text-xs">{cmd.description || cmd.name}</span>
                              <kbd className="text-[11px] font-mono px-2 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shrink-0">
                                {cmd.shortcut || 'Not set'}
                              </kbd>
                            </div>
                          ))}
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader>
                        <CardTitle>In-Switcher Keys</CardTitle>
                        <CardDescription>
                          Customize single-letter keys used with{' '}
                          <kbd className="font-mono">Alt</kbd> inside the Tab Switcher &amp; Command
                          Palette.
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        {(
                          [
                            ['quickExclude', 'Exclude tab (Alt + key)'],
                            ['peekExcluded', 'Peek excluded (Alt + key)'],
                            ['toggleProtect', 'Protect tab (Alt + key)'],
                            ['closeTab', 'Close tab (Alt + key)'],
                          ] as const
                        ).map(([field, label]) => (
                          <label
                            key={field}
                            className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 px-3 py-2"
                          >
                            <span className="text-zinc-700 dark:text-zinc-300">{label}</span>
                            <Input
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
                              className="w-10 text-center font-mono uppercase px-1"
                            />
                          </label>
                        ))}
                      </CardContent>
                    </Card>
                  </div>
                )}

                {settingsTab === 'safety' && (
                  <Card>
                    <CardHeader>
                      <CardTitle>Active Tab Policies &amp; Safety</CardTitle>
                      <CardDescription>
                        Configure stale detection, auto-sleep memory management, and confirmation
                        dialogs.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-4 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="flex flex-col gap-1.5">
                          <span className="text-zinc-500 dark:text-zinc-400">Stale threshold</span>
                          <select
                            value={settings.staleThresholdMinutes}
                            onChange={(e) =>
                              void patchSettings(
                                { staleThresholdMinutes: Number(e.target.value) },
                                'Stale threshold updated',
                              )
                            }
                            className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5"
                          >
                            {DURATION_PRESETS.map((m) => (
                              <option key={m} value={m}>
                                {formatMinutesLabel(m)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1.5">
                          <span className="text-zinc-500 dark:text-zinc-400">
                            Auto-sleep threshold
                          </span>
                          <select
                            value={settings.autoSleepMinutes}
                            onChange={(e) =>
                              void patchSettings(
                                { autoSleepMinutes: Number(e.target.value) },
                                'Auto-sleep threshold updated',
                              )
                            }
                            className="h-8 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5"
                          >
                            {DURATION_PRESETS.map((m) => (
                              <option key={m} value={m}>
                                {formatMinutesLabel(m)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="flex flex-col gap-3.5 border-t border-zinc-200 dark:border-zinc-800 pt-4">
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="font-medium">Confirm destructive &amp; bulk actions</p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Preview changes before grouping, closing duplicates, sleeping tabs, or
                              deleting snapshots.
                            </p>
                          </div>
                          <Switch
                            checked={settings.confirmDestructiveActions}
                            onCheckedChange={(checked) =>
                              void patchSettings(
                                { confirmDestructiveActions: checked },
                                checked ? 'Confirmations enabled' : 'Confirmations disabled',
                              )
                            }
                          />
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <div>
                            <p className="font-medium">Auto-sleep unprotected stale tabs</p>
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                              Runs every 5 minutes via Chrome alarms. Never touches protected,
                              pinned, or audible tabs.
                            </p>
                          </div>
                          <Switch
                            checked={settings.autoSleepEnabled}
                            onCheckedChange={(checked) =>
                              void patchSettings(
                                { autoSleepEnabled: checked },
                                checked ? 'Auto-sleep enabled' : 'Auto-sleep disabled',
                              )
                            }
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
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
                  className="flex items-start gap-3 p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 cursor-pointer"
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
                      <Badge variant="accent">{grp.tabIds.length} tabs</Badge>
                    </div>
                    <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400 truncate mt-1">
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
          <div className="flex flex-col gap-1.5">
            {duplicateGroups.map((grp, idx) => (
              <div
                key={grp[0]?.url ?? idx}
                className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex items-center justify-between gap-2"
              >
                <span className="text-xs truncate">{formatShortUrl(grp[0]?.url)}</span>
                <Badge variant="destructive">Close {grp.length - 1}</Badge>
              </div>
            ))}
          </div>
        </ConfirmModal>

        <ConfirmModal
          open={sleepConfirmOpen}
          title="Sleep Stale Tabs?"
          description={`${staleCandidates.length} unprotected tab${staleCandidates.length === 1 ? '' : 's'} idle longer than ${formatMinutesLabel(settings.staleThresholdMinutes)} will be discarded to free memory (they stay in your tab bar).`}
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
                className="px-3 py-1.5 rounded-md bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 text-xs truncate"
              >
                {t.title || t.url}
              </div>
            ))}
            {staleCandidates.length > 12 && (
              <p className="text-[11px] text-zinc-500 pt-1">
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
            cycleSignal={cycleSignal}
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
    </TooltipProvider>
  );
}
