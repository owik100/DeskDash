/**
 * What the head slot's battery widget shows: the rounded percent, its color and the icon. Pure, so it is tested under
 * Node (battery-badge.test.ts); the phone reads the level with expo-battery and the editor shows SAMPLE_BATTERY.
 */

export type BatteryTone = 'normal' | 'warning' | 'critical' | 'charging';

export type BatteryIcon =
  | 'battery.0percent'
  | 'battery.25percent'
  | 'battery.50percent'
  | 'battery.75percent'
  | 'battery.100percent'
  | 'battery.100percent.bolt';

export interface BatteryBadge {
  text: string;
  tone: BatteryTone;
  icon: BatteryIcon;
}

/** A battery for the editor's preview and the simulation, where there is no device to read. */
export const SAMPLE_BATTERY = { level: 0.87, charging: false };

/**
 * The badge for a battery. `level` is 0..1 as expo-battery gives it; a level it cannot read (-1, NaN, above 1) gives
 * null, so the slot shows nothing. The tone follows the shown (rounded) percent, and charging ignores the levels.
 */
export function batteryBadge(level: number, charging: boolean): BatteryBadge | null {
  if (!Number.isFinite(level) || level < 0 || level > 1) return null;
  const percent = Math.round(level * 100);
  const text = `${percent}%`;
  if (charging) return { text, tone: 'charging', icon: 'battery.100percent.bolt' };
  const tone: BatteryTone = percent < 10 ? 'critical' : percent < 20 ? 'warning' : 'normal';
  const icon: BatteryIcon =
    percent < 13
      ? 'battery.0percent'
      : percent < 38
        ? 'battery.25percent'
        : percent < 63
          ? 'battery.50percent'
          : percent < 88
            ? 'battery.75percent'
            : 'battery.100percent';
  return { text, tone, icon };
}
