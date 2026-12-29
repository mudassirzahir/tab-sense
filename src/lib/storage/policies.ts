import { storage } from '@wxt-dev/storage';
import {
  DEFAULT_SETTINGS,
  type AccentColor,
  type DomainRule,
  type ExclusionRule,
  type ExclusionScope,
  type ExtensionSettings,
  type TabActivityEntry,
  type TabSnapshot,
} from '@/src/types/policy';
import { extractDomain, normalizeUrl } from '@/src/lib/utils/url';
import { findMatchingExclusion, isRuleExpired } from '@/src/lib/utils/policyMatch';

export const exclusionsStorage = storage.defineItem<ExclusionRule[]>('local:tab_exclusions', {
  defaultValue: [],
});

export const domainRulesStorage = storage.defineItem<DomainRule[]>('local:domain_rules', {
  defaultValue: [],
});

export const tabActivityStorage = storage.defineItem<Record<string, TabActivityEntry>>(
  'local:tab_activity',
  {
    defaultValue: {},
  },
);

export const snapshotsStorage = storage.defineItem<TabSnapshot[]>('local:tab_snapshots', {
  defaultValue: [],
});

export const settingsStorage = storage.defineItem<ExtensionSettings>('local:settings', {
  defaultValue: DEFAULT_SETTINGS,
});

export async function getSettings(): Promise<ExtensionSettings> {
  const stored = await settingsStorage.getValue();
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    inAppShortcuts: {
      ...DEFAULT_SETTINGS.inAppShortcuts,
      ...(stored?.inAppShortcuts ?? {}),
    },
  };
}

export async function updateSettings(
  patch: Partial<ExtensionSettings>,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = {
    ...current,
    ...patch,
    inAppShortcuts: {
      ...current.inAppShortcuts,
      ...(patch.inAppShortcuts ?? {}),
    },
  };
  await settingsStorage.setValue(next);
  return next;
}

export async function getExclusions(pruneExpired = true): Promise<ExclusionRule[]> {
  const current = await exclusionsStorage.getValue();
  if (!pruneExpired) return current;
  const now = Date.now();
  const active = current.filter((rule) => !isRuleExpired(rule, now));
  if (active.length !== current.length) {
    await exclusionsStorage.setValue(active);
  }
  return active;
}

export async function addExclusion(params: {
  scope: ExclusionScope;
  tabId?: number;
  url?: string;
  title?: string;
  durationMinutes?: number;
  color?: AccentColor;
  reason?: string;
}): Promise<ExclusionRule> {
  const current = await getExclusions(true);
  const now = Date.now();
  const normalizedUrl = normalizeUrl(params.url);
  const domain = extractDomain(params.url);

  const label =
    params.scope === 'domain'
      ? (domain ?? params.title ?? 'Domain')
      : params.title?.trim() || domain || normalizedUrl || `Tab ${params.tabId ?? ''}`;

  const expiresAt =
    params.scope === 'temp' ? now + (params.durationMinutes ?? 60) * 60_000 : undefined;

  const filtered = current.filter((rule) => {
    if (params.scope === 'session' || params.scope === 'temp') {
      return !(
        (rule.scope === 'session' || rule.scope === 'temp') &&
        params.tabId !== undefined &&
        rule.tabId === params.tabId
      );
    }
    if (params.scope === 'url') {
      return !(rule.scope === 'url' && rule.url === normalizedUrl);
    }
    if (params.scope === 'domain') {
      return !(rule.scope === 'domain' && rule.domain === domain);
    }
    return true;
  });

  const newRule: ExclusionRule = {
    id: `exc_${now}_${Math.random().toString(36).slice(2, 7)}`,
    scope: params.scope,
    tabId: params.scope === 'session' || params.scope === 'temp' ? params.tabId : undefined,
    url: params.scope === 'url' || params.scope === 'temp' ? normalizedUrl : undefined,
    domain: params.scope === 'domain' ? domain : undefined,
    label,
    expiresAt,
    color: params.color ?? (params.scope === 'domain' ? 'rose' : 'amber'),
    reason: params.reason,
    createdAt: now,
  };

  await exclusionsStorage.setValue([newRule, ...filtered]);
  return newRule;
}

export async function removeExclusionById(ruleId: string): Promise<void> {
  const current = await getExclusions(false);
  await exclusionsStorage.setValue(current.filter((r) => r.id !== ruleId));
}

