import * as React from 'react';
import { cn } from '@/lib/utils';

const base =
  'w-full rounded-md border border-input bg-card px-2.5 text-[0.82rem] shadow-[0_1px_1px_rgba(0,0,0,0.02)] transition-colors placeholder:text-muted-foreground/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:border-ring disabled:opacity-50';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(base, 'h-8', className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(base, 'min-h-[72px] py-2 leading-relaxed resize-y', className)} {...props} />
));
Textarea.displayName = 'Textarea';

export interface SelectOption<V extends string = string> {
  value: V;
  label: string;
}

/** Styled native select: accessible, keyboard-friendly and works on mobile. */
export function NativeSelect<V extends string>({
  value,
  onChange,
  options,
  className,
  placeholder,
  ...rest
}: {
  value: V | '';
  onChange: (v: V) => void;
  options: SelectOption<V>[];
  placeholder?: string;
} & Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'>) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as V)}
      className={cn(base, 'h-8 appearance-none pr-7 cursor-pointer', className)}
      style={{
        // Inline so the vendor-prefixed forms survive CSS minification: Safari and older
        // engines otherwise draw their own arrow next to ours.
        WebkitAppearance: 'none',
        MozAppearance: 'none',
        appearance: 'none',
        // Inline too: as classes, a caller's own background color would drop them and the arrow lands on the text.
        backgroundSize: '14px',
        backgroundPosition: 'right 0.5rem center',
        backgroundRepeat: 'no-repeat',
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
      }}
      {...rest}
    >
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn('text-xs font-medium text-muted-foreground', className)} {...props} />;
}

/** Controls a Field can point its label at (they all pass `id` through to a real form element). Others register below or in their own file. */
export const LABELLABLE = new Set<unknown>(['input', 'select', 'textarea']);

/**
 * A label above a control. The label is tied to the first form control inside (by id), so screen
 * readers announce "Due, date" rather than an unnamed field; anything else is named as a group.
 */
export function Field({ label, children, className, hint, result, error }: { label: string; children: React.ReactNode; className?: string; /** Explains the field: guiding text. */ hint?: string; /** What the choice made does: always shown. */ result?: string; error?: string | null }) {
  const id = React.useId();
  let target: string | undefined;
  const kids = React.Children.map(children, (child) => {
    if (target || !React.isValidElement<{ id?: string }>(child) || !LABELLABLE.has(child.type)) return child;
    target = child.props.id ?? id;
    return child.props.id ? child : React.cloneElement(child, { id });
  });
  const linked = !!target;
  return (
    <div className={cn('flex flex-col gap-1.5', className)} role={linked ? undefined : 'group'} aria-labelledby={linked ? undefined : `${id}-label`}>
      <Label id={`${id}-label`} htmlFor={target}>
        {label}
      </Label>
      {kids}
      {error ? <p role="alert" className="text-[0.7rem] font-medium text-destructive">{error}</p> : (
        <>
          {result && <p className="text-[0.7rem] text-muted-foreground">{result}</p>}
          {hint && <p data-guide className="text-[0.7rem] text-muted-foreground">{hint}</p>}
        </>
      )}
    </div>
  );
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-mono text-[0.65rem] text-muted-foreground', className)}>
      {children}
    </kbd>
  );
}

LABELLABLE.add(Input);
LABELLABLE.add(Textarea);
LABELLABLE.add(NativeSelect);
