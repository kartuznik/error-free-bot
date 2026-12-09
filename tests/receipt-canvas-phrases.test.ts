import { describe, expect, it } from 'vitest';
import { canvasReceiptRequiredPhrases } from '../src/lib/receipt-text';
import {
  RECONSTRUCTION_NOTE,
  type ReceiptData,
} from '../src/lib/receipt-types';

function sample(): ReceiptData {
  return {
    checkNo: '0001',
    createdAtMs: Date.now(),
    orderTitlesInVisitorOrder: ['a', 'b', 'c', 'd'],
    caught: [
      {
        orderId: 3,
        orderTitle: 'x',
        answerLabel: 'y',
        firstTry: true,
        caseShort: 'z',
        sourceLabel: 's',
        sourceUrl: 'https://example.com',
        reconstructionNote: RECONSTRUCTION_NOTE,
      },
    ],
    firstTryCount: 3,
    reasons: ['r1', 'r2', 'r3'],
    siteUrl: 'https://kartuznik.github.io/error-free-bot/',
    repoUrl: 'https://github.com/kartuznik/error-free-bot',
    telegram: '@kartuznik',
  };
}

describe('canvas receipt required phrases', () => {
  it('includes bartender script, first-try score, reconstruction', () => {
    const phrases = canvasReceiptRequiredPhrases(sample());
    expect(phrases).toContain('Бармен: скрипт');
    expect(phrases).toContain(RECONSTRUCTION_NOTE);
    expect(phrases.some((p) => p.includes('с первого раза'))).toBe(true);
  });
});
