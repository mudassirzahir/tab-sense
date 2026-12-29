import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Tab Sense - Intent-Driven Tab Manager',
    description: 'Active tab management, intent categorization & intelligent revisit notifications',
    version: '0.1.0',
    permissions: [
      'tabs',
      'tabGroups',
      'storage',
      'alarms',
      'notifications',
      'sidePanel',
      'bookmarks',
      'history',
      'scripting',
    ],
    host_permissions: ['<all_urls>'],
    commands: {
      'open-launcher': {
        suggested_key: {
          default: 'Alt+K',
        },
        description: 'Open Command Palette (tabs, bookmarks, history, groups & actions)',
      },
      'open-switcher': {
        suggested_key: {
          default: 'Alt+J',
        },
        description: 'Open Quick Tab Switcher (MRU cards, icons, or list)',
      },
      'toggle-exclude-current': {
        suggested_key: {
          default: 'Alt+Shift+E',
        },
        description: 'Toggle session exclusion for the active tab',
      },
    },
    icons: {
      16: 'icons/16.png',
      48: 'icons/48.png',
      128: 'icons/128.png',
    },
    action: {
      default_title: 'Tab Sense',
    },
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
