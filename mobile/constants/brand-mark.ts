/**
 * The DeskDash mark (icon 03 "Scan Negative"): five bars of a scan, cut to the shape of "DD". The same drawing as
 * the app icon (docs/icon-drafts/scripts/build-assets.js MARK), on its 1024 canvas. Plain values, so the admin panel
 * draws the same mark for its opening (web/admin/src/intro.tsx).
 */
export const MARK_INK = '#F3EDE2';
export const MARK_BG = '#171614';
export const MARK_CLIP =
  'M264 352 H334 A160 160 0 0 1 494 512 V512 A160 160 0 0 1 334 672 H264 Z M336 408.5 H332 A90 90 0 0 1 422 498.5 V525.5 A90 90 0 0 1 332 615.5 H336 Z M530 352 H760 V672 H530 Z M578 408.5 H608.5 A103.5 103.5 0 0 1 712 512 V512 A103.5 103.5 0 0 1 608.5 615.5 H578 Z';
/** The bars: x and width shared, one y each. */
export const BAR_X = 200;
export const BAR_WIDTH = 624;
export const BAR_HEIGHT = 44;
export const BAR_YS = [352, 421, 490, 559, 628] as const;
/** The mark's box with a little room around it, as on the splash screen. */
export const MARK_VIEW_BOX = '232 232 560 560';

/** The opening: each bar starts this much after the one above it and takes BAR_MS to reach across; then a hold and a fade. */
export const INTRO_STAGGER_MS = 70;
export const INTRO_BAR_MS = 380;
export const INTRO_HOLD_MS = 250;
export const INTRO_FADE_MS = 320;
