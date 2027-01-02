import Svg, { G, Path, Polygon, Rect } from 'react-native-svg';

/** Its eyes run together when it is smaller. */
export const TWITCH_ICON_MIN = 14;
const WIDTH = 2400;
const HEIGHT = 2800;
const PURPLE = '#9146ff';

/**
 * Twitch's own logo, Glitch, a trademark of Twitch Interactive: the flat purple one of its brand package
 * (brand.twitch.com). Its rules (legal.twitch.com/legal/trademark and the developer agreement) allow it to say where the
 * data comes from, as it is: not stretched, not in another color, without effects.
 */
export function TwitchIcon({ height }: { height: number }) {
  return (
    <Svg width={(height * WIDTH) / HEIGHT} height={height} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <Polygon fill="#ffffff" points="2200,1300 1800,1700 1400,1700 1050,2050 1050,1700 600,1700 600,200 2200,200" />
      <G fill={PURPLE}>
        <Path d="M500,0L0,500v1800h600v500l500-500h400l900-900V0H500z M2200,1300l-400,400h-400l-350,350v-350H600V200h1600V1300z" />
        <Rect x="1700" y="550" width="200" height="600" />
        <Rect x="1150" y="550" width="200" height="600" />
      </G>
    </Svg>
  );
}
