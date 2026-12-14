import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

/** Filter chip that opens a multi-select checklist. */
export function MultiSelect<V extends string>({
  label,
  options,
  selected,
  onChange,
  icon,
}: {
  label: string;
  options: { value: V; label: ReactNode }[];
  selected: V[];
  onChange: (v: V[]) => void;
  icon?: ReactNode;
}) {
  const active = selected.length > 0;
  const summary = active
    ? selected.length === 1
      ? options.find((o) => o.value === selected[0])?.label ?? 'Removed item'
      : `${selected.length} selected`
    : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            'inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[0.75rem] font-medium transition-colors cursor-pointer [&_svg]:size-3.5',
            active ? 'border-primary/40 bg-primary/8 text-primary' : 'border-dashed text-muted-foreground hover:bg-accent hover:text-foreground',
          )}
        >
          {icon}
          {label}
          {summary && (
            <>
              <span className="mx-0.5 h-3 w-px bg-current opacity-30" />
              <span className="max-w-[120px] truncate">{summary}</span>
            </>
          )}
          <ChevronDown className="opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {options.length === 0 && <div className="px-2 py-1.5 text-xs text-muted-foreground">No options</div>}
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.value}
            checked={selected.includes(o.value)}
            onCheckedChange={(c) => onChange(c ? [...selected, o.value] : selected.filter((x) => x !== o.value))}
          >
            {o.label}
          </DropdownMenuCheckboxItem>
        ))}
        {active && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange([])} className="justify-center text-muted-foreground">
              Clear
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
