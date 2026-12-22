import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { Copy, NotebookPen, Shuffle, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/layout/Logo';
import { useWorkspace } from '@/hooks/useData';
import { newNote, saveNote } from '@/db/repository';
import { updateSettings, useSettings } from '@/store/settings';
import { toast } from '@/store/toast';
import { uiStore, useUI } from '@/store/ui';
import {
  lastQuoteId,
  loadWisdomEntries,
  markWelcomeQuoteShown,
  pickRandomWisdom,
  shouldShowWelcomeQuote,
  WISDOM_TYPE_META,
  type WisdomEntry,
} from '@/lib/dailyWisdom';
import { cn } from '@/lib/utils';

function greetingFor(hour: number, name: string): string {
  const base = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const clean = name.trim();
  return clean && clean.toLowerCase() !== 'me' ? `${base}, ${clean}` : base;
}

/**
 * Welcome Daily Wisdom pop-up: appears automatically once per fresh app session
 * with a random entry from the 1,500-item anthology, and can be opened anytime
 * from the Command Palette or Settings.
 */
export function WelcomeQuoteDialog() {
  const open = useUI((s) => s.welcomeQuoteOpen);
  const { loaded } = useWorkspace();
  const ownerName = useSettings((s) => s.ownerName);
  const welcomeQuote = useSettings((s) => s.welcomeQuote);
  const [entry, setEntry] = useState<WisdomEntry | null>(null);
  const [entries, setEntries] = useState<WisdomEntry[] | null>(null);

  const drawNext = useCallback(
    async (exclude?: string | null) => {
      const list = entries ?? (await loadWisdomEntries());
      if (!entries) setEntries(list);
      const next = pickRandomWisdom(list, exclude ?? entry?.id ?? lastQuoteId());
      setEntry(next);
      markWelcomeQuoteShown(next.id);
    },
    [entries, entry?.id],
  );

  // Auto-open once on fresh app launch after workspace loads.
  useEffect(() => {
    if (!loaded) return;
    if (!shouldShowWelcomeQuote()) return;
    let cancelled = false;
    void loadWisdomEntries().then((list) => {
      if (cancelled) return;
      setEntries(list);
      const picked = pickRandomWisdom(list, lastQuoteId());
      setEntry(picked);
      markWelcomeQuoteShown(picked.id);
      uiStore.set({ welcomeQuoteOpen: true });
    });
    return () => {
      cancelled = true;
    };
  }, [loaded]);

  // If opened manually via Command Palette or Settings Preview before an entry is loaded.
  useEffect(() => {
    if (open && !entry) void drawNext();
  }, [open, entry, drawNext]);

  const close = () => uiStore.set({ welcomeQuoteOpen: false });

  const copyEntry = async () => {
    if (!entry) return;
    const formatted = `${entry.title ? `${entry.title}\n\n` : ''}${entry.text}\n\n— ${entry.author}${entry.source ? ` (${entry.source})` : ''}`;
    try {
      await navigator.clipboard.writeText(formatted);
      toast('Copied to clipboard', { tone: 'success' });
    } catch {
      toast('Could not copy to clipboard', { tone: 'error' });
    }
  };

  const saveToNotes = async () => {
    if (!entry) return;
    const title = entry.title || `${WISDOM_TYPE_META[entry.type].label} — ${entry.author}`;
    const meta = [entry.author, entry.source, entry.era, entry.tradition].filter(Boolean).join(' · ');
    const content = `> ${entry.text.replace(/\n/g, '\n> ')}\n\n— **${entry.author}**${meta ? `\n\n*${meta}*` : ''}`;
    await saveNote(newNote({ title, content, type: 'personal', tags: ['wisdom'] }));
    toast('Saved to Notes', { description: title, tone: 'success' });
  };

  const now = new Date();
  const isPoem = entry?.type === 'poem';
  const isLong = entry?.type === 'paragraph' || entry?.type === 'zen_story' || entry?.type === 'cultural_story';

  return (
    <Dialog open={open} onOpenChange={(o) => uiStore.set({ welcomeQuoteOpen: o })}>
      <DialogContent className="max-w-xl overflow-hidden p-0">
        <div className="border-b bg-muted/30 px-6 py-4">
          <DialogHeader className="p-0">
            <div className="flex items-center gap-2.5">
              <Logo size={26} />
              <div className="min-w-0">
                <DialogTitle className="text-base">{greetingFor(now.getHours(), ownerName)}</DialogTitle>
                <DialogDescription className="text-xs">
                  {format(now, 'EEEE, d MMMM yyyy')} · Welcome back to Sundial
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
        </div>

        <div className="px-6 py-5">
          {entry ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-[0.7rem] text-muted-foreground">
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary">
                  <Sparkles className="size-3" />
                  {WISDOM_TYPE_META[entry.type].label}
                </span>
                {entry.tradition && <span>{entry.tradition}</span>}
                {entry.readingSeconds > 0 && <span>· ~{entry.readingSeconds}s read</span>}
              </div>

              {entry.title && <h3 className="text-sm font-semibold tracking-tight text-foreground">{entry.title}</h3>}

              <div
                className={cn(
                  'text-foreground',
                  isPoem && 'whitespace-pre-line font-serif text-[1.02rem] leading-relaxed pl-3 border-l-2 border-primary/40',
                  !isPoem && !isLong && 'text-[1.12rem] sm:text-[1.24rem] font-medium leading-snug tracking-tight',
                  isLong && 'max-h-[44vh] overflow-y-auto pr-1 text-[0.92rem] leading-relaxed',
                )}
              >
                {entry.text}
              </div>

              <div className="pt-1 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">— {entry.author}</span>
                {entry.source && <span> · {entry.source}</span>}
                {entry.era && <span> ({entry.era})</span>}
              </div>
            </div>
          ) : (
            <div className="py-10 text-center text-xs text-muted-foreground">Loading daily wisdom…</div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => void drawNext()}>
              <Shuffle className="size-3.5" /> Another
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void saveToNotes()} disabled={!entry}>
              <NotebookPen className="size-3.5" /> Save to Notes
            </Button>
            <Button variant="ghost" size="sm" onClick={() => void copyEntry()} disabled={!entry}>
              <Copy className="size-3.5" /> Copy
            </Button>
          </div>
          <Button size="sm" onClick={close}>
            Let&apos;s go!!!
          </Button>
        </div>

        <div className="flex items-center justify-between border-t px-6 py-2 text-[0.7rem] text-muted-foreground">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={welcomeQuote}
              onChange={(e) => updateSettings({ welcomeQuote: e.target.checked })}
              className="size-3.5 rounded accent-[var(--primary)]"
            />
            Show a welcome quote when opening Sundial
          </label>
          <span className="tabular-nums">1,500 curated entries</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
