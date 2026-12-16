import { useId, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { LABELLABLE } from '@/components/ui/input';

/** Tag editor: type and press Enter or comma; Backspace removes the last tag. */
export function TagInput({ value, onChange, suggestions = [], className, id }: { value: string[]; onChange: (v: string[]) => void; suggestions?: string[]; className?: string; id?: string }) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const t = raw.trim().toLowerCase().replace(/^#/, '');
    if (t && !value.includes(t)) onChange([...value, t]);
    setDraft('');
  };
  const listId = `tags-${useId()}`;
  return (
    <div className={cn('flex min-h-8 flex-wrap items-center gap-1 rounded-md border border-input bg-card px-1.5 py-1 focus-within:ring-2 focus-within:ring-ring/40', className)}>
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[0.72rem]">
          #{t}
          <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} className="text-muted-foreground hover:text-foreground cursor-pointer" aria-label={`Remove ${t}`}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        list={listId}
        value={draft}
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(draft);
          } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => draft && add(draft)}
        placeholder={value.length ? '' : 'Add tags…'}
        className="min-w-[80px] flex-1 bg-transparent px-1 text-[0.8rem] outline-none placeholder:text-muted-foreground/70"
      />
      <datalist id={listId}>
        {suggestions.filter((s) => !value.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

// A Field label points at the tag input itself.
LABELLABLE.add(TagInput);
