import type { LauncherCommandId, LauncherItem, LauncherMode } from './launcher';
import type { AccentColor, ExclusionScope, ExtensionSettings } from './policy';

export type ExtensionMessage =
  | {
      type: 'SCHEDULE_ALARM';
      payload: {
        intentId: string;
        remindAt: number;
      };
    }
  | {
      type: 'CANCEL_ALARM';
      payload: {
        intentId: string;
      };
    }
  | {
      type: 'QUERY_LAUNCHER';
      payload: {
        mode: LauncherMode;
        query: string;
        includeExcluded?: boolean;
      };
    }
  | {
      type: 'EXECUTE_LAUNCHER_ITEM';
      payload: {
        item: LauncherItem;
      };
    }
  | {
      type: 'RUN_COMMAND';
      payload: {
        commandId: LauncherCommandId;
        tabId?: number;
      };
    }
  | {
      type: 'EXCLUDE_TAB';
      payload: {
        tabId: number;
        scope: ExclusionScope;
        durationMinutes?: number;
        color?: AccentColor;
        reason?: string;
      };
    }
  | {
      type: 'REMOVE_EXCLUSION';
      payload: {
        ruleId?: string;
        tabId?: number;
      };
    }
  | {
      type: 'TOGGLE_PROTECT_TAB';
      payload: {
        tabId: number;
      };
    }
  | {
      type: 'CLOSE_TAB';
      payload: {
        tabId: number;
      };
    }
  | {
      type: 'MUTE_TAB';
      payload: {
        tabId: number;
      };
    }
  | {
      type: 'PIN_TAB';
      payload: {
        tabId: number;
      };
    }
  | {
      type: 'CLOSE_DOMAIN_TABS';
      payload: {
        domain: string;
        exceptTabId?: number;
      };
    }
  | {
      type: 'CLOSE_TABS_TO_RIGHT';
      payload: {
        tabId: number;
      };
    }
  | {
      type: 'OPEN_EXTENSION_PAGE';
      payload: {
        page: 'dashboard' | 'shortcuts';
      };
    }
  | {
      type: 'OPEN_OVERLAY';
      payload: {
        mode: LauncherMode;
      };
    }
  | {
      type: 'REFRESH_BADGE';
      payload: {
        tabId?: number;
      };
    }
  | {
      type: 'GET_GROUP_PREVIEW';
      payload: Record<string, never>;
    }
  | {
      type: 'APPLY_GROUP_DOMAINS';
      payload: {
        domains: string[];
      };
    }
  | {
      type: 'GET_CHROME_GROUPS';
      payload: Record<string, never>;
    }
  | {
      type: 'SAVE_GROUP_SNAPSHOT';
      payload: {
        groupId: number;
      };
    }
  | {
      type: 'RESTORE_SNAPSHOT';
      payload: {
        snapshotId: string;
      };
    }
  | {
      type: 'FOCUS_TAB_GROUP';
      payload: {
        groupId: number;
      };
    }
  | {
      type: 'UPDATE_SETTINGS';
      payload: Partial<
        Pick<
          ExtensionSettings,
          | 'switcherLayout'
          | 'switcherCardSize'
          | 'switcherOrder'
          | 'switcherMaxTabs'
          | 'switcherHoverSelect'
          | 'switcherReleaseToSwitch'
          | 'hideExcludedInSwitcher'
          | 'theme'
        >
      >;
    };

export type ContentScriptMessage =
  | {
      type: 'TOGGLE_LAUNCHER_OVERLAY';
      payload: {
        mode: LauncherMode;
        cycleIfOpen?: boolean;
        reverse?: boolean;
        theme?: ExtensionSettings['theme'];
        layout?: ExtensionSettings['switcherLayout'];
        cardSize?: ExtensionSettings['switcherCardSize'];
        releaseToSwitch?: boolean;
        hoverSelect?: boolean;
      };
    }
  | {
      type: 'CYCLE_SWITCHER';
      payload: {
        direction: 'next' | 'prev';
      };
    }
  | {
      type: 'SHOW_TOAST';
      payload: {
        message: string;
        tone?: 'info' | 'success' | 'warning';
      };
    };

export interface ExtensionMessageResponse {
  success: boolean;
  message?: string;
  data?: unknown;
}

