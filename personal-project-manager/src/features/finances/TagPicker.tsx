/** Choose a category for a payment, and with it for everything from the same payee. */
import { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn, pluralize } from '@/lib/utils';
import { GROUP_COLOR, GROUP_LABEL, GROUP_ORDER, type Tag } from '@/lib/finance/categories';
import type { TagGroup } from '@/types/finance';
import { Dot } from './parts';

export function TagPicker({
  tags,
  value,
  dir,
  payee,
  others,
  onPick,
  onCreate,
  children,
}: {
  tags: Tag[];
  value: string | null;
  dir: 'in' | 'out';
  payee: string;
  /** Payments with the same payee, this one included; above 1 the person chooses whether they follow. */
  others: number;
  onPick: (tag: string, all: boolean) => void;
  onCreate: (name: string, group: TagGroup) => Promise<string>;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState('');
  const [all, setAll] = useState(true);
  const q = find.trim().toLowerCase();
  const groups = useMemo(() => {
    const order: TagGroup[] = dir === 'in' ? ['income', 'move', 'savings', 'needs', 'wants'] : [...GROUP_ORDER.filter((g) => g !== 'income'), 'income'];
    return order.map((g) => ({ g, list: tags.filter((t) => t.group === g && t.name.toLowerCase().includes(q)) })).filter((x) => x.list.length);
  }, [tags, dir, q]);
  const pick = (tag: string) => {
    onPick(tag, all);
    setOpen(false);
  };
  const exact = tags.some((t) => t.name.toLowerCase() === q);
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setFind('');
        setAll(true);
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-64 p-0">
        <div className="sticky top-0 z-10 space-y-2 border-b bg-popover p-2">
          <Input
            autoFocus
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find or add a category"
            aria-label="Find or add a category"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && q && groups[0]) pick(groups[0].list[0].id);
            }}
          />
          {others > 1 && (
            <label className="flex cursor-pointer items-start gap-2 text-[0.75rem]">
              <Checkbox checked={all} onCheckedChange={(c) => setAll(c === true)} className="mt-0.5" />
              <span className="min-w-0 break-words">All {pluralize(others, 'payment')} {dir === 'in' ? 'from' : 'to'} {payee}, and new ones</span>
            </label>
          )}
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {groups.map(({ g, list }) => (
            <div key={g}>
              <p className="px-2 pt-1.5 pb-0.5 text-[0.68rem] font-semibold text-muted-foreground">{GROUP_LABEL[g]}</p>
              {list.map((t) => (
                <button key={t.id} type="button" onClick={() => pick(t.id)} className={cn('flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-[0.8rem] hover:bg-accent focus-visible:bg-accent focus-visible:outline-none', t.id === value && 'font-semibold')}>
                  <Dot color={GROUP_COLOR[t.group]} />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  {t.id === value && <Check className="size-3.5 text-primary" />}
                </button>
              ))}
            </div>
          ))}
          {q && !exact && (
            <div className={cn('p-1', groups.length > 0 && 'mt-1 border-t')}>
              <p className="px-1 py-1 text-[0.72rem] text-muted-foreground">Add “{find.trim()}” as</p>
              <div className="flex flex-wrap gap-1 px-1">
                {(dir === 'in' ? (['income', 'move'] as const) : (['needs', 'wants', 'savings', 'move'] as const)).map((g) => (
                  <button key={g} type="button" onClick={() => void onCreate(find.trim().slice(0, 40), g).then(pick)} className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[0.72rem] hover:bg-accent">
                    <Plus className="size-3" /> {GROUP_LABEL[g]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
