import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { BrandMark } from '@/src/components/BrandMark';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';
import { Input } from '@/src/components/ui/input';
import { EmptyState, ErrorBanner, LoadingRows } from '@/src/components/ui/state-block';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import {
  CATEGORY_DEFINITIONS,
  type IntentCategory,
  type ReminderOption,
  type TabIntent,
} from '@/src/types/tabIntent';
import type { ExtensionMessage } from '@/src/types/messages';
import {
  deleteIntent,
  getIntents,
  intentsStorage,
  snoozeIntent,
  updateIntentStatus,
} from '@/src/lib/storage';
import { getSettings, settingsStorage, updateSettings } from '@/src/lib/storage/policies';
import { useTheme } from '@/src/lib/hooks/useTheme';
import { isSafeOpenUrl } from '@/src/lib/utils/url';
import type { ThemeMode } from '@/src/types/policy';
import { formatTimeRemaining } from '@/src/lib/utils/time';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  LayoutDashboard,
  Moon,
  RefreshCw,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';

export default function App() {
  const [intents, setIntents] = useState<TabIntent[]>([]);
  const [filterCategory, setFilterCategory] = useState<IntentCategory | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<'active' | 'completed' | 'all'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [snoozeModalIntentId, setSnoozeModalIntentId] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const effectiveTheme = useTheme(theme);

  const loadIntents = useCallback(async () => {
    setError(null);
    try {
      const [all, currentSettings] = await Promise.all([getIntents(), getSettings()]);
      setIntents(all);
      setTheme(currentSettings.theme);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load tab intents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadIntents();
    const unwatch = intentsStorage.watch((updated) => setIntents(updated));
    const unwatchSettings = settingsStorage.watch((next) => setTheme(next.theme));
    return () => {
      unwatch();
      unwatchSettings();
    };
  }, [loadIntents]);

  async function sendBackgroundMessage(message: ExtensionMessage) {
    await browser.runtime.sendMessage(message);
  }

  async function handleSnooze(id: string, option: ReminderOption) {
    const remindAt = await snoozeIntent(id, option);
    if (remindAt) {
      await sendBackgroundMessage({ type: 'SCHEDULE_ALARM', payload: { intentId: id, remindAt } });
    }
    setSnoozeModalIntentId(null);
  }

  const filteredIntents = intents.filter((item) => {
    const matchesCategory = filterCategory === 'all' || item.category === filterCategory;
    const matchesStatus =
      filterStatus === 'all'
        ? true
        : filterStatus === 'active'
          ? item.status === 'active' || item.status === 'snoozed'
          : item.status === filterStatus;
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !query ||
      item.title.toLowerCase().includes(query) ||
      item.url.toLowerCase().includes(query) ||
      (item.reason?.toLowerCase().includes(query) ?? false);
    return matchesCategory && matchesStatus && matchesSearch;
  });

  const counts = {
    all: intents.length,
    active: intents.filter((i) => i.status === 'active' || i.status === 'snoozed').length,
    completed: intents.filter((i) => i.status === 'completed').length,
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 flex flex-col font-sans overflow-x-hidden">
      <header className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-[#111113]/90 backdrop-blur sticky top-0 z-10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BrandMark size={22} />
          <div className="min-w-0 leading-tight">
            <h1 className="text-[13px] font-semibold tracking-tight truncate">Sidepanel</h1>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">Intent triage</p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <Button
            variant="outline"
            size="sm"
            title="Open Command Palette (Alt+K)"
            onClick={() =>
              void sendBackgroundMessage({ type: 'OPEN_OVERLAY', payload: { mode: 'launcher' } })
            }
          >
            <Search className="h-3 w-3" />
            <span>Palette</span>
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Toggle light/dark theme"
            onClick={() =>
              void updateSettings({ theme: effectiveTheme === 'dark' ? 'light' : 'dark' })
            }
          >
            {effectiveTheme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Open Workspace"
            onClick={() =>
              void sendBackgroundMessage({
                type: 'OPEN_EXTENSION_PAGE',
                payload: { page: 'dashboard' },
              })
            }
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon-sm" title="Refresh" onClick={() => void loadIntents()}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </header>

      <main className="p-3.5 flex-1 flex flex-col gap-3 min-w-0">
        {error && <ErrorBanner message={error} onRetry={() => void loadIntents()} />}

        <div className="flex flex-col gap-2">
          <div className="inline-flex rounded-md border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
            {(
              [
                ['active', `Active (${counts.active})`],
                ['completed', `Done (${counts.completed})`],
                ['all', `All (${counts.all})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterStatus(key)}
                className={`flex-1 rounded-[5px] px-2.5 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                  filterStatus === key
                    ? 'bg-white text-zinc-950 shadow-xs dark:bg-zinc-800 dark:text-zinc-50'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              placeholder="Search intents or notes…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setFilterCategory('all')}
              className={`rounded-md border px-2 py-1 text-[10.5px] font-medium shrink-0 transition-colors ${
                filterCategory === 'all'
                  ? 'border-zinc-900 bg-zinc-900 text-zinc-50 dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                  : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
              }`}
            >
              All
            </button>
            {(Object.keys(CATEGORY_DEFINITIONS) as IntentCategory[]).map((catKey) => {
              const def = CATEGORY_DEFINITIONS[catKey];
              const active = filterCategory === catKey;
              return (
                <button
                  key={catKey}
                  type="button"
                  onClick={() => setFilterCategory(catKey)}
                  className={`rounded-md border px-2 py-1 text-[10.5px] font-medium shrink-0 transition-colors ${
                    active
                      ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400'
                  }`}
                >
                  {def.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <LoadingRows count={4} />
        ) : filteredIntents.length === 0 ? (
          <EmptyState
            title={
              searchQuery || filterCategory !== 'all' ? 'No matching intents' : 'No intents yet'
            }
            description={
              searchQuery || filterCategory !== 'all'
                ? 'Try clearing your search or switching category.'
                : 'Capture a tab intent from the Tab Sense popup.'
            }
            actionLabel={searchQuery || filterCategory !== 'all' ? 'Clear filters' : undefined}
            onAction={
              searchQuery || filterCategory !== 'all'
                ? () => {
                    setSearchQuery('');
                    setFilterCategory('all');
                  }
                : undefined
            }
          />
        ) : (
          <div className="flex flex-col gap-2">
            {filteredIntents.map((intent) => (
              <div
                key={intent.id}
                className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-[#111113] flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="flex items-start gap-2 min-w-0">
                    {intent.favIconUrl ? (
                      <img
                        src={intent.favIconUrl}
                        alt=""
                        className="mt-0.5 h-3.5 w-3.5 rounded shrink-0"
                      />
                    ) : (
                      <Globe className="mt-0.5 h-3.5 w-3.5 text-zinc-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <a
                        href={isSafeOpenUrl(intent.url) ? intent.url : undefined}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-xs font-medium hover:text-blue-600 dark:hover:text-blue-400 truncate"
                      >
                        <span className="truncate">{intent.title}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-50" />
                      </a>
                      <p className="truncate text-[10px] text-zinc-500">{intent.url}</p>
                    </div>
                  </div>
                  <Badge>{CATEGORY_DEFINITIONS[intent.category].label}</Badge>
                </div>

                {intent.reason && (
                  <p className="rounded-md bg-zinc-50 px-2 py-1.5 text-[11px] text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
                    {intent.reason}
                  </p>
                )}

                <div className="flex items-center justify-between pt-1 border-t border-zinc-100 dark:border-zinc-800/80">
                  <span className="flex items-center gap-1 text-[10.5px] tabular-nums text-zinc-500">
                    <Clock className="h-3 w-3" />
                    {intent.remindAt ? formatTimeRemaining(intent.remindAt) : intent.status}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        if (!isSafeOpenUrl(intent.url)) return;
                        await browser.tabs.create({ url: intent.url, active: true });
                        await updateIntentStatus(intent.id, 'completed');
                        await sendBackgroundMessage({
                          type: 'CANCEL_ALARM',
                          payload: { intentId: intent.id },
                        });
                      }}
                    >
                      Open
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      title="Snooze / reschedule"
                      onClick={() => setSnoozeModalIntentId(intent.id)}
                    >
                      <Clock className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      title="Mark completed"
                      onClick={async () => {
                        await updateIntentStatus(intent.id, 'completed');
                        await sendBackgroundMessage({
                          type: 'CANCEL_ALARM',
                          payload: { intentId: intent.id },
                        });
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      title="Delete intent"
                      onClick={async () => {
                        await deleteIntent(intent.id);
                        await sendBackgroundMessage({
                          type: 'CANCEL_ALARM',
                          payload: { intentId: intent.id },
                        });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <Dialog
        open={Boolean(snoozeModalIntentId)}
        onOpenChange={(open) => !open && setSnoozeModalIntentId(null)}
      >
        <DialogContent className="max-w-xs">
          <DialogHeader>
            <DialogTitle>Reschedule Intent</DialogTitle>
            <DialogDescription>Choose when to be reminded next.</DialogDescription>
          </DialogHeader>
          <div className="p-4 grid grid-cols-2 gap-2">
            {(
              [
                ['15m', 'In 15 min'],
                ['1h', 'In 1 hour'],
                ['tonight', 'Tonight 8 PM'],
                ['tomorrow-9am', 'Tomorrow 9 AM'],
              ] as Array<[ReminderOption, string]>
            ).map(([opt, label]) => (
              <Button
                key={opt}
                variant="outline"
                onClick={() => snoozeModalIntentId && void handleSnooze(snoozeModalIntentId, opt)}
              >
                {label}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
