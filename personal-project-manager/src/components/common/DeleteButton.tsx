import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** The bin on a card or row. Always in sight (there is no hover on a phone), quiet until pointed at. */
export function DeleteButton({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn('no-print hover:bg-destructive/10 hover:text-destructive', className)}
      aria-label={label}
      title="Delete"
      onClick={(e) => {
        // The card or row behind it opens on a click.
        e.stopPropagation();
        onClick();
      }}
    >
      <Trash2 />
    </Button>
  );
}
