import type { Page } from '@playwright/test';

export const STORAGE_KEY = 'botobar:session:v3';

/** Mean absolute RGB diff threshold (0–255) for poster vs video frame. */
export const PIXEL_DIFF_THRESHOLD = 18;

export type StageName = 'entrance' | 'story' | 'no' | 'hint' | 'yes' | 'final' | 'bill';

function progress(
  orderId: 1 | 2 | 3 | 4,
  stage: 'story' | 'no' | 'hint' | 'yes',
  extra: Partial<{
    triedWrongIds: string[];
    hintOpened: boolean;
    solved: boolean;
    firstTry: boolean;
    lastReply: string | null;
  }> = {},
) {
  return {
    orderId,
    triedWrongIds: extra.triedWrongIds ?? [],
    hintOpened: extra.hintOpened ?? false,
    solved: extra.solved ?? false,
    firstTry: extra.firstTry ?? false,
    lastReply: extra.lastReply ?? null,
    stage,
  };
}

export async function seedStage(page: Page, stage: StageName): Promise<string> {
  const solved = {
    1: progress(1, 'yes', { solved: true, firstTry: true }),
    2: progress(2, 'yes', { solved: true, firstTry: true }),
    3: progress(3, 'yes', { solved: true, firstTry: true }),
    4: progress(4, 'yes', { solved: true, firstTry: true }),
  };

  let hash = '#/';
  let state: Record<string, unknown>;

  if (stage === 'entrance') {
    state = {
      schemaVersion: 3,
      orderOrder: [],
      progress: {
        1: progress(1, 'story'),
        2: progress(2, 'story'),
        3: progress(3, 'story'),
        4: progress(4, 'story'),
      },
      startedAtMs: Date.now(),
      billPlayed: false,
      entered: false,
    };
    hash = '#/';
  } else if (stage === 'story') {
    state = {
      schemaVersion: 3,
      entered: true,
      orderOrder: [],
      progress: {
        1: progress(1, 'story'),
        2: progress(2, 'story'),
        3: progress(3, 'story'),
        4: progress(4, 'story'),
      },
      startedAtMs: Date.now(),
      billPlayed: false,
    };
    hash = '#/order/1';
  } else if (stage === 'no') {
    state = {
      schemaVersion: 3,
      entered: true,
      orderOrder: [],
      progress: {
        1: progress(1, 'no', {
          triedWrongIds: ['o1-a'],
          lastReply:
            'Модель честно ответила на то, что ей прислали. Интереснее, что именно ей прислали.',
        }),
        2: progress(2, 'story'),
        3: progress(3, 'story'),
        4: progress(4, 'story'),
      },
      startedAtMs: Date.now(),
      billPlayed: false,
    };
    hash = '#/order/1';
  } else if (stage === 'hint') {
    state = {
      schemaVersion: 3,
      entered: true,
      orderOrder: [],
      progress: {
        1: progress(1, 'hint', {
          triedWrongIds: ['o1-a', 'o1-c'],
          hintOpened: true,
          lastReply:
            'Я тоже сначала так подумал, но проверил руками: одно нажатие, а дубль всё равно есть.',
        }),
        2: progress(2, 'story'),
        3: progress(3, 'story'),
        4: progress(4, 'story'),
      },
      startedAtMs: Date.now(),
      billPlayed: false,
    };
    hash = '#/order/1';
  } else if (stage === 'yes') {
    state = {
      schemaVersion: 3,
      entered: true,
      orderOrder: [1],
      progress: {
        1: progress(1, 'yes', { solved: true, firstTry: true }),
        2: progress(2, 'story'),
        3: progress(3, 'story'),
        4: progress(4, 'story'),
      },
      startedAtMs: Date.now(),
      billPlayed: false,
    };
    hash = '#/order/1';
  } else if (stage === 'final') {
    state = {
      schemaVersion: 3,
      entered: true,
      orderOrder: [1, 2, 3, 4],
      progress: solved,
      startedAtMs: Date.now(),
      billPlayed: false,
    };
    hash = '#/final';
  } else {
    state = {
      schemaVersion: 3,
      entered: true,
      orderOrder: [1, 2, 3, 4],
      progress: solved,
      startedAtMs: Date.now(),
      billPlayed: true,
    };
    hash = '#/final';
  }

  await page.addInitScript((value) => {
    // memory-only progress (v8): one-shot seed before the app mounts
    (window as unknown as { __BOTOBAR_SEED__: unknown }).__BOTOBAR_SEED__ = value;
  }, state);

  return hash;
}

