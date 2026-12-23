import { ReminderOption } from '../../types/tabIntent';

export function calculateRemindTimestamp(
  option: ReminderOption,
  customDate?: Date,
): number | undefined {
  const now = new Date();

  switch (option) {
    case '15m':
      return now.getTime() + 15 * 60 * 1000;

    case '1h':
      return now.getTime() + 60 * 60 * 1000;

    case '3h':
      return now.getTime() + 3 * 60 * 60 * 1000;

    case 'tonight': {
      const tonight = new Date(now);
      tonight.setHours(20, 0, 0, 0); // 8:00 PM
      if (tonight.getTime() <= now.getTime()) {
        tonight.setDate(tonight.getDate() + 1);
      }
      return tonight.getTime();
    }

    case 'tomorrow-9am': {
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(9, 0, 0, 0); // 9:00 AM
      return tomorrow.getTime();
    }

    case 'custom':
      return customDate ? customDate.getTime() : undefined;

    default:
      return undefined;
  }
}

export function formatTimeRemaining(timestamp: number): string {
  const now = Date.now();
  const diffMs = timestamp - now;

  if (diffMs <= 0) {
    return 'Due now';
  }

  const minutes = Math.floor(diffMs / (1000 * 60));
  if (minutes < 60) {
    return `in ${minutes}m`;
  }

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const remainingMins = minutes % 60;
    return remainingMins > 0 ? `in ${hours}h ${remainingMins}m` : `in ${hours}h`;
  }

  const days = Math.floor(hours / 24);
  return `in ${days}d`;
}
