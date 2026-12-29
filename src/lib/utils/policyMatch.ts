import type { DomainRule, ExclusionRule } from '@/src/types/policy';
import { extractDomain, normalizeUrl } from './url';

export function isRuleExpired(rule: ExclusionRule, now = Date.now()): boolean {
  return rule.scope === 'temp' && typeof rule.expiresAt === 'number' && rule.expiresAt <= now;
}

export function findMatchingExclusion(
  tab: { id?: number; url?: string },
  rules: ExclusionRule[],
  now = Date.now(),
): ExclusionRule | undefined {
  const normalizedUrl = normalizeUrl(tab.url);
  const domain = extractDomain(tab.url);

  for (const rule of rules) {
    if (isRuleExpired(rule, now)) continue;

    if ((rule.scope === 'session' || rule.scope === 'temp') && tab.id !== undefined) {
      if (rule.tabId === tab.id) return rule;
    }
    if (rule.scope === 'url' && normalizedUrl && rule.url) {
      if (normalizeUrl(rule.url) === normalizedUrl) return rule;
    }
    if (rule.scope === 'domain' && domain && rule.domain) {
      if (rule.domain.toLowerCase() === domain) return rule;
    }
  }

  return undefined;
}

export function findMatchingDomainRule(
  url: string | undefined,
  domainRules: DomainRule[],
): DomainRule | undefined {
  const domain = extractDomain(url);
  if (!domain) return undefined;
  return domainRules.find((r) => r.domain.toLowerCase() === domain);
}

export function findDuplicateTabs<T extends { id?: number; url?: string }>(tabs: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const tab of tabs) {
    const key = normalizeUrl(tab.url);
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(tab);
    groups.set(key, list);
  }
  return Array.from(groups.values()).filter((list) => list.length > 1);
}

export function formatDurationShort(ms: number): string {
  if (ms <= 0) return 'expired';
  const totalMinutes = Math.ceil(ms / 60000);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  if (days < 7) return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w`;
}

export function formatIdleDuration(ms: number): string {
  if (ms < 60_000) return 'Just now';
  const totalMinutes = Math.floor(ms / 60_000);
  if (totalMinutes < 60) return `${totalMinutes}m ago`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours < 24) return mins > 0 ? `${hours}h ${mins}m ago` : `${hours}h ago`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  if (days < 7) return remHours > 0 ? `${days}d ${remHours}h ago` : `${days}d ago`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w ago`;
}

export function formatMinutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours < 24)
    return mins > 0 ? `${hours}h ${mins}m` : `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}
