import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCENARIO, correctOption } from '../src/data/scenario';
import {
  assertExplanationsAgainstManifest,
  extractNumbers,
  sourceById,
  SOURCES,
} from '../src/lib/sources';
import { scanHygieneRoots } from '../src/lib/hygiene';
import {
  RECEIPT_CAUSES,
  RECONSTRUCTION_NOTE,
  type ReceiptData,
} from '../src/lib/receipt-types';
import { assertShortReceipt, countReceiptTextLines } from '../src/lib/receipt-text';

const THIRD_PERSON = /Ефим (заметил|нашёл|поймал)|нашёл Ефим/;

function sampleReceipt(): ReceiptData {
  return {
    checkNo: '1000',
    createdAtMs: Date.now(),
    caught: RECEIPT_CAUSES.map((cause, i) => ({
      orderId: (i + 1) as 1 | 2 | 3 | 4,
      cause,
      firstTry: i !== 2,
      withHint: i === 2,
    })),
    firstTryCount: 3,
    repoUrl: 'https://github.com/kartuznik/error-free-bot',
  };
}

describe('scenario guards a–f', () => {
  it('a) each order has exactly 4 options and one correct', () => {
    for (const order of SCENARIO.orders) {
      expect(order.options).toHaveLength(4);
      expect(order.options.filter((o) => o.correct)).toHaveLength(1);
    }
  });

  it('b) story has no stop-words; «с душком» only in correct explanation', () => {
    for (const order of SCENARIO.orders) {
      const storyLow = order.story.toLowerCase();
      for (const sw of order.stopWords) {
        expect(storyLow.includes(sw.toLowerCase())).toBe(false);
      }
      const before = [
        order.story,
        order.hint,
        ...order.options.map((o) => o.label),
        ...order.options.filter((o) => !o.correct).map((o) => o.wrongReply),
      ].join('\n');
      expect(before.toLowerCase()).not.toContain('с душком');
    }
  });

  it('c) every number in explanations is in the sources manifest', () => {
    expect(() => assertExplanationsAgainstManifest()).not.toThrow();
    for (const order of SCENARIO.orders) {
      const src = sourceById(order.sourceId);
      for (const n of extractNumbers(order.correctExplanation)) {
        expect(src.numbers).toContain(n);
      }
      expect(src.url.startsWith('https://')).toBe(true);
      expect(src.label.length).toBeGreaterThan(3);
    }
    expect(SOURCES.length).toBeGreaterThanOrEqual(4);
  });

  it('d) correct option is not >20% longer than the longest wrong', () => {
    for (const order of SCENARIO.orders) {
      const correct = correctOption(order);
      const wrongLens = order.options.filter((o) => !o.correct).map((o) => o.label.length);
      const maxWrong = Math.max(...wrongLens);
      expect(correct.label.length).toBeLessThanOrEqual(maxWrong * 1.2 + 1e-9);
    }
  });

  it('e) no third-person Efim catch phrases in scenario texts', () => {
    const blob = JSON.stringify(SCENARIO);
    expect(blob).not.toMatch(THIRD_PERSON);
    expect(blob).not.toContain('заполняет Ефим');
  });

  it('f) order 3 reconstruction in explanation and short receipt cause only', () => {
    const o3 = SCENARIO.orders.find((o) => o.id === 3)!;
    expect(o3.reconstruction).toBe(true);
    expect(o3.correctExplanation.toLowerCase()).toContain('реконструкция');
    expect(RECONSTRUCTION_NOTE.toLowerCase()).toContain('реконструкция');
    expect(SCENARIO.finalLine).not.toContain(RECONSTRUCTION_NOTE);
    expect(RECEIPT_CAUSES[2]).toContain('(реконструкция)');

    const appSrc = readFileSync(join(process.cwd(), 'src/screens/app.ts'), 'utf8');
    expect(appSrc).not.toMatch(/recon-tag/);
    expect(appSrc).toContain('correctExplanation');

    const data = sampleReceipt();
    expect(countReceiptTextLines(data)).toBeLessThanOrEqual(12);
    expect(() => assertShortReceipt(data)).not.toThrow();
  });

  it('short receipt has verbatim causes and ≤12 lines, no explanations', () => {
    const data = sampleReceipt();
    expect(() => assertShortReceipt(data)).not.toThrow();
    expect(countReceiptTextLines(data)).toBeLessThanOrEqual(12);
  });
});

describe('scenario guard g hygiene', () => {
  it('scans public and dist (if present) for secrets/hosts/webhooks', () => {
    const roots = ['public'];
    try {
      readFileSync(join(process.cwd(), 'dist/index.html'));
      roots.push('dist');
    } catch {
      // dist optional before build
    }
    const hits = scanHygieneRoots(roots);
    expect(hits).toEqual([]);
  });
});

describe('no order copy in screen components', () => {
  it('screens do not embed SCENARIO story strings', () => {
    const app = readFileSync(join(process.cwd(), 'src/screens/app.ts'), 'utf8');
    for (const order of SCENARIO.orders) {
      expect(app).not.toContain(order.story.slice(0, 40));
      expect(app).not.toContain(order.correctExplanation.slice(0, 40));
    }
  });
});
