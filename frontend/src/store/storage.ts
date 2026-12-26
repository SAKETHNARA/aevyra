/** Defensive browser-storage wrappers for guest mode and privacy-restricted browsers. */
export function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    if (typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event('aevyra-storage-failed'));
    // Guest mode remains usable when storage is disabled, unavailable, or full.
    return false;
  }
}
