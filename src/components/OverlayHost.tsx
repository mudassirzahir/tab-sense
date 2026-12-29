import { LauncherPalette } from '@/src/components/LauncherPalette';
import type { LauncherMode } from '@/src/types/launcher';

export interface ToastState {
  message: string;
  tone: 'info' | 'success' | 'warning';
}

interface OverlayHostProps {
  openMode: LauncherMode | null;
  cycleSignal: { seq: number; direction: 'next' | 'prev' } | null;
  onClose: () => void;
  toast: ToastState | null;
  onNotify: (message: string, tone?: 'info' | 'success' | 'warning') => void;
}

export function OverlayHost({ openMode, cycleSignal, onClose, toast, onNotify }: OverlayHostProps) {
  return (
    <>
      {openMode && (
        <LauncherPalette
          initialMode={openMode}
          cycleSignal={cycleSignal}
          onClose={onClose}
          onNotify={onNotify}
        />
      )}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[2147483647] px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl backdrop-blur-md transition-all font-sans ts-animate-pop ${
            toast.tone === 'warning'
              ? 'bg-amber-950/95 border-amber-700 text-amber-200'
              : toast.tone === 'success'
                ? 'bg-emerald-950/95 border-emerald-700 text-emerald-200'
                : 'bg-slate-900/95 border-slate-700 text-slate-100'
          }`}
        >
          {toast.message}
        </div>
      )}
    </>
  );
}
