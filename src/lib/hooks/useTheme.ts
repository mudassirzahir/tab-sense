import { useEffect } from 'react';
import type { ThemeMode } from '@/src/types/policy';

export function resolveEffectiveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function useTheme(mode: ThemeMode): 'light' | 'dark' {
  const effective = resolveEffectiveTheme(mode);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const next = resolveEffectiveTheme(mode);
      root.classList.toggle('dark', next === 'dark');
    };
    apply();

    if (mode !== 'system' || typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [mode]);

  return effective;
}
