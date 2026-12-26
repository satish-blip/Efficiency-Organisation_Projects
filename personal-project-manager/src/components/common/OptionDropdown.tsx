/**
 * A card that shows the current choice and opens downwards to list every option with its colours
 * (or picture) and a short description. A star marks favourites, which are listed first.
 * Takes far less room in Settings than a grid of tiles.
 */
import { useId, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Star } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DropdownOption {
  id: string;
  name: string;
  tagline: string;
  /** Swatches or a small picture. */
  preview: ReactNode;
  /** Extra lines shown only in the open list. */
  details?: string[];
}

export function OptionDropdown({
  label,
  options,
  value,
  onChange,
  favorites,
  onToggleFavorite,
  footer,
}: {
  label: string;
  options: DropdownOption[];
  value: string;
  onChange: (id: string) => void;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const current = options.find((o) => o.id === value) ?? options[0];
  const fav = new Set(favorites);
  // Favourites first, each group in its usual order.
  const sorted = [...options.filter((o) => fav.has(o.id)), ...options.filter((o) => !fav.has(o.id))];
  return (
    <div className={cn('min-w-0 max-w-full overflow-hidden rounded-xl border bg-card transition-shadow', open && 'shadow-[var(--shadow-soft)] ring-1 ring-primary/20')}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        aria-label={`${label}: ${current.name}. ${open ? 'Close' : 'Show'} the choices`}
        className="flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-accent/40 cursor-pointer"
      >
        <span className="shrink-0">{current.preview}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[0.84rem] font-semibold">
            {current.name}
            {fav.has(current.id) && <Star className="size-3.5 fill-amber-400 text-amber-500" aria-label="Favourite" />}
          </span>
          <span className="block truncate text-[0.74rem] text-muted-foreground">{current.tagline}</span>
        </span>
        <span className="hidden shrink-0 text-[0.72rem] text-muted-foreground sm:inline">{options.length} choices</span>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={listId} className="border-t p-1.5">
          <div role="radiogroup" aria-label={label} className="max-h-[440px] space-y-0.5 overflow-y-auto">
            {sorted.map((o) => {
              const on = o.id === value;
              const starred = fav.has(o.id);
              return (
                <div key={o.id} className={cn('flex items-start gap-1 rounded-lg', on ? 'bg-primary/[0.07] ring-1 ring-inset ring-primary/30' : 'hover:bg-accent/50')}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      onChange(o.id);
                      setOpen(false);
                    }}
                    className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-2.5 py-2 text-left cursor-pointer"
                  >
                    <span className="mt-0.5 shrink-0">{o.preview}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[0.82rem] font-semibold">
                        {o.name}
                        {on && <Check className="size-3.5 text-primary" aria-label="In use" />}
                      </span>
                      <span className="block text-[0.74rem] leading-snug text-muted-foreground">{o.tagline}</span>
                      {o.details?.map((d) => (
                        <span key={d} className="mt-0.5 block text-[0.7rem] leading-snug text-muted-foreground/90">
                          {d}
                        </span>
                      ))}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(o.id)}
                    aria-pressed={starred}
                    aria-label={`${starred ? 'Remove' : 'Mark'} ${o.name} as a favourite`}
                    title={starred ? 'Favourite (select to remove)' : 'Mark as favourite'}
                    className="m-1 flex size-9 shrink-0 items-center justify-center rounded-md hover:bg-accent cursor-pointer"
                  >
                    <Star className={cn('size-4', starred ? 'fill-amber-400 text-amber-500' : 'text-muted-foreground/70')} />
                  </button>
                </div>
              );
            })}
          </div>
          {footer && <div className="px-2.5 pb-1 pt-2 text-[0.72rem] text-muted-foreground">{footer}</div>}
        </div>
      )}
    </div>
  );
}

/** A theme's colours as overlapping dots. */
export function Swatches({ colors }: { colors: string[] }) {
  return (
    <span className="eo-sw flex" aria-hidden>
      {colors.map((c, i) => (
        <i key={i} style={{ background: c }} />
      ))}
    </span>
  );
}
