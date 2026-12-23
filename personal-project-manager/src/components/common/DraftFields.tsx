/**
 * Fields for editing something that is saved as you go. What is typed stays in the field and is saved
 * after a short pause and when the field is left, so the cursor never jumps, no letter is lost
 * between two saves, and Undo steps back over a phrase instead of one letter.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AutoTextarea } from '@/components/ui/auto-textarea';
import { Input } from '@/components/ui/input';

const PAUSE_MS = 500;

export function useDraft(value: string, onCommit: (v: string) => void, ready: (v: string) => boolean = () => true) {
  const [draft, setDraft] = useState<string | null>(null);
  const live = useRef({ draft, value, onCommit });
  live.current = { ...live.current, value, onCommit };
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const { draft: d, value: saved, onCommit: commit } = live.current;
    if (d !== null && d !== saved) commit(d);
  }, []);
  // Closing the panel or picking another card saves what was typed.
  useEffect(
    () => () => {
      flush();
      clearTimeout(settle.current);
    },
    [flush],
  );

  return {
    value: draft ?? value,
    change: (v: string) => {
      live.current.draft = v;
      setDraft(v);
      clearTimeout(timer.current);
      if (ready(v)) timer.current = setTimeout(flush, PAUSE_MS);
    },
    leave: () => {
      flush();
      live.current.draft = null;
      // Keep showing what was typed until the saved value comes back, so the old text never flashes up.
      settle.current = setTimeout(() => setDraft(live.current.draft), 300);
    },
  };
}

type Extra<T> = Omit<T, 'value' | 'onChange' | 'onBlur'> & { value: string; onCommit: (v: string) => void };

/** `required`: an emptied field goes back to what it was instead of saving nothing (titles). */
export function DraftTextarea({ value, onCommit, required, ...props }: Extra<React.ComponentProps<typeof AutoTextarea>> & { required?: boolean }) {
  const ok = (v: string) => !required || !!v.trim();
  const d = useDraft(value, (v) => ok(v) && onCommit(v), ok);
  return <AutoTextarea {...props} value={d.value} onChange={(e) => d.change(e.target.value)} onBlur={d.leave} />;
}

/** Dates pass through years like 0002 while they are typed; only a finished one is saved before the field is left. */
export const finishedDate = (v: string) => /^(19|2\d)\d{2}-\d{2}-\d{2}$/.test(v);

export function DraftInput({ value, onCommit, type, ...props }: Extra<React.ComponentProps<typeof Input>>) {
  const isDate = type === 'date';
  const d = useDraft(value, (v) => (!isDate || !v || finishedDate(v)) && onCommit(v), isDate ? finishedDate : undefined);
  return <Input {...props} type={type} value={d.value} onChange={(e) => d.change(e.target.value)} onBlur={d.leave} />;
}
