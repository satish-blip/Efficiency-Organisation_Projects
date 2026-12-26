import { useCallback, useRef } from 'react';

/** Distance from the top of the page, whatever is scrolled or still sliding in. */
function offsetTop(el: HTMLElement): number {
  let y = 0;
  for (let at: Element | null = el; at instanceof HTMLElement; at = at.offsetParent) y += at.offsetTop;
  return y;
}

/**
 * A ref for a panel that should reach the bottom of the window: `ref={fillHeight}` with
 * `h-[var(--fill)]`. It measures what is really above the panel, so when a heading, a tip or a bar
 * goes away (or wraps onto a second line), the panel takes or gives back exactly that space.
 * Lines under the panel that should stay in view carry `data-below-fill`.
 */
export function fillHeight(el: HTMLElement | null): (() => void) | undefined {
  const main = el?.closest('main');
  const page = main?.firstElementChild;
  if (!el || !main || !page) return;
  const measure = () => {
    // Hidden, or in its own full screen: nothing to fit.
    if (!el.offsetParent) return;
    let room = main.clientHeight - (offsetTop(el) - offsetTop(main)) - parseFloat(getComputedStyle(page).paddingBottom);
    for (const below of page.querySelectorAll<HTMLElement>('[data-below-fill]')) {
      if (below.offsetParent) room -= below.offsetHeight + parseFloat(getComputedStyle(below).marginTop) + parseFloat(getComputedStyle(below.previousElementSibling ?? below).marginBottom);
    }
    const next = `${Math.max(0, Math.floor(room))}px`;
    if (el.style.getPropertyValue('--fill') !== next) el.style.setProperty('--fill', next);
  };
  measure();
  const size = new ResizeObserver(measure);
  for (const x of [main, page, el]) size.observe(x);
  return () => size.disconnect();
}

/** fillHeight for a panel that also needs a ref of its own. */
export function useFillHeight(own: (el: HTMLDivElement | null) => void) {
  const latest = useRef(own);
  latest.current = own;
  return useCallback((el: HTMLDivElement) => {
    latest.current(el);
    const stop = fillHeight(el);
    return () => {
      stop?.();
      latest.current(null);
    };
  }, []);
}
