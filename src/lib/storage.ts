import { createSession, type SessionState } from './quiz';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Legacy key — cleared on load so old visits never restore a shift. */
export const STORAGE_KEY = 'botobar:session:v3';

declare global {
  interface Window {
    /** One-shot seed for Playwright: set before the app mounts, then deleted. */
    __BOTOBAR_SEED__?: SessionState;
  }
}

export function resolveKeyValueStorage(
  storageProvider?: () => KeyValueStorage | null,
): KeyValueStorage | null {
  if (storageProvider) {
    try {
      return storageProvider();
    } catch {
      return null;
    }
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function clearLegacy(storage: KeyValueStorage | null): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
    storage.removeItem('botobar:session:v2');
    storage.removeItem('botobar:session:v1');
  } catch {
    // ignore
  }
}

/**
 * Progress is memory-only (v8): a refresh always starts at the entrance.
 * Playwright may pass a one-shot `window.__BOTOBAR_SEED__` before mount.
 */
export function loadSession(
  storageProvider?: () => KeyValueStorage | null,
): SessionState {
  const storage = resolveKeyValueStorage(storageProvider);
  clearLegacy(storage);
  if (typeof window !== 'undefined' && window.__BOTOBAR_SEED__) {
    const seeded = window.__BOTOBAR_SEED__;
    delete window.__BOTOBAR_SEED__;
    return seeded;
  }
  return createSession();
}

/** No persistence: the shift dies with the tab. */
export function saveSession(
  _state: SessionState,
  _storageProvider?: () => KeyValueStorage | null,
): boolean {
  return false;
}

export function resetSession(
  storageProvider?: () => KeyValueStorage | null,
): SessionState {
  clearLegacy(resolveKeyValueStorage(storageProvider));
  return createSession(Date.now(), false);
}
