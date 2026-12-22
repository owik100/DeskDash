/**
 * The dashboard shown last, kept on the device, so the app has something to show while the PC is off or out of reach.
 * One only, with the id this device was paired under: another pairing (another PC, or paired again) does not get it.
 * No React here and the storage is passed in: tested under Node (saved-dashboard.test.ts).
 */
import type { Dashboard } from './protocol/types';

const STORAGE_KEY = 'deskdash.savedDashboard';

/** The part of AsyncStorage used here. */
export interface TextStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** The dashboard saved for this pairing; null when there is none, or it can't be read. */
export async function readSavedDashboard(storage: TextStorage, deviceId: string): Promise<Dashboard | null> {
  try {
    const saved = JSON.parse((await storage.getItem(STORAGE_KEY)) ?? 'null') as { deviceId?: unknown; dashboard?: unknown } | null;
    return saved?.deviceId === deviceId && isDashboard(saved.dashboard) ? saved.dashboard : null;
  } catch {
    return null;
  }
}

/** Replaces the saved dashboard. Never throws: without it the app only has nothing to show while the PC is off. */
export async function saveDashboard(storage: TextStorage, deviceId: string, dashboard: Dashboard): Promise<void> {
  try {
    await storage.setItem(STORAGE_KEY, JSON.stringify({ deviceId, dashboard }));
  } catch (error) {
    console.warn('Could not save the dashboard:', error);
  }
}

/** Unpaired, or the server has no dashboards any more. */
export async function clearSavedDashboard(storage: TextStorage): Promise<void> {
  try {
    await storage.removeItem(STORAGE_KEY);
  } catch (error) {
    console.warn('Could not remove the saved dashboard:', error);
  }
}

/** The parts the app reads without checking; the rest was checked by the server that sent it. */
function isDashboard(value: unknown): value is Dashboard {
  if (!isObject(value) || typeof value.id !== 'string' || !Array.isArray(value.pages)) return false;
  return value.pages.every(
    page =>
      isObject(page) &&
      typeof page.id === 'string' &&
      typeof page.name === 'string' &&
      Array.isArray(page.widgets) &&
      page.widgets.every(w => isObject(w) && typeof w.id === 'string' && typeof w.kind === 'string' && isObject(w.bind)),
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
