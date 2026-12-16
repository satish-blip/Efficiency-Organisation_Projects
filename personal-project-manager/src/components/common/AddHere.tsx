/**
 * "Add" right where the list is, so adding never means travelling to the page header.
 * AddRow ends (or starts) a list; AddTile sits as the last card in a grid.
 */
import { Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

export function AddRow({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('flex h-9 w-full items-center gap-1.5 px-4 text-left text-[0.78rem] text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground cursor-pointer', className)}
    >
      <Plus className="size-3.5" /> {label}
    </button>
  );
}

export function AddTile({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn('flex min-h-32 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed text-[0.8rem] text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-foreground cursor-pointer', className)}
    >
      <Plus className="size-5" /> {label}
    </button>
  );
}
