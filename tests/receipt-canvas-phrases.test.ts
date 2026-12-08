import { describe, expect, it } from 'vitest';
import { canvasReceiptRequiredPhrases } from '../src/lib/receipt-text';
import { RECONSTRUCTION_NOTE, trialReceiptData } from '../src/lib/receipt-types';

describe('canvas receipt required phrases', () => {
  it('includes bartender script and order-3 reconstruction', () => {
    const phrases = canvasReceiptRequiredPhrases(trialReceiptData());
    expect(phrases).toContain('Бармен: скрипт');
    expect(phrases).toContain(RECONSTRUCTION_NOTE);
    expect(phrases.some((p) => p.includes('поймано без подсказки'))).toBe(true);
  });
});
