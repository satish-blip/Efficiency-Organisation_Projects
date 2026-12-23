import { useRef } from 'react';
import { TriangleAlert, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog';
import { useConfirm } from '@/store/confirm';
import { modKey } from '@/lib/utils';

/** The warning shown before anything is deleted, with how to bring it back. */
export function ConfirmDialog() {
  const asked = useConfirm();
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={!!asked} onOpenChange={(open) => !open && asked?.answer(false)}>
      {asked && (
        <DialogContent
          hideClose
          data-confirm-delete
          className="top-[18vh] max-w-md"
          onOpenAutoFocus={(e) => {
            // Cancel has the focus, so a stray Enter deletes nothing.
            e.preventDefault();
            cancel.current?.focus();
          }}
          onCloseAutoFocus={(e) => {
            // Never land in a text box: there, Ctrl+Z would undo typing instead of the delete.
            e.preventDefault();
            const dialogs = document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]');
            const under = dialogs[dialogs.length - 1];
            if (under) under.focus();
            else (document.activeElement as HTMLElement | null)?.blur();
          }}
        >
          <div className="flex gap-3.5 p-5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
              <TriangleAlert className="size-4.5" />
            </span>
            <div className="min-w-0 space-y-2">
              <DialogTitle className="break-words">{asked.title}</DialogTitle>
              <DialogDescription className="mt-0 space-y-2 text-[0.8rem] leading-relaxed" asChild>
                <div>
                  {asked.detail && <p>{asked.detail}</p>}
                  <p>
                    Changed your mind afterwards? Press{' '}
                    <kbd className="whitespace-nowrap rounded border bg-muted px-1.5 py-0.5 font-sans text-[0.7rem] font-semibold text-foreground">
                      {modKey === '⌘' ? '⌘Z' : 'Ctrl+Z'}
                    </kbd>{' '}
                    or choose Undo in the message to bring it back.
                  </p>
                </div>
              </DialogDescription>
            </div>
          </div>
          <DialogFooter>
            <Button ref={cancel} variant="outline" onClick={() => asked.answer(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => asked.answer(true)}>
              <Trash2 /> {asked.verb ?? 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