const VALID_TYPES = new Set<string>([
  'SCHEDULE_ALARM',
  'CANCEL_ALARM',
  'QUERY_LAUNCHER',
  'EXECUTE_LAUNCHER_ITEM',
  'RUN_COMMAND',
  'EXCLUDE_TAB',
  'REMOVE_EXCLUSION',
  'TOGGLE_PROTECT_TAB',
  'CLOSE_TAB',
  'MUTE_TAB',
  'PIN_TAB',
  'CLOSE_DOMAIN_TABS',
  'CLOSE_TABS_TO_RIGHT',
  'OPEN_EXTENSION_PAGE',
  'OPEN_OVERLAY',
  'REFRESH_BADGE',
  'GET_GROUP_PREVIEW',
  'APPLY_GROUP_DOMAINS',
  'GET_CHROME_GROUPS',
  'SAVE_GROUP_SNAPSHOT',
  'RESTORE_SNAPSHOT',
  'FOCUS_TAB_GROUP',
  'UPDATE_SETTINGS',
]);

export function isExtensionMessage(value: unknown): value is ExtensionMessage {
  if (typeof value !== 'object' || value === null || !('type' in value) || !('payload' in value)) {
    return false;
  }

  const candidate = value as { type: unknown; payload: unknown };
  if (typeof candidate.type !== 'string' || !VALID_TYPES.has(candidate.type)) {
    return false;
  }

  if (typeof candidate.payload !== 'object' || candidate.payload === null) {
    return false;
  }

  const payload = candidate.payload as Record<string, unknown>;

  switch (candidate.type) {
    case 'SCHEDULE_ALARM':
      return typeof payload.intentId === 'string' && typeof payload.remindAt === 'number';
    case 'CANCEL_ALARM':
      return typeof payload.intentId === 'string';
    case 'QUERY_LAUNCHER':
      return (
        (payload.mode === 'launcher' || payload.mode === 'switcher') &&
        typeof payload.query === 'string'
      );
    case 'EXECUTE_LAUNCHER_ITEM':
      return typeof payload.item === 'object' && payload.item !== null;
    case 'RUN_COMMAND':
      return typeof payload.commandId === 'string';
    case 'EXCLUDE_TAB':
      return typeof payload.tabId === 'number' && typeof payload.scope === 'string';
    case 'REMOVE_EXCLUSION':
      return typeof payload.ruleId === 'string' || typeof payload.tabId === 'number';
    case 'TOGGLE_PROTECT_TAB':
    case 'CLOSE_TAB':
    case 'MUTE_TAB':
    case 'PIN_TAB':
    case 'CLOSE_TABS_TO_RIGHT':
      return typeof payload.tabId === 'number';
    case 'CLOSE_DOMAIN_TABS':
      return typeof payload.domain === 'string';
    case 'OPEN_EXTENSION_PAGE':
      return payload.page === 'dashboard' || payload.page === 'shortcuts';
    case 'OPEN_OVERLAY':
      return payload.mode === 'launcher' || payload.mode === 'switcher';
    case 'REFRESH_BADGE':
    case 'GET_GROUP_PREVIEW':
    case 'GET_CHROME_GROUPS':
      return true;
    case 'APPLY_GROUP_DOMAINS':
      return Array.isArray(payload.domains);
    case 'SAVE_GROUP_SNAPSHOT':
    case 'FOCUS_TAB_GROUP':
      return typeof payload.groupId === 'number';
    case 'RESTORE_SNAPSHOT':
      return typeof payload.snapshotId === 'string';
    case 'UPDATE_SETTINGS':
      return true;
    default:
      return false;
  }
}

export function isContentScriptMessage(value: unknown): value is ContentScriptMessage {
  if (typeof value !== 'object' || value === null || !('type' in value) || !('payload' in value)) {
    return false;
  }
  const candidate = value as { type: unknown; payload: unknown };
  if (typeof candidate.payload !== 'object' || candidate.payload === null) {
    return false;
  }
  const payload = candidate.payload as Record<string, unknown>;
  if (candidate.type === 'TOGGLE_LAUNCHER_OVERLAY') {
    return payload.mode === 'launcher' || payload.mode === 'switcher';
  }
  if (candidate.type === 'CYCLE_SWITCHER') {
    return payload.direction === 'next' || payload.direction === 'prev';
  }
  if (candidate.type === 'SHOW_TOAST') {
    return typeof payload.message === 'string';
  }
  return false;
}
