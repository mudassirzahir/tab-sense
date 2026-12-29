import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/sandbox';
import { getIntents, updateIntentStatus } from '@/src/lib/storage';
import {
  addExclusion,
  getExclusions,
  getSettings,
  pruneSessionExclusionsForTab,
  recordTabAccess,
  removeExclusionById,
  removeExclusionForTab,
  removeTabActivity,
  toggleTabProtected,
  updateSettings,
} from '@/src/lib/storage/policies';
import {
  applyGroupByDomain,
  buildLauncherItems,
  getChromeGroups,
  getGroupByDomainPreview,
  restoreSnapshotById,
  runLauncherCommand,
  saveGroupSnapshotById,
  sleepStaleTabs,
  updateBadgeForTab,
} from '@/src/lib/background/launcherService';
import { captureTabThumbnail, removeTabThumbnail } from '@/src/lib/background/thumbnailCache';
import { extractDomain, isRestrictedUrl, isSafeOpenUrl } from '@/src/lib/utils/url';
import { isExtensionMessage, type ContentScriptMessage } from '@/src/types/messages';
import type { LauncherMode } from '@/src/types/launcher';

const ALARM_PREFIX = 'intent_reminder_';
const SWEEP_ALARM_NAME = 'tab_sense_maintenance_sweep';
const NOTIFICATION_PREFIX = 'notify_';

async function sendToTab(tabId: number, message: ContentScriptMessage): Promise<boolean> {
  try {
    await browser.tabs.sendMessage(tabId, message);
    return true;
  } catch {
    return false;
  }
}

async function ensureContentScriptInjected(tabId: number): Promise<boolean> {
  try {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ['/content-scripts/switcher.js'],
    });
    return true;
  } catch {
    return false;
  }
}

async function sendOverlayMessageWithInject(
  tabId: number,
  message: ContentScriptMessage,
): Promise<boolean> {
  if (await sendToTab(tabId, message)) {
    return true;
  }
  const injected = await ensureContentScriptInjected(tabId);
  if (!injected) return false;

  // Retry briefly until the synchronously-registered listener responds
  for (let attempt = 0; attempt < 6; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 45));
    if (await sendToTab(tabId, message)) {
      return true;
    }
  }
  return false;
}

async function openOrFocusDashboardTab(mode?: LauncherMode): Promise<void> {
  const baseUrl = browser.runtime.getURL('/dashboard.html');
  const allTabs = await browser.tabs.query({});
  const existing = allTabs.find((t) => t.url?.startsWith(baseUrl));

  const targetUrl = mode ? `${baseUrl}?mode=${mode}` : baseUrl;

  if (existing?.id !== undefined) {
    if (existing.windowId !== undefined) {
      await browser.windows.update(existing.windowId, { focused: true }).catch(() => undefined);
    }
    await browser.tabs.update(existing.id, { active: true });
    if (mode) {
      // Send message instead of reloading dashboard.html (prevents splash & duplicate modal resets)
      await browser.tabs
        .sendMessage(existing.id, {
          type: 'TOGGLE_LAUNCHER_OVERLAY',
          payload: { mode, cycleIfOpen: mode === 'switcher' },
        })
        .catch(() => browser.tabs.update(existing.id!, { url: targetUrl }));
    }
    return;
  }

  await browser.tabs.create({ url: targetUrl, active: true });
}

async function openOrFocusPopupWindow(mode: LauncherMode): Promise<void> {
  const popupBase = browser.runtime.getURL('/quick.html');
  const targetUrl = `${popupBase}?mode=${mode}`;

  // Reuse an already-open quick window without reloading if already showing the same mode
  const allTabs = await browser.tabs.query({});
  const existing = allTabs.find((t) => t.url?.startsWith(popupBase));
  if (existing?.windowId !== undefined && existing.id !== undefined) {
    await browser.windows.update(existing.windowId, { focused: true }).catch(() => undefined);
    if (existing.url === targetUrl) {
      if (mode === 'switcher') {
        await browser.runtime
          .sendMessage({ type: 'CYCLE_SWITCHER', payload: { direction: 'next' } })
          .catch(() => undefined);
      }
      return;
    }
    await browser.tabs.update(existing.id, { url: targetUrl });
    return;
  }

  const width = mode === 'switcher' ? 960 : 720;
  const height = mode === 'switcher' ? 420 : 540;
  const currentWin = await browser.windows.getLastFocused().catch(() => undefined);
  const left =
    currentWin?.left !== undefined && currentWin?.width !== undefined
      ? Math.max(0, Math.round(currentWin.left + (currentWin.width - width) / 2))
      : undefined;
  const top =
    currentWin?.top !== undefined && currentWin?.height !== undefined
      ? Math.max(0, Math.round(currentWin.top + (currentWin.height - height) / 3))
      : undefined;

  await browser.windows.create({
    url: targetUrl,
    type: 'popup',
    width,
    height,
    left,
    top,
    focused: true,
  });
}

