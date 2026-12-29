import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { LauncherPalette } from '@/src/components/LauncherPalette';
import { getSettings, settingsStorage } from '@/src/lib/storage/policies';
import { useTheme } from '@/src/lib/hooks/useTheme';
import type { LauncherMode } from '@/src/types/launcher';
import type { ThemeMode } from '@/src/types/policy';
import '@/src/style.css';

function QuickWindowApp() {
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
    window.addEventListener('keydown', onKeyDown);

    return () => {
      unwatch();
      window.removeEventListener('keydown', onKeyDown);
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

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QuickWindowApp />
  </React.StrictMode>,
);
