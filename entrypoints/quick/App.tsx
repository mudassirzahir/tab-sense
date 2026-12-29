import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { LauncherPalette } from '@/src/components/LauncherPalette';
import { getSettings, settingsStorage } from '@/src/lib/storage/policies';
import { useTheme } from '@/src/lib/hooks/useTheme';
import { isContentScriptMessage } from '@/src/types/messages';
import type { LauncherMode } from '@/src/types/launcher';
import type { ThemeMode } from '@/src/types/policy';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [cycleSignal, setCycleSignal] = useState<{
    seq: number;
    direction: 'next' | 'prev';
  } | null>(null);
  const initialMode: LauncherMode =
    new URLSearchParams(window.location.search).get('mode') === 'switcher'
      ? 'switcher'
      : 'launcher';

  useTheme(theme);

  useEffect(() => {
    void getSettings().then((s) => setTheme(s.theme));
    const unwatch = settingsStorage.watch((s) => setTheme(s.theme));

    function onKeyDown(e: KeyboardEvent) {
      if (e.altKey && e.key.toLowerCase() === 'j' && initialMode === 'switcher') {
        e.preventDefault();
        setCycleSignal((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          direction: e.shiftKey ? 'prev' : 'next',
        }));
      }
    }

    function onMessage(message: unknown) {
      if (!isContentScriptMessage(message)) return undefined;
      if (message.type === 'CYCLE_SWITCHER') {
        setCycleSignal((prev) => ({
          seq: (prev?.seq ?? 0) + 1,
          direction: message.payload.direction,
        }));
      }
      return undefined;
    }

    window.addEventListener('keydown', onKeyDown);
    browser.runtime.onMessage.addListener(onMessage);

    return () => {
      unwatch();
      window.removeEventListener('keydown', onKeyDown);
      browser.runtime.onMessage.removeListener(onMessage);
    };
  }, [initialMode]);

  return (
    <LauncherPalette
      initialMode={initialMode}
      cycleSignal={cycleSignal}
      standaloneWindow
      onClose={() => window.close()}
    />
  );
}
