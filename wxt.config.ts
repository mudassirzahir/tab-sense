import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Tab Sense - Intent-Driven Tab Manager',
    description: 'Active tab management, intent categorization & intelligent revisit notifications',
    version: '0.1.0',
    permissions: ['tabs', 'storage', 'alarms', 'notifications', 'sidePanel'],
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
