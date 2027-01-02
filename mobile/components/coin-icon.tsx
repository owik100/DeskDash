import Svg, { Circle, Path } from 'react-native-svg';

import type { CoinIconShapes } from '@/lib/rates/coin-icons';

/** The icon of a coin: its sign in white on a disc of its color. */
export function CoinIcon({ icon, size }: { icon: CoinIconShapes; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Circle cx="16" cy="16" r="16" fill={icon.disc} />
      {icon.paths.map(({ d, opacity, evenOdd }) => (
        <Path key={d} d={d} fill="#ffffff" fillOpacity={opacity} fillRule={evenOdd ? 'evenodd' : 'nonzero'} />
      ))}
    </Svg>
  );
}
