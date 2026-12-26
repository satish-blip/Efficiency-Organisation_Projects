/**
 * Shortcuts on screen: press or hold ⌘ (Ctrl on Windows) and each button shows its keys, with a strip
 * at the bottom for shortcuts that have no button. A button takes part with `data-keys`:
 *
 *   data-keys="G D"        letters one after the other (page keys)      data-keys="mod K"  ⌘K / Ctrl K
 *   data-keys="alt M"      ⌥M / Alt M                                   data-keys="shift D"  ⇧D
 *   data-keys-when="note"  only while writing in a note                 data-keys-inset="28"  room kept free at the right
 *
 * Only keys that work at that moment are shown. Most are typed after ⌘ is let go (G, then D), so the
 * hints stay for a few seconds: until a key is used, a click, Escape, or ⌘ again.
 */
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { isTyping } from '@/hooks/useShortcuts';
import { getActiveSelection } from '@/store/clipboard';
import { canRedo, canUndo } from '@/store/history';
import { getSettings } from '@/store/settings';
import { uiStore, useUI, type KeyHintsMode } from '@/store/ui';
import { cn, isMac, shortcutText } from '@/lib/utils';

/** A quick ⌘C must not flash the hints. */
const HOLD_MS = 280;
/** How long they stay once ⌘ is let go. */
const LINGER_MS = 6000;

const setHints = (keyHints: KeyHintsMode) => {
  if (uiStore.get().keyHints !== keyHints) uiStore.set({ keyHints });
};
const openLayer = () => [...document.querySelectorAll<HTMLElement>('[role="dialog"],[role="alertdialog"],[role="menu"]')].pop() ?? null;

function useHintKeys(): void {
  useEffect(() => {
    let hold = 0;
    let linger = 0;
    const cancel = () => {
      clearTimeout(hold);
      hold = 0;
    };
    const hide = () => {
      cancel();
      clearTimeout(linger);
      setHints(null);
    };
    const stay = () => {
      clearTimeout(linger);
      linger = window.setTimeout(hide, LINGER_MS);
    };
    const show = () => {
      cancel();
      setHints('all');
    };
    const isMod = (e: KeyboardEvent) => e.key === 'Meta' || e.key === 'Control';

    const down = (e: KeyboardEvent) => {
      const on = uiStore.get().keyHints;
      if (isMod(e)) {
        if (e.repeat) return;
        if (on) return hide();
        cancel();
        if (getSettings().shortcutHints && !e.altKey && !e.shiftKey && !(e.metaKey && e.ctrlKey)) hold = window.setTimeout(show, HOLD_MS);
        return;
      }
      cancel();
      if (!on) return;
      if (e.key === 'Escape') {
        // This Escape only puts the hints away; it does not also close what is behind them.
        e.preventDefault();
        e.stopImmediatePropagation();
        return hide();
      }
      if (e.key.toLowerCase() === 'g' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(e.target) && !openLayer()) {
        setHints('pages');
        return stay();
      }
      // After the shortcut itself has run, which may ask whether G is waiting for its letter.
      setTimeout(hide);
    };
    const up = (e: KeyboardEvent) => {
      if (!isMod(e)) return;
      if (hold) show();
      if (uiStore.get().keyHints) stay();
    };
    const wheel = (e: WheelEvent) => (e.ctrlKey || e.metaKey) && hide();
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('pointerdown', hide, true);
    window.addEventListener('wheel', wheel, { capture: true, passive: true });
    window.addEventListener('blur', hide);
    return () => {
      hide();
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('wheel', wheel, true);
      window.removeEventListener('blur', hide);
    };
  }, []);
}

/** "mod K" as people read it on this computer. Short, so it fits on a small button. */
function keysText(keys: string): string {
  const [first, ...rest] = keys.split(' ');
  const key = rest.join(' ').replace('Enter', '↵');
  if (first === 'mod') return isMac ? `⌘${key}` : `Ctrl ${key}`;
  if (first === 'alt') return isMac ? `⌥${key}` : `Alt ${key}`;
  if (first === 'shift') return `⇧${key}`;
  return keys;
}

interface Badge {
  text: string;
  x: number;
  y: number;
  /** Long rows carry their keys at the right end; small buttons at the bottom. */
  side: 'right' | 'bottom';
}

