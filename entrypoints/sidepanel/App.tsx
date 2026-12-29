import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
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
import type { ThemeMode } from '@/src/types/policy';
import { formatTimeRemaining } from '@/src/lib/utils/time';
import {
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  LayoutDashboard,
  Moon,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';

export default function App() {
  const [intents, setIntents] = useState<TabIntent[]>([]);
  const [filterCategory, setFilterCategory] = useState<IntentCategory | 'all'>('all');
  const [filterStatus, setFilterStatus] = useState<'active' | 'completed' | 'all'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [snoozeModalIntentId, setSnoozeModalIntentId] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const effectiveTheme = useTheme(theme);

  const loadIntents = useCallback(async () => {
    const [all, currentSettings] = await Promise.all([getIntents(), getSettings()]);
    setIntents(all);
    setTheme(currentSettings.theme);
  }, []);

  useEffect(() => {
    void loadIntents();
    const unwatch = intentsStorage.watch((updated) => {
      setIntents(updated);
    });
    const unwatchSettings = settingsStorage.watch((next) => {
      setTheme(next.theme);
    });
    return () => {
      unwatch();
      unwatchSettings();
    };
  }, [loadIntents]);

  async function sendBackgroundMessage(message: ExtensionMessage) {
    await browser.runtime.sendMessage(message);
  }

  async function handleComplete(id: string) {
    await updateIntentStatus(id, 'completed');
    await sendBackgroundMessage({ type: 'CANCEL_ALARM', payload: { intentId: id } });
  }

  async function handleDelete(id: string) {
    await deleteIntent(id);
    await sendBackgroundMessage({ type: 'CANCEL_ALARM', payload: { intentId: id } });
  }

  async function handleSnooze(id: string, option: ReminderOption) {
    const remindAt = await snoozeIntent(id, option);
    if (remindAt) {
      await sendBackgroundMessage({
        type: 'SCHEDULE_ALARM',
        payload: { intentId: id, remindAt },
      });
    }
    setSnoozeModalIntentId(null);
  }

  async function handleReopenTab(url: string, id: string) {
    await browser.tabs.create({ url, active: true });
    await updateIntentStatus(id, 'completed');
    await sendBackgroundMessage({ type: 'CANCEL_ALARM', payload: { intentId: id } });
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
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans select-none">
      <header className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/40 backdrop-blur sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-indigo-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-sm tracking-wide text-slate-100 flex items-center gap-2">
              <span>Tab Sense Triage</span>
              <span className="text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-800/60 px-2 py-0.5 rounded-full font-medium">
                Workspace
              </span>
            </h1>
            <p className="text-[11px] text-slate-400">
              Turn chaotic tabs into active learning tasks &amp; revisits
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              void sendBackgroundMessage({ type: 'OPEN_OVERLAY', payload: { mode: 'launcher' } })
            }
            title="Open Command Palette (Alt+K)"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-xs text-indigo-200 hover:bg-indigo-600 hover:text-white transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Palette</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void updateSettings({ theme: effectiveTheme === 'dark' ? 'light' : 'dark' })
            }
            title="Toggle light/dark theme"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 transition-colors"
          >
            {effectiveTheme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              void sendBackgroundMessage({
                type: 'OPEN_EXTENSION_PAGE',
                payload: { page: 'dashboard' },
              })
            }
            title="Open Full Dashboard"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 transition-colors"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void loadIntents()}
            title="Refresh"
            className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <main className="p-4 flex-1 flex flex-col gap-4 max-w-5xl mx-auto w-full">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800/80">
            <button
              type="button"
              onClick={() => setFilterStatus('active')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filterStatus === 'active'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Active ({counts.active})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('completed')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filterStatus === 'completed'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Completed ({counts.completed})
            </button>
            <button
              type="button"
              onClick={() => setFilterStatus('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filterStatus === 'all'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All ({counts.all})
            </button>
          </div>

          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search tabs, jargon, or notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setFilterCategory('all')}
            className={`px-3.5 py-1.5 rounded-xl border text-xs font-medium shrink-0 transition-all ${
              filterCategory === 'all'
                ? 'bg-slate-800 border-slate-700 text-white shadow-sm'
                : 'bg-slate-900/40 border-slate-800 text-slate-400 hover:text-slate-200'
            }`}
          >
            All Categories
          </button>
          {(Object.keys(CATEGORY_DEFINITIONS) as IntentCategory[]).map((catKey) => {
            const def = CATEGORY_DEFINITIONS[catKey];
            const isSelected = filterCategory === catKey;
            return (
              <button
                key={catKey}
                type="button"
                onClick={() => setFilterCategory(catKey)}
                className={`px-3.5 py-1.5 rounded-xl border text-xs font-medium shrink-0 transition-all ${
                  isSelected
                    ? `${def.badgeColor} font-semibold shadow-sm`
                    : 'bg-slate-900/40 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {def.label}
              </button>
            );
          })}
        </div>

        {filteredIntents.length === 0 ? (
          <div className="bg-slate-900/30 border border-slate-800/80 rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-500">
              <Layers className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-300">No matching tab intents found</p>
              <p className="text-xs text-slate-500 mt-1">
                Use the extension popup on any browser tab to record an intent.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {filteredIntents.map((intent) => {
              const def = CATEGORY_DEFINITIONS[intent.category];
              return (
                <div
                  key={intent.id}
                  className="bg-slate-900/70 border border-slate-800 hover:border-slate-700 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-sm transition-all"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 overflow-hidden">
                        {intent.favIconUrl ? (
                          <img
                            src={intent.favIconUrl}
                            alt=""
                            className="w-4 h-4 mt-0.5 rounded shrink-0"
                          />
                        ) : (
                          <Bookmark className="w-4 h-4 mt-0.5 text-slate-500 shrink-0" />
                        )}
                        <div className="overflow-hidden">
                          <a
                            href={intent.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm font-semibold text-slate-100 hover:text-indigo-400 truncate flex items-center gap-1.5"
                          >
                            <span className="truncate">{intent.title}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-60" />
                          </a>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">{intent.url}</p>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-1 rounded-lg border text-[10px] font-medium shrink-0 ${def.badgeColor}`}
                      >
                        {def.label}
                      </span>
                    </div>

                    {intent.reason && (
                      <div className="bg-slate-950/80 border border-slate-900 rounded-xl px-3 py-2 text-xs text-slate-300 italic">
                        &ldquo;{intent.reason}&rdquo;
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-xs">
                    <div className="flex items-center gap-2 text-slate-400">
                      {intent.remindAt && (
                        <span className="flex items-center gap-1 text-indigo-400 font-medium">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{formatTimeRemaining(intent.remindAt)}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleReopenTab(intent.url, intent.id)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-200 hover:bg-indigo-600 hover:text-white transition-colors text-xs font-medium"
                      >
                        Open
                      </button>

                      <button
                        type="button"
                        onClick={() => setSnoozeModalIntentId(intent.id)}
                        title="Snooze / Reschedule"
                        className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-slate-200 transition-colors"
                      >
                        <Clock className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleComplete(intent.id)}
                        title="Mark Completed"
                        className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-emerald-400 transition-colors"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDelete(intent.id)}
                        title="Delete"
                        className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 hover:text-rose-400 transition-colors"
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
      </main>

      {snoozeModalIntentId && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 w-full max-w-sm flex flex-col gap-4 shadow-2xl">
            <h3 className="text-sm font-semibold text-slate-200">Reschedule Tab Reminder</h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleSnooze(snoozeModalIntentId, '15m')}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 hover:border-indigo-500 transition-colors text-left"
              >
                In 15 minutes
              </button>
              <button
                type="button"
                onClick={() => void handleSnooze(snoozeModalIntentId, '1h')}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 hover:border-indigo-500 transition-colors text-left"
              >
                In 1 hour
              </button>
              <button
                type="button"
                onClick={() => void handleSnooze(snoozeModalIntentId, 'tonight')}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 hover:border-indigo-500 transition-colors text-left"
              >
                Tonight (8 PM)
              </button>
              <button
                type="button"
                onClick={() => void handleSnooze(snoozeModalIntentId, 'tomorrow-9am')}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 hover:border-indigo-500 transition-colors text-left"
              >
                Tomorrow 9 AM
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSnoozeModalIntentId(null)}
              className="w-full py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-medium transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
