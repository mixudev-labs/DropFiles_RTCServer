import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold border',
  {
    variants: {
      variant: {
        neutral:
          'bg-[var(--dl-surface-muted)] text-[var(--dl-text)] border-[var(--dl-border)]',
        success:
          'bg-emerald-100/90 text-emerald-900 border-emerald-300 dark:bg-emerald-950/85 dark:text-emerald-200 dark:border-emerald-700/80',
        warning:
          'bg-amber-100/90 text-amber-950 border-amber-300 dark:bg-amber-950/85 dark:text-amber-200 dark:border-amber-700/80',
        danger:
          'bg-rose-100/90 text-rose-900 border-rose-300 dark:bg-rose-950/85 dark:text-rose-200 dark:border-rose-700/80',
        info:
          'bg-sky-100/90 text-sky-900 border-sky-300 dark:bg-sky-950/85 dark:text-sky-200 dark:border-sky-700/80',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