function findBadges(mode: KeyHintsMode): Badge[] {
  const layer = openLayer();
  const typing = isTyping(document.activeElement);
  const inNote = !!document.activeElement?.closest('.note-page');
  const out: Badge[] = [];
  for (const el of (layer ?? document).querySelectorAll<HTMLElement>('[data-keys]')) {
    const keys = el.dataset.keys!;
    if (mode === 'pages' && !keys.startsWith('G ')) continue;
    if (!keys.startsWith('mod ') && (typing || layer)) continue;
    if (el.dataset.keysWhen === 'note' && !inNote) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    // Scrolled away, covered or switched off: its keys would point at nothing.
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !el.contains(top)) continue;
    // The note toolbar's buttons are too close together for "Ctrl B": the strip says to hold Ctrl.
    const text = el.dataset.keysWhen === 'note' && !isMac ? keys.slice(4) : keysText(keys);
    if (r.width >= 130) out.push({ text, side: 'right', x: r.right - Number(el.dataset.keysInset ?? 6), y: r.top + r.height / 2 });
    else out.push({ text, side: 'bottom', x: r.left + r.width / 2, y: Math.min(r.bottom, innerHeight - 10) });
  }
  return out;
}

const KEY = 'rounded border border-background bg-primary px-1 font-sans text-[0.65rem] font-semibold leading-[1.35] text-primary-foreground whitespace-nowrap';

function Strip({ mode }: { mode: KeyHintsMode }) {
  const typing = isTyping(document.activeElement);
  const items: [string, string][] =
    mode === 'pages'
      ? []
      : typing
        ? [
            ...(!isMac && document.activeElement?.closest('.note-page') ? [['Ctrl', 'with a letter on the toolbar'] as [string, string]] : []),
            [shortcutText('K'), 'Search'],
            [shortcutText('S'), 'Save a snapshot'],
          ]
        : [
            ['G', 'then a letter opens a page'],
            ...(canUndo() ? [[shortcutText('Z'), 'Undo'] as [string, string]] : []),
            ...(canRedo() ? [[shortcutText('Y'), 'Redo'] as [string, string]] : []),
            ...(getActiveSelection() ? [[shortcutText('C'), 'Copy'] as [string, string]] : []),
            [shortcutText('S'), 'Save a snapshot'],
            ['?', 'All shortcuts'],
          ];
  return (
    <div data-key-strip className={cn('absolute inset-x-3 flex justify-center', document.querySelector('nav[aria-label="Dock"]') ? 'bottom-20' : 'bottom-3')}>
      <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 rounded-lg border bg-popover px-3 py-1.5 text-[0.75rem] text-popover-foreground shadow-lg">
        {mode === 'pages' && <span>Now press the letter of the page</span>}
        {items.map(([k, label]) => (
          <span key={k} className="flex items-center gap-1.5 whitespace-nowrap">
            <kbd className={KEY}>{k}</kbd> {label}
          </span>
        ))}
        {typing && <span className="text-muted-foreground">Click outside the text to use the page keys</span>}
      </div>
    </div>
  );
}

function Overlay({ mode }: { mode: KeyHintsMode }) {
  const [badges, setBadges] = useState<Badge[]>([]);
  useLayoutEffect(() => {
    const measure = () => setBadges(findBadges(mode));
    measure();
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [mode]);
  return createPortal(
    <div aria-hidden data-key-hints={mode} className="no-print pointer-events-none fixed inset-0 z-[200] overflow-hidden">
      {badges.map((b) => (
        <kbd
          key={`${b.text} ${b.x} ${b.y}`}
          data-key-badge={b.text}
          className={cn(KEY, 'absolute', b.side === 'right' ? '-translate-x-full -translate-y-1/2' : '-translate-x-1/2 -translate-y-1/2')}
          style={{ left: b.x, top: b.y }}
        >
          {b.text}
        </kbd>
      ))}
      {!openLayer() && <Strip mode={mode} />}
    </div>,
    document.body,
  );
}

export function KeyHints() {
  useHintKeys();
  const mode = useUI((s) => s.keyHints);
  return mode ? <Overlay key={mode} mode={mode} /> : null;
}
