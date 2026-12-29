import { cn } from '@/src/lib/utils/cn';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Tab Sense geometric brand mark: two crisp offset tab planes representing
 * active focus and fast switching. Monochrome-first, zero generic icon clutter.
 */
export function BrandMark({ size = 24, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      {/* Back plane (inactive tab) */}
      <rect
        x="7"
        y="4"
        width="13"
        height="11"
        rx="2.5"
        className="fill-zinc-300 dark:fill-zinc-700"
      />
      {/* Front plane (active tab) */}
      <rect
        x="4"
        y="9"
        width="13"
        height="11"
        rx="2.5"
        className="fill-zinc-900 dark:fill-zinc-50"
      />
      {/* Active indicator bar */}
      <rect x="7" y="12.5" width="7" height="2" rx="1" className="fill-blue-500" />
    </svg>
  );
}
