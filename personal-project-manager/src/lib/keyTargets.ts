/**
 * What the shortcuts on screen point at: every control in sight, each with the keys that use it.
 * A control with a shortcut of its own (`data-keys`) keeps it. Every other control is given one or two
 * letters for as long as the hints are up, so a new page or section needs nothing to take part.
 */
import { isMac } from '@/lib/utils';

export interface KeyTarget {
  el: HTMLElement | SVGElement;
  /** Letters typed one after the other, in small letters ("gd"), or a chord ("shift d", "alt m", "mod k"). */
  code: string;
  text: string;
  /** Its own shortcut, which also works without the hints. */
  own: boolean;
  /** The part of it in sight. */
  box: DOMRect;
}

const CONTROLS = [
  'button', 'a[href]', 'input:not([type=hidden])', 'select', 'textarea', 'summary', '[contenteditable=true]', '[data-keys]', '.fc-event', 'tr.cursor-pointer',
  // Cards on the canvases: planner, mind map and flowcharts.
  '[data-planner-node]', '[data-map-node]', '[data-hit=node]', '[data-hit=frame]', '[data-hit=fold]',
  ...['button', 'tab', 'switch', 'checkbox', 'radio', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'slider', 'link'].map((r) => `[role=${r}]`),
].join(',');

/** G, N, Q and F start shortcuts of their own, so no other control's letters begin with them. */
const FIRST = [...'asdjklewroptyuhivbcmxz'];
const SECOND = [...'asdfjklewroptyuhivbcmxzgqn'];

/** Enough codes for `n` controls, none the start of another: single letters first, for as many as fit. */
export function makeCodes(n: number): string[] {
  const pairs = Math.min(FIRST.length, Math.max(0, Math.ceil((n - FIRST.length) / (SECOND.length - 1))));
  const singles = FIRST.slice(0, FIRST.length - pairs);
  return [...singles, ...FIRST.slice(FIRST.length - pairs).flatMap((a) => SECOND.map((b) => a + b))].slice(0, n);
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

/** The part of a control that can be seen and clicked, or null when it is scrolled away, covered, faded out or off. */
function inSight(el: HTMLElement | SVGElement): DOMRect | null {
  if (el.matches(':disabled,[aria-disabled=true],[data-disabled]')) return null;
  const r = el.getBoundingClientRect();
  const [x, y] = [Math.max(0, r.left), Math.max(0, r.top)];
  const box = new DOMRect(x, y, Math.min(innerWidth, r.right) - x, Math.min(innerHeight, r.bottom) - y);
  if (box.width < 4 || box.height < 4) return null;
  // A date shown as text has its real field lying over it, unseen: the label tells whether it is in sight.
  const seen = el instanceof HTMLInputElement ? (el.closest('label') ?? el) : el;
  if (typeof seen.checkVisibility === 'function' && !seen.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
  const mid = box.y + box.height / 2;
  const points = [[box.x + box.width / 2, mid], [box.x + Math.min(12, box.width / 4), mid], [box.right - Math.min(12, box.width / 4), mid]];
  return points.some(([px, py]) => {
    const top = document.elementFromPoint(px, py);
    return !!top && el.contains(top);
  })
    ? box
    : null;
}

/** Every control in sight. The page's own come first and get the shortest letters, then the menus around it. */
export function findTargets(): KeyTarget[] {
  const inNote = !!document.activeElement?.closest('.note-page');
  const own: KeyTarget[] = [];
  const rest: { el: HTMLElement | SVGElement; box: DOMRect; page: boolean }[] = [];
  for (const el of document.querySelectorAll<HTMLElement | SVGElement>(CONTROLS)) {
    const box = inSight(el);
    if (!box) continue;
    const keys = el.dataset.keys;
    if (keys && (el.dataset.keysWhen !== 'note' || inNote)) {
      const chord = /^(mod|alt|shift) /.test(keys);
      own.push({ el, box, own: true, text: keysText(keys), code: chord ? keys.toLowerCase() : keys.toLowerCase().replaceAll(' ', '') });
    } else rest.push({ el, box, page: !el.closest('aside,header,nav[aria-label="Dock"]') || !!el.closest('main') });
  }
  rest.sort((a, b) => Number(b.page) - Number(a.page));
  const codes = makeCodes(rest.length);
  return [...own, ...rest.slice(0, codes.length).map(({ el, box }, i) => ({ el, box, own: false, code: codes[i], text: codes[i].toUpperCase() }))];
}

const PICKERS = new Set(['date', 'time', 'month', 'week', 'datetime-local']);
const CLICKED = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color', 'image']);

/** Use a control as a click would: write in a field, open a list, press anything else. */
export function pressTarget(el: HTMLElement | SVGElement): void {
  if (!el.isConnected) return;
  const input = el instanceof HTMLInputElement;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (input && !CLICKED.has(el.type)) || (el instanceof HTMLElement && el.isContentEditable) || el.getAttribute('role') === 'slider') {
    el.focus();
    if (el instanceof HTMLSelectElement || (input && PICKERS.has(el.type))) {
      // Where the browser cannot open the list itself, the field is ready for the arrow keys.
      try {
        el.showPicker();
      } catch {
        /* focused is enough */
      }
    }
    return;
  }
  const r = el.getBoundingClientRect();
  const [x, y] = [(Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2, (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2];
  const at = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, clientX: x, clientY: y };
  if (el.matches('[data-planner-node]')) {
    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    return;
  }
  if (el.matches('[data-hit]')) {
    for (const type of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(type, { ...at, pointerType: 'mouse', isPrimary: true }));
    return;
  }
  // These menus open on the press itself, not on the click.
  if (el.getAttribute('aria-haspopup') === 'menu' && el.dataset.state) {
    el.focus();
    el.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'mouse', isPrimary: true }));
    return;
  }
  // A control that keeps the cursor in the text (a note's toolbar) refuses the press, so it must not take the focus.
  if (el.dispatchEvent(new MouseEvent('mousedown', { ...at, detail: 1 }))) el.focus();
  el.dispatchEvent(new MouseEvent('mouseup', { ...at, detail: 1 }));
  el.dispatchEvent(new MouseEvent('click', { ...at, detail: 1 }));
}

