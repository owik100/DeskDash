import { useEffect, useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

/**
 * Where a list that opens under a field shows: fixed to the window (it is drawn in the page's body), so neither a panel
 * that scrolls on its own nor the save bar cuts it off or covers it. Under the field, or over it when the window has more
 * room there; measured again when the page or the panel scrolls. A click outside both closes it.
 */
export function usePopover(open: boolean, close: () => void, field: RefObject<HTMLElement | null>, pop: RefObject<HTMLElement | null>): CSSProperties | undefined {
  const [place, setPlace] = useState<CSSProperties>();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!field.current?.contains(target) && !pop.current?.contains(target)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, close, field, pop]);

  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const box = field.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.max(box.width, 300);
      const left = Math.max(8, Math.min(box.left, window.innerWidth - width - 8));
      const below = window.innerHeight - box.bottom;
      setPlace(
        below >= 340 || below >= box.top
          ? { position: 'fixed', top: box.bottom + 4, bottom: 'auto', left, right: 'auto', width, maxHeight: below - 12 }
          : { position: 'fixed', top: 'auto', bottom: window.innerHeight - box.top + 4, left, right: 'auto', width, maxHeight: box.top - 12 },
      );
    };
    measure();
    window.addEventListener('scroll', measure, true);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('scroll', measure, true);
      window.removeEventListener('resize', measure);
    };
  }, [open, field]);

  return place;
}
