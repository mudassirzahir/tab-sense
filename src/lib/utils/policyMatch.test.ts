import { describe, expect, it } from 'vitest';
import {
  findDuplicateTabs,
  findMatchingExclusion,
  formatDurationShort,
  formatIdleDuration,
  formatMinutesLabel,
  isRuleExpired,
} from './policyMatch';
import type { ExclusionRule } from '@/src/types/policy';

describe('policyMatch', () => {
  const now = 1_700_000_000_000;

  it('detects expired temporary exclusions', () => {
    const rule: ExclusionRule = {
      id: '1',
      scope: 'temp',
      tabId: 10,
      label: 'Temp tab',
      color: 'amber',
      createdAt: now - 10_000,
      expiresAt: now - 1,
    };
    expect(isRuleExpired(rule, now)).toBe(true);
    expect(
      findMatchingExclusion({ id: 10, url: 'https://example.com' }, [rule], now),
    ).toBeUndefined();
  });

  it('matches session, url, and domain exclusions', () => {
    const rules: ExclusionRule[] = [
      { id: 's', scope: 'session', tabId: 5, label: 's', color: 'amber', createdAt: now },
      {
        id: 'u',
        scope: 'url',
        url: 'https://example.com/a',
        label: 'u',
        color: 'amber',
        createdAt: now,
      },
      {
        id: 'd',
        scope: 'domain',
        domain: 'youtube.com',
        label: 'd',
        color: 'rose',
        createdAt: now,
      },
    ];

    expect(findMatchingExclusion({ id: 5, url: 'https://other.com' }, rules, now)?.id).toBe('s');
    expect(findMatchingExclusion({ id: 9, url: 'https://example.com/a#top' }, rules, now)?.id).toBe(
      'u',
    );
    expect(
      findMatchingExclusion({ id: 9, url: 'https://www.youtube.com/watch?v=1' }, rules, now)?.id,
    ).toBe('d');
  });

  it('groups duplicate tabs by normalized URL', () => {
    const dupes = findDuplicateTabs([
      { id: 1, url: 'https://example.com/' },
      { id: 2, url: 'https://example.com#section' },
      { id: 3, url: 'https://other.com' },
    ]);
    expect(dupes).toHaveLength(1);
    expect(dupes[0]).toHaveLength(2);
  });

  it('formats short durations cleanly', () => {
    expect(formatDurationShort(15 * 60_000)).toBe('15m');
    expect(formatDurationShort(90 * 60_000)).toBe('1h 30m');
    expect(formatDurationShort(26 * 60 * 60_000)).toBe('1d 2h');
    expect(formatDurationShort(10 * 24 * 60 * 60_000)).toBe('1w');
    expect(formatDurationShort(-100)).toBe('expired');
  });

  it('formats idle durations and minute presets human-readably', () => {
    expect(formatIdleDuration(15_000)).toBe('Just now');
    expect(formatIdleDuration(200 * 60_000)).toBe('3h 20m ago');
    expect(formatMinutesLabel(30)).toBe('30 min');
    expect(formatMinutesLabel(240)).toBe('4 hours');
    expect(formatMinutesLabel(1440)).toBe('1 day');
  });
});
