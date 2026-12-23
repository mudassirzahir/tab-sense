import { storage } from '@wxt-dev/storage';
import { TabIntent, ReminderOption } from '../../types/tabIntent';
import { calculateRemindTimestamp } from '../utils/time';

export const intentsStorage = storage.defineItem<TabIntent[]>('local:tab_intents', {
  defaultValue: [],
});

export async function getIntents(): Promise<TabIntent[]> {
  return await intentsStorage.getValue();
}

export async function saveIntent(
  intentData: Omit<TabIntent, 'id' | 'createdAt' | 'status'> & {
    reminderOption?: ReminderOption;
    customDate?: Date;
  },
): Promise<TabIntent> {
  const current = await getIntents();

  const remindAt = intentData.reminderOption
    ? calculateRemindTimestamp(intentData.reminderOption, intentData.customDate)
    : intentData.remindAt;

  // Replace any existing active or snoozed intent for the same URL, preserving its ID so alarms stay linked
  const existingIndex = current.findIndex(
    (item) =>
      item.url === intentData.url && (item.status === 'active' || item.status === 'snoozed'),
  );
  const existing = existingIndex >= 0 ? current[existingIndex] : undefined;

  const newIntent: TabIntent = {
    id: existing?.id ?? `intent_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    tabId: intentData.tabId,
    windowId: intentData.windowId,
    url: intentData.url,
    title: intentData.title,
    favIconUrl: intentData.favIconUrl,
    category: intentData.category,
    reason: intentData.reason ?? '',
    notes: intentData.notes ?? '',
    createdAt: existing?.createdAt ?? Date.now(),
    remindAt,
    status: 'active',
  };

  let updated: TabIntent[];
  if (existingIndex >= 0) {
    updated = [...current];
    updated[existingIndex] = newIntent;
  } else {
    updated = [newIntent, ...current];
  }

  await intentsStorage.setValue(updated);
  return newIntent;
}

export async function updateIntentStatus(id: string, status: TabIntent['status']): Promise<void> {
  const current = await getIntents();
  const updated = current.map((item) => (item.id === id ? { ...item, status } : item));
  await intentsStorage.setValue(updated);
}

export async function snoozeIntent(
  id: string,
  reminderOption: ReminderOption,
): Promise<number | undefined> {
  const current = await getIntents();
  const remindAt = calculateRemindTimestamp(reminderOption);
  const updated = current.map((item) =>
    item.id === id ? { ...item, remindAt, status: 'snoozed' as const } : item,
  );
  await intentsStorage.setValue(updated);
  return remindAt;
}

export async function deleteIntent(id: string): Promise<void> {
  const current = await getIntents();
  const updated = current.filter((item) => item.id !== id);
  await intentsStorage.setValue(updated);
}
