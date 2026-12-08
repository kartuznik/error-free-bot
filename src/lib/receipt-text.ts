import type { ReceiptData } from './receipt-types';
import { RECONSTRUCTION_NOTE } from './receipt-types';

export function receiptScoreLine(data: ReceiptData): string {
  return `поймано без подсказки ${data.caughtWithoutHint} из 4 · лишних попыток: ${data.extraAttempts}`;
}

/** Phrases the Canvas fallback (and its tests) must always include. */
export function canvasReceiptRequiredPhrases(data: ReceiptData): string[] {
  const phrases = ['Бармен: скрипт', receiptScoreLine(data)];
  const hasOrder3 = data.caught.some((c) => c.orderId === 3);
  if (hasOrder3) phrases.push(RECONSTRUCTION_NOTE);
  return phrases;
}
