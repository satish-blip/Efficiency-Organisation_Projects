import { useLayoutEffect, useRef } from 'react';
import type { Editor } from '@tiptap/react';

const LINES = 'p, h1, h2, h3, h4, h5, h6, pre, tr, .note-raw';
const px = (v: string) => parseFloat(v) || 0;

/** The bottom edge of every line in a block that holds pictures, where lines differ in height. */
function lineBottoms(block: Element): number[] {
  const range = document.createRange();
  range.selectNodeContents(block);
  const out: number[] = [];
  for (const r of [...range.getClientRects()].sort((a, b) => a.bottom - b.bottom)) {
    if (!r.height) continue;
    if (!out.length || r.top >= out[out.length - 1] - 4) out.push(r.bottom);
    else out[out.length - 1] = Math.max(out[out.length - 1], r.bottom);
  }
  return out;
}

/** Where each number goes. Within one block every line has the same height, so its height gives the count. */
function measure(page: HTMLElement): string {
  const top0 = page.getBoundingClientRect().top;
  const styles = new Map<string, { lh: number; before: number; around: number }>();
  let n = 0;
  let html = '';
  const add = (top: number, lh: number, count: number) => {
    const numbers = Array.from({ length: count }, () => ++n).join('\n');
    html += `<div style="top:${top.toFixed(1)}px;line-height:${lh.toFixed(2)}px">${numbers}</div>`;
  };
  for (const el of page.querySelectorAll<HTMLElement>(LINES)) {
    if (el.tagName !== 'TR' && el.closest('tr')) continue;
    let s = styles.get(el.tagName);
    if (!s) {
      const cs = getComputedStyle(el);
      const cell = el.tagName === 'TR' && el.firstElementChild ? getComputedStyle(el.firstElementChild) : cs;
      const before = px(cell.paddingTop) + px(cell.borderTopWidth);
      s = { lh: px(cell.lineHeight) || px(cell.fontSize) * 1.5, before, around: before + px(cell.paddingBottom) + px(cell.borderBottomWidth) };
      styles.set(el.tagName, s);
    }
    const box = el.getBoundingClientRect();
    const top = box.top - top0 + s.before;
    if (el.tagName === 'TR') add(top, s.lh, 1);
    else if (el.querySelector('img')) for (const bottom of lineBottoms(el)) add(bottom - top0 - s.lh, s.lh, 1);
    else {
      const height = box.height - s.around;
      const count = Math.max(1, Math.round(height / s.lh));
      add(top, height / count, count);
    }
  }
  return html;
}

/**
 * Numbers down the left margin, one for each line as it shows on the page, as in Word. A table row
 * counts as one line. They are drawn beside the text, so they are never selected, copied or saved.
 */
export function LineNumbers({ editor }: { editor: Editor }) {
  const gutter = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const page = editor.view.dom;
    let frame = 0;
    let shown = '';
    const draw = () => {
      frame = 0;
      if (!gutter.current || editor.isDestroyed) return;
      const next = measure(page);
      if (next !== shown) gutter.current.innerHTML = shown = next;
    };
    const later = () => {
      frame ||= requestAnimationFrame(draw);
    };
    draw();
    // Typing, resizing, zooming, and pictures that finish loading.
    const size = new ResizeObserver(later);
    size.observe(page);
    const text = new MutationObserver(later);
    text.observe(page, { childList: true, characterData: true, subtree: true });
    return () => {
      size.disconnect();
      text.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [editor]);
  return <div ref={gutter} className="note-lines" aria-hidden="true" />;
}
