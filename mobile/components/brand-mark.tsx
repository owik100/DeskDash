import { useId } from 'react';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

import { BAR_HEIGHT, BAR_WIDTH, BAR_X, BAR_YS, MARK_CLIP, MARK_INK, MARK_VIEW_BOX } from '@/constants/brand-mark';

/** The mark, still: on the start screen. */
export function BrandMark({ size, color = MARK_INK }: { size: number; color?: string }) {
  // SVG ids are global in the document on the web; useId gives ":r1:", which url(#...) does not accept.
  const clipId = `deskdash-mark${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg width={size} height={size} viewBox={MARK_VIEW_BOX} accessibilityLabel="DeskDash">
      <Defs>
        <ClipPath id={clipId}>
          <Path fillRule="evenodd" clipRule="evenodd" d={MARK_CLIP} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${clipId})`} fill={color}>
        {BAR_YS.map(y => (
          <Rect key={y} x={BAR_X} y={y} width={BAR_WIDTH} height={BAR_HEIGHT} />
        ))}
      </G>
    </Svg>
  );
}
