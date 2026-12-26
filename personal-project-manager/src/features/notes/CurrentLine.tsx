import { useLayoutEffect, useRef } from 'react';
import type { Editor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import type { LineHighlight } from '@/store/settings';

/**
 * A light band behind the line the cursor is on. Like the line numbers, it follows lines as they
 * show on the page and is drawn beside the text, so it is never selected, copied or saved.
 */
export function CurrentLine({ editor, color }: { editor: Editor; color: Exclude<LineHighlight, 'off'> }) {
  const band = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const { view } = editor;
    const page = view.dom;
    let frame = 0;
    // Where a long line wraps, one place in the text is both the end of one line and the start of the
    // next. The last click or key tells which of the two the cursor shows on.
    let side: 1 | -1 = 1;
    let clickY: number | null = null;

    const draw = () => {
      frame = 0;
      const el = band.current;
      if (!el || editor.isDestroyed) return;
      const { selection } = editor.state;
      // hasFocus stays true while another app is in front, so the line can be found again on return.
      const shown = view.hasFocus() && selection instanceof TextSelection && selection.empty;
      el.hidden = !shown;
      if (!shown) return;
      const at = selection.head;
      let caret = view.coordsAtPos(at, side);
      if (clickY !== null) {
        const y = clickY;
        clickY = null;
        const other = view.coordsAtPos(at, -side as 1 | -1);
        const away = (c: { top: number; bottom: number }) => Math.abs((c.top + c.bottom) / 2 - y);
        if (away(other) < away(caret)) {
          caret = other;
          side = -side as 1 | -1;
        }
      }
      const block = selection.$head.depth ? view.nodeDOM(selection.$head.before()) : null;
      const lineHeight = block instanceof HTMLElement ? parseFloat(getComputedStyle(block).lineHeight) || 0 : 0;
      const height = Math.max(lineHeight, caret.bottom - caret.top);
      const top = (caret.top + caret.bottom - height) / 2 - el.parentElement!.getBoundingClientRect().top;
      el.style.top = `${top.toFixed(1)}px`;
      el.style.height = `${height.toFixed(1)}px`;
    };
    const later = () => {
      frame ||= requestAnimationFrame(draw);
    };
    const onPress = (e: PointerEvent) => {
      side = 1;
      clickY = e.clientY;
      later();
    };
    const onKey = (e: KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      clickY = null;
      side = e.key === 'End' || (e.metaKey && e.key === 'ArrowRight') ? -1 : 1;
    };
    draw();
    editor.on('transaction', later);
    editor.on('focus', later);
    editor.on('blur', later);
    page.addEventListener('pointerdown', onPress);
    page.addEventListener('keydown', onKey, true);
    const size = new ResizeObserver(later);
    size.observe(page);
    return () => {
      cancelAnimationFrame(frame);
      editor.off('transaction', later);
      editor.off('focus', later);
      editor.off('blur', later);
      page.removeEventListener('pointerdown', onPress);
      page.removeEventListener('keydown', onKey, true);
      size.disconnect();
    };
  }, [editor]);
  return <div ref={band} hidden className="note-current-line" data-tint={color} aria-hidden="true" />;
}
