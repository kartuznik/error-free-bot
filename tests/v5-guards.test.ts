import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}

const SOURCES = walk('src').filter((f) => /\.(ts|css)$/.test(f));

describe('v5 tails removed', () => {
  it('no cloud / bubble / panel classes or styles left in src', () => {
    const banned = /bubble|\.col\b|class="col|class="who|more-link|order-pill|cloud|receipt__stamp|trial-panel/;
    const hits = SOURCES.filter((f) => banned.test(read(f)));
    expect(hits).toEqual([]);
  });

  it('the door zoom is gone: entering is a 600 ms darkening', () => {
    expect(SOURCES.filter((f) => /is-zooming|scale\(2/.test(read(f)))).toEqual([]);
    expect(read('src/components/bar-stage.ts')).toMatch(/ENTRANCE_FADE_MS = 600/);
    expect(read('src/styles/bar.css')).toMatch(/\.stage\.is-dark \.stage__dark[\s\S]*?transition: opacity 600ms/);
  });

  it('the bill clip always finishes: ended, error, stall and a hard cap', () => {
    const src = read('src/components/bar-stage.ts');
    expect(src).toMatch(/export function watchBillClip/);
    for (const needle of ["'ended'", "'error'", 'BILL_MAX_MS', 'BILL_STALL_TICKS', '.catch(finish)']) {
      expect(src, needle).toContain(needle);
    }
  });

  it('no font-size below 14px anywhere in CSS or inline styles', () => {
    const bad: string[] = [];
    for (const f of SOURCES) {
      const text = read(f);
      for (const m of text.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
        if (Number(m[1]) < 14) bad.push(`${f}: font-size ${m[1]}px`);
      }
      for (const m of text.matchAll(/font:\s*[^;{]*?(\d+(?:\.\d+)?)px/g)) {
        if (Number(m[1]) < 14) bad.push(`${f}: font shorthand ${m[1]}px`);
      }
      for (const m of text.matchAll(/ctx\.font\s*=\s*'[^']*?(\d+)px/g)) {
        if (Number(m[1]) < 14) bad.push(`${f}: canvas font ${m[1]}px`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('subtitle size is 24px desktop / 20px mobile and label is uppercase with .2em spacing', () => {
    const css = read('src/styles/bar.css');
    expect(css).toMatch(/--sub-fs:\s*24px/);
    expect(css).toMatch(/--sub-fs:\s*20px/);
    expect(css).toMatch(/letter-spacing:\s*0\.2em/);
    expect(css).toMatch(/\.cine__label[\s\S]*?text-transform:\s*uppercase/);
  });
});

describe('v5 fonts', () => {
  it('only Literata + Manrope are shipped, with OFL texts', () => {
    const files = readdirSync(join(ROOT, 'public/fonts')).sort();
    expect(files).toEqual([
      'Literata-cyrillic-400.woff2',
      'Literata-cyrillic-600.woff2',
      'Literata-latin-400.woff2',
      'Literata-latin-600.woff2',
      'Manrope-cyrillic-600.woff2',
      'Manrope-latin-600.woff2',
      'OFL-Literata.txt',
      'OFL-Manrope.txt',
    ]);
    const css = read('src/styles/fonts.css');
    expect(css).not.toMatch(/Inter|JetBrains/);
  });
});

describe('v5 assets and credits', () => {
  it('audio files exist in webm + mp3, each ≤300 KB, total ≤1.2 MiB', () => {
    let total = 0;
    for (const name of ['rain', 'bar', 'glass', 'door']) {
      for (const ext of ['webm', 'mp3']) {
        const p = join(ROOT, `public/audio/${name}.${ext}`);
        expect(existsSync(p), p).toBe(true);
        const size = statSync(p).size;
        expect(size).toBeLessThanOrEqual(300 * 1024);
        total += size;
      }
    }
    expect(total).toBeLessThanOrEqual(1.2 * 1024 * 1024);
  });

  it('wood texture ≤60 KB', () => {
    expect(statSync(join(ROOT, 'public/ui/wood.jpg')).size).toBeLessThanOrEqual(60 * 1024);
  });

  it('CREDITS.md names every source with its licence', () => {
    const credits = read('CREDITS.md');
    for (const needle of [
      'freesound.org/people/Duasun/sounds/468024',
      'freesound.org/people/squareal/sounds/237398',
      'freesound.org/people/danhelbling/sounds/272384',
      'freesound.org/people/kyles/sounds/450380',
      'Wood051',
      'CC0',
      'Literata',
      'Manrope',
      'OFL',
    ]) {
      expect(credits, needle).toContain(needle);
    }
  });
});

describe('v5 sound is lazy', () => {
  it('main code never creates an AudioContext or fetches audio at import time', () => {
    const sound = read('src/lib/sound.ts');
    expect(sound).not.toMatch(/^\s*(const|let)\s+\w+\s*=\s*new (webkit)?AudioContext/m);
    expect(sound).toContain("import('./audio-engine')");
    const app = read('src/screens/app.ts');
    expect(app).not.toMatch(/audio-engine/);
    const main = read('src/main.ts');
    expect(main).not.toMatch(/Audio/);
  });

  it('the AudioContext is created inside enableSound (called from click handlers only)', () => {
    const sound = read('src/lib/sound.ts');
    const calls = [...sound.matchAll(/new AudioCtor\(\)/g)];
    expect(calls.length).toBe(1);
    const enableIdx = sound.indexOf('export function enableSound');
    const disableIdx = sound.indexOf('export function disableSound');
    expect(calls[0]!.index!).toBeGreaterThan(enableIdx);
    expect(calls[0]!.index!).toBeLessThan(disableIdx);
  });
});
