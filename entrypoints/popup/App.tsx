import React, { useCallback, useEffect, useState } from 'react';
import { browser, type Tabs } from 'wxt/browser';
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
  saveIntent,
  updateIntentStatus,
} from '@/src/lib/storage';
import {
  getDomainRules,
  getExclusions,
  getSettings,
  getTabActivity,
  settingsStorage,
  updateSettings,
} from '@/src/lib/storage/policies';
import { useTheme } from '@/src/lib/hooks/useTheme';
import { findMatchingDomainRule, findMatchingExclusion } from '@/src/lib/utils/policyMatch';
import type { ExclusionScope, ThemeMode } from '@/src/types/policy';
import { formatTimeRemaining } from '@/src/lib/utils/time';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  EyeOff,
  LayoutDashboard,
  Moon,
  Search,
  Shield,
  Sparkles,
  Sun,
  Tag,
  Trash2,
} from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState<Tabs.Tab | null>(null);
  const [category, setCategory] = useState<IntentCategory>('quick-lookup');
  const [reason, setReason] = useState('');
  const [reminderOption, setReminderOption] = useState<ReminderOption>('tomorrow-9am');
  const [intents, setIntents] = useState<TabIntent[]>([]);
  const [activeTabIntent, setActiveTabIntent] = useState<TabIntent | null>(null);
  const [isExcluded, setIsExcluded] = useState(false);
  const [exclusionScope, setExclusionScope] = useState<ExclusionScope | null>(null);
  const [isProtected, setIsProtected] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [tabError, setTabError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const effectiveTheme = useTheme(theme);

  const loadData = useCallback(async () => {
    try {
      const [allIntents, exclusions, domainRules, activity, currentSettings] = await Promise.all([
        getIntents(),
        getExclusions(true),
        getDomainRules(),
        getTabActivity(),
        getSettings(),
      ]);
      setTheme(currentSettings.theme);
      setIntents(allIntents);

      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const current = tabs[0];
      if (current) {
        setActiveTab(current);
        setTabError(null);

        const existing = allIntents.find(
          (i) => i.url === current.url && (i.status === 'active' || i.status === 'snoozed'),
        );
        setActiveTabIntent(existing ?? null);
        if (existing) {
          setCategory(existing.category);
          setReason(existing.reason ?? '');
        }

        const exc = findMatchingExclusion({ id: current.id, url: current.url }, exclusions);
        const domRule = findMatchingDomainRule(current.url, domainRules);
        setIsExcluded(Boolean(exc || domRule?.autoExclude));
        setExclusionScope(exc?.scope ?? (domRule?.autoExclude ? 'domain' : null));
        const act = current.id !== undefined ? activity[String(current.id)] : undefined;
        setIsProtected(Boolean(act?.protected || domRule?.autoProtect));
      }
    } catch (err) {
      console.error(err);
      setTabError('Failed to load current tab info.');
    }
  }, []);

  useEffect(() => {
    void loadData();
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
  }, [loadData]);

  async function sendBackgroundMessage(message: ExtensionMessage) {
    await browser.runtime.sendMessage(message);
  }

  async function handleSaveIntent(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTab?.url) return;

    try {
      const saved = await saveIntent({
        tabId: activeTab.id,
        windowId: activeTab.windowId,
        url: activeTab.url,
        title: activeTab.title || 'Untitled Tab',
        favIconUrl: activeTab.favIconUrl,
        category,
        reason,
        reminderOption,
      });

      if (saved.remindAt) {
        await sendBackgroundMessage({
          type: 'SCHEDULE_ALARM',
          payload: { intentId: saved.id, remindAt: saved.remindAt },
        });
      }

      setStatusMessage(activeTabIntent ? 'Tab intent updated!' : 'Intent captured successfully!');
      setTimeout(() => setStatusMessage(null), 3000);
      await loadData();
    } catch (err) {
      console.error(err);
      setStatusMessage('Failed to save intent.');
    }
  }

  async function handleComplete(id: string) {
    await updateIntentStatus(id, 'completed');
    await sendBackgroundMessage({ type: 'CANCEL_ALARM', payload: { intentId: id } });
    await loadData();
  }

  async function handleDelete(id: string) {
    await deleteIntent(id);
    await sendBackgroundMessage({ type: 'CANCEL_ALARM', payload: { intentId: id } });
    await loadData();
  }

  async function handleOpenSidePanel() {
    if (typeof chrome !== 'undefined' && chrome.sidePanel && activeTab?.windowId) {
      await chrome.sidePanel.open({ windowId: activeTab.windowId });
    }
  }

  async function handleOpenDashboard() {
    await sendBackgroundMessage({ type: 'OPEN_EXTENSION_PAGE', payload: { page: 'dashboard' } });
    window.close();
  }

  async function handleLaunchOverlay() {
    await sendBackgroundMessage({ type: 'OPEN_OVERLAY', payload: { mode: 'launcher' } });
    window.close();
  }

  async function handleQuickExclude(scope: ExclusionScope | 'remove', durationMinutes?: number) {
    if (!activeTab?.id) return;
    if (scope === 'remove') {
      await sendBackgroundMessage({
        type: 'REMOVE_EXCLUSION',
        payload: { tabId: activeTab.id },
      });
      setStatusMessage('Exclusion removed');
    } else {
      await sendBackgroundMessage({
        type: 'EXCLUDE_TAB',
        payload: { tabId: activeTab.id, scope, durationMinutes },
      });
      setStatusMessage(`Excluded (${scope})`);
    }
    setTimeout(() => setStatusMessage(null), 2400);
    await loadData();
  }

  async function handleToggleProtect() {
    if (!activeTab?.id) return;
    await sendBackgroundMessage({
      type: 'TOGGLE_PROTECT_TAB',
      payload: { tabId: activeTab.id },
    });
    await loadData();
  }

  const activeIntents = intents.filter((i) => i.status === 'active' || i.status === 'snoozed');

  return (
    <div className="w-[380px] min-h-[500px] bg-slate-950 text-slate-100 flex flex-col font-sans select-none">
      <header className="px-4 py-3 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center shadow-md shadow-indigo-500/20">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-sm tracking-wide text-slate-100">Tab Sense</h1>
            <p className="text-[10px] text-slate-400">Intent-driven tab management</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              void updateSettings({ theme: effectiveTheme === 'dark' ? 'light' : 'dark' })
            }
            title="Toggle light/dark theme"
            className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-400 hover:bg-slate-800/60 transition-colors"
          >
            {effectiveTheme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" />
            ) : (
              <Moon className="w-3.5 h-3.5" />
            )}
          </button>
          <span className="text-[10px] bg-indigo-950 text-indigo-300 border border-indigo-800/60 px-2 py-0.5 rounded-full font-medium">
            {activeIntents.length} Active
          </span>
        </div>
      </header>

      <main className="p-4 flex-1 flex flex-col gap-4 overflow-y-auto">
        {statusMessage && (
          <div className="bg-emerald-950 border border-emerald-800/80 text-emerald-200 px-3 py-2 rounded-lg text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Quick Policy Strip for Active Tab */}
        {activeTab?.id !== undefined && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleLaunchOverlay()}
              className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:border-indigo-500/60 text-slate-200 text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
              title="Open Command Palette (Alt+K)"
            >
              <Search className="w-3.5 h-3.5 text-indigo-400" />
              <span>Palette</span>
            </button>
            <button
              type="button"
              onClick={() => void handleToggleProtect()}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center gap-1 transition-colors ${
                isProtected
                  ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-emerald-300'
              }`}
              title="Protect / Keep Awake"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>{isProtected ? 'Protected' : 'Protect'}</span>
            </button>
            <select
              aria-label="Exclude current tab"
              value=""
              onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                if (v === 'remove') void handleQuickExclude('remove');
                else if (v === 'temp-60') void handleQuickExclude('temp', 60);
                else void handleQuickExclude(v as ExclusionScope);
              }}
              className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium focus:outline-none ${
                isExcluded
                  ? 'bg-amber-950/70 border-amber-700 text-amber-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              <option value="">{isExcluded ? `Exc: ${exclusionScope}` : 'Exclude...'}</option>
              <option value="session">This session</option>
              <option value="temp-60">Temp (1 hour)</option>
              <option value="url">Permanent URL</option>
              <option value="domain">Entire domain</option>
              {isExcluded && <option value="remove">Remove exclusion</option>}
            </select>
          </div>
        )}

        <section className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 shadow-sm">
          <h2 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-indigo-400" />
            <span>Current Tab Intent</span>
          </h2>

          {tabError ? (
            <div className="text-amber-400 text-xs flex items-center gap-1.5 bg-amber-950/40 p-2 rounded border border-amber-900/50">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{tabError}</span>
            </div>
          ) : activeTab ? (
            <form onSubmit={handleSaveIntent} className="flex flex-col gap-3">
              <div className="flex items-start gap-2 bg-slate-950 p-2.5 rounded-lg border border-slate-800/80">
                {activeTab.favIconUrl ? (
                  <img
                    src={activeTab.favIconUrl}
                    alt=""
                    className="w-4 h-4 mt-0.5 rounded shrink-0"
                  />
                ) : (
                  <Bookmark className="w-4 h-4 mt-0.5 text-slate-500 shrink-0" />
                )}
                <div className="overflow-hidden">
                  <p className="text-xs font-medium text-slate-200 truncate">{activeTab.title}</p>
                  <p className="text-[10px] text-slate-400 truncate">{activeTab.url}</p>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-slate-400">
                  Why are you keeping this tab?
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(CATEGORY_DEFINITIONS) as IntentCategory[]).map((catKey) => {
                    const def = CATEGORY_DEFINITIONS[catKey];
                    const isSelected = category === catKey;
                    return (
                      <button
                        key={catKey}
                        type="button"
                        onClick={() => setCategory(catKey)}
                        className={`text-left px-2.5 py-2 rounded-lg border text-xs transition-all ${
                          isSelected
                            ? 'bg-indigo-600/20 border-indigo-500 text-indigo-200 font-medium shadow-sm'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-300'
                        }`}
                      >
                        <div className="truncate">{def.label}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-slate-400">
                  Context / Jargon / Task Note
                </label>
                <input
                  type="text"
                  placeholder="e.g. Revise closure definition or finish section 3..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[11px] font-medium text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-slate-400" />
                  <span>Revisit Reminder</span>
                </label>
                <select
                  value={reminderOption}
                  onChange={(e) => setReminderOption(e.target.value as ReminderOption)}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
                >
                  <option value="15m">In 15 minutes</option>
                  <option value="1h">In 1 hour</option>
                  <option value="3h">In 3 hours</option>
                  <option value="tonight">Tonight (8:00 PM)</option>
                  <option value="tomorrow-9am">Tomorrow morning (9:00 AM)</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full mt-1 bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-2 rounded-lg text-xs transition-colors shadow-md shadow-indigo-600/30 flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{activeTabIntent ? 'Update Tab Intent' : 'Lock Tab Intent & Schedule'}</span>
              </button>
            </form>
          ) : (
            <p className="text-xs text-slate-500 italic">No active tab detected.</p>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Active Reminders
            </h2>
            <span className="text-[10px] text-slate-500">{activeIntents.length} items</span>
          </div>

          {activeIntents.length === 0 ? (
            <div className="bg-slate-900/40 border border-slate-800/60 rounded-xl p-4 text-center">
              <p className="text-xs text-slate-400">No active tab intentions stored.</p>
              <p className="text-[10px] text-slate-600 mt-1">
                Capture tabs above to prevent tab graveyards!
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {activeIntents.slice(0, 5).map((intent) => {
                const def = CATEGORY_DEFINITIONS[intent.category];
                return (
                  <div
                    key={intent.id}
                    className="bg-slate-900/70 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1.5 hover:border-slate-700 transition-all"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 overflow-hidden">
                        {intent.favIconUrl ? (
                          <img
                            src={intent.favIconUrl}
                            alt=""
                            className="w-3.5 h-3.5 rounded shrink-0"
                          />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        )}
                        <a
                          href={intent.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-xs font-medium text-slate-200 hover:text-indigo-400 truncate flex items-center gap-1"
                        >
                          <span className="truncate">{intent.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0 opacity-50" />
                        </a>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          title="Mark Completed"
                          onClick={() => void handleComplete(intent.id)}
                          className="text-slate-500 hover:text-emerald-400 p-1 rounded transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete"
                          onClick={() => void handleDelete(intent.id)}
                          className="text-slate-500 hover:text-rose-400 p-1 rounded transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {intent.reason && (
                      <p className="text-[11px] text-slate-400 italic bg-slate-950/60 px-2 py-1 rounded border border-slate-900 truncate">
                        &ldquo;{intent.reason}&rdquo;
                      </p>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5">
                      <span className={`px-1.5 py-0.5 rounded border text-[9px] ${def.badgeColor}`}>
                        {def.label}
                      </span>
                      {intent.remindAt && (
                        <span className="flex items-center gap-1 text-indigo-400 font-medium">
                          <Clock className="w-3 h-3" />
                          <span>{formatTimeRemaining(intent.remindAt)}</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="px-4 py-2.5 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-500 bg-slate-900/50">
        <button
          type="button"
          onClick={() => void handleOpenDashboard()}
          className="text-slate-300 hover:text-indigo-300 font-medium flex items-center gap-1"
        >
          <LayoutDashboard className="w-3 h-3" />
          <span>Full Dashboard</span>
        </button>
        <button
          type="button"
          onClick={() => void handleOpenSidePanel()}
          className="text-indigo-400 hover:text-indigo-300 font-medium flex items-center gap-1"
        >
          <EyeOff className="w-3 h-3" />
          <span>Sidepanel</span>
        </button>
      </footer>
    </div>
  );
}
