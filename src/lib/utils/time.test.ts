import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { calculateRemindTimestamp, formatTimeRemaining } from './time';

describe('time utils', () => {
  beforeEach(() => {
    // Mock current time to 2026-03-22 10:00:00
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 22, 10, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('calculates 15m reminder timestamp correctly', () => {
    const timestamp = calculateRemindTimestamp('15m');
    const expected = new Date(2026, 2, 22, 10, 15, 0).getTime();
    expect(timestamp).toBe(expected);
  });

  it('calculates 1h reminder timestamp correctly', () => {
    const timestamp = calculateRemindTimestamp('1h');
    const expected = new Date(2026, 2, 22, 11, 0, 0).getTime();
    expect(timestamp).toBe(expected);
  });

  it('calculates tonight reminder timestamp correctly (set to 8 PM)', () => {
    const timestamp = calculateRemindTimestamp('tonight');
    const expected = new Date(2026, 2, 22, 20, 0, 0).getTime();
    expect(timestamp).toBe(expected);
  });

  it('calculates tomorrow 9 AM reminder timestamp correctly', () => {
    const timestamp = calculateRemindTimestamp('tomorrow-9am');
    const expected = new Date(2026, 2, 23, 9, 0, 0).getTime();
    expect(timestamp).toBe(expected);
  });

  it('formats time remaining correctly', () => {
    const now = Date.now();
    expect(formatTimeRemaining(now - 1000)).toBe('Due now');
    expect(formatTimeRemaining(now + 15 * 60 * 1000)).toBe('in 15m');
    expect(formatTimeRemaining(now + (2 * 60 + 30) * 60 * 1000)).toBe('in 2h 30m');
    expect(formatTimeRemaining(now + 26 * 60 * 60 * 1000)).toBe('in 1d');
  });
});
