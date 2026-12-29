import * as React from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn } from '@/src/lib/utils/cn';

export const TooltipProvider = TooltipPrimitive.Provider;

interface UITooltipProps {
  label: string;
  badge?: string | number;
  enabled?: boolean;
  side?: 'top' | 'right' | 'bottom' | 'left';
  children: React.ReactElement;
}

/**
 * Accessible Radix UI tooltip — hover-delayed, collision-aware, portal-rendered,
 * and never sticks open after clicking. Completely bypassed when `enabled={false}`.
 */
export function UITooltip({
  label,
  badge,
  enabled = true,
  side = 'right',
  children,
}: UITooltipProps) {
  if (!enabled) return children;

  return (
    <TooltipPrimitive.Root delayDuration={200}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={8}
          className={cn(
            'z-[9999] rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-900 shadow-md dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 flex items-center gap-1.5 select-none',
          )}
        >
          <span>{label}</span>
          {badge !== undefined && (
            <span className="rounded bg-zinc-100 px-1 py-0.5 text-[10px] tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {badge}
            </span>
          )}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