export async function removeExclusionForTab(tab: { id?: number; url?: string }): Promise<boolean> {
  const current = await getExclusions(true);
  const matching = findMatchingExclusion(tab, current);
  if (!matching) return false;
  await exclusionsStorage.setValue(current.filter((r) => r.id !== matching.id));
  return true;
}

export async function pruneSessionExclusionsForTab(tabId: number): Promise<void> {
  const current = await getExclusions(false);
  const next = current.filter(
    (r) => !((r.scope === 'session' || r.scope === 'temp') && r.tabId === tabId),
  );
  if (next.length !== current.length) {
    await exclusionsStorage.setValue(next);
  }
}

export async function getDomainRules(): Promise<DomainRule[]> {
  return await domainRulesStorage.getValue();
}

export async function upsertDomainRule(
  input: Omit<DomainRule, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<DomainRule> {
  const current = await getDomainRules();
  const cleanDomain =
    input.domain
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0] ?? '';

  const now = Date.now();
  const existingIndex = current.findIndex(
    (r) => (input.id && r.id === input.id) || r.domain.toLowerCase() === cleanDomain,
  );
  const existing = existingIndex >= 0 ? current[existingIndex] : undefined;

  const rule: DomainRule = {
    id: existing?.id ?? `dom_${now}_${Math.random().toString(36).slice(2, 7)}`,
    domain: cleanDomain,
    defaultCategory: input.defaultCategory,
    autoExclude: input.autoExclude,
    autoProtect: input.autoProtect,
    autoSleepMinutes: input.autoSleepMinutes,
    color: input.color,
    tag: input.tag?.trim() || undefined,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  if (existingIndex >= 0) {
    const next = [...current];
    next[existingIndex] = rule;
    await domainRulesStorage.setValue(next);
  } else {
    await domainRulesStorage.setValue([rule, ...current]);
  }
  return rule;
}

export async function deleteDomainRule(id: string): Promise<void> {
  const current = await getDomainRules();
  await domainRulesStorage.setValue(current.filter((r) => r.id !== id));
}

export async function getTabActivity(): Promise<Record<string, TabActivityEntry>> {
  return await tabActivityStorage.getValue();
}

export async function recordTabAccess(tabId: number, url?: string): Promise<void> {
  const current = await getTabActivity();
  const key = String(tabId);
  const prev = current[key];
  current[key] = {
    tabId,
    url: url ?? prev?.url,
    lastAccessedAt: Date.now(),
    visitCount: (prev?.visitCount ?? 0) + 1,
    protected: prev?.protected,
    customTag: prev?.customTag,
    customColor: prev?.customColor,
  };
  await tabActivityStorage.setValue(current);
}

export async function toggleTabProtected(tabId: number, url?: string): Promise<boolean> {
  const current = await getTabActivity();
  const key = String(tabId);
  const prev = current[key];
  const nextProtected = !prev?.protected;
  current[key] = {
    tabId,
    url: url ?? prev?.url,
    lastAccessedAt: prev?.lastAccessedAt ?? Date.now(),
    visitCount: prev?.visitCount ?? 1,
    protected: nextProtected,
    customTag: prev?.customTag,
    customColor: prev?.customColor,
  };
  await tabActivityStorage.setValue(current);
  return nextProtected;
}

export async function removeTabActivity(tabId: number): Promise<void> {
  const current = await getTabActivity();
  const key = String(tabId);
  if (key in current) {
    delete current[key];
    await tabActivityStorage.setValue(current);
  }
}

export async function getSnapshots(): Promise<TabSnapshot[]> {
  return await snapshotsStorage.getValue();
}

export async function saveSnapshot(
  snapshot: Omit<TabSnapshot, 'id' | 'createdAt'>,
): Promise<TabSnapshot> {
  const current = await getSnapshots();
  const item: TabSnapshot = {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: snapshot.name.trim() || `Snapshot ${new Date().toLocaleString()}`,
    createdAt: Date.now(),
    tabs: snapshot.tabs,
  };
  await snapshotsStorage.setValue([item, ...current].slice(0, 30));
  return item;
}

export async function deleteSnapshot(id: string): Promise<void> {
  const current = await getSnapshots();
  await snapshotsStorage.setValue(current.filter((s) => s.id !== id));
}