async function activateMode(mode: LauncherMode): Promise<void> {
  const settings = await getSettings();
  const [activeTab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });

  // Command Palette ('launcher') is full-featured; always keep it out of web pages
  if (mode === 'launcher') {
    if (settings.activationMode === 'dashboard-tab') {
      await openOrFocusDashboardTab(mode);
    } else {
      await openOrFocusPopupWindow(mode);
    }
    return;
  }

  if (settings.activationMode === 'popup-window') {
    await openOrFocusPopupWindow(mode);
    return;
  }

  if (settings.activationMode === 'dashboard-tab') {
    await openOrFocusDashboardTab(mode);
    return;
  }

  // Default for Tab Switcher: inject ultra-lightweight pure-DOM overlay on demand
  if (activeTab?.id !== undefined && !isRestrictedUrl(activeTab.url)) {
    const delivered = await sendOverlayMessageWithInject(activeTab.id, {
      type: 'TOGGLE_LAUNCHER_OVERLAY',
      payload: {
        mode: 'switcher',
        cycleIfOpen: true,
        theme: settings.theme,
        layout: settings.switcherLayout,
        cardSize: settings.switcherCardSize,
        releaseToSwitch: settings.switcherReleaseToSwitch,
        hoverSelect: settings.switcherHoverSelect,
      },
    });
    if (delivered) return;
  }

  // Restricted page fallback (chrome://, Chrome Web Store, PDF, etc.)
  if (settings.fallbackActivationMode === 'dashboard-tab') {
    await openOrFocusDashboardTab(mode);
  } else {
    await openOrFocusPopupWindow(mode);
  }
}

