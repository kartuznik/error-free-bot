import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSession } from '../src/lib/quiz';
import { loadSession, resetSession, saveSession, STORAGE_KEY, type KeyValueStorage } from '../src/lib/storage';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

describe('v8 · no memory of past visits', () => {
  it('saveSession writes nothing', () => {
    const store = memoryStorage();
    expect(saveSession({ ...createSession(), entered: true }, () => store)).toBe(false);
    expect(store.data[STORAGE_KEY]).toBeUndefined();
  });

  it('loadSession clears an old save and starts a fresh shift', () => {
    const s = createSession();
    const solved = {
      ...s,
      entered: true,
      progress: { ...s.progress, 1: { ...s.progress[1]!, solved: true, firstTry: true } },
    };
    const store = memoryStorage({ [STORAGE_KEY]: JSON.stringify(solved) });
    const loaded = loadSession(() => store);
    expect(loaded.progress[1]!.solved).toBe(false);
    expect(store.data[STORAGE_KEY]).toBeUndefined();
  });

  it('a reset also starts outside and leaves no storage', () => {
    const store = memoryStorage({ [STORAGE_KEY]: '{}' });
    expect(resetSession(() => store).entered).toBe(false);
    expect(store.data[STORAGE_KEY]).toBeUndefined();
  });

  it('the app keeps «in the bar» in memory only', () => {
    const app = read('src/screens/app.ts');
    expect(app).toMatch(/let inBar = false/);
    expect(app).toMatch(/if \(!inBar\)/);
    expect(app).not.toMatch(/state\.entered/);
  });
});

describe('v6 · idle loop and assets', () => {
  it('final_* ships as webm + mp4 + jpg for desktop and mobile', () => {
    for (const f of ['final_1280', 'final_m']) {
      for (const ext of ['webm', 'mp4', 'jpg']) {
        const p = join(ROOT, 'public', 'bar', `${f}.${ext}`);
        expect(existsSync(p), p).toBe(true);
        expect(statSync(p).size).toBeGreaterThan(1000);
      }
    }
  });

  it('bill clip ships for desktop and mobile', () => {
    for (const f of ['bill_1280', 'bill_m']) {
      for (const ext of ['webm', 'mp4']) {
        const p = join(ROOT, 'public', 'bar', `${f}.${ext}`);
        expect(existsSync(p), p).toBe(true);
      }
    }
  });
});