export interface KeyBadge {
  target: KeyTarget;
  x: number;
  y: number;
}

let ruler: CanvasRenderingContext2D | null | undefined;

/** Where each badge goes: on its control, clear of the label where it can be, and never on another badge. */
export function placeBadges(targets: KeyTarget[], taken: DOMRect[]): KeyBadge[] {
  ruler ??= document.createElement('canvas').getContext('2d');
  const size = parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.65;
  if (ruler) ruler.font = `600 ${size}px ${getComputedStyle(document.body).fontFamily}`;
  const h = Math.ceil(size * 1.35) + 3;
  const used = taken.map((r) => ({ x: r.left, y: r.top, r: r.right, b: r.bottom }));
  // Small controls first: a row then keeps clear of the buttons inside it.
  return [...targets].sort((a, b) => a.box.width - b.box.width).map((target) => {
    const { box, el, text } = target;
    const w = Math.ceil(ruler?.measureText(text).width ?? text.length * 8) + 12;
    const [cx, cy] = [box.x + (box.width - w) / 2, box.y + (box.height - h) / 2];
    const right = box.right - w - Number(el.dataset.keysInset ?? 6);
    const spots =
      box.height > 90 ? [[right, box.y + 6], [box.x + 6, box.y + 6]]
      : box.width >= 130 ? [[right, cy], [right - w - 4, cy], [box.x - w / 2, cy], [cx, box.bottom - h / 2]]
      : [[cx, box.bottom - h / 2], [cx, box.y - h / 2], [box.right - w / 2, cy], [box.x - w / 2, cy]];
    const near = [[0, 0], [0, h + 1], [0, -h - 1], [w + 1, 0], [-w - 1, 0], [0, 2 * h + 2], [0, -2 * h - 2], [2 * w + 2, 0], [-2 * w - 2, 0], [w + 1, h + 1], [-w - 1, -h - 1]];
    let at: { x: number; y: number } | null = null;
    find: for (const [dx, dy] of near)
      for (const [sx, sy] of spots) {
        const x = Math.min(innerWidth - w - 1, Math.max(1, sx + dx));
        const y = Math.min(innerHeight - h - 1, Math.max(1, sy + dy));
        if (used.some((u) => x < u.r && u.x < x + w && y < u.b && u.y < y + h)) continue;
        at = { x, y };
        break find;
      }
    at ??= { x: Math.min(innerWidth - w - 1, Math.max(1, cx)), y: Math.min(innerHeight - h - 1, Math.max(1, cy)) };
    used.push({ ...at, r: at.x + w, b: at.y + h });
    return { target, ...at };
  });
}
