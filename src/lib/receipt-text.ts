import type { ReceiptCaughtIngredient, ReceiptData } from './receipt-types';
import { RECEIPT_CAUSES, RECONSTRUCTION_NOTE } from './receipt-types';

export function receiptScoreLine(data: ReceiptData): string {
  return `${data.firstTryCount} из 4`;
}

export function formatCaughtLine(item: ReceiptCaughtIngredient): string {
  const mark = item.firstTry ? '✓ с первого раза' : 'с подсказки';
  return `${item.orderId}. ${item.cause} — ${mark}`;
}

export function receiptLines(data: ReceiptData): string[] {
  return [
    `Ботобар · чек № ${data.checkNo}`,
    // date filled by renderer with moscow label — placeholder counted in tests via build
    ...data.caught.map(formatCaughtLine),
    receiptScoreLine(data),
    'Бармен: Ефим',
    data.repoUrl,
  ];
}

/** Phrases the Canvas fallback (and its tests) must always include. */
export function canvasReceiptRequiredPhrases(data: ReceiptData): string[] {
  return ['Бармен: Ефим', receiptScoreLine(data), RECEIPT_CAUSES[2]];
}

export function receiptPlainText(data: ReceiptData, dateLabel: string): string {
  const lines = [
    `Ботобар · чек № ${data.checkNo}`,
    dateLabel,
    ...data.caught.map(formatCaughtLine),
    receiptScoreLine(data),
    'Бармен: Ефим',
    data.repoUrl,
  ];
  return lines.join('\n');
}

export function countReceiptTextLines(data: ReceiptData, dateLabel = 'date'): number {
  return receiptPlainText(data, dateLabel).split('\n').filter((l) => l.trim().length > 0).length;
}

export function assertShortReceipt(data: ReceiptData, dateLabel = '9 декабря 2026, 12:00 MSK'): void {
  const text = receiptPlainText(data, dateLabel);
  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length > 12) {
    throw new Error(`Receipt has ${lines.length} text lines, max 12`);
  }
  for (const cause of RECEIPT_CAUSES) {
    if (!text.includes(cause)) {
      throw new Error(`Receipt missing cause «${cause}»`);
    }
  }
  // No long explanations / old copy
  if (text.includes('Да, вот он') || text.includes('saldo-') || text.includes('Поймано')) {
    throw new Error('Receipt contains explanation or manifest residue');
  }
  if (text.includes(RECONSTRUCTION_NOTE)) {
    throw new Error('Full RECONSTRUCTION_NOTE must not appear in short receipt');
  }
  if (!text.includes('(реконструкция)')) {
    throw new Error('Order 3 cause must keep (реконструкция) mark');
  }
  if (!text.includes('Бармен: Ефим')) {
    throw new Error('Receipt must say Бармен: Ефим');
  }
}
