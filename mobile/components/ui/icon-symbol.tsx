// Fallback for using MaterialIcons on Android and web.

import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { SymbolWeight } from 'expo-symbols';
import { ComponentProps } from 'react';
import { type ColorValue, type StyleProp, type TextStyle } from 'react-native';

type IconMapping = Record<string, ComponentProps<typeof MaterialIcons>['name']>;
type IconSymbolName = keyof typeof MAPPING;

/**
 * Add your SF Symbols to Material Icons mappings here.
 * - see Material Icons in the [Icons Directory](https://icons.expo.fyi).
 * - see SF Symbols in the [SF Symbols](https://developer.apple.com/sf-symbols/) app.
 */
const MAPPING = {
  'gearshape.fill': 'settings',
  'qrcode.viewfinder': 'qr-code-scanner',
  keyboard: 'keyboard',
  desktopcomputer: 'computer',
  'play.circle': 'play-circle-outline',
  'arrow.left': 'arrow-back',
  'chevron.left': 'chevron-left',
  'chevron.right': 'chevron-right',
  'square.and.arrow.up': 'share',
  'arrow.up.right.square': 'open-in-new',
  'square.grid.2x2': 'dashboard',
  'play.fill': 'play-arrow',
  'pause.fill': 'pause',
  'stop.fill': 'stop',
  'forward.end.fill': 'skip-next',
  checkmark: 'check',
  'arrow.counterclockwise': 'replay',
  'flag.fill': 'flag',
  plus: 'add',
  minus: 'remove',
  hourglass: 'hourglass-bottom',
  stopwatch: 'timer',
  'battery.0percent': 'battery-1-bar',
  'battery.25percent': 'battery-2-bar',
  'battery.50percent': 'battery-4-bar',
  'battery.75percent': 'battery-5-bar',
  'battery.100percent': 'battery-full',
  'battery.100percent.bolt': 'battery-charging-full',
} as const satisfies IconMapping;

/**
 * An icon component that uses native SF Symbols on iOS, and Material Icons on Android and web.
 * This ensures a consistent look across platforms, and optimal resource usage.
 * Icon `name`s are based on SF Symbols and require manual mapping to Material Icons.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
}: {
  name: IconSymbolName;
  size?: number;
  color: ColorValue;
  style?: StyleProp<TextStyle>;
  weight?: SymbolWeight;
}) {
  // Navigation hands over any ColorValue; MaterialIcons takes only strings and platform colors.
  const iconColor = typeof color === 'number' || color == null ? undefined : color;
  return <MaterialIcons color={iconColor} size={size} name={MAPPING[name]} style={style} />;
}