/**
 * Open a hash route as a fresh document. A plain goto between two hashes of the same page is
 * a same-document navigation: init scripts (localStorage seeds) would not run again.
 */
export async function visit(page: Page, hash: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(`http://localhost:4173/error-free-bot/${hash}`);
}

/**
 * Walks through the facade the way a guest does: «Войти» (600 ms fade), then «Слушаю».
 * Every page load starts at the facade, so tests that need the bar pass through it.
 */
export async function enterBar(page: Page, listen = true): Promise<void> {
  await page.waitForSelector('#btn-enter');
  await page.waitForSelector('[data-sub][data-sub-ready]');
  await page.locator('#btn-enter').click();
  await page.waitForSelector('#btn-listen', { timeout: 8000 });
  if (listen) await page.locator('#btn-listen').click();
}

/** Opens a hash route and passes the facade + «Слушаю». */
export async function visitBar(page: Page, hash: string): Promise<void> {
  await visit(page, hash);
  await enterBar(page);
}
/** Seed a specific order: earlier orders solved, this one fresh (`story`) or solved (`yes`). */
export async function seedOrder(
  page: Page,
  orderId: 1 | 2 | 3 | 4,
  mode: 'story' | 'yes',
): Promise<string> {
  const ids = [1, 2, 3, 4] as const;
  const prog: Record<number, ReturnType<typeof progress>> = {};
  for (const id of ids) {
    if (id < orderId || (id === orderId && mode === 'yes')) {
      prog[id] = progress(id, 'yes', { solved: true, firstTry: true });
    } else {
      prog[id] = progress(id, 'story');
    }
  }
  const state = {
    schemaVersion: 3,
    entered: true,
    orderOrder: ids.filter((id) => prog[id]!.solved),
    progress: prog,
    startedAtMs: Date.now(),
    billPlayed: false,
  };
  await page.addInitScript((value) => {
    (window as unknown as { __BOTOBAR_SEED__: unknown }).__BOTOBAR_SEED__ = value;
  }, state);
  return `#/order/${orderId}`;
}

/** Plays every subtitle to its end (Space: finish reveal, Space: next) until options/actions show. */
export async function finishSubtitles(page: Page): Promise<number> {
  await page.waitForSelector('[data-sub][data-sub-ready]');
  let count = 1;
  for (let i = 0; i < 24; i += 1) {
    const done = await page.evaluate(() =>
      document.querySelector('[data-sub]')?.hasAttribute('data-sub-done') ?? false,
    );
    if (done) break;
    await page.keyboard.press('Space');
    await page.waitForTimeout(40);
    count = Number(
      (await page.evaluate(() => document.querySelector<HTMLElement>('[data-sub]')?.dataset.subCount)) ?? 1,
    );
  }
  await page.waitForTimeout(380); // plaques fade in
  return count;
}

/** Counts AudioContext / <audio>.play / lowpass + gain nodes created by the page. */
export function audioProbeInit(): void {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const w = window as any;
  w.__audio = { contexts: 0, audioPlays: 0, filters: [] as any[], gains: [] as any[], ctx: null as any };
  const Orig = w.AudioContext || w.webkitAudioContext;
  if (Orig) {
    w.AudioContext = class extends Orig {
      constructor(...args: unknown[]) {
        super(...args);
        w.__audio.contexts += 1;
        w.__audio.ctx = this;
      }
      createBiquadFilter(...args: unknown[]) {
        const node = super.createBiquadFilter(...args);
        w.__audio.filters.push(node);
        return node;
      }
      createGain(...args: unknown[]) {
        const node = super.createGain(...args);
        w.__audio.gains.push(node);
        return node;
      }
    };
  }
  w.__audio.starts = [] as unknown[][];
  const origStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: unknown[]) {
    w.__audio.starts.push(args);
    return (origStart as (...a: unknown[]) => void).apply(this, args);
  };
  const origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement, ...args: []) {
    if (this.tagName === 'AUDIO') w.__audio.audioPlays += 1;
    return origPlay.apply(this, args);
  };
}

export function parseRgb(input: string): [number, number, number] {
  const m = input.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return [0, 0, 0];
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!;
}

export function contrastRatio(fg: string, bg: string): number {
  const L1 = relativeLuminance(parseRgb(fg));
  const L2 = relativeLuminance(parseRgb(bg));
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}
