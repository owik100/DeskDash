import Svg, { Circle, Path } from 'react-native-svg';

/** The sign of a news feed, a dot with two waves, in the widget's color: drawn here, not the icon of any program. */
export function FeedSign({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx="5.5" cy="18.5" r="3" fill={color} />
      <Path d="M3 10.5A10.5 10.5 0 0 1 13.5 21M3 3.75A17.25 17.25 0 0 1 20.25 21" fill="none" stroke={color} strokeWidth="3.5" />
    </Svg>
  );
}
