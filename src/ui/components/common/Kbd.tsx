import * as React from 'react';
import { cn } from '@/lib/utils';

export function Kbd({ className, children, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 font-mono text-[10.5px] font-medium leading-none text-[var(--text-secondary)]',
        className
      )}
      {...props}
    >
      {children}
    </kbd>
  );
}

