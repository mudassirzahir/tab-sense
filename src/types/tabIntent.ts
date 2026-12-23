export type IntentCategory = 'quick-lookup' | 'today-only' | 'course-learning' | 'reference';

export type TabStatus = 'active' | 'snoozed' | 'completed' | 'archived';

export interface TabIntent {
  id: string;
  tabId?: number;
  windowId?: number;
  url: string;
  title: string;
  favIconUrl?: string;
  category: IntentCategory;
  reason?: string;
  notes?: string;
  createdAt: number;
  remindAt?: number;
  status: TabStatus;
}

export type ReminderOption = '15m' | '1h' | '3h' | 'tonight' | 'tomorrow-9am' | 'custom';

export interface CategoryInfo {
  id: IntentCategory;
  label: string;
  description: string;
  badgeColor: string;
}

export const CATEGORY_DEFINITIONS: Record<IntentCategory, CategoryInfo> = {
  'quick-lookup': {
    id: 'quick-lookup',
    label: 'Quick Lookup',
    description: 'Jargon, definitions, or fast references to revise today',
    badgeColor:
      'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700',
  },
  'today-only': {
    id: 'today-only',
    label: 'Today Only',
    description: 'Tasks or articles needed for current working session',
    badgeColor:
      'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700',
  },
  'course-learning': {
    id: 'course-learning',
    label: 'Course & Study',
    description: 'Ongoing learning modules, tutorials, or long reads',
    badgeColor:
      'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700',
  },
  reference: {
    id: 'reference',
    label: 'Reference Tool',
    description: 'Documentation, standard tools, or permanent resources',
    badgeColor:
      'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-900/40 dark:text-purple-300 dark:border-purple-700',
  },
};
