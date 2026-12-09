import { getOrder } from '../data/scenario';
import type { ReceiptCaughtIngredient, ReceiptData } from './receipt-types';
import { RECONSTRUCTION_NOTE } from './receipt-types';
import { SOURCES, type SourceEntry } from './sources';

export function receiptScoreLine(data: ReceiptData): string {
  return `с первого раза ${data.firstTryCount} из 4`;
}

/** Phrases the Canvas fallback (and its tests) must always include. */
export function canvasReceiptRequiredPhrases(data: ReceiptData): string[] {
  const phrases = ['Бармен: скрипт', receiptScoreLine(data)];
  const hasOrder3 = data.caught.some((c) => c.orderId === 3);
  if (hasOrder3) phrases.push(RECONSTRUCTION_NOTE);
  return phrases;
}

export function formatCaughtLine(item: ReceiptCaughtIngredient): string {
  const tryLabel = item.firstTry ? 'с первого раза' : 'не с первого раза';
  const note = item.reconstructionNote ? ` — ${item.reconstructionNote}` : '';
  return `${item.orderId}. ${item.answerLabel} (${tryLabel}). ${item.caseText}. ${item.sourceLabel}${note}`;
}

export function receiptCaughtPlainText(data: ReceiptData): string {
  return data.caught.map(formatCaughtLine).join('\n');
}

/** Stub like «поймал эт.» — long word + short fragment + period. */
export function hasMidWordTruncation(text: string): boolean {
  return /\p{L}{4,}\s+\p{L}{1,3}\.(?=\s|[—–-]|$)/u.test(text);
}

export function assertReceiptCopyClean(
  data: ReceiptData,
  sources: readonly SourceEntry[] = SOURCES,
): void {
  const blob = receiptCaughtPlainText(data);
  for (const src of sources) {
    if (blob.includes(src.id)) {
      throw new Error(`Receipt must not contain manifest id «${src.id}»`);
    }
  }
  for (const item of data.caught) {
    const order = getOrder(item.orderId);
    const src = sources.find((s) => s.id === order.sourceId);
    if (item.caseText !== order.correctExplanation) {
      throw new Error(`Order ${item.orderId}: caseText must be the full correctExplanation`);
    }
    if (!src || item.sourceLabel !== src.label) {
      throw new Error(`Order ${item.orderId}: sourceLabel must be human label, not id`);
    }
    if (item.sourceLabel === order.sourceId || sources.some((s) => s.id === item.sourceLabel)) {
      throw new Error(`Order ${item.orderId}: sourceLabel looks like a manifest id`);
    }
  }
  if (hasMidWordTruncation(blob)) {
    throw new Error('Receipt plain text has mid-word truncation');
  }
  const reconCount = blob.split(RECONSTRUCTION_NOTE).length - 1;
  const needsRecon = data.caught.some((c) => c.orderId === 3);
  if (needsRecon && reconCount !== 1) {
    throw new Error(`RECONSTRUCTION_NOTE must appear exactly once in receipt, got ${reconCount}`);
  }
  if (!needsRecon && reconCount !== 0) {
    throw new Error(`RECONSTRUCTION_NOTE must be absent when order 3 is missing, got ${reconCount}`);
  }
}
