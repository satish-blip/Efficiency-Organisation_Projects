import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * The box that replaces a name while it is being renamed. Enter or leaving it saves, Esc keeps the
 * old name. It often sits inside a card that is itself a button or can be dragged, so the box keeps
 * its keys (a space must not press the card) and its mouse (selecting letters must not drag the card).
 */
export function RenameInput({ value, label, className, onDone }: { value: string; label: string; className?: string; onDone: (name: string | null) => void }) {
  const [draft, setDraft] = useState(value);
  const finished = useRef(false);
  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const name = draft.trim();
    onDone(save && name && name !== value ? name : null);
  };
  return (
    <input
      autoFocus
      value={draft}
      aria-label={label}
      draggable
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          finish(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          finish(false);
        }
      }}
      onKeyUp={(e) => {
        e.stopPropagation();
        // Browsers press a surrounding button when Space is let go.
        if (e.key === ' ') e.preventDefault();
      }}
      className={cn('min-w-0 rounded bg-background outline-none ring-1 ring-inset ring-primary', className)}
    />
  );
}
