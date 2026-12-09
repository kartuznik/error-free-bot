import { describe, expect, it } from 'vitest';
import { canvasReceiptRequiredPhrases, assertShortReceipt } from '../src/lib/receipt-text';
import { RECEIPT_CAUSES, type ReceiptData } from '../src/lib/receipt-types';

function sample(): ReceiptData {
  return {
    checkNo: '0001',
    createdAtMs: Date.now(),
    caught: [
      { orderId: 1, cause: RECEIPT_CAUSES[0], firstTry: true, withHint: false },
      { orderId: 2, cause: RECEIPT_CAUSES[1], firstTry: true, withHint: false },
      { orderId: 3, cause: RECEIPT_CAUSES[2], firstTry: false, withHint: true },
      { orderId: 4, cause: RECEIPT_CAUSES[3], firstTry: true, withHint: false },
    ],
    firstTryCount: 3,
    repoUrl: 'https://github.com/kartuznik/error-free-bot',
  };
}

describe('canvas receipt required phrases', () => {
  it('includes bartender Efim, score, reconstruction cause', () => {
    const phrases = canvasReceiptRequiredPhrases(sample());
    expect(phrases).toContain('Бармен: Ефим');
    expect(phrases).toContain(RECEIPT_CAUSES[2]);
    expect(phrases.some((p) => p.includes('из 4'))).toBe(true);
  });

  it('short receipt has ≤12 lines and no explanations', () => {
    expect(() => assertShortReceipt(sample())).not.toThrow();
  });
});
