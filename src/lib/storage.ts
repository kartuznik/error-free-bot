import { createSession, type SessionState } from './quiz';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const STORAGE_KEY = 'botobar:session:v3';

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

function isSession(data: unknown): data is SessionState {
  if (typeof data !== 'object' || data === null) return false;
  const rec = data as Record<string, unknown>;
  return (
    rec.schemaVersion === 3 &&
    typeof rec.progress === 'object' &&
    rec.progress !== null &&
    typeof rec.entered === 'boolean'
  );
}

export function loadSession(
  storageProvider?: () => KeyValueStorage | null,
): SessionState {
  const storage = resolveKeyValueStorage(storageProvider);
  if (storage) {
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        // «Вошёл» живёт только в памяти страницы: каждая загрузка начинается с фасада.
        if (isSession(parsed)) return { ...parsed, entered: false };
      }
    } catch {
      // fall through
    }
  }
  return createSession();
}

export function saveSession(
  state: SessionState,
  storageProvider?: () => KeyValueStorage | null,
): boolean {
  const storage = resolveKeyValueStorage(storageProvider);
  if (!storage) return false;
  try {
    // `entered` stays in the schema for old saves, but is never stored as true
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...state, entered: false }));
    return true;
  } catch {
    return false;
  }
}

export function resetSession(
  storageProvider?: () => KeyValueStorage | null,
): SessionState {
  const next = createSession(Date.now(), false);
  const storage = resolveKeyValueStorage(storageProvider);
  if (storage) {
    try {
      storage.removeItem(STORAGE_KEY);
      storage.removeItem('botobar:session:v2');
      storage.removeItem('botobar:session:v1');
    } catch {
      // ignore
    }
  }
  saveSession(next, storageProvider);
  return next;
}
