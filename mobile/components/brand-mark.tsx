import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

/**
 * The DeskDash mark (icon 03 "Scan Negative"): five bars of a scan, cut to the shape of "DD". The same drawing as
 * the app icon (docs/icon-drafts/scripts/build-assets.js MARK), on its 1024 canvas.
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

/** The mark, still: on the start screen and in the introduction. */
export function BrandMark({ size, color = MARK_INK }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox={MARK_VIEW_BOX} accessibilityLabel="DeskDash">
      <Defs>
        <ClipPath id="deskdash-mark">
          <Path fillRule="evenodd" clipRule="evenodd" d={MARK_CLIP} />
        </ClipPath>
      </Defs>
      <G clipPath="url(#deskdash-mark)" fill={color}>
        {BAR_YS.map(y => (
          <Rect key={y} x={BAR_X} y={y} width={BAR_WIDTH} height={BAR_HEIGHT} />
        ))}
      </G>
    </Svg>
  );
}
