import React, { useCallback, useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import type { LauncherItem, LauncherMode, LauncherQueryResponse } from '@/src/types/launcher';
import type { ExtensionMessage, ExtensionMessageResponse } from '@/src/types/messages';
import {
  ACCENT_COLOR_CLASSES,
  CHROME_GROUP_COLOR_STYLES,
  DEFAULT_SETTINGS,
  type SwitcherLayout,
  type SwitcherOrder,
  type ThemeMode,
} from '@/src/types/policy';
import { updateSettings } from '@/src/lib/storage/policies';
import { formatIdleDuration } from '@/src/lib/utils/policyMatch';
import { resolveEffectiveTheme } from '@/src/lib/hooks/useTheme';
import {
  Bookmark,
  Command,
  CornerDownLeft,
  Eye,
  EyeOff,
  FolderKanban,
  Globe,
  Grid2x2,
  History,
  Layers,
  LayoutGrid,
  List,
  Pin,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';

interface LauncherPaletteProps {
  initialMode: LauncherMode;
  standaloneWindow?: boolean;
  cycleSignal?: { seq: number; direction: 'next' | 'prev' } | null;
  onClose: () => void;
  onNotify?: (message: string, tone?: 'info' | 'success' | 'warning') => void;
}

function sendMsg(message: ExtensionMessage): Promise<ExtensionMessageResponse> {
  return browser.runtime.sendMessage(message) as Promise<ExtensionMessageResponse>;
}

const PREFIX_HINTS = [
  { prefix: '/t ', label: 'Tabs' },
  { prefix: '/g ', label: 'Groups' },
  { prefix: '/b ', label: 'Bookmarks' },
  { prefix: '/h ', label: 'History' },
  { prefix: '/i ', label: 'Intents' },
  { prefix: '> ', label: 'Actions' },
];

export function LauncherPalette({
  initialMode,
  standaloneWindow = false,
  cycleSignal = null,
  onClose,
  onNotify,
}: LauncherPaletteProps) {
  const [mode, setMode] = useState<LauncherMode>(initialMode);
  const [layout, setLayout] = useState<SwitcherLayout>(DEFAULT_SETTINGS.switcherLayout);
  const [order, setOrder] = useState<SwitcherOrder>(DEFAULT_SETTINGS.switcherOrder);
  const [maxTabs, setMaxTabs] = useState<number>(DEFAULT_SETTINGS.switcherMaxTabs);
  const [totalOpenTabs, setTotalOpenTabs] = useState<number>(0);
  const [theme, setTheme] = useState<ThemeMode>(DEFAULT_SETTINGS.theme);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<LauncherItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [includeExcluded, setIncludeExcluded] = useState(false);
  const [shortcuts, setShortcuts] = useState(DEFAULT_SETTINGS.inAppShortcuts);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const lastCycleSeqRef = useRef<number>(0);

  const isDark = resolveEffectiveTheme(theme) === 'dark';

  const focusInput = useCallback(() => {
    inputRef.current?.focus();
    window.requestAnimationFrame(() => inputRef.current?.focus());
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, []);

  const fetchItems = useCallback(
    async (targetMode: LauncherMode, targetQuery: string, showExcluded: boolean) => {
      try {
        const res = await sendMsg({
          type: 'QUERY_LAUNCHER',
          payload: { mode: targetMode, query: targetQuery, includeExcluded: showExcluded },
        });
        if (res?.success && res.data) {
          const payload = res.data as LauncherQueryResponse;
          setItems(payload.items);
          setTotalOpenTabs(payload.totalOpenTabs ?? payload.items.length);
          setShortcuts(payload.inAppShortcuts ?? DEFAULT_SETTINGS.inAppShortcuts);
          if (payload.switcherLayout) setLayout(payload.switcherLayout);
          if (payload.switcherOrder) setOrder(payload.switcherOrder);
          if (typeof payload.switcherMaxTabs === 'number') setMaxTabs(payload.switcherMaxTabs);
          if (payload.theme) setTheme(payload.theme);
          setSelectedIndex((prev) => (prev < payload.items.length ? prev : 0));
        }
      } catch (err) {
        console.error('[Tab Sense] Query failed', err);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    setMode(initialMode);
    setQuery('');
    setIncludeExcluded(false);
    setSelectedIndex(0);
    focusInput();
  }, [initialMode, focusInput]);

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void fetchItems(mode, query, includeExcluded);
      },
      query ? 40 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [mode, query, includeExcluded, fetchItems]);

  // OS Alt+Tab style cycling when the switcher shortcut is pressed repeatedly while open
  useEffect(() => {
    if (!cycleSignal || cycleSignal.seq === lastCycleSeqRef.current) return;
    lastCycleSeqRef.current = cycleSignal.seq;
    setSelectedIndex((prev) => {
      if (items.length === 0) return 0;
      return cycleSignal.direction === 'prev'
        ? (prev - 1 + items.length) % items.length
        : (prev + 1) % items.length;
    });
  }, [cycleSignal, items.length]);

  useEffect(() => {
    focusInput();
  }, [mode, layout, focusInput]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${selectedIndex}"]`);
    if (el instanceof HTMLElement) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }
  }, [selectedIndex]);

  const executeItem = useCallback(
    async (item: LauncherItem | undefined) => {
      if (!item) return;
      const res = await sendMsg({
        type: 'EXECUTE_LAUNCHER_ITEM',
        payload: { item },
      });
      if (res?.message && onNotify) {
        onNotify(res.message, res.success ? 'success' : 'warning');
      }
      onClose();
    },
    [onClose, onNotify],
  );

  const handleQuickExclude = useCallback(
    async (item: LauncherItem) => {
      if (item.kind !== 'tab' || item.tabId === undefined) return;
      if (item.isExcluded) {
        await sendMsg({ type: 'REMOVE_EXCLUSION', payload: { tabId: item.tabId } });
        onNotify?.('Exclusion removed', 'info');
      } else {
        await sendMsg({
          type: 'EXCLUDE_TAB',
          payload: { tabId: item.tabId, scope: 'session' },
        });
        onNotify?.('Tab excluded (this session)', 'warning');
      }
      void fetchItems(mode, query, includeExcluded);
    },
    [fetchItems, includeExcluded, mode, onNotify, query],
  );

  const handleToggleProtect = useCallback(
    async (item: LauncherItem) => {
      if (item.kind !== 'tab' || item.tabId === undefined) return;
      const res = await sendMsg({ type: 'TOGGLE_PROTECT_TAB', payload: { tabId: item.tabId } });
      const data = res?.data as { protected?: boolean } | undefined;
      onNotify?.(data?.protected ? 'Tab protected (keep awake)' : 'Protection removed', 'success');
      void fetchItems(mode, query, includeExcluded);
    },
    [fetchItems, includeExcluded, mode, onNotify, query],
  );

  const handleCloseTab = useCallback(
    async (item: LauncherItem) => {
      if (item.kind !== 'tab' || item.tabId === undefined) return;
      await sendMsg({ type: 'CLOSE_TAB', payload: { tabId: item.tabId } });
      void fetchItems(mode, query, includeExcluded);
    },
    [fetchItems, includeExcluded, mode, query],
  );

  const handleLayoutChange = useCallback((nextLayout: SwitcherLayout) => {
    setLayout(nextLayout);
    void updateSettings({ switcherLayout: nextLayout });
  }, []);

  const handleOrderToggle = useCallback(() => {
    const nextOrder: SwitcherOrder = order === 'mru' ? 'window' : 'mru';
    setOrder(nextOrder);
    void updateSettings({ switcherOrder: nextOrder }).then(() => {
      void fetchItems(mode, query, includeExcluded);
    });
  }, [fetchItems, includeExcluded, mode, order, query]);

  function handleKeyDown(e: React.KeyboardEvent) {
    // Always stop propagation so host websites (GitHub, YouTube, Gmail, etc.) cannot steal keys like '/'
    e.stopPropagation();

    const isHorizontal = mode === 'switcher' && layout === 'cards';
    const isGrid = mode === 'switcher' && layout === 'icons';

    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown' || (isHorizontal && e.key === 'ArrowRight')) {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      return;
    }
    if (e.key === 'ArrowUp' || (isHorizontal && e.key === 'ArrowLeft')) {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      return;
    }
    if (isGrid && e.key === 'ArrowRight') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      return;
    }
    if (isGrid && e.key === 'ArrowLeft') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      void executeItem(items[selectedIndex]);
      return;
    }
    if (e.key === shortcuts.switchMode && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      setMode((prev) => (prev === 'launcher' ? 'switcher' : 'launcher'));
      return;
    }

    // Pressing '/' while input isn't focused immediately focuses it and inserts '/'
    if (e.key === '/' && document.activeElement !== inputRef.current && !e.ctrlKey && !e.metaKey) {
      inputRef.current?.focus();
    }

    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      const selected = items[selectedIndex];
      if (k === shortcuts.quickExclude.toLowerCase() && selected) {
        e.preventDefault();
        void handleQuickExclude(selected);
      } else if (k === shortcuts.toggleProtect.toLowerCase() && selected) {
        e.preventDefault();
        void handleToggleProtect(selected);
      } else if (k === shortcuts.closeTab.toLowerCase() && selected) {
        e.preventDefault();
        void handleCloseTab(selected);
      } else if (k === shortcuts.peekExcluded.toLowerCase()) {
        e.preventDefault();
        setIncludeExcluded((prev) => !prev);
      }
    }
  }

  function stopBubble(e: React.KeyboardEvent) {
    e.stopPropagation();
  }

  function renderIcon(item: LauncherItem, size = 'w-4 h-4') {
    if (item.favIconUrl && (item.kind === 'tab' || item.kind === 'intent')) {
      return (
        <img
          src={item.favIconUrl}
          alt=""
          className={`${size} rounded shrink-0 object-contain bg-slate-200/40 dark:bg-slate-800/40`}
        />
      );
    }
    switch (item.kind) {
      case 'tab':
        return <Globe className={`${size} text-slate-500 dark:text-slate-400 shrink-0`} />;
      case 'group': {
        const gStyle = CHROME_GROUP_COLOR_STYLES[item.groupColor ?? 'cyan'];
        return (
          <span className="inline-flex items-center justify-center relative shrink-0">
            <FolderKanban className={`${size} text-slate-500 dark:text-slate-300`} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ${gStyle.dot}`}
            />
          </span>
        );
      }
      case 'bookmark':
        return <Bookmark className={`${size} text-purple-500 shrink-0`} />;
      case 'history':
        return <History className={`${size} text-slate-500 dark:text-slate-400 shrink-0`} />;
      case 'intent':
        return <Sparkles className={`${size} text-emerald-500 shrink-0`} />;
      case 'command':
        return <Command className={`${size} text-indigo-500 shrink-0`} />;
    }
  }

  const wrapperClass = standaloneWindow
    ? 'w-screen h-screen overflow-hidden flex flex-col font-sans select-none bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
    : 'fixed inset-0 z-[2147483647] flex items-center justify-center p-4 sm:p-6 bg-slate-900/45 dark:bg-slate-950/70 backdrop-blur-sm font-sans select-none overflow-hidden ts-animate-fade';

  const panelClass = standaloneWindow
    ? 'w-full h-full min-h-0 flex flex-col overflow-hidden bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
    : `w-full max-h-[82vh] min-h-0 ${
        mode === 'switcher'
          ? layout === 'cards'
            ? 'max-w-5xl'
            : layout === 'icons'
              ? 'max-w-3xl'
              : 'max-w-xl'
          : 'max-w-2xl'
      } bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-2xl shadow-slate-900/25 dark:shadow-black/75 overflow-hidden flex flex-col text-slate-900 dark:text-slate-100 ts-animate-pop`;

  const isCapped =
    mode === 'switcher' && !query.trim() && maxTabs > 0 && totalOpenTabs > items.length;

  return (
    <div className={isDark ? 'dark' : ''}>
      <div
        className={wrapperClass}
        onMouseDown={(e) => {
          if (!standaloneWindow && e.target === e.currentTarget) onClose();
        }}
        onKeyDown={handleKeyDown}
        onKeyUp={stopBubble}
        onKeyPress={stopBubble}
      >
        <div className={panelClass}>
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 shrink-0 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-600/20 border border-indigo-200 dark:border-indigo-500/40 flex items-center justify-center shrink-0">
              {mode === 'switcher' ? (
                <Zap className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              ) : (
                <Search className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              )}
            </div>

            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              placeholder={
                mode === 'switcher'
                  ? `Search all ${totalOpenTabs || ''} open tabs...`
                  : 'Search tabs, groups, bookmarks, history, or type > for actions...'
              }
              className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
            />

            <div className="flex items-center gap-1.5 shrink-0">
              {mode === 'switcher' && (
                <>
                  <button
                    type="button"
                    onClick={handleOrderToggle}
                    title="Toggle tab order between Most Recently Used and Window Tab Bar Order"
                    className="px-2 py-1 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors"
                  >
                    {order === 'mru' ? 'Recent' : 'Bar Order'}
                  </button>

                  <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {(
                      [
                        { id: 'cards', icon: LayoutGrid, label: 'Preview Cards layout' },
                        { id: 'icons', icon: Grid2x2, label: 'Icon Strip layout' },
                        { id: 'list', icon: List, label: 'Compact List layout' },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = layout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleLayoutChange(opt.id)}
                          title={opt.label}
                          className={`p-1 rounded-md transition-colors ${
                            active
                              ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <button
                type="button"
                onClick={() => setMode((m) => (m === 'launcher' ? 'switcher' : 'launcher'))}
                className="px-2 py-1 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition-colors"
                title={`Switch mode (${shortcuts.switchMode})`}
              >
                {mode === 'switcher' ? 'Tab Switcher' : 'Command Palette'}
              </button>

              {mode === 'switcher' && (
                <button
                  type="button"
                  onClick={() => setIncludeExcluded((prev) => !prev)}
                  className={`p-1.5 rounded-md border transition-colors ${
                    includeExcluded
                      ? 'bg-amber-100 dark:bg-amber-950/70 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                  title={`Show/hide excluded tabs (Alt+${shortcuts.peekExcluded.toUpperCase()})`}
                >
                  {includeExcluded ? (
                    <Eye className="w-3.5 h-3.5" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title="Close (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Prefix chips — Command Palette only */}
          {mode === 'launcher' && (
            <div className="px-4 py-2 border-b border-slate-200/80 dark:border-slate-800/80 flex items-center gap-1.5 overflow-x-auto bg-slate-50 dark:bg-slate-950/40 shrink-0">
              {PREFIX_HINTS.map((chip) => (
                <button
                  key={chip.prefix}
                  type="button"
                  title={`Filter by ${chip.label} (${chip.prefix.trim()})`}
                  onClick={() => {
                    setQuery(chip.prefix);
                    focusInput();
                  }}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-700/80 border border-slate-200 dark:border-slate-700/70 text-[10px] text-slate-600 dark:text-slate-300 shrink-0 transition-colors flex items-center gap-1"
                >
                  <span className="font-mono text-indigo-600 dark:text-indigo-400">
                    {chip.prefix.trim()}
                  </span>
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          )}

          {/* Body — strictly constrained with min-h-0 so it NEVER overflows the viewport */}
          <div
            ref={listRef}
            className={`flex-1 min-h-0 ${
              mode === 'switcher' && layout === 'cards'
                ? 'px-5 py-6 overflow-x-auto overflow-y-hidden flex items-center'
                : mode === 'switcher' && layout === 'icons'
                  ? 'p-4 overflow-y-auto overflow-x-hidden'
                  : 'p-2 overflow-y-auto overflow-x-hidden'
            }`}
          >
            {loading ? (
              <div className="py-12 w-full text-center text-xs text-slate-500">Loading tabs...</div>
            ) : items.length === 0 ? (
              <div className="py-12 w-full text-center flex flex-col items-center gap-2 text-slate-500">
                <Layers className="w-6 h-6 opacity-50" />
                <p className="text-xs">No matching items found.</p>
              </div>
            ) : mode === 'switcher' && layout === 'cards' ? (
              /* OS-STYLE HORIZONTAL CARDS — Selected card enlarges prominently while others stay compact & aligned */
              <div className="flex items-center gap-3 w-max pr-4">
                {items.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  const accent = ACCENT_COLOR_CLASSES[item.accentColor ?? 'slate'];
                  const groupStyle = item.groupColor
                    ? CHROME_GROUP_COLOR_STYLES[item.groupColor]
                    : null;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-idx={idx}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => void executeItem(item)}
                      className={`shrink-0 rounded-2xl border text-left overflow-hidden transition-all duration-150 ease-out flex flex-col ${
                        isSelected
                          ? 'w-64 ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-xl opacity-100 scale-[1.03]'
                          : 'w-40 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 opacity-75 hover:opacity-100 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div
                        className={`relative w-full bg-slate-200/70 dark:bg-slate-800/70 overflow-hidden flex items-center justify-center transition-all duration-150 ${
                          isSelected ? 'h-32' : 'h-20'
                        }`}
                      >
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt=""
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1.5 opacity-65">
                            {renderIcon(item, isSelected ? 'w-8 h-8' : 'w-6 h-6')}
                            {isSelected && (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                {item.discarded ? 'Sleeping tab' : 'Visit tab to capture preview'}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                          {item.pinned && (
                            <span className="p-1 rounded bg-slate-900/70 text-white" title="Pinned">
                              <Pin className="w-2.5 h-2.5" />
                            </span>
                          )}
                          {item.muted && (
                            <span
                              className="p-1 rounded bg-slate-900/70 text-amber-300"
                              title="Muted"
                            >
                              <VolumeX className="w-2.5 h-2.5" />
                            </span>
                          )}
                          {item.audible && !item.muted && (
                            <span
                              className="p-1 rounded bg-slate-900/70 text-emerald-300"
                              title="Playing audio"
                            >
                              <Volume2 className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        {(item.isExcluded || item.isProtected || item.active) && (
                          <span
                            className={`absolute bottom-1.5 left-1.5 text-[9px] font-medium px-1.5 py-0.5 rounded-md shadow-xs ${
                              item.isExcluded
                                ? 'bg-amber-500 text-white'
                                : item.isProtected
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-indigo-600 text-white'
                            }`}
                          >
                            {item.isExcluded
                              ? 'Excluded'
                              : item.isProtected
                                ? 'Protected'
                                : 'Current'}
                          </span>
                        )}
                      </div>
                      <div className={`${isSelected ? 'p-3' : 'p-2'} flex flex-col gap-1`}>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${accent.dot}`} />
                          {renderIcon(item, 'w-3.5 h-3.5')}
                          <span
                            className={`font-semibold text-slate-900 dark:text-slate-100 truncate ${
                              isSelected ? 'text-xs' : 'text-[10px]'
                            }`}
                          >
                            {item.title}
                          </span>
                        </div>
                        {isSelected && (
                          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                            <span className="truncate">{item.subtitle}</span>
                            {item.idleMs !== undefined && !item.active && (
                              <span className="shrink-0">{formatIdleDuration(item.idleMs)}</span>
                            )}
                          </div>
                        )}
                        {groupStyle && item.groupTitle && isSelected && (
                          <span
                            className={`self-start text-[9px] font-medium px-1.5 py-0.5 rounded border mt-0.5 ${groupStyle.badge}`}
                          >
                            {item.groupTitle}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : mode === 'switcher' && layout === 'icons' ? (
              /* ICON TILE GRID SWITCHER */
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                {items.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  const accent = ACCENT_COLOR_CLASSES[item.accentColor ?? 'slate'];
                  const groupStyle = item.groupColor
                    ? CHROME_GROUP_COLOR_STYLES[item.groupColor]
                    : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-idx={idx}
                      title={item.title}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => void executeItem(item)}
                      className={`p-3 rounded-xl border flex flex-col items-center gap-2 text-center transition-all ${
                        isSelected
                          ? 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 shadow-md scale-[1.04]'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="relative w-11 h-11 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shadow-xs">
                        {renderIcon(item, 'w-6 h-6')}
                        {(item.isExcluded || item.isProtected || item.active || groupStyle) && (
                          <span
                            className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                              item.isExcluded
                                ? 'bg-amber-400'
                                : item.isProtected
                                  ? 'bg-emerald-400'
                                  : groupStyle
                                    ? groupStyle.dot
                                    : accent.dot
                            }`}
                          />
                        )}
                      </div>
                      <span className="text-[11px] font-medium text-slate-900 dark:text-slate-100 line-clamp-2 leading-tight w-full">
                        {item.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* VERTICAL LIST — Command Palette & Switcher list mode */
              <div className="flex flex-col gap-1">
                {items.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  const accent = ACCENT_COLOR_CLASSES[item.accentColor ?? 'slate'];
                  const groupStyle = item.groupColor
                    ? CHROME_GROUP_COLOR_STYLES[item.groupColor]
                    : null;
                  return (
                    <div
                      key={item.id}
                      data-idx={idx}
                      role="button"
                      tabIndex={0}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => void executeItem(item)}
                      className={`group px-3 py-2.5 rounded-xl flex items-center gap-3 border transition-all min-w-0 ${
                        isSelected
                          ? 'bg-indigo-50 dark:bg-indigo-600/20 border-indigo-300 dark:border-indigo-500/60 shadow-xs'
                          : 'bg-transparent border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="relative flex items-center justify-center shrink-0">
                        {renderIcon(item)}
                        {(item.isExcluded || item.isProtected || item.accentColor) &&
                          item.kind === 'tab' && (
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-1 ring-white dark:ring-slate-900 ${
                                item.isExcluded
                                  ? 'bg-amber-400'
                                  : item.isProtected
                                    ? 'bg-emerald-400'
                                    : accent.dot
                              }`}
                            />
                          )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </span>
                          {item.active && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-500/40 shrink-0">
                              Current
                            </span>
                          )}
                          {groupStyle && item.groupTitle && item.kind === 'tab' && (
                            <span
                              className={`text-[9px] px-1.5 py-0.5 rounded border shrink-0 ${groupStyle.badge}`}
                            >
                              {item.groupTitle}
                            </span>
                          )}
                          {item.tag && (
                            <span
                              className={`text-[9px] px-1.5 py-0.5 rounded border shrink-0 ${accent.badge}`}
                            >
                              {item.tag}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {item.subtitle}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.badgeText && (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-md border ${
                              item.isExcluded
                                ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-700/70'
                                : item.isProtected
                                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700/70'
                                  : item.kind === 'group' && groupStyle
                                    ? groupStyle.badge
                                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {item.badgeText}
                          </span>
                        )}

                        {item.shortcutHint && (
                          <kbd className="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 font-mono">
                            {item.shortcutHint}
                          </kbd>
                        )}

                        {item.kind === 'tab' && isSelected && (
                          <div
                            className="flex items-center gap-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => void handleQuickExclude(item)}
                              title={`Toggle exclude (Alt+${shortcuts.quickExclude.toUpperCase()})`}
                              className="p-1 rounded hover:bg-amber-100 dark:hover:bg-amber-900/50 text-slate-400 hover:text-amber-600 dark:hover:text-amber-300 transition-colors"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleToggleProtect(item)}
                              title={`Toggle protect (Alt+${shortcuts.toggleProtect.toUpperCase()})`}
                              className="p-1 rounded hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-300 transition-colors"
                            >
                              <Shield className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCloseTab(item)}
                              title={`Close tab (Alt+${shortcuts.closeTab.toUpperCase()})`}
                              className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-900/50 text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {isSelected && !item.shortcutHint && item.kind !== 'tab' && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-indigo-500" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer keyboard hints */}
          <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 shrink-0">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-mono">
                  {mode === 'switcher' && layout !== 'list' ? '←→' : '↑↓'}
                </kbd>{' '}
                Navigate
              </span>
              <span>
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-mono">
                  Enter
                </kbd>{' '}
                Open
              </span>
              <span>
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-mono">
                  {shortcuts.switchMode}
                </kbd>{' '}
                {mode === 'switcher' ? 'Command Palette' : 'Tab Switcher'}
              </span>
              <span>
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-mono">
                  Alt+{shortcuts.quickExclude.toUpperCase()}
                </kbd>{' '}
                Exclude
              </span>
            </div>
            <span className="text-slate-400 dark:text-slate-500 font-medium">
              {isCapped
                ? `Top ${items.length} of ${totalOpenTabs} tabs • type to search all`
                : 'Tab Sense'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
