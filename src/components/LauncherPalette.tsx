import React, { useCallback, useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { BrandMark } from '@/src/components/BrandMark';
import { Badge } from '@/src/components/ui/badge';
import { Button } from '@/src/components/ui/button';
import { EmptyState, ErrorBanner, LoadingRows } from '@/src/components/ui/state-block';
import { SWITCHER_CARD_METRICS } from '@/src/lib/theme/tokens';
import type { LauncherItem, LauncherMode, LauncherQueryResponse } from '@/src/types/launcher';
import type { ExtensionMessage, ExtensionMessageResponse } from '@/src/types/messages';
import {
  ACCENT_COLOR_CLASSES,
  CHROME_GROUP_COLOR_STYLES,
  DEFAULT_SETTINGS,
  type SwitcherCardSize,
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
  LayoutGrid,
  List,
  Pin,
  Shield,
  Trash2,
  Volume2,
  VolumeX,
  X,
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
  const [cardSize, setCardSize] = useState<SwitcherCardSize>(DEFAULT_SETTINGS.switcherCardSize);
  const [order, setOrder] = useState<SwitcherOrder>(DEFAULT_SETTINGS.switcherOrder);
  const [maxTabs, setMaxTabs] = useState<number>(DEFAULT_SETTINGS.switcherMaxTabs);
  const [hoverSelect, setHoverSelect] = useState<boolean>(DEFAULT_SETTINGS.switcherHoverSelect);
  const [totalOpenTabs, setTotalOpenTabs] = useState<number>(0);
  const [theme, setTheme] = useState<ThemeMode>(DEFAULT_SETTINGS.theme);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<LauncherItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [includeExcluded, setIncludeExcluded] = useState(false);
  const [shortcuts, setShortcuts] = useState(DEFAULT_SETTINGS.inAppShortcuts);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const lastCycleSeqRef = useRef<number>(0);

  const isDark = resolveEffectiveTheme(theme) === 'dark';
  const metrics = SWITCHER_CARD_METRICS[cardSize];

  const focusInput = useCallback(() => {
    inputRef.current?.focus();
    window.requestAnimationFrame(() => inputRef.current?.focus());
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, []);

  const fetchItems = useCallback(
    async (targetMode: LauncherMode, targetQuery: string, showExcluded: boolean) => {
      setError(null);
      try {
        const res = await sendMsg({
          type: 'QUERY_LAUNCHER',
          payload: { mode: targetMode, query: targetQuery, includeExcluded: showExcluded },
        });
        if (!res?.success || !res.data) {
          throw new Error(res?.message || 'Unable to load items.');
        }
        const payload = res.data as LauncherQueryResponse;
        setItems(payload.items);
        setTotalOpenTabs(payload.totalOpenTabs ?? payload.items.length);
        setShortcuts(payload.inAppShortcuts ?? DEFAULT_SETTINGS.inAppShortcuts);
        if (payload.switcherLayout) setLayout(payload.switcherLayout);
        if (payload.switcherCardSize) setCardSize(payload.switcherCardSize);
        if (payload.switcherOrder) setOrder(payload.switcherOrder);
        if (typeof payload.switcherMaxTabs === 'number') setMaxTabs(payload.switcherMaxTabs);
        if (typeof payload.switcherHoverSelect === 'boolean') {
          setHoverSelect(payload.switcherHoverSelect);
        }
        if (payload.theme) setTheme(payload.theme);
        setSelectedIndex((prev) => (prev < payload.items.length ? prev : 0));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to reach background worker.');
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
      () => void fetchItems(mode, query, includeExcluded),
      query ? 40 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [mode, query, includeExcluded, fetchItems]);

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
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [selectedIndex]);

  const executeItem = useCallback(
    async (item: LauncherItem | undefined) => {
      if (!item) return;
      const res = await sendMsg({ type: 'EXECUTE_LAUNCHER_ITEM', payload: { item } });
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
        await sendMsg({ type: 'EXCLUDE_TAB', payload: { tabId: item.tabId, scope: 'session' } });
        onNotify?.('Tab excluded (session)', 'warning');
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

  function handleKeyDown(e: React.KeyboardEvent) {
    e.stopPropagation();
    const isHorizontal = mode === 'switcher' && layout === 'cards';
    const isGrid = mode === 'switcher' && layout === 'icons';

    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (
      e.key === 'ArrowDown' ||
      (isHorizontal && e.key === 'ArrowRight') ||
      (isGrid && e.key === 'ArrowRight')
    ) {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      return;
    }
    if (
      e.key === 'ArrowUp' ||
      (isHorizontal && e.key === 'ArrowLeft') ||
      (isGrid && e.key === 'ArrowLeft')
    ) {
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

  function renderIcon(item: LauncherItem, size = 'w-4 h-4') {
    if (item.favIconUrl && (item.kind === 'tab' || item.kind === 'intent')) {
      return (
        <img src={item.favIconUrl} alt="" className={`${size} rounded shrink-0 object-contain`} />
      );
    }
    switch (item.kind) {
      case 'tab':
        return <Globe className={`${size} text-zinc-400 shrink-0`} />;
      case 'group': {
        const gStyle = CHROME_GROUP_COLOR_STYLES[item.groupColor ?? 'cyan'];
        return (
          <span className="inline-flex items-center justify-center relative shrink-0">
            <FolderKanban className={`${size} text-zinc-500 dark:text-zinc-300`} />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ${gStyle.dot}`}
            />
          </span>
        );
      }
      case 'bookmark':
        return <Bookmark className={`${size} text-zinc-500 dark:text-zinc-400 shrink-0`} />;
      case 'history':
        return <History className={`${size} text-zinc-400 shrink-0`} />;
      case 'intent':
        return <BrandMark size={16} />;
      case 'command':
        return <Command className={`${size} text-blue-600 dark:text-blue-400 shrink-0`} />;
    }
  }

  const wrapperClass = standaloneWindow
    ? 'w-screen h-screen overflow-hidden flex flex-col font-sans select-none bg-zinc-50 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50'
    : 'fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-zinc-950/50 backdrop-blur-[3px] font-sans select-none overflow-hidden ts-animate-fade';

  const panelClass = standaloneWindow
    ? 'w-full h-full min-h-0 flex flex-col overflow-hidden bg-white dark:bg-[#111113] text-zinc-950 dark:text-zinc-50'
    : `w-full max-h-[82vh] min-h-0 ${
        mode === 'switcher'
          ? layout === 'cards'
            ? 'max-w-5xl'
            : layout === 'icons'
              ? 'max-w-3xl'
              : 'max-w-xl'
          : 'max-w-2xl'
      } bg-white dark:bg-[#111113] border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-2xl overflow-hidden flex flex-col text-zinc-950 dark:text-zinc-50 ts-animate-pop`;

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
        onKeyUp={(e) => e.stopPropagation()}
        onKeyPress={(e) => e.stopPropagation()}
      >
        <div className={panelClass}>
          {/* Header */}
          <div className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2.5 shrink-0 min-w-0">
            <BrandMark size={20} />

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
                  ? `Filter all ${totalOpenTabs || ''} open tabs…`
                  : 'Search tabs, groups, bookmarks, history, or type > for actions…'
              }
              className="flex-1 min-w-0 bg-transparent text-[13.5px] text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
            />

            <div className="flex items-center gap-1.5 shrink-0">
              {mode === 'switcher' && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const nextOrder: SwitcherOrder = order === 'mru' ? 'window' : 'mru';
                      setOrder(nextOrder);
                      void updateSettings({ switcherOrder: nextOrder }).then(() =>
                        fetchItems(mode, query, includeExcluded),
                      );
                    }}
                    title="Toggle Recent vs Tab Bar order"
                  >
                    {order === 'mru' ? 'Recent' : 'Bar'}
                  </Button>
                  <div className="inline-flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
                    {(
                      [
                        { id: 'cards', icon: LayoutGrid, label: 'Cards' },
                        { id: 'icons', icon: Grid2x2, label: 'Icons' },
                        { id: 'list', icon: List, label: 'List' },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = layout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setLayout(opt.id);
                            void updateSettings({ switcherLayout: opt.id });
                          }}
                          title={`${opt.label} layout`}
                          className={`rounded p-1 transition-colors ${
                            active
                              ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                              : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => setMode((m) => (m === 'launcher' ? 'switcher' : 'launcher'))}
                title={`Switch mode (${shortcuts.switchMode})`}
              >
                {mode === 'switcher' ? 'Tab Switcher' : 'Palette'}
              </Button>

              {mode === 'switcher' && (
                <Button
                  variant={includeExcluded ? 'secondary' : 'ghost'}
                  size="icon-sm"
                  onClick={() => setIncludeExcluded((prev) => !prev)}
                  title={`Show/hide excluded (Alt+${shortcuts.peekExcluded.toUpperCase()})`}
                >
                  {includeExcluded ? (
                    <Eye className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                </Button>
              )}

              <Button variant="ghost" size="icon-sm" onClick={onClose} title="Close (Esc)">
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* Prefix filter bar — Command Palette only */}
          {mode === 'launcher' && (
            <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5 overflow-x-auto bg-zinc-50 dark:bg-zinc-950/60 shrink-0">
              {PREFIX_HINTS.map((chip) => (
                <button
                  key={chip.prefix}
                  type="button"
                  title={`Filter by ${chip.label} (${chip.prefix.trim()})`}
                  onClick={() => {
                    setQuery(chip.prefix);
                    focusInput();
                  }}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 text-[10.5px] font-medium text-zinc-600 dark:text-zinc-300 shrink-0 transition-colors flex items-center gap-1"
                >
                  <span className="font-mono text-blue-600 dark:text-blue-400">
                    {chip.prefix.trim()}
                  </span>
                  <span>{chip.label}</span>
                </button>
              ))}
            </div>
          )}

          {/* Body */}
          <div
            ref={listRef}
            className={`flex-1 min-h-0 ${
              mode === 'switcher' && layout === 'cards'
                ? 'py-5 overflow-x-auto overflow-y-hidden flex items-center [mask-image:linear-gradient(to_right,transparent,black_24px,black_calc(100%-24px),transparent)]'
                : 'p-2.5 overflow-y-auto overflow-x-hidden'
            }`}
          >
            {loading ? (
              <div className="w-full px-2">
                <LoadingRows count={mode === 'switcher' ? 4 : 6} />
              </div>
            ) : error ? (
              <div className="w-full p-2">
                <ErrorBanner
                  message={error}
                  onRetry={() => void fetchItems(mode, query, includeExcluded)}
                />
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                title={query ? `No matches for "${query}"` : 'Nothing to show'}
                description={
                  query
                    ? 'Try a shorter keyword or clear your filter.'
                    : 'Open tabs or capture an intent to see items here.'
                }
                actionLabel={query ? 'Clear filter' : undefined}
                onAction={
                  query
                    ? () => {
                        setQuery('');
                        focusInput();
                      }
                    : undefined
                }
                className="w-full my-2"
              />
            ) : mode === 'switcher' && layout === 'cards' ? (
              /* Fixed-width uniform cards — zero container shift on selection */
              <div className="flex items-stretch gap-3.5 w-max px-7 py-2">
                {items.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  const groupStyle = item.groupColor
                    ? CHROME_GROUP_COLOR_STYLES[item.groupColor]
                    : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-idx={idx}
                      style={{ width: metrics.width, flexBasis: metrics.width }}
                      onMouseEnter={() => {
                        if (hoverSelect) setSelectedIndex(idx);
                      }}
                      onClick={() => void executeItem(item)}
                      className={`shrink-0 rounded-lg border text-left overflow-hidden flex flex-col transition-[transform,opacity,border-color,box-shadow] duration-150 ${
                        isSelected
                          ? 'opacity-100 scale-[1.03] border-blue-500 ring-2 ring-blue-500/80 bg-zinc-50 dark:bg-zinc-900 shadow-lg z-10'
                          : 'opacity-75 hover:opacity-100 scale-[0.97] border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950'
                      }`}
                    >
                      <div
                        style={{ height: metrics.thumbHeight }}
                        className="relative w-full bg-white dark:bg-zinc-950 overflow-hidden flex items-center justify-center border-b border-zinc-200 dark:border-zinc-800 shrink-0"
                      >
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt=""
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          renderIcon(item, 'w-6 h-6')
                        )}
                        <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
                          {item.pinned && (
                            <span className="p-1 rounded bg-zinc-900/75 text-white">
                              <Pin className="w-2.5 h-2.5" />
                            </span>
                          )}
                          {item.muted && (
                            <span className="p-1 rounded bg-zinc-900/75 text-amber-300">
                              <VolumeX className="w-2.5 h-2.5" />
                            </span>
                          )}
                          {item.audible && !item.muted && (
                            <span className="p-1 rounded bg-zinc-900/75 text-emerald-300">
                              <Volume2 className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>
                        {(item.isExcluded || item.isProtected || item.active) && (
                          <span
                            className={`absolute bottom-1.5 left-1.5 text-[9px] font-semibold px-1.5 py-0.5 rounded text-white ${
                              item.isExcluded
                                ? 'bg-amber-600'
                                : item.isProtected
                                  ? 'bg-emerald-600'
                                  : 'bg-blue-600'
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
                      <div className="p-2.5 flex flex-col gap-1 flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {renderIcon(item, 'w-3.5 h-3.5')}
                          <span className="text-[11.5px] font-semibold truncate">
                            {item.title || 'Untitled tab'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500 tabular-nums">
                          <span className="truncate">{item.subtitle}</span>
                          {item.idleMs !== undefined && !item.active && (
                            <span className="shrink-0">{formatIdleDuration(item.idleMs)}</span>
                          )}
                        </div>
                        {groupStyle && item.groupTitle && (
                          <div className="flex items-center gap-1 text-[9.5px] text-zinc-500 mt-auto pt-0.5">
                            <span className={`w-1.5 h-1.5 rounded-full ${groupStyle.dot}`} />
                            <span className="truncate">{item.groupTitle}</span>
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : mode === 'switcher' && layout === 'icons' ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                {items.map((item, idx) => {
                  const isSelected = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-idx={idx}
                      title={item.title}
                      onMouseEnter={() => {
                        if (hoverSelect) setSelectedIndex(idx);
                      }}
                      onClick={() => void executeItem(item)}
                      className={`p-3 rounded-lg border flex flex-col items-center gap-2 text-center transition-colors ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/30 ring-1 ring-blue-500'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 hover:border-zinc-300 dark:hover:border-zinc-700'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-center">
                        {renderIcon(item, 'w-5 h-5')}
                      </div>
                      <span className="text-[11px] font-medium line-clamp-2 leading-tight w-full">
                        {item.title}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-0.5">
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
                      onMouseEnter={() => {
                        if (hoverSelect || mode === 'launcher') setSelectedIndex(idx);
                      }}
                      onClick={() => void executeItem(item)}
                      className={`px-3 py-2 rounded-lg flex items-center gap-3 border transition-colors min-w-0 ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800'
                          : 'border-transparent hover:bg-zinc-100 dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      {renderIcon(item)}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-medium truncate">{item.title}</span>
                          {item.active && <Badge variant="accent">Current</Badge>}
                          {groupStyle && item.groupTitle && item.kind === 'tab' && (
                            <span
                              className={`text-[9.5px] px-1.5 py-0.5 rounded border shrink-0 ${groupStyle.badge}`}
                            >
                              {item.groupTitle}
                            </span>
                          )}
                          {item.tag && (
                            <span
                              className={`text-[9.5px] px-1.5 py-0.5 rounded border shrink-0 ${accent.badge}`}
                            >
                              {item.tag}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                          {item.subtitle}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.badgeText && (
                          <Badge
                            variant={
                              item.isExcluded ? 'warning' : item.isProtected ? 'success' : 'default'
                            }
                          >
                            {item.badgeText}
                          </Badge>
                        )}
                        {item.shortcutHint && (
                          <kbd className="text-[9.5px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-500 font-mono">
                            {item.shortcutHint}
                          </kbd>
                        )}
                        {item.kind === 'tab' && isSelected && (
                          <div
                            className="flex items-center gap-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title={`Exclude (Alt+${shortcuts.quickExclude.toUpperCase()})`}
                              onClick={() => void handleQuickExclude(item)}
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title={`Protect (Alt+${shortcuts.toggleProtect.toUpperCase()})`}
                              onClick={() => void handleToggleProtect(item)}
                            >
                              <Shield className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title={`Close (Alt+${shortcuts.closeTab.toUpperCase()})`}
                              onClick={() => void handleCloseTab(item)}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-zinc-400 hover:text-red-500" />
                            </Button>
                          </div>
                        )}
                        {isSelected && !item.shortcutHint && item.kind !== 'tab' && (
                          <CornerDownLeft className="w-3.5 h-3.5 text-blue-500" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-3.5 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-zinc-500 shrink-0 tabular-nums">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-[9.5px] text-zinc-700 dark:text-zinc-300">
                  {mode === 'switcher' && layout !== 'list' ? '←→' : '↑↓'}
                </kbd>
                Navigate
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-[9.5px] text-zinc-700 dark:text-zinc-300">
                  Enter
                </kbd>
                Open
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd className="px-1 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 font-mono text-[9.5px] text-zinc-700 dark:text-zinc-300">
                  {shortcuts.switchMode}
                </kbd>
                {mode === 'switcher' ? 'Palette' : 'Switcher'}
              </span>
            </div>
            <span>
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
