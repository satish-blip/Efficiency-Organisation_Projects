/**
 * Shortcuts on screen: press or hold ⌘ (Ctrl on Windows) anywhere, also while writing or in a dialog, and
 * every control in sight shows its keys. Filled badges are shortcuts that always work:
 *
 *   data-keys="G D"        letters one after the other (page keys)      data-keys="mod K"  ⌘K / Ctrl K
 *   data-keys="alt M"      ⌥M / Alt M                                   data-keys="shift D"  ⇧D
 *   data-keys-when="note"  only while writing in a note                 data-keys-inset="28"  room kept free at the right
 *
 * Every other control gets letters by itself (src/lib/keyTargets.ts), on an outlined badge. Letters are typed
 * after ⌘ is let go, because ⌘ with a letter already means something else. So the hints stay for a while:
 * until a shortcut is used, a click, Escape, or ⌘ again.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { navigate } from '@/hooks/useRoute';
import { GOTO_KEYS, isTyping } from '@/hooks/useShortcuts';
import { findTargets, placeBadges, pressTarget, type KeyBadge, type KeyTarget } from '@/lib/keyTargets';
import { cn, shortcutText } from '@/lib/utils';
import { getActiveSelection } from '@/store/clipboard';
import { canRedo, canUndo } from '@/store/history';
import { getSettings } from '@/store/settings';
import { uiStore } from '@/store/ui';

/** A quick ⌘C must not flash the hints. */
const HOLD_MS = 280;
/** How long they stay once ⌘ is let go, or after a first letter. */
const LINGER_MS = 10_000;

interface Hints {
  targets: KeyTarget[];
  /** The first letter, once it is typed. */
  typed: string;
}

const layerOpen = () => !!document.querySelector('[role="dialog"]:not([data-state="closed"]),[role="alertdialog"]:not([data-state="closed"]),[role="menu"]:not([data-state="closed"])');

/** The key as the badges write it: "a", "[", "shift d", "alt m". On other alphabets, by its place on the keyboard. */
function pressed(e: KeyboardEvent): string {
  const place = /^Key([A-Z])$/.exec(e.code)?.[1].toLowerCase();
  const key = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : e.altKey || /\p{L}/u.test(e.key) ? (place ?? e.key) : e.key;
  if (e.altKey) return `alt ${key}`;
  return e.shiftKey && /^[a-z]$/.test(key) ? `shift ${key}` : key;
}

function useHints(): Hints | null {
  const [hints, setHints] = useState<Hints | null>(null);
  useEffect(() => {
    let now: Hints | null = null;
    let hold = 0;
    let linger = 0;
    const set = (next: Hints | null) => {
      if (now === next) return;
      now = next;
      setHints(next);
      if (uiStore.get().keyHints !== !!next) uiStore.set({ keyHints: !!next });
    };
    const cancel = () => {
      clearTimeout(hold);
      hold = 0;
    };
    const hide = () => {
      cancel();
      clearTimeout(linger);
      set(null);
    };
    const stay = () => {
      clearTimeout(linger);
      linger = window.setTimeout(hide, LINGER_MS);
    };
    const show = () => {
      cancel();
      set({ targets: findTargets(), typed: '' });
    };
    const isMod = (e: KeyboardEvent) => e.key === 'Meta' || e.key === 'Control';

    const down = (e: KeyboardEvent) => {
      if (isMod(e)) {
        if (e.repeat) return;
        if (now) return hide();
        cancel();
        if (getSettings().shortcutHints && !e.altKey && !e.shiftKey && !(e.metaKey && e.ctrlKey)) hold = window.setTimeout(show, HOLD_MS);
        return;
      }
      cancel();
      if (!now || e.isComposing) return;
      // On their way to ⇧D or ⌥M, or to a screenshot.
      if (e.key === 'Shift' || e.key === 'Alt') return;
      const keep = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      if (e.key === 'Escape') {
        // This Escape only puts the hints away; it does not also close what is behind them.
        keep();
        return hide();
      }
      // ⌘ with a key is a real shortcut: it runs as always.
      if (e.metaKey || e.ctrlKey) return hide();
      if (e.repeat) return keep();
      if (e.key === 'Backspace' && now.typed) {
        keep();
        set({ ...now, typed: '' });
        return stay();
      }
      const code = now.typed + pressed(e);
      const hit = now.targets.find((t) => t.code === code);
      if (hit) {
        keep();
        hide();
        return pressTarget(hit.el);
      }
      // Pages open by their letters even when the menu is folded away.
      const pages = !layerOpen();
      if (pages && now.typed === 'g' && GOTO_KEYS[code[1]] && code.length === 2) {
        keep();
        hide();
        return navigate(GOTO_KEYS[code[1]]);
      }
      if (now.targets.some((t) => t.code.startsWith(code) && !t.code.includes(' ')) || (pages && code === 'g')) {
        keep();
        set({ ...now, typed: code });
        return stay();
      }
      if (code === '?' && pages) {
        keep();
        hide();
        return uiStore.set({ shortcutsOpen: true });
      }
      // A second letter that leads nowhere must not end up in the text. Any other key does what it always does.
      if (now.typed) keep();
      hide();
    };
    const up = (e: KeyboardEvent) => {
      if (!isMod(e)) return;
      if (hold) show();
      if (now) stay();
    };
    const wheel = (e: WheelEvent) => (e.ctrlKey || e.metaKey) && hide();
    // Scrolled or resized: other controls are in sight.
    let frame = 0;
    const moved = () => {
      if (!now) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => now && show());
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('pointerdown', hide, true);
    window.addEventListener('wheel', wheel, { capture: true, passive: true });
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', moved);
    window.addEventListener('blur', hide);
    return () => {
      hide();
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('wheel', wheel, true);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', moved);
      window.removeEventListener('blur', hide);
    };
  }, []);
  return hints;
}

