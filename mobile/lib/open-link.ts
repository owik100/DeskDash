import { Linking, Platform } from 'react-native';

/**
 * Opens a page of someone else's site in the device's browser. In a web browser in a new tab that learns neither the
 * address of this page nor gets a hold of it, as Linking.openURL would let it.
 */
export function openLink(url: string): void {
  if (Platform.OS === 'web') window.open(url, '_blank', 'noopener,noreferrer');
  // No browser on the device: nothing to open it with.
  else Linking.openURL(url).catch(() => {});
}
