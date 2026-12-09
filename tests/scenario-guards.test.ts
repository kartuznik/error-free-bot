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
  RECONSTRUCTION_NOTE,
  REPO_URL,
  SITE_URL,
  TELEGRAM,
  type ReceiptData,
} from '../src/lib/receipt-types';
import { assertReceiptCopyClean, receiptCaughtPlainText } from '../src/lib/receipt-text';

const THIRD_PERSON = /Ефим (заметил|нашёл|поймал)|нашёл Ефим/;

function sampleReceiptWithAllOrders(): ReceiptData {
  const caught = SCENARIO.orders.map((order) => {
    const src = sourceById(order.sourceId);
    const correct = order.options.find((o) => o.correct)!;
    return {
      orderId: order.id,
      orderTitle: order.title,
      answerLabel: correct.label,
      firstTry: true,
      caseText: order.correctExplanation,
      sourceLabel: src.label,
      sourceUrl: src.url,
      reconstructionNote: order.reconstruction ? RECONSTRUCTION_NOTE : undefined,
    };
  });
  return {
    checkNo: '1000',
    createdAtMs: Date.now(),
    orderTitlesInVisitorOrder: SCENARIO.orders.map((o) => o.title),
    caught,
    firstTryCount: 4,
    reasons: ['a', 'b', 'c'],
    siteUrl: SITE_URL,
    repoUrl: REPO_URL,
    telegram: TELEGRAM,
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
      if (order.correctExplanation.toLowerCase().includes('с душком')) {
        expect(order.correctExplanation.toLowerCase()).toContain('с душком');
      }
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
      expect(src.label).not.toBe(src.id);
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

  it('f) order 3 reconstruction once in scene path and exactly once in receipt', () => {
    const o3 = SCENARIO.orders.find((o) => o.id === 3)!;
    expect(o3.reconstruction).toBe(true);
    expect(o3.correctExplanation.toLowerCase()).toContain('реконструкция');
    expect(RECONSTRUCTION_NOTE.toLowerCase()).toContain('реконструкция');
    expect(SCENARIO.finalLine).not.toContain(RECONSTRUCTION_NOTE);
    expect(SCENARIO.orders.filter((o) => o.reconstruction)).toHaveLength(1);

    const appSrc = readFileSync(join(process.cwd(), 'src/screens/app.ts'), 'utf8');
    const finalFn = appSrc.slice(
      appSrc.indexOf('function renderFinal'),
      appSrc.indexOf('function bindFinal'),
    );
    expect(finalFn).not.toContain('RECONSTRUCTION_NOTE');
    expect(appSrc).toContain('RECONSTRUCTION_NOTE');

    const data = sampleReceiptWithAllOrders();
    const plain = receiptCaughtPlainText(data);
    expect(plain.split(RECONSTRUCTION_NOTE)).toHaveLength(2);
    expect(() => assertReceiptCopyClean(data)).not.toThrow();
  });

  it('receipt has full case text, human source labels, no manifest ids', () => {
    const data = sampleReceiptWithAllOrders();
    expect(() => assertReceiptCopyClean(data)).not.toThrow();
    const broken = {
      ...data,
      caught: data.caught.map((c, i) =>
        i === 0
          ? {
              ...c,
              caseText: c.caseText.slice(0, 100),
              sourceLabel: SCENARIO.orders[0]!.sourceId,
            }
          : c,
      ),
    };
    expect(() => assertReceiptCopyClean(broken)).toThrow();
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