const KEY = 'rounded border px-1 font-sans text-[0.65rem] font-semibold leading-[1.35] whitespace-nowrap';
const OWN = 'border-background bg-primary text-primary-foreground';
const GIVEN = 'border-foreground/60 bg-popover text-popover-foreground';

function Overlay({ targets, typed }: Hints) {
  const strip = useRef<HTMLDivElement>(null);
  const [badges, setBadges] = useState<KeyBadge[]>([]);
  useLayoutEffect(() => setBadges(placeBadges(targets, strip.current ? [strip.current.getBoundingClientRect()] : [])), [targets]);
  const plain = !layerOpen();
  const free = plain && !isTyping(document.activeElement);
  const items: [string, string][] = [
    ...(plain && !targets.some((t) => t.code.startsWith('g')) ? [['G', 'then a letter opens a page'] as [string, string]] : []),
    ...(free && canUndo() ? [[shortcutText('Z'), 'Undo'] as [string, string]] : []),
    ...(free && canRedo() ? [[shortcutText('Y'), 'Redo'] as [string, string]] : []),
    ...(free && getActiveSelection() ? [[shortcutText('C'), 'Copy'] as [string, string]] : []),
    [shortcutText('S'), 'Save a snapshot'],
    ...(plain ? [['?', 'All shortcuts'] as [string, string]] : []),
  ];
  return createPortal(
    <div aria-hidden data-key-hints={typed || 'all'} className="no-print pointer-events-none fixed inset-0 z-[200] overflow-hidden">
      {badges
        .filter(({ target }) => target.code.startsWith(typed) && !(typed && target.code.includes(' ')))
        .map(({ target, x, y }) => (
          <kbd key={target.code + x + y} data-key-badge={target.text} data-key-own={target.own || undefined} className={cn(KEY, 'absolute left-0 top-0', target.own ? OWN : GIVEN)} style={{ left: x, top: y }}>
            {target.text}
          </kbd>
        ))}
      <div className={cn('absolute inset-x-3 flex justify-center', document.querySelector('nav[aria-label="Dock"]') ? 'bottom-20' : 'bottom-3')}>
        <div ref={strip} data-key-strip className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 rounded-lg border bg-popover px-3 py-1.5 text-[0.75rem] text-popover-foreground shadow-lg">
          <span>{typed ? `${typed.toUpperCase()}, then the second letter` : 'Let go, then type the letters on an option'}</span>
          {!typed &&
            items.map(([k, label]) => (
              <span key={k} className="flex items-center gap-1.5 whitespace-nowrap">
                <kbd className={cn(KEY, OWN)}>{k}</kbd> {label}
              </span>
            ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function KeyHints() {
  const hints = useHints();
  return hints && <Overlay {...hints} />;
}
