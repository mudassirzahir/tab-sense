import React, { useCallback, useEffect, useState } from 'react';
import { browser, type Tabs } from 'wxt/browser';
import { BrandMark } from '@/src/components/BrandMark';
import { Button } from '@/src/components/ui/button';
import { Badge } from '@/src/components/ui/badge';
import { Input } from '@/src/components/ui/input';
import { EmptyState, ErrorBanner, LoadingRows } from '@/src/components/ui/state-block';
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
import { isRestrictedUrl, isSafeOpenUrl } from '@/src/lib/utils/url';
import type { ExclusionScope, ThemeMode } from '@/src/types/policy';
import { formatTimeRemaining } from '@/src/lib/utils/time';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  LayoutDashboard,
  Moon,
  PanelRight,
  Search,
  Shield,
  Sun,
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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const effectiveTheme = useTheme(theme);

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [allIntents, exclusions, domainRules, activity, currentSettings, tabs] =
        await Promise.all([
          getIntents(),
          getExclusions(true),
          getDomainRules(),
          getTabActivity(),
          getSettings(),
          browser.tabs.query({ active: true, currentWindow: true }),
        ]);

      setTheme(currentSettings.theme);
      setIntents(allIntents);

      const current = tabs[0] ?? null;
      setActiveTab(current);
      if (current) {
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
      setError(err instanceof Error ? err.message : 'Unable to read current tab state.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    const unwatch = intentsStorage.watch((updated) => setIntents(updated));
    const unwatchSettings = settingsStorage.watch((next) => setTheme(next.theme));
    return () => {
      unwatch();
      unwatchSettings();
    };
  }, [loadData]);

  async function sendBackgroundMessage(message: ExtensionMessage) {
    await browser.runtime.sendMessage(message);
  }

  function flash(msg: string) {
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(null), 2400);
  }

  async function handleSaveIntent(e: React.FormEvent) {
    e.preventDefault();
    if (!activeTab?.url || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveIntent({
        tabId: activeTab.id,
        windowId: activeTab.windowId,
        url: activeTab.url,
        title: activeTab.title || 'Untitled tab',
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

      flash(activeTabIntent ? 'Intent updated' : 'Intent saved & scheduled');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tab intent.');
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickExclude(scope: ExclusionScope | 'remove', durationMinutes?: number) {
    if (!activeTab?.id) return;
    try {
      if (scope === 'remove') {
        await sendBackgroundMessage({ type: 'REMOVE_EXCLUSION', payload: { tabId: activeTab.id } });
        flash('Exclusion removed');
      } else {
        await sendBackgroundMessage({
          type: 'EXCLUDE_TAB',
          payload: { tabId: activeTab.id, scope, durationMinutes },
        });
        flash(`Excluded (${scope})`);
      }
      await loadData();
    } catch {
      setError('Could not update exclusion rule.');
    }
  }

  const activeIntents = intents.filter((i) => i.status === 'active' || i.status === 'snoozed');
  const restricted = isRestrictedUrl(activeTab?.url);

  return (
    <div className="w-[368px] min-h-[480px] max-h-[590px] bg-zinc-50 dark:bg-zinc-950 text-zinc-950 dark:text-zinc-50 flex flex-col font-sans overflow-hidden">
      <header className="px-3.5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <BrandMark size={22} />
          <div className="leading-tight">
            <h1 className="text-[13px] font-semibold tracking-tight">Tab Sense</h1>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400">Active tab policy</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge variant="accent">{activeIntents.length} active</Badge>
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
        </div>
      </header>

      <main className="p-3.5 flex-1 flex flex-col gap-3 overflow-y-auto overflow-x-hidden min-h-0">
        {error && <ErrorBanner message={error} onRetry={() => void loadData()} />}

        {statusMessage && (
          <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {loading ? (
          <LoadingRows count={3} />
        ) : (
          <>
            {/* Quick policy bar */}
            {activeTab?.id !== undefined && (
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  title="Open Command Palette (Alt+K)"
                  onClick={() => {
                    void sendBackgroundMessage({
                      type: 'OPEN_OVERLAY',
                      payload: { mode: 'launcher' },
                    }).then(() => window.close());
                  }}
                >
                  <Search className="h-3 w-3" />
                  <span>Palette</span>
                </Button>
                <Button
                  variant={isProtected ? 'accent' : 'outline'}
                  size="sm"
                  title="Protect tab from auto-sleep"
                  onClick={() => {
                    if (!activeTab?.id) return;
                    void sendBackgroundMessage({
                      type: 'TOGGLE_PROTECT_TAB',
                      payload: { tabId: activeTab.id },
                    }).then(() => loadData());
                  }}
                >
                  <Shield className="h-3 w-3" />
                  <span>{isProtected ? 'Protected' : 'Protect'}</span>
                </Button>
                <select
                  aria-label="Exclusion scope"
                  title="Exclude this tab from the Tab Switcher"
                  value=""
                  onChange={(e) => {
                    const v = e.target.value;
                    if (!v) return;
                    if (v === 'remove') void handleQuickExclude('remove');
                    else if (v === 'temp-60') void handleQuickExclude('temp', 60);
                    else void handleQuickExclude(v as ExclusionScope);
                  }}
                  className={`h-7 rounded-md border px-2 text-[11px] font-medium focus:outline-none ${
                    isExcluded
                      ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300'
                  }`}
                >
                  <option value="">{isExcluded ? `Exc: ${exclusionScope}` : 'Exclude…'}</option>
                  <option value="session">This session</option>
                  <option value="temp-60">Temp (1 hour)</option>
                  <option value="url">Permanent URL</option>
                  <option value="domain">Entire domain</option>
                  {isExcluded && <option value="remove">Remove exclusion</option>}
                </select>
              </div>
            )}

            {/* Intent capture form */}
            <section className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-[#111113]">
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Tab Intent
              </h2>

              {!activeTab ? (
                <EmptyState
                  title="No active tab detected"
                  description="Switch to a browser tab and reopen the popup."
                />
              ) : restricted ? (
                <EmptyState
                  title="Browser internal page"
                  description="Chrome restricts extensions from capturing overlays on internal pages. Use Command Palette (Alt+K) or Workspace instead."
                />
              ) : (
                <form onSubmit={handleSaveIntent} className="flex flex-col gap-2.5">
                  <div className="flex items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-950">
                    {activeTab.favIconUrl ? (
                      <img
                        src={activeTab.favIconUrl}
                        alt=""
                        className="h-3.5 w-3.5 rounded shrink-0"
                      />
                    ) : (
                      <Globe className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11.5px] font-medium">
                        {activeTab.title || 'Untitled tab'}
                      </p>
                      <p className="truncate text-[10px] text-zinc-500 dark:text-zinc-400">
                        {activeTab.url}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {(Object.keys(CATEGORY_DEFINITIONS) as IntentCategory[]).map((catKey) => {
                      const def = CATEGORY_DEFINITIONS[catKey];
                      const selected = category === catKey;
                      return (
                        <button
                          key={catKey}
                          type="button"
                          onClick={() => setCategory(catKey)}
                          className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium transition-colors truncate ${
                            selected
                              ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                              : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-900'
                          }`}
                        >
                          {def.label}
                        </button>
                      );
                    })}
                  </div>

                  <Input
                    type="text"
                    placeholder="Why are you keeping this tab?"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />

                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 text-[11px] text-zinc-500 shrink-0">
                      <Clock className="h-3 w-3" />
                      <span>Revisit</span>
                    </div>
                    <select
                      value={reminderOption}
                      onChange={(e) => setReminderOption(e.target.value as ReminderOption)}
                      className="h-8 flex-1 rounded-md border border-zinc-200 bg-white px-2 text-xs text-zinc-900 focus:outline-none focus:border-blue-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
                    >
                      <option value="15m">In 15 minutes</option>
                      <option value="1h">In 1 hour</option>
                      <option value="3h">In 3 hours</option>
                      <option value="tonight">Tonight (8:00 PM)</option>
                      <option value="tomorrow-9am">Tomorrow (9:00 AM)</option>
                    </select>
                  </div>

                  <Button type="submit" variant="accent" disabled={saving} className="w-full">
                    {saving ? 'Saving…' : activeTabIntent ? 'Update Intent' : 'Save Intent'}
                  </Button>
                </form>
              )}
            </section>

            {/* Recent active intents */}
            <section className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Active Intents
                </h2>
                <span className="text-[10px] tabular-nums text-zinc-400">
                  {activeIntents.length}
                </span>
              </div>

              {activeIntents.length === 0 ? (
                <EmptyState
                  title="No active intents yet"
                  description="Save why a tab is open above to revisit it on schedule."
                  className="py-6"
                />
              ) : (
                <div className="flex flex-col gap-1.5">
                  {activeIntents.slice(0, 4).map((intent) => (
                    <div
                      key={intent.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 dark:border-zinc-800 dark:bg-[#111113]"
                    >
                      <div className="min-w-0 flex-1">
                        <a
                          href={isSafeOpenUrl(intent.url) ? intent.url : undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-[11.5px] font-medium hover:text-blue-600 dark:hover:text-blue-400 truncate"
                        >
                          <span className="truncate">{intent.title}</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-50" />
                        </a>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-500">
                          <Badge>{CATEGORY_DEFINITIONS[intent.category].label}</Badge>
                          {intent.remindAt && (
                            <span className="tabular-nums">
                              {formatTimeRemaining(intent.remindAt)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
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
                            await loadData();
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
                            await loadData();
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-zinc-400 hover:text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <footer className="px-3.5 py-2 border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] flex items-center justify-between shrink-0">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            void sendBackgroundMessage({
              type: 'OPEN_EXTENSION_PAGE',
              payload: { page: 'dashboard' },
            }).then(() => window.close());
          }}
        >
          <LayoutDashboard className="h-3.5 w-3.5" />
          <span>Workspace</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            if (typeof chrome !== 'undefined' && chrome.sidePanel && activeTab?.windowId) {
              await chrome.sidePanel.open({ windowId: activeTab.windowId });
            }
          }}
        >
          <PanelRight className="h-3.5 w-3.5" />
          <span>Sidepanel</span>
        </Button>
      </footer>
    </div>
  );
}
