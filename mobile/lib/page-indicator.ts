/**
 * How the top bar shows the pages: the names of all of them while they fit (pageBarMode), else the open page's name
 * and next to it nothing for one page, a dot per page up to MAX_PAGE_DOTS pages, and a counter above that
 * (pageIndicator). No React here: tested under Node (page-indicator.test.ts), and the admin panel's preview uses it too.
 */

export type PageBarMode = 'single' | 'names' | 'compact';

/**
 * 'single' for one page (its name only); 'names' while the page names, laid out in a row, fit the room the bar leaves
 * them, and before either is measured; 'compact' (the open page's name with pageIndicator) when they don't. Widths in
 * the same unit (px or dp); half a pixel of rounding still fits.
 */
export function pageBarMode(count: number, namesWidth: number | undefined, available: number | undefined): PageBarMode {
  if (count <= 1) return 'single';
  if (namesWidth === undefined || available === undefined) return 'names';
  return namesWidth <= available + 0.5 ? 'names' : 'compact';
}

export const MAX_PAGE_DOTS = 7;

export type PageIndicator =
  | { kind: 'none' }
  | { kind: 'dots'; count: number; index: number }
  | { kind: 'counter'; text: string };

/** The indicator for `count` pages with the page at `index` (0-based) open. */
export function pageIndicator(count: number, index: number): PageIndicator {
  if (count <= 1) return { kind: 'none' };
  if (count <= MAX_PAGE_DOTS) return { kind: 'dots', count, index };
  return { kind: 'counter', text: `${index + 1} / ${count}` };
}
