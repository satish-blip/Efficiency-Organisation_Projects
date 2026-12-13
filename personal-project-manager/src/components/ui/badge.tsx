import * as React from 'react';
import { cn } from '@/lib/utils';
import { TONE_CLASSES, type Tone } from '@/lib/constants';

export function Badge({ tone = 'gray', className, dot, children, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone; dot?: boolean }) {
  return (
    <span
      className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.7rem] font-medium ring-1 ring-inset whitespace-nowrap', TONE_CLASSES[tone], className)}
      {...props}
    >
      {dot && <span className="size-1.5 rounded-full bg-current opacity-80" />}
      {children}
    </span>
  );
}
