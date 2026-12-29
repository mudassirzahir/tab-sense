import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface TooltipProps {
  label: string;
  badge?: string | number;
  enabled?: boolean;
  side?: 'right' | 'top' | 'bottom';
  className?: string;
  children: ReactNode;
}

/**
 * Hover-only floating tooltip rendered via Portal with fixed positioning.
 * - Never clipped by overflow-hidden containers (e.g. collapsed sidebar rails).
 * - Never sticks open after clicking (does not rely on focus-within).
 * - Completely disabled when `enabled` is false (e.g. expanded sidebar).
 */
export function Tooltip({
  label,
  badge,
  enabled = true,
  side = 'right',
  className = '',
  children,
}: TooltipProps) {
  const triggerRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  if (!enabled) return <>{children}</>;

  function show() {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (side === 'right') {
      setCoords({ top: rect.top + rect.height / 2, left: rect.right + 10 });
    } else if (side === 'top') {
      setCoords({ top: rect.top - 8, left: rect.left + rect.width / 2 });
    } else {
      setCoords({ top: rect.bottom + 8, left: rect.left + rect.width / 2 });
    }
  }

  function hide() {
    setCoords(null);
  }

  const transformClass =
    side === 'right'
      ? '-translate-y-1/2'
      : side === 'top'
        ? '-translate-x-1/2 -translate-y-full'
        : '-translate-x-1/2';

  return (
    <div
      ref={triggerRef}
      onMouseEnter={show}
      onMouseLeave={hide}
      onPointerDown={hide}
      className={`flex ${className}`}
    >
      {children}
      {coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: coords.top, left: coords.left }}
            className={`pointer-events-none fixed ${transformClass} z-[9999] whitespace-nowrap rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-[11px] font-medium text-slate-900 dark:text-slate-100 shadow-lg flex items-center gap-1.5`}
          >
            <span>{label}</span>
            {badge !== undefined && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300">
                {badge}
              </span>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
