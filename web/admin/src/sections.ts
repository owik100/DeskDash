/**
 * The panel's sections in the address: "#/settings", or "#/settings/sources" for a part of the page (Settings → Data
 * sources), so a link can open that part and a reload keeps it. Tested in sections.test.ts.
 */

/** Whether the address is the section's: its own, or its own with a part of the page after it. */
export function isSection(hash: string, id: string): boolean {
  return hash === `#/${id}` || hash.startsWith(`#/${id}/`);
}

/** The address of Devices at one of them: its row comes into view and lights up for a moment. */
export function deviceAddress(id: string): string {
  return `#/devices/${encodeURIComponent(id)}`;
}

/** The device in such an address, if any. */
export function deviceInAddress(hash: string): string | undefined {
  const found = /^#\/devices\/(.+)$/.exec(hash)?.[1];
  try {
    return found === undefined ? undefined : decodeURIComponent(found);
  } catch {
    return undefined;
  }
}

export type SettingsTab = 'server' | 'sources';

/** The address of each Settings tab. */
export const SETTINGS_ADDRESS: Record<SettingsTab, string> = { server: '#/settings', sources: '#/settings/sources' };

/** The tab Settings opens on: Data sources from its own address, else Server. */
export function settingsTabOf(hash: string): SettingsTab {
  return hash === SETTINGS_ADDRESS.sources ? 'sources' : 'server';
}
