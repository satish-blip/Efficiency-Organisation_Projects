import { useEffect, useState } from 'react';
import { loadWisdomEntries, type WisdomEntry } from '@/lib/dailyWisdom';
import { useMinimalisticMode } from '@/lib/minimalMode';
import { cn, todayISO } from '@/lib/utils';
import { pinnedEntry } from '@/lib/wisdomPrefs';
import { useSettings } from '@/store/settings';
import { openWelcomeQuote } from '@/store/ui';

/** One quiet line of Daily Wisdom, when the person pinned it here. Click it to read the whole entry. */
export function PinnedWisdom({ place, className }: { place: 'today' | 'focus'; className?: string }) {
  const pin = useSettings((s) => s.wisdomPin);
  const pinId = useSettings((s) => s.wisdomPinId);
  const [minimal] = useMinimalisticMode();
  const show = !minimal && (pin === place || pin === 'both');
  const [entry, setEntry] = useState<WisdomEntry | null>(null);
  const day = todayISO();

  useEffect(() => {
    if (!show) return;
    let live = true;
    void loadWisdomEntries().then((all) => live && setEntry(pinnedEntry(all, pinId, day)));
    return () => {
      live = false;
    };
  }, [show, pinId, day]);

  if (!show || !entry) return null;
  return (
    <button
      type="button"
      onClick={() => openWelcomeQuote(entry.id)}
      title="Read it in full"
      className={cn('no-print block max-w-full cursor-pointer truncate text-left text-xs italic text-muted-foreground hover:text-foreground', className)}
    >
      {entry.text.replace(/\s+/g, ' ')} <span className="not-italic">· {entry.author}</span>
    </button>
  );
}