export default defineBackground(() => {
  console.log('[Tab Sense] Background service worker initialized');

  void browser.alarms.get(SWEEP_ALARM_NAME).then((existing) => {
    if (!existing) {
      browser.alarms.create(SWEEP_ALARM_NAME, { periodInMinutes: 5 });
    }
  });

  // Track MRU tab activity, update toolbar badge, and optionally snapshot visible tab thumbnail
  browser.tabs.onActivated.addListener(async (info) => {
    const tab = await browser.tabs.get(info.tabId).catch(() => undefined);
    await recordTabAccess(info.tabId, tab?.url);
    await updateBadgeForTab(info.tabId);

    const settings = await getSettings();
    if (settings.captureThumbnails && tab && !isRestrictedUrl(tab.url)) {
      await captureTabThumbnail(info.tabId, info.windowId);
    }
  });

  browser.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (changeInfo.url || changeInfo.status === 'complete') {
      if (tab.active) {
        await updateBadgeForTab(tabId);
        if (changeInfo.status === 'complete' && !isRestrictedUrl(tab.url)) {
          const settings = await getSettings();
          if (settings.captureThumbnails) {
            await captureTabThumbnail(tabId, tab.windowId);
          }
        }
      }
    }
  });

  browser.tabs.onRemoved.addListener(async (tabId) => {
    await pruneSessionExclusionsForTab(tabId);
    await removeTabActivity(tabId);
    await removeTabThumbnail(tabId);
  });

  browser.commands.onCommand.addListener(async (command) => {
    if (command === 'open-launcher') {
      await activateMode('launcher');
      return;
    }
    if (command === 'open-switcher') {
      await activateMode('switcher');
      return;
    }
    if (command === 'toggle-exclude-current') {
      const [activeTab] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
      if (!activeTab?.id) return;
      const removed = await removeExclusionForTab({ id: activeTab.id, url: activeTab.url });
      if (!removed) {
        await addExclusion({
          scope: 'session',
          tabId: activeTab.id,
          url: activeTab.url,
          title: activeTab.title,
        });
      }
      await updateBadgeForTab(activeTab.id);
      if (!isRestrictedUrl(activeTab.url)) {
        await sendOverlayMessageWithInject(activeTab.id, {
          type: 'SHOW_TOAST',
          payload: {
            message: removed ? 'Tab restored to switcher' : 'Tab excluded for this session',
            tone: removed ? 'info' : 'warning',
          },
        });
      }
    }
  });

  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === SWEEP_ALARM_NAME) {
      await getExclusions(true);
      await sleepStaleTabs(false);
      await updateBadgeForTab();
      return;
    }

    if (!alarm.name.startsWith(ALARM_PREFIX)) {
      return;
    }

    const intentId = alarm.name.slice(ALARM_PREFIX.length);
    const intents = await getIntents();
    const intent = intents.find((i) => i.id === intentId);

    if (!intent || (intent.status !== 'active' && intent.status !== 'snoozed')) {
      return;
    }

    await browser.notifications.create(`${NOTIFICATION_PREFIX}${intent.id}`, {
      type: 'basic',
      iconUrl: intent.favIconUrl || browser.runtime.getURL('/icons/128.png'),
      title: `Tab Reminder: ${intent.title}`,
      message: intent.reason
        ? `Purpose: ${intent.reason}`
        : `Time to revisit your tab in "${intent.category}"`,
      priority: 2,
    });
  });

  browser.notifications.onClicked.addListener(async (notificationId) => {
    if (!notificationId.startsWith(NOTIFICATION_PREFIX)) {
      return;
    }

    const intentId = notificationId.slice(NOTIFICATION_PREFIX.length);
    const intents = await getIntents();
    const intent = intents.find((i) => i.id === intentId);

    if (intent?.url) {
      await browser.tabs.create({ url: intent.url, active: true });
      await updateIntentStatus(intent.id, 'completed');
    }

    await browser.notifications.clear(notificationId);
  });

  browser.runtime.onMessage.addListener(async (message: unknown) => {
    if (!isExtensionMessage(message)) {
      return undefined;
    }

    switch (message.type) {
      case 'SCHEDULE_ALARM': {
        const { intentId, remindAt } = message.payload;
        const when = Math.max(Date.now() + 1000, remindAt);
        const alarmName = `${ALARM_PREFIX}${intentId}`;
        await browser.alarms.clear(alarmName);
        browser.alarms.create(alarmName, { when });
        return { success: true };
      }

      case 'CANCEL_ALARM': {
        const { intentId } = message.payload;
        await browser.alarms.clear(`${ALARM_PREFIX}${intentId}`);
        return { success: true };
      }

      case 'QUERY_LAUNCHER': {
        const data = await buildLauncherItems(
          message.payload.mode,
          message.payload.query,
          message.payload.includeExcluded,
        );
        return { success: true, data };
      }

      case 'EXECUTE_LAUNCHER_ITEM': {
        const item = message.payload.item;
        if (item.kind === 'tab' && item.tabId !== undefined) {
          if (item.windowId !== undefined) {
            await browser.windows.update(item.windowId, { focused: true }).catch(() => undefined);
          }
          await browser.tabs.update(item.tabId, { active: true });
          return { success: true };
        }
        if (item.kind === 'group' && item.groupId !== undefined) {
          await browser.tabGroups.update(item.groupId, { collapsed: false }).catch(() => undefined);
          const groupTabs = await browser.tabs.query({ groupId: item.groupId });
          const first = groupTabs[0];
          if (first?.id !== undefined) {
            if (first.windowId !== undefined) {
              await browser.windows
                .update(first.windowId, { focused: true })
                .catch(() => undefined);
            }
            await browser.tabs.update(first.id, { active: true });
          }
          return { success: true };
        }
        if (item.kind === 'command' && item.commandId) {
          if (item.commandId === 'open-dashboard') {
            await openOrFocusDashboardTab();
            return { success: true, message: 'Opened Workspace' };
          }
          const res = await runLauncherCommand(item.commandId);
          await updateBadgeForTab();
          return res;
        }
        if (item.url) {
          if (!isSafeOpenUrl(item.url)) {
            return { success: false, message: 'Blocked unsafe URL scheme' };
          }
          await browser.tabs.create({ url: item.url, active: true });
          return { success: true };
        }
        return { success: false, message: 'Nothing to execute' };
      }

      case 'RUN_COMMAND': {
        if (message.payload.commandId === 'open-dashboard') {
          await openOrFocusDashboardTab();
          return { success: true, message: 'Opened Workspace' };
        }
        const res = await runLauncherCommand(message.payload.commandId, message.payload.tabId);
        await updateBadgeForTab(message.payload.tabId);
        return res;
      }

      case 'EXCLUDE_TAB': {
        const tab = await browser.tabs.get(message.payload.tabId).catch(() => undefined);
        await addExclusion({
          scope: message.payload.scope,
          tabId: message.payload.tabId,
          url: tab?.url,
          title: tab?.title,
          durationMinutes: message.payload.durationMinutes,
          color: message.payload.color,
          reason: message.payload.reason,
        });
        await updateBadgeForTab(message.payload.tabId);
        return { success: true };
      }

      case 'REMOVE_EXCLUSION': {
        if (message.payload.ruleId) {
          await removeExclusionById(message.payload.ruleId);
        } else if (message.payload.tabId !== undefined) {
          const tab = await browser.tabs.get(message.payload.tabId).catch(() => undefined);
          await removeExclusionForTab({ id: message.payload.tabId, url: tab?.url });
        }
        await updateBadgeForTab(message.payload.tabId);
        return { success: true };
      }

      case 'TOGGLE_PROTECT_TAB': {
        const tab = await browser.tabs.get(message.payload.tabId).catch(() => undefined);
        const isProtected = await toggleTabProtected(message.payload.tabId, tab?.url);
        await updateBadgeForTab(message.payload.tabId);
        return { success: true, data: { protected: isProtected } };
      }

      case 'CLOSE_TAB': {
        await browser.tabs.remove(message.payload.tabId).catch(() => undefined);
        return { success: true };
      }

      case 'MUTE_TAB': {
        const tab = await browser.tabs.get(message.payload.tabId).catch(() => undefined);
        if (tab?.id !== undefined) {
          const nextMuted = !(tab.mutedInfo?.muted ?? false);
          await browser.tabs.update(tab.id, { muted: nextMuted });
          return { success: true, data: { muted: nextMuted } };
        }
        return { success: false };
      }

      case 'PIN_TAB': {
        const tab = await browser.tabs.get(message.payload.tabId).catch(() => undefined);
        if (tab?.id !== undefined) {
          const nextPinned = !tab.pinned;
          await browser.tabs.update(tab.id, { pinned: nextPinned });
          return { success: true, data: { pinned: nextPinned } };
        }
        return { success: false };
      }

      case 'CLOSE_DOMAIN_TABS': {
        const tabs = await browser.tabs.query({});
        const target = message.payload.domain.toLowerCase();
        const toClose = tabs
          .filter((t) => {
            if (t.id === undefined || t.pinned) return false;
            if (message.payload.exceptTabId !== undefined && t.id === message.payload.exceptTabId) {
              return false;
            }
            return extractDomain(t.url) === target;
          })
          .map((t) => t.id)
          .filter((id): id is number => id !== undefined);
        if (toClose.length > 0) {
          await browser.tabs.remove(toClose);
        }
        return {
          success: true,
          message: `Closed ${toClose.length} tab${toClose.length === 1 ? '' : 's'} from ${target}`,
        };
      }

      case 'CLOSE_TABS_TO_RIGHT': {
        const target = await browser.tabs.get(message.payload.tabId).catch(() => undefined);
        if (!target) return { success: false };
        const siblings = await browser.tabs.query({ windowId: target.windowId });
        const toClose = siblings
          .filter((t) => t.id !== undefined && !t.pinned && t.index > target.index)
          .map((t) => t.id)
          .filter((id): id is number => id !== undefined);
        if (toClose.length > 0) {
          await browser.tabs.remove(toClose);
        }
        return {
          success: true,
          message: `Closed ${toClose.length} tab${toClose.length === 1 ? '' : 's'} to the right`,
        };
      }

      case 'OPEN_EXTENSION_PAGE': {
        if (message.payload.page === 'shortcuts') {
          await browser.tabs.create({ url: 'chrome://extensions/shortcuts', active: true });
        } else {
          await openOrFocusDashboardTab();
        }
        return { success: true };
      }

      case 'OPEN_OVERLAY': {
        await activateMode(message.payload.mode);
        return { success: true };
      }

      case 'REFRESH_BADGE': {
        await updateBadgeForTab(message.payload.tabId);
        return { success: true };
      }

      case 'GET_GROUP_PREVIEW': {
        const preview = await getGroupByDomainPreview();
        return { success: true, data: preview };
      }

      case 'APPLY_GROUP_DOMAINS': {
        const created = await applyGroupByDomain(message.payload.domains);
        return {
          success: true,
          message:
            created > 0
              ? `Created ${created} group${created === 1 ? '' : 's'} (existing groups untouched)`
              : 'No groups created',
        };
      }

      case 'GET_CHROME_GROUPS': {
        const groups = await getChromeGroups();
        return { success: true, data: groups };
      }

      case 'SAVE_GROUP_SNAPSHOT': {
        return await saveGroupSnapshotById(message.payload.groupId);
      }

      case 'RESTORE_SNAPSHOT': {
        return await restoreSnapshotById(message.payload.snapshotId);
      }

      case 'FOCUS_TAB_GROUP': {
        const groupTabs = await browser.tabs.query({ groupId: message.payload.groupId });
        await browser.tabGroups
          .update(message.payload.groupId, { collapsed: false })
          .catch(() => undefined);
        const first = groupTabs[0];
        if (first?.id !== undefined) {
          if (first.windowId !== undefined) {
            await browser.windows.update(first.windowId, { focused: true }).catch(() => undefined);
          }
          await browser.tabs.update(first.id, { active: true });
        }
        return { success: true };
      }

      case 'UPDATE_SETTINGS': {
        const next = await updateSettings(message.payload);
        if (message.payload.theme !== undefined) {
          await updateBadgeForTab();
        }
        return { success: true, data: next };
      }

      default:
        return undefined;
    }
  });
});
