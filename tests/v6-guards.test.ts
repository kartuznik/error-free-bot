import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createSession } from '../src/lib/quiz';
import { loadSession, resetSession, saveSession, STORAGE_KEY, type KeyValueStorage } from '../src/lib/storage';
import { grainOffset } from '../src/lib/wood-grain';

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

describe('v6 · subtitles', () => {
  it('auto-advance uses 55 ms per character, 2.2 s minimum, with pause on hover/focus', () => {
    const src = read('src/components/subtitle.ts');
    expect(src).toMatch(/READ_MS_PER_CHAR = 55/);
    expect(src).toMatch(/READ_MIN_MS = 2200/);
    expect(src).toContain("'pointerenter'");
    expect(src).toContain("'focusin'");
    expect(src).toContain('Дальше ›');
  });

  it('the ▸ arrow is gone', () => {
    for (const f of ['src/components/subtitle.ts', 'src/styles/bar.css', 'src/screens/app.ts']) {
      expect(read(f), f).not.toMatch(/▸|sub__next/);
    }
  });
});

describe('v6 · wooden plaques', () => {
  const css = read('src/styles/bar.css');
  const block = css.slice(css.indexOf('/* ---- wooden plaques'), css.indexOf('/* ---- receipt card'));

  it('matte oiled oak: no gloss gradient, no light highlight, no jumping', () => {
    expect(block.length).toBeGreaterThan(500);
    expect(block).not.toMatch(/linear-gradient|radial-gradient/);
    expect(block).not.toMatch(/translate/);
    expect(block).not.toMatch(/inset 0 1px 0 rgba\(255/);
    expect(block).toMatch(/border-radius: 4px/);
    expect(block).toMatch(/background-blend-mode: screen/);
    expect(block).toMatch(/background-size: 512px 512px/);
    expect(block).toMatch(/brightness\(1\.06\)/);
  });

  it('Literata 600, dark brown letters with a thin light rim', () => {
    expect(block).toMatch(/font: 600 16px\/1\.25 'Literata'/);
    expect(block).toMatch(/--burn: #1d0e04/);
    expect(block).toMatch(/text-shadow: 0 1px 0 rgba\(236, 200, 150/);
  });

  it('every plaque gets a different crop of the texture', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 400; i += 1) {
      const { x, y } = grainOffset(i);
      expect(x).toBeLessThanOrEqual(0);
      expect(x).toBeGreaterThanOrEqual(-190);
      expect(y).toBeGreaterThanOrEqual(-440);
      seen.add(`${x},${y}`);
    }
    expect(seen.size).toBe(400);
  });
});