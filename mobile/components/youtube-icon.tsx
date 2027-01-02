import Svg, { Path, Polygon } from 'react-native-svg';

/** The least height YouTube allows beside data of its API. */
export const YOUTUBE_ICON_MIN = 12;
const WIDTH = 19.99;
const HEIGHT = 14;

/**
 * YouTube's own icon, a trademark of Google: the 14 px red one of its set for small sizes
 * (developers.google.com/youtube/terms/branding-guidelines). The shapes and the colors stay as they are, never faded or
 * in another color, and wherever it is shown a tap on it has to lead to YouTube.
 */
export function YouTubeIcon({ height }: { height: number }) {
  return (
    <Svg width={(height * WIDTH) / HEIGHT} height={height} viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
      <Path
        fill="#ff0033"
        d="M2.19,13.58c-.86-.23-1.53-.92-1.78-1.77-.41-1.56-.41-4.82-.41-4.82,0,0,0-3.26.41-4.8.25-.86.92-1.53,1.78-1.77,1.55-.42,7.8-.42,7.8-.42,0,0,6.26,0,7.81.42.88.23,1.53.91,1.77,1.77.42,1.55.42,4.8.42,4.8,0,0,0,3.26-.42,4.82-.23.85-.89,1.53-1.77,1.77-1.55.42-7.81.42-7.81.42,0,0-6.25,0-7.8-.42ZM8,10l5.18-3.01-5.18-2.99v6Z"
      />
      <Polygon fill="#ffffff" points="8 10 13.18 6.99 8 4 8 10" />
    </Svg>
  );
}
