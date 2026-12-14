/**
 * When the browser blocks site storage (e.g. "Block all cookies"), reading localStorage or sessionStorage throws, and
 * the panel reads them as it starts (the theme, the opening, the editor). The simulation then keeps them in memory
 * for this page instead of showing a blank one. The panel the server ships doesn't need this: it runs on the PC.
 */
export function ensureStorage(page: object): void {
  for (const name of ['localStorage', 'sessionStorage'] as const) {
    try {
      (page as Record<string, Storage>)[name].getItem('deskdash');
    } catch {
      Object.defineProperty(page, name, { configurable: true, value: new MemoryStorage() });
    }
  }
}

/** Storage in memory; the keys are its own properties, so Object.keys lists them as in a browser. */
class MemoryStorage {
  [key: string]: unknown;

  get length(): number {
    return Object.keys(this).length;
  }

  key(index: number): string | null {
    return Object.keys(this)[index] ?? null;
  }

  getItem(key: string): string | null {
    return Object.prototype.hasOwnProperty.call(this, key) ? (this[key] as string) : null;
  }

  setItem(key: string, value: string): void {
    this[key] = String(value);
  }

  removeItem(key: string): void {
    delete this[key];
  }

  clear(): void {
    for (const key of Object.keys(this)) delete this[key];
  }
}
