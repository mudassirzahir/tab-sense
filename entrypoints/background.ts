import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/sandbox';
import { getIntents, updateIntentStatus } from '@/src/lib/storage';
import { isExtensionMessage } from '@/src/types/messages';

const ALARM_PREFIX = 'intent_reminder_';
const NOTIFICATION_PREFIX = 'notify_';

export default defineBackground(() => {
  console.log('[Tab Sense] Background service worker initialized');

  // Handle Chrome alarms for scheduled tab reminders
  browser.alarms.onAlarm.addListener(async (alarm) => {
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

  // Handle clicking on notifications to reopen tab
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

  // Handle runtime messages from Popup / Sidepanel
  browser.runtime.onMessage.addListener(async (message: unknown) => {
    if (!isExtensionMessage(message)) {
      return undefined;
    }

    if (message.type === 'SCHEDULE_ALARM') {
      const { intentId, remindAt } = message.payload;
      const when = Math.max(Date.now() + 1000, remindAt);
      const alarmName = `${ALARM_PREFIX}${intentId}`;

      await browser.alarms.clear(alarmName);
      browser.alarms.create(alarmName, { when });
      console.log(`[Tab Sense] Alarm scheduled for ${intentId} at ${new Date(when).toISOString()}`);
      return { success: true };
    }

    if (message.type === 'CANCEL_ALARM') {
      const { intentId } = message.payload;
      await browser.alarms.clear(`${ALARM_PREFIX}${intentId}`);
      return { success: true };
    }

    return undefined;
  });
});
