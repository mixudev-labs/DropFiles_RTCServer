import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50 cursor-pointer select-none whitespace-nowrap',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--dl-primary)] text-white hover:bg-[var(--dl-primary-hover)] dark:text-[#071614] shadow-xs',
        secondary:
          'bg-[var(--dl-surface)] text-[var(--dl-text)] border border-[var(--dl-border)] hover:bg-[var(--dl-surface-muted)]',
        accent:
          'bg-[var(--dl-secondary)] text-[#042420] font-semibold hover:opacity-90 shadow-xs',
        ghost:
          'bg-transparent text-[var(--dl-text)] hover:bg-[var(--dl-surface-muted)]',
        danger:
          'bg-[#c4314b] text-white hover:bg-[#a9263d]',
      },
      size: {
        sm: 'min-h-[40px] sm:min-h-[36px] px-3.5 text-sm',
        md: 'min-h-[44px] px-5 text-sm',
        lg: 'min-h-[48px] px-6 text-base',
        icon: 'h-11 w-11',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
