import { cn } from '@/utils/cn';

interface ProgressProps {
  value: number;
  className?: string;
  label?: string;
}

export function Progress({ value, className, label }: ProgressProps) {
  const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? 'Progress transfer'}
      className={cn(
        'h-2.5 w-full overflow-hidden rounded-full bg-[var(--dl-surface-muted)] border border-[var(--dl-border)]',
        className,
      )}
    >
      <div
        className="h-full rounded-full bg-[var(--dl-secondary)] transition-[width] duration-150 ease-out"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
