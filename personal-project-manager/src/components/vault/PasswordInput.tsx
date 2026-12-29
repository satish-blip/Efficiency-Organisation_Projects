import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input, LABELLABLE } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  /** Buttons after the eye. */
  extra?: ReactNode;
  /** What the eye shows, for its label: "Show password". */
  what?: string;
}

/** A password box with an eye. Browsers and other password managers are asked to leave it alone. */
export const PasswordInput = forwardRef<HTMLInputElement, Props>(function PasswordInput({ className, extra, what = 'password', ...props }, ref) {
  const [shown, setShown] = useState(false);
  return (
    <div className="flex items-center gap-1.5">
      <div className="relative min-w-0 flex-1">
        <Input
          ref={ref}
          {...props}
          type={shown ? 'text' : 'password'}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          data-bwignore
          className={cn('pr-8', shown && 'font-mono', className)}
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={`${shown ? 'Hide' : 'Show'} ${what}`}
          aria-pressed={shown}
          className="absolute right-0 top-0 flex size-8 items-center justify-center rounded-md text-muted-foreground hover:text-foreground cursor-pointer"
        >
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {extra}
    </div>
  );
});
LABELLABLE.add(PasswordInput);
