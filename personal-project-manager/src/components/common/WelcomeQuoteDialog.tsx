import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Copy, Heart, NotebookPen, Pin, Shuffle, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { Segmented } from '@/components/ui/tabs';
import { Logo } from '@/components/layout/Logo';
import { useWorkspace } from '@/hooks/useData';
import { newNote, saveNote } from '@/db/repository';
import { getSettings, updateSettings, useSettings } from '@/store/settings';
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
import { favoriteEntries, filterByFormat, toggleId, WISDOM_FORMATS, WISDOM_PINS, type WisdomFormat, type WisdomPin } from '@/lib/wisdomPrefs';
import { cn } from '@/lib/utils';

function greetingFor(hour: number, name: string): string {
  const base = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const clean = name.trim();
  return clean && clean.toLowerCase() !== 'me' ? `${base}, ${clean}` : base;
}

/**
 * Welcome Daily Wisdom pop-up: appears automatically once per fresh app session
 * with a random entry from the 1,500-item anthology, and can be opened anytime
 * from the Command Palette, Settings or a pinned quote. Entries can be saved with the heart,
 * filtered by format, and one of them pinned quietly to Today or Focus mode.
 */
export function WelcomeQuoteDialog() {
  const open = useUI((s) => s.welcomeQuoteOpen);
  const wantedId = useUI((s) => s.welcomeQuoteId);
  const { loaded } = useWorkspace();
  const ownerName = useSettings((s) => s.ownerName);
  const welcomeQuote = useSettings((s) => s.welcomeQuote);
  const favorites = useSettings((s) => s.wisdomFavorites);
  const formatFilter = useSettings((s) => s.wisdomFormat);
  const pin = useSettings((s) => s.wisdomPin);
  const pinId = useSettings((s) => s.wisdomPinId);
  const [entry, setEntry] = useState<WisdomEntry | null>(null);
  const [entries, setEntries] = useState<WisdomEntry[] | null>(null);
  const [view, setView] = useState<'daily' | 'saved'>('daily');

  const draw = useCallback(async (kind: WisdomFormat, exclude?: string | null) => {
    const list = await loadWisdomEntries();
    setEntries(list);
    const next = pickRandomWisdom(filterByFormat(list, kind), exclude ?? lastQuoteId());
    setEntry(next);
    markWelcomeQuoteShown(next.id);
  }, []);

  // Auto-open once on fresh app launch after workspace loads.
  useEffect(() => {
    if (!loaded || !shouldShowWelcomeQuote()) return;
    let cancelled = false;
    void loadWisdomEntries().then(async () => {
      if (cancelled) return;
      await draw(getSettings().wisdomFormat);
      if (!cancelled) uiStore.set({ welcomeQuoteOpen: true, welcomeQuoteId: null });
    });
    return () => {
      cancelled = true;
    };
  }, [loaded, draw]);

  // Opened on a particular entry (the pinned one), or by hand before anything was loaded.
  useEffect(() => {
    if (!open) return;
    setView('daily');
    if (!wantedId) return;
    void loadWisdomEntries().then((list) => {
      setEntries(list);
      const found = list.find((e) => e.id === wantedId);
      if (found) setEntry(found);
    });
  }, [open, wantedId]);
  useEffect(() => {
    if (open && !entry && !wantedId) void draw(formatFilter);
  }, [open, entry, wantedId, draw, formatFilter]);

  const saved = useMemo(() => favoriteEntries(entries ?? [], favorites, formatFilter), [entries, favorites, formatFilter]);
  const isSaved = Boolean(entry && favorites.includes(entry.id));

  const close = () => uiStore.set({ welcomeQuoteOpen: false });

  const changeFormat = (kind: WisdomFormat) => {
    updateSettings({ wisdomFormat: kind });
    if (view === 'daily' && entry && kind !== 'all' && entry.type !== kind) void draw(kind, entry.id);
  };

  const toggleFavorite = (id: string) => {
    const removing = favorites.includes(id);
    // Unsaving the pinned entry goes back to the quote of the day rather than leaving a hidden choice.
    updateSettings({ wisdomFavorites: toggleId(favorites, id), ...(removing && pinId === id ? { wisdomPinId: null } : {}) });
  };

  const changePin = (value: string) => {
    const [place, which] = value.split(':') as [WisdomPin, string | undefined];
    updateSettings({ wisdomPin: place, wisdomPinId: place === 'off' ? null : which === 'this' && entry ? entry.id : null });
  };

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
  const pinsThis = Boolean(pinId && entry?.id === pinId);
  const pinValue = pin === 'off' ? 'off' : `${pin}:${pinsThis ? 'this' : 'daily'}`;

  return (
    <Dialog open={open} onOpenChange={(o) => uiStore.set({ welcomeQuoteOpen: o })}>
      <DialogContent className="flex max-w-xl flex-col overflow-hidden p-0">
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

        <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-4">
          <Segmented<'daily' | 'saved'>
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: 'daily', label: 'Daily wisdom' },
              { value: 'saved', label: `Saved favorites ${favorites.length}` },
            ]}
          />
          <NativeSelect<WisdomFormat> value={formatFilter} onChange={changeFormat} aria-label="Format" className="h-7 w-36 text-xs" options={WISDOM_FORMATS} />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {view === 'saved' ? (
            saved.length ? (
              <ul className="-mx-2 max-h-[46vh] space-y-0.5 overflow-y-auto">
                {saved.map((e) => (
                  <li key={e.id} className="flex items-start gap-1 rounded-lg hover:bg-accent/60">
                    <button
                      type="button"
                      onClick={() => {
                        setEntry(e);
                        setView('daily');
                      }}
                      className="min-w-0 flex-1 cursor-pointer px-2 py-2 text-left"
                    >
                      <span className="line-clamp-2 text-[0.82rem] font-medium">{e.title || e.text}</span>
                      <span className="mt-0.5 block truncate text-[0.7rem] text-muted-foreground">
                        {WISDOM_TYPE_META[e.type].label} · {e.author}
                      </span>
                    </button>
                    <Button variant="ghost" size="icon-sm" className="mt-1.5 text-rose-600 dark:text-rose-400" onClick={() => toggleFavorite(e.id)} aria-label="Remove from favorites" title="Remove from favorites">
                      <Heart className="fill-current" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-10 text-center text-xs text-muted-foreground">{favorites.length ? 'No saved favorites in this format.' : 'Nothing saved yet. Press the heart on an entry you like.'}</p>
            )
          ) : entry ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[0.7rem] text-muted-foreground">
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 font-medium text-primary">
                    <Sparkles className="size-3" />
                    {WISDOM_TYPE_META[entry.type].label}
                  </span>
                  {entry.tradition && <span>{entry.tradition}</span>}
                  {entry.readingSeconds > 0 && <span>· ~{entry.readingSeconds}s read</span>}
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cn(isSaved && 'text-rose-600 hover:text-rose-600 dark:text-rose-400')}
                  onClick={() => toggleFavorite(entry.id)}
                  aria-pressed={isSaved}
                  aria-label={isSaved ? 'Remove from favorites' : 'Save to favorites'}
                  title={isSaved ? 'Remove from favorites' : 'Save to favorites'}
                >
                  <Heart className={cn(isSaved && 'fill-current')} />
                </Button>
              </div>

              {entry.title && <h3 className="text-sm font-semibold tracking-tight text-foreground">{entry.title}</h3>}

              <div
                className={cn(
                  'text-foreground',
                  isPoem && 'whitespace-pre-line font-serif text-[1.02rem] leading-relaxed pl-3 border-l-2 border-primary/40',
                  !isPoem && !isLong && 'text-[1.12rem] sm:text-[1.24rem] font-medium leading-snug tracking-tight',
                  isLong && 'max-h-[40vh] overflow-y-auto pr-1 text-[0.92rem] leading-relaxed',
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
            {view === 'daily' && (
              <>
                <Button variant="outline" size="sm" onClick={() => void draw(formatFilter, entry?.id)}>
                  <Shuffle className="size-3.5" /> Another
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void saveToNotes()} disabled={!entry}>
                  <NotebookPen className="size-3.5" /> Save to Notes
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void copyEntry()} disabled={!entry}>
                  <Copy className="size-3.5" /> Copy
                </Button>
              </>
            )}
          </div>
          <Button size="sm" onClick={close}>
            Let&apos;s go!!!
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-6 py-2 text-[0.7rem] text-muted-foreground">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={welcomeQuote}
              onChange={(e) => updateSettings({ welcomeQuote: e.target.checked })}
              className="size-3.5 rounded accent-[var(--primary)]"
            />
            Show a welcome quote when opening Sundial
          </label>
          <label className="inline-flex items-center gap-1.5">
            <Pin className="size-3" /> Quiet pin
            <NativeSelect
              value={pinValue}
              onChange={changePin}
              aria-label="Pin a quote quietly"
              className="h-7 w-44 text-[0.7rem]"
              options={[
                { value: 'off', label: 'Not pinned' },
                ...WISDOM_PINS.filter((p) => p.value !== 'off').flatMap((p) => [
                  { value: `${p.value}:daily`, label: `${p.label}: daily quote` },
                  // A pinned entry is one of the favorites, so it can be found again.
                  ...(isSaved || pinsThis ? [{ value: `${p.value}:this`, label: `${p.label}: this one` }] : []),
                ]),
              ]}
            />
          </label>
        </div>
      </DialogContent>
    </Dialog>
  );
}
