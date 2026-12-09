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

describe('v6 · the facade comes first on every load', () => {
  it('never stores «entered: true» and ignores it in old saves', () => {
    const store = memoryStorage();
    const provider = () => store;
    saveSession({ ...createSession(), entered: true }, provider);
    expect(JSON.parse(store.data[STORAGE_KEY]!).entered).toBe(false);

    const old = { ...createSession(), entered: true };
    const withOld = memoryStorage({ [STORAGE_KEY]: JSON.stringify(old) });
    expect(loadSession(() => withOld).entered).toBe(false);
  });

  it('keeps the progress of an old save', () => {
    const s = createSession();
    const solved = { ...s, entered: true, progress: { ...s.progress, 1: { ...s.progress[1], solved: true } } };
    const store = memoryStorage({ [STORAGE_KEY]: JSON.stringify(solved) });
    expect(loadSession(() => store).progress[1].solved).toBe(true);
  });

  it('a reset also starts outside', () => {
    const store = memoryStorage();
    expect(resetSession(() => store).entered).toBe(false);
    expect(JSON.parse(store.data[STORAGE_KEY]!).entered).toBe(false);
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
        const p = `public/bar/${f}.${ext}`;
        expect(existsSync(join(ROOT, p)), p).toBe(true);
        expect(statSync(join(ROOT, p)).size, p).toBeGreaterThan(10_000);
      }
    }
  });

  it('the stage plays the loop for final and the old still-only rule is gone', () => {
    const src = read('src/components/bar-stage.ts');
    expect(src).toContain('final_1280.webm');
    expect(src).toContain('final_m.mp4');
    expect(src).not.toMatch(/state !== 'final'/);
  });

  it('a delayed layer cleanup never wipes a layer that became live again', () => {
    const src = read('src/components/bar-stage.ts');
    expect(src).toMatch(/if \(activeLayer\.classList\.contains\('is-on'\)\) return;/);
  });

  it('bar budget is 4.5 MiB, first screen stays 600 KiB', () => {
    const size = read('scripts/size-check.mjs');
    expect(size).toMatch(/BAR_MAX = 4\.5 \* 1024 \* 1024/);
    expect(size).toMatch(/600/);
  });
});
