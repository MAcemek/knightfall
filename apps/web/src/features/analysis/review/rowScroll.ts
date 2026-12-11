import { useEffect, type RefObject } from 'react';

/** Class for a one-row strip of moves that scrolls sideways without showing a scrollbar. */
export const HIDE_SCROLLBAR = '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

/**
 * Keep the element matching `selector` visible inside the row by scrolling the row itself, never the window
 * (scrollIntoView would also move the page).
 */
export function useRowScroll(row: RefObject<HTMLElement | null>, selector: string, deps: readonly unknown[]) {
  useEffect(() => {
    const c = row.current;
    const el = c?.querySelector<HTMLElement>(selector);
    if (!c || !el) return;
    const cr = c.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    if (er.left < cr.left) c.scrollLeft += er.left - cr.left - 4;
    else if (er.right > cr.right) c.scrollLeft += er.right - cr.right + 4;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
