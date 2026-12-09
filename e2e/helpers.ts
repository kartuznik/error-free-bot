import type { Page } from '@playwright/test';

export const STORAGE_KEY = 'botobar:session:v2';

export type StageName = 'story' | 'no' | 'hint' | 'yes' | 'final' | 'bill';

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

/** Seed session so a given visual stage is on screen after reload. */
export async function seedStage(page: Page, stage: StageName): Promise<string> {
  const solved = {
    1: progress(1, 'yes', { solved: true, firstTry: true }),
    2: progress(2, 'yes', { solved: true, firstTry: true }),
    3: progress(3, 'yes', { solved: true, firstTry: true }),
    4: progress(4, 'yes', { solved: true, firstTry: true }),
  };

  let hash = '#/';
  let state: Record<string, unknown>;

  if (stage === 'story') {
    state = {
      schemaVersion: 2,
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
      schemaVersion: 2,
      orderOrder: [],
      progress: {
        1: progress(1, 'no', {
          triedWrongIds: ['o1-a'],
          lastReply: 'wrong',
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
      schemaVersion: 2,
      orderOrder: [],
      progress: {
        1: progress(1, 'hint', {
          triedWrongIds: ['o1-a', 'o1-c'],
          hintOpened: true,
          lastReply: 'wrong',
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
      schemaVersion: 2,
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
      schemaVersion: 2,
      orderOrder: [1, 2, 3, 4],
      progress: solved,
      startedAtMs: Date.now(),
      billPlayed: false,
    };
    hash = '#/final';
  } else {
    state = {
      schemaVersion: 2,
      orderOrder: [1, 2, 3, 4],
      progress: solved,
      startedAtMs: Date.now(),
      billPlayed: true,
    };
    hash = '#/final';
  }

  await page.addInitScript(
    ({ key, value }) => {
      localStorage.setItem(key, JSON.stringify(value));
    },
    { key: STORAGE_KEY, value: state },
  );

  return hash;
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
